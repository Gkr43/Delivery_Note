sap.ui.define([
  "pepkor/deliverynote/controller/BaseController",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/core/Fragment",
  "sap/m/MessageBox",
  "sap/m/MessageToast",
  "pepkor/deliverynote/model/formatter",
  "pepkor/deliverynote/model/deliveryNoteLoader",
  "pepkor/deliverynote/model/localStatus"
], function (BaseController, Filter, FilterOperator, Fragment, MessageBox, MessageToast, formatter, deliveryNoteLoader, localStatus) {
  "use strict";

  return BaseController.extend("pepkor.deliverynote.controller.Worklist", {
    formatter: formatter,

    onInit: function () {
      var oUIModel = this.getModel("ui");
      if (oUIModel) {
        oUIModel.setProperty("/selectedOrderCount", 0);
        oUIModel.setProperty("/searchKeyword", "");
        oUIModel.setProperty("/filterShippingPoint", "ALL");
        oUIModel.setProperty("/filterStatus", "ALL");
        oUIModel.setProperty("/filterCustomer", "ALL");
        oUIModel.setProperty("/filterPlannedDate", null);
        oUIModel.setProperty("/isDataLoading", false);
        oUIModel.setProperty("/showDeliveryNumberColumn", false);
        oUIModel.setProperty("/viewMode", "ORDERS");
      }

      this._appliedFilters = {
        shippingPoint: "ALL",
        status: "ALL",
        customer: "ALL",
        plannedDate: null
      };

      this._setupDataModelListeners();
      this.getRouter().getRoute("worklist").attachPatternMatched(this._onWorklistMatched, this);
    },

    onViewOrderList: function () {
      var oUI = this.getModel("ui");
      oUI.setProperty("/viewMode", "ORDERS");
      oUI.setProperty("/showDeliveryNumberColumn", false);
      this._applyAllFilters();
    },

    onViewDeliveryList: function () {
      var oUI = this.getModel("ui");
      oUI.setProperty("/viewMode", "DELIVERIES");
      oUI.setProperty("/showDeliveryNumberColumn", true);
      this._applyAllFilters();
    },

    // Your view calls .onDeliveryNumberPress, which did not exist yet.
    onDeliveryNumberPress: function (oEvent) {
      var oData = oEvent.getSource().getBindingContext().getObject();
      var sDel = this._firstDelivery(oData);
      if (!sDel) { return; }
      this._navigateToDetail(oData.SalesOrder, "display", sDel, "Delivery");
    },

    onAfterRendering: function () {
      var oComponent = this.getOwnerComponent();
      if (oComponent && typeof oComponent.calculateScrollContainerHeight === "function") {
        setTimeout(function () {
          oComponent.calculateScrollContainerHeight();
        }, 50);
      }
    },

    // _onWorklistMatched: function () {
    //   this._clearTableSelections();
    //   this._refreshTable();
    //   var oComponent = this.getOwnerComponent();
    //   if (oComponent && typeof oComponent.calculateScrollContainerHeight === "function") {
    //     setTimeout(function () {
    //       oComponent.calculateScrollContainerHeight();
    //     }, 50);
    //   }
    // },
    _onWorklistMatched: function () {
      this._clearTableSelections();
      this._refreshTable();

      var oScroll = this.byId("tableScrollContainer");
      if (oScroll) {
        setTimeout(function () { oScroll.scrollTo(0, 0, 0); }, 100);
      }

      var oComponent = this.getOwnerComponent();
      if (oComponent && typeof oComponent.calculateScrollContainerHeight === "function") {
        setTimeout(function () { oComponent.calculateScrollContainerHeight(); }, 50);
      }
    },

    _clearTableSelections: function () {
      var oTable = this.byId("salesOrdersTable");
      if (oTable) {
        oTable.removeSelections(true);
      }

      var oMainModel = this.getModel();
      if (oMainModel) {
        var aAllSO = oMainModel.getProperty("/SalesOrders") || [];
        aAllSO.forEach(function (s) {
          s.Selected = false;
        });
        var aFiltered = oMainModel.getProperty("/FilteredSalesOrders") || [];
        aFiltered.forEach(function (s) {
          s.Selected = false;
        });
        oMainModel.setProperty("/SalesOrders", aAllSO);
        oMainModel.setProperty("/FilteredSalesOrders", aFiltered);
      }

      var oUIModel = this.getModel("ui");
      if (oUIModel) {
        oUIModel.setProperty("/selectedOrderCount", 0);
      }
    },

    /* _refreshTable: function () {
      var oMainModel = this.getModel();
      if (oMainModel) {
        oMainModel.refresh(true);
      }
      this._applyAllFilters();
    }, */
    _refreshTable: function () {
      this._loadSalesOrders();
    },
    // _loadDeliveries: function () {

    //   var oMainModel = this.getModel();

    //   var oODataModel = this.getOwnerComponent()
    //     .getModel("salesOrderModel");

    //   if (!oODataModel) {
    //     return;
    //   }

    //   var that = this;

    //   deliveryNoteLoader.loadHeaders(oODataModel)
    //     .then(function (aDeliveries) {

    //       console.log("Delivery Header Response:", aDeliveries);

    //       that._aDeliveryHeaders = aDeliveries || [];

    //       oMainModel.setProperty(
    //         "/CreatedDeliveries",
    //         that._aDeliveryHeaders
    //       );

    //       // Match deliveries with sales orders
    //       //that._applyDeliveryNumbersToSalesOrders();

    //     })
    //     .catch(function (sMsg) {
    //       MessageBox.error(sMsg);
    //     });
    // },

    /* _loadDeliveries: function () {
      var oMainModel = this.getModel();
      var oODataModel = this.getOwnerComponent().getModel("salesOrderModel");
      if (!oODataModel) { return; }

      deliveryNoteLoader.loadHeaders(oODataModel).then(function (a) {
        oMainModel.setProperty("/CreatedDeliveries", a);
      }).catch(function (sMsg) {
        MessageBox.error(sMsg);
      });
    }, */

    _trim: function (v) {
      return (v === null || v === undefined) ? "" : String(v).trim();
    },



    // ADD THE TWO HELPER FUNCTIONS HERE

    _normalizeOrderNumber: function (sValue) {
      var sNumber = this._trim(sValue);
      return sNumber.replace(/^0+/, "") || "0";
    },

    _applyDeliveryNumbersToSalesOrders: function () {
      var oMainModel = this.getModel();

      var aOrders = oMainModel.getProperty("/SalesOrders") || [];
      var aDeliveries = this._aDeliveryHeaders || [];

      var mDeliveryNumbers = {};

      aDeliveries.forEach(function (oDelivery) {
        var sSalesOrder = this._normalizeOrderNumber(oDelivery.Refsalesorder);
        var sDeliveryNumber = this._trim(oDelivery.Deliveryno);

        if (!sSalesOrder || !sDeliveryNumber) {
          return;
        }

        if (!mDeliveryNumbers[sSalesOrder]) {
          mDeliveryNumbers[sSalesOrder] = [];
        }

        if (mDeliveryNumbers[sSalesOrder].indexOf(sDeliveryNumber) === -1) {
          mDeliveryNumbers[sSalesOrder].push(sDeliveryNumber);
        }
      }.bind(this));

      aOrders.forEach(function (oOrder) {
        var sKey = this._normalizeOrderNumber(oOrder.SalesOrder);

        oOrder.DeliveryNumber = (mDeliveryNumbers[sKey] || []).join(", ");
      }.bind(this));

      oMainModel.setProperty("/SalesOrders", aOrders);

      this._applyAllFilters();
    },





    // "20260730" -> "2026-07-30"; "00000000" or empty -> ""
    _toIso: function (s) {
      s = this._trim(s);
      if (!/^\d{8}$/.test(s) || s === "00000000") { return ""; }
      return s.substr(0, 4) + "-" + s.substr(4, 2) + "-" + s.substr(6, 2);
    },

    // "2026-07-30" -> "30 Jul 2026"
    _toDisplayDate: function (sIso) {
      if (!sIso) { return ""; }
      var a = sIso.split("-");
      var aMon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return a[2] + " " + aMon[parseInt(a[1], 10) - 1] + " " + a[0];
    },

    _loadSalesOrders: function () {

      var oThis = this;
      var oODataModel = this.getOwnerComponent().getModel("salesOrderModel");
      var oMainModel = this.getModel();
      var oUIModel = this.getModel("ui");

      if (!oODataModel) {
        MessageBox.error("The 'salesOrderModel' is not configured. Check manifest.json.");
        return;
      }

      // Keep LastCreatedAt (used for sorting) from the rows already in memory.
      var mOld = {};
      (oMainModel.getProperty("/SalesOrders") || []).forEach(function (o) {
        mOld[o.SalesOrder] = o;
      });

      oUIModel.setProperty("/isDataLoading", true);

      oODataModel.read("/SalesOrderHeaderSet", {
        success: function (oData) {

          console.log("SalesOrderHeaderSet response:", oData);

          var aValid = ["Open", "Partial", "Complete"];

          var aOrders = ((oData && oData.results) || []).map(function (o) {


            var sIso = oThis._toIso(o.Plannedgidate);
            var sStatus = oThis._trim(o.Statustext) || oThis._trim(o.Orderstatus);
            var oPrev = mOld[oThis._trim(o.Salesorderno)];

            return {
              SalesOrder: oThis._trim(o.Salesorderno),
              SoldToPartyId: oThis._trim(o.Soldtoparty),
              SoldToParty: oThis._trim(o.Soldtoname),
              ShipToPartyId: oThis._trim(o.Shiptoparty),
              ShipToParty: oThis._trim(o.Shiptoname),
              PlannedGIDateRaw: sIso,
              PlannedGIDate: oThis._toDisplayDate(sIso),
              ShippingPoint: oThis._trim(o.Shippingpoint),
              ShippingPointName: oThis._trim(o.Shippingpointdesc),
              // Anything other than Open/Partial/Complete is normalised
              // to "Open" by _applyAllFilters.
              Status: aValid.indexOf(sStatus) !== -1 ? sStatus : "",
              DeliveryBlock: oThis._trim(o.Deliveryblock),
              DeliveryNumber: oThis._trim(o.Deliveryno),
              IsLocked: false,
              LockedBy: "",
              Selected: false,
              LastCreatedAt: oPrev ? (oPrev.LastCreatedAt || 0) : 0
            };
          });

          // Keep one row per Sales Order + Shipping Point
          var mUnique = {}, aKeys = [];
          aOrders.forEach(function (o) {
            var sKey = o.SalesOrder + "|" + o.ShippingPoint;
            var oKept = mUnique[sKey];
            if (!oKept) {
              mUnique[sKey] = o;
              aKeys.push(sKey);
              return;
            }
            // Duplicate: keep the row that has a planned GI date
            if (!oKept.PlannedGIDateRaw && o.PlannedGIDateRaw) {
              mUnique[sKey] = o;
            }
          });
          aOrders = aKeys.map(function (k) { return mUnique[k]; });

          oMainModel.setProperty("/SalesOrders", aOrders);
          // Apply delivery numbers if backend deliveries are already loaded
          //oThis._applyDeliveryNumbersToSalesOrders();
          // oMainModel.setProperty("/Customers", aCustomers);
          oUIModel.setProperty("/isDataLoading", false);


          oThis._applyAllFilters();
          oThis._buildFilterLists();
          oThis._loadOrderStatuses();
        },
        error: function (oError) {
          oUIModel.setProperty("/isDataLoading", false);
          var sMsg = "Could not load sales orders.";
          try {
            sMsg = JSON.parse(oError.responseText).error.message.value;
          } catch (e) { /* keep fallback */ }
          MessageBox.error(sMsg);
        }
      });
    },
    // Builds the three filter lists from the loaded sales orders.
    _buildFilterLists: function () {
      var oThis = this;
      var oMain = this.getModel();
      var aOrders = oMain.getProperty("/SalesOrders") || [];
      var mSP = {}, mCust = {}, mStat = {};

      aOrders.forEach(function (o) {
        if (o.ShippingPoint) {
          mSP[o.ShippingPoint] = o.ShippingPointName
            ? o.ShippingPoint + " - " + o.ShippingPointName : o.ShippingPoint;
        }
        if (o.SoldToPartyId) {
          mCust[o.SoldToPartyId] = o.SoldToParty + " (" + o.SoldToPartyId + ")";
        }
        if (o.Status) { mStat[o.Status] = o.Status; }
      });

      var fList = function (m, sAllText, aOrder) {
        var a = [{ key: "ALL", name: sAllText }];
        (aOrder || Object.keys(m).sort()).forEach(function (k) {
          if (m[k]) { a.push({ key: k, name: m[k] }); }
        });
        return a;
      };

      oMain.setProperty("/ShippingPoints",
        fList(mSP, oThis.getText("filterAllShippingPoints") || "All Shipping Points"));
      oMain.setProperty("/Customers",
        fList(mCust, oThis.getText("filterAllCustomers") || "All Customers"));
      oMain.setProperty("/Statuses",
        fList(mStat, "All Statuses", ["Open", "Partial", "Complete"]));
    },

    _loadOrderStatuses: function () {
      var oThis = this;
      var oODataModel = this.getOwnerComponent().getModel("salesOrderModel");
      var oMainModel = this.getModel();
      // var mLocal = localStatus.getAll();

      oODataModel.read("/SalesOrderItemSet", {
        success: function (oData) {

          var f = function (v) {
            var x = parseFloat(oThis._trim(v));
            return isNaN(x) ? 0 : x;
          };

          var mRows = {}, mSum = {}, mDel = {};

          ((oData && oData.results) || []).forEach(function (it) {
            var sSO = oThis._trim(it.Salesorderno);
            var sItem = oThis._trim(it.Itemno);

            if (!sSO || !sItem) {
              return;
            }

            var k = sSO + "/" + sItem;

            (mRows[k] = mRows[k] || []).push(it);

            var sDel = oThis._trim(it.Deliveryno);

            if (sDel) {
              mDel[sSO] = mDel[sSO] || [];

              if (mDel[sSO].indexOf(sDel) === -1) {
                mDel[sSO].push(sDel);
              }
            }
          });

          Object.keys(mRows).forEach(function (k) {
            var aParts = k.split("/");
            var sSO = aParts[0];
            var sItem = aParts[1];

            var fOrd = f(mRows[k][0].Orderqty);

            var fDel = localStatus.delivered(
              mRows[k],
              fOrd,
              sSO,
              sItem
            );

            mSum[sSO] = mSum[sSO] || {
              ordered: 0,
              delivered: 0
            };

            mSum[sSO].ordered += fOrd;
            mSum[sSO].delivered += fDel;
          });

          // var mState = { "Open": "Error", "Partial": "Warning", "Fully Picked": "Success" };
          var mState = {
            "Open": "Error",
            "Partial": "Warning",
            "Complete": "Success"
          };

          var aOrders = oMainModel.getProperty("/SalesOrders") || [];
          aOrders.forEach(function (so) {
            var s = mSum[so.SalesOrder];
            if (s) {
              if (s.delivered <= 0) { so.Status = "Open"; }
              // else if (s.delivered >= s.ordered) { so.Status = "Fully Picked"; }
              else if (s.delivered >= s.ordered) {
                so.Status = "Complete";
              }
              else { so.Status = "Partial"; }
              so.StatusState = mState[so.Status];
            }
            if (!so.DeliveryNumber && mDel[so.SalesOrder]) {
              so.DeliveryNumber = mDel[so.SalesOrder].join(", ");
            }
          });

          oMainModel.setProperty("/SalesOrders", aOrders);
          oThis._applyAllFilters();
          oThis._buildFilterLists();
        },
        error: function () { /* keep the current status if items cannot be read */ }
      });
    },

    _setupDataModelListeners: function () {
      var oMainModel = this.getModel();
      if (oMainModel) {
        var that = this;
        oMainModel.attachRequestCompleted(function () {
          that.getModel("ui").setProperty("/isDataLoading", false);
          that._applyAllFilters();
        });
        var aAll = oMainModel.getProperty("/SalesOrders") || [];
        if (aAll.length > 0) {
          this._applyAllFilters();
        }
      }
    },

    _updateItemCounts: function () {
      var aAll = this.getModel().getProperty("/SalesOrders") || [];
      var oUIModel = this.getModel("ui");
      var iTotal = aAll.length;
      oUIModel.setProperty("/totalCount", iTotal);
    },

    onSelectionChange: function (oEvent) {
      var oTable = oEvent.getSource();
      var aSelectedItems = oTable.getSelectedItems();
      var aFiltered = this.getModel().getProperty("/FilteredSalesOrders") || [];

      // Synchronize Selected flag on the underlying objects
      aFiltered.forEach(function (oSO) {
        var bIsSelected = aSelectedItems.some(function (oItem) {
          var oCtx = oItem.getBindingContext();
          return oCtx && oCtx.getProperty("SalesOrder") === oSO.SalesOrder;
        });
        oSO.Selected = bIsSelected;
      });

      this.getModel("ui").setProperty("/selectedOrderCount", aSelectedItems.length);
    },

    onOrderRowPress: function (oEvent) {
      var oData = oEvent.getSource().getBindingContext().getObject();
      this._navigateToDetail(oData.SalesOrder, "display", this._firstDelivery(oData), "SalesOrder");
    },

    onOrderNumberPress: function (oEvent) {
      var oData = oEvent.getSource().getBindingContext().getObject();
      this._navigateToDetail(oData.SalesOrder, "display", this._firstDelivery(oData), "SalesOrder");
    },
    _firstDelivery: function (oData) {
      return String(oData.DeliveryNumber || "").split(",")[0].trim();
    },

    _navigateToDetail: function (sSalesOrder, sMode, sDeliveryNo, sOpenedFrom) {
      sMode = sMode || "create";
      var oUIModel = this.getModel("ui");
      if (oUIModel) {
        oUIModel.setProperty("/detailMode", sMode);
        oUIModel.setProperty("/showSaveAndCancel", sMode !== "display");
      }
      this.getRouter().navTo("detail", {
        salesOrderId: sSalesOrder,
        deliveryNumber: sDeliveryNo || "NA",
        openedFrom: sOpenedFrom || "SalesOrder",
        "?query": { mode: sMode }
      });
    },

    onCreateDeliveryPress: function () {
      var oTable = this.byId("salesOrdersTable");
      var aSelectedItems = oTable ? oTable.getSelectedItems() : [];

      if (aSelectedItems.length === 0) {
        this.showToast(this.getText("msgSelectOrder"));
        return;
      }

      var aSelectedOrders = aSelectedItems.map(function (oItem) {
        return oItem.getBindingContext().getObject();
      });

      // Check Document Lock scenario (Page 12 requirement)
      var oLockedOrder = aSelectedOrders.find(function (o) { return o.IsLocked; });
      if (oLockedOrder) {
        MessageBox.error(
          this.getText("msgOrderLocked", [oLockedOrder.SalesOrder, oLockedOrder.LockedBy]),
          { title: this.getText("msgLockedOrderTitle") }
        );
        return;
      }

      // If multiple orders selected: Validate Consolidation (Page 11 requirement)
      if (aSelectedOrders.length > 1) {
        var sFirstCust = aSelectedOrders[0].SoldToPartyId;
        var sFirstShipPoint = aSelectedOrders[0].ShippingPoint;
        var bAllMatch = aSelectedOrders.every(function (o) {
          return o.SoldToPartyId === sFirstCust && o.ShippingPoint === sFirstShipPoint;
        });

        if (!bAllMatch) {
          MessageBox.error(this.getText("msgConsolidationError"), {
            title: this.getText("msgConsolidationErrorTitle")
          });
          return;
        }

        var aOrderIds = aSelectedOrders.map(function (o) { return o.SalesOrder; });
        MessageToast.show(this.getText("msgConsolidationSuccess", [aSelectedOrders.length, aSelectedOrders[0].SoldToParty]));
        this._navigateToDetail(aOrderIds.join(","), "create");
      } else {
        this._navigateToDetail(aSelectedOrders[0].SalesOrder, "create");
      }
    },

    onTableSearch: function (oEvent) {
      var sQuery = oEvent.getParameter("query") !== undefined ? oEvent.getParameter("query") : oEvent.getSource().getValue();
      var oUIModel = this.getModel("ui");
      oUIModel.setProperty("/searchKeyword", sQuery);
      this._applyAllFilters();
    },

    onTableLiveSearch: function (oEvent) {
      var sQuery = oEvent.getParameter("newValue") !== undefined ? oEvent.getParameter("newValue") : oEvent.getSource().getValue();
      var oUIModel = this.getModel("ui");
      oUIModel.setProperty("/searchKeyword", sQuery);
      this._applyAllFilters();
    },

    onFilterGo: function () {
      var oUIModel = this.getModel("ui");
      var oDateControl = this.byId("filterDateInput");
      var oDateVal = null;
      if (oDateControl && oDateControl.getDateValue()) {
        oDateVal = oDateControl.getDateValue();
      } else {
        oDateVal = oUIModel.getProperty("/filterPlannedDate");
      }

      this._appliedFilters = {
        shippingPoint: oUIModel.getProperty("/filterShippingPoint") || "ALL",
        status: oUIModel.getProperty("/filterStatus") || "ALL",
        customer: oUIModel.getProperty("/filterCustomer") || "ALL",
        plannedDate: oDateVal
      };

      this._applyAllFilters();
    },

    _applyAllFilters: function () {
      var oMainModel = this.getModel();
      if (!oMainModel) return;

      var aAll = oMainModel.getProperty("/SalesOrders") || [];
      // Normalise legacy statuses to Open / Partial / Complete
      var mSpecial = { "45002122": "Partial", "9375052": "Complete", "5409182": "Complete" };
      var mState = { Open: "Error", Partial: "Warning", Complete: "Success" };
      aAll.forEach(function (so) {
        if (["Open", "Partial", "Complete"].indexOf(so.Status) === -1) {
          so.Status = mSpecial[so.SalesOrder] || "Open";
          so.StatusState = mState[so.Status];
        }
      });
      var oUIModel = this.getModel("ui");
      if (!oUIModel) return;

      var oApplied = this._appliedFilters || {
        shippingPoint: "ALL",
        status: "ALL",
        customer: "ALL",
        plannedDate: null
      };

      var sShippingPoint = oApplied.shippingPoint || "ALL";
      var sStatus = oApplied.status || "ALL";
      var sCustomer = oApplied.customer || "ALL";
      var oPlannedDate = oApplied.plannedDate;
      var sSearch = (oUIModel.getProperty("/searchKeyword") || "").trim().toLowerCase();
      var sViewMode = oUIModel.getProperty("/viewMode") || "ORDERS";

      var sPlannedIso = "";
      if (oPlannedDate) {
        if (oPlannedDate instanceof Date && !isNaN(oPlannedDate.getTime())) {
          var iYear = oPlannedDate.getFullYear();
          var sMonth = String(oPlannedDate.getMonth() + 1).padStart(2, "0");
          var sDay = String(oPlannedDate.getDate()).padStart(2, "0");
          sPlannedIso = iYear + "-" + sMonth + "-" + sDay;
        } else if (typeof oPlannedDate === "string" && oPlannedDate.trim()) {
          sPlannedIso = oPlannedDate.trim();
        }
      }

      var aFiltered = aAll.filter(function (so) {

        // View menu: Order List = Open / Partial
        // Delivery List = Complete
        if (sViewMode === "DELIVERIES") {

          // Delivery List should show only Complete orders
          if (so.Status !== "Complete") {
            return false;
          }

        } else {

          // Order List should hide Complete orders
          if (so.Status === "Complete") {
            return false;
          }
        }

        // 0. Search keyword across multiple fields
        if (sSearch) {

          var bMatch = (so.SalesOrder && so.SalesOrder.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.DeliveryNumber && so.DeliveryNumber.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.SoldToParty && so.SoldToParty.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.SoldToPartyId && so.SoldToPartyId.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.ShipToParty && so.ShipToParty.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.ShipToPartyId && so.ShipToPartyId.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.ShippingPoint && so.ShippingPoint.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.ShippingPointName && so.ShippingPointName.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.Status && so.Status.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.PlannedGIDate && so.PlannedGIDate.toLowerCase().indexOf(sSearch) !== -1) ||
            (so.PlannedGIDateRaw && so.PlannedGIDateRaw.toLowerCase().indexOf(sSearch) !== -1);
          if (!bMatch) return false;
        }

        // 1. Shipping Point
        if (sShippingPoint && sShippingPoint !== "ALL") {
          if (so.ShippingPoint !== sShippingPoint) return false;
        }

        // 2. Status
        if (sStatus && sStatus !== "ALL") {
          if (so.Status !== sStatus) return false;
        }

        // 3. Customer
        if (sCustomer && sCustomer !== "ALL") {
          if (so.SoldToPartyId !== sCustomer) return false;
        }

        // 4. Planned Date
        if (sPlannedIso) {
          if (so.PlannedGIDateRaw !== sPlannedIso) return false;
        }

        return true;
      });

      // Sort by PlannedGIDateRaw ascending
      // aFiltered.sort(function (a, b) {
      //   return (a.PlannedGIDateRaw || "").localeCompare(b.PlannedGIDateRaw || "");
      // });
      // Most recently created first, then by Planned GI Date ascending
      aFiltered.sort(function (a, b) {
        var iDiff = (b.LastCreatedAt || 0) - (a.LastCreatedAt || 0);
        if (iDiff !== 0) { return iDiff; }
        return (a.PlannedGIDateRaw || "").localeCompare(b.PlannedGIDateRaw || "");
      });

      oMainModel.setProperty("/FilteredSalesOrders", aFiltered);
      oUIModel.setProperty("/filteredCount", aFiltered.length);
      oUIModel.setProperty("/totalCount", aAll.length);
    },

    onClearFilters: function () {
      var oUIModel = this.getModel("ui");
      oUIModel.setProperty("/filterShippingPoint", "ALL");
      oUIModel.setProperty("/filterStatus", "ALL");
      oUIModel.setProperty("/filterCustomer", "ALL");
      oUIModel.setProperty("/filterPlannedDate", null);
      oUIModel.setProperty("/filterDateFrom", null);
      oUIModel.setProperty("/filterDateTo", null);
      oUIModel.setProperty("/searchKeyword", "");

      var oDateInput = this.byId("filterDateInput");
      if (oDateInput) {
        oDateInput.setDateValue(null);
        oDateInput.setValue("");
      }

      var oSearchField = this.byId("tableSearchField");
      if (oSearchField) {
        oSearchField.setValue("");
      }

      this._appliedFilters = {
        shippingPoint: "ALL",
        status: "ALL",
        customer: "ALL",
        plannedDate: null
      };

      this._applyAllFilters();
      this.showToast(this.getText("filterClear") + ": " + this.getText("msgAllFiltersReset"));
    },

    onShippingPointValueHelp: function () {
      var oView = this.getView();
      if (!this._pShippingPointDialog) {
        this._pShippingPointDialog = Fragment.load({
          id: oView.getId(),
          name: "pepkor.deliverynote.view.fragment.ShippingPointDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        });
      }
      this._pShippingPointDialog.then(function (oDialog) {
        oDialog.open();
      });
    },

    onShippingPointSearch: function (oEvent) {
      var sValue = oEvent.getParameter("value");
      var oFilter = new Filter("name", FilterOperator.Contains, sValue);
      var oBinding = oEvent.getSource().getBinding("items");
      oBinding.filter([oFilter]);
    },

    onShippingPointConfirm: function (oEvent) {
      var oSelectedItem = oEvent.getParameter("selectedItem");
      if (oSelectedItem) {
        var sKey = oSelectedItem.getTitle();
        this.getModel("ui").setProperty("/filterShippingPoint", sKey);
        this._applyAllFilters();
      }
    },

    onShippingPointCancel: function () { },

    onBreadcrumbClick: function () {
      this.showToast(this.getText("msgAlreadyInWorklist"));
    }
  });
});
