sap.ui.define([
  "pepkor/deliverynote/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/core/Fragment",
  "sap/m/MessageBox",
  "sap/m/MessageToast",
  "sap/m/MessagePopover",
  "sap/m/MessageItem",
  "pepkor/deliverynote/model/formatter",
  "pepkor/deliverynote/model/deliveryNoteLoader",
  "pepkor/deliverynote/model/localStatus"
], function (BaseController, JSONModel, Filter, FilterOperator, Fragment, MessageBox, MessageToast, MessagePopover, MessageItem, formatter, deliveryNoteLoader, localStatus) {
  "use strict";

  return BaseController.extend("pepkor.deliverynote.controller.Detail", {
    formatter: formatter,

    onInit: function () {
      this.getRouter().getRoute("detail").attachPatternMatched(
        this._onRouteMatched,
        this
      );

      var oMessageModel = new JSONModel([]);
      this.setModel(oMessageModel, "messages");
    },

    _onRouteMatched: function (oEvent) {
      var oThis = this;
      var oArgs = oEvent.getParameter("arguments");
      var oQuery = oArgs["?query"] || {};
      var sSalesOrderId = oArgs.salesOrderId;
      var sDeliveryNumber = oArgs.deliveryNumber === "NA" ? "" : (oArgs.deliveryNumber || "");
      var sOpenedFrom = oArgs.openedFrom || "SalesOrder";

      this.getView().setModel(new JSONModel({
        SalesOrder: sSalesOrderId,
        DeliveryNumber: sDeliveryNumber,
        OpenedFrom: sOpenedFrom
      }), "headerModel");

      var sMode = oQuery.mode || "display";
      if (sMode === "change" && !sDeliveryNumber) { sMode = "display"; }


      var sTitle = sMode === "change" ? "Change Delivery Note"
        : (sMode === "display" ? this.getText("detailTitleDisplay") : this.getText("detailTitleCreate"));

      var oUIModel = this.getModel("ui");
      oUIModel.setProperty("/detailMode", sMode);
      oUIModel.setProperty("/showSaveAndCancel", sMode !== "display");
      oUIModel.setProperty("/detailPageTitle", sTitle);

      var oDetailPage = this.byId("detailPage");
      if (oDetailPage) { oDetailPage.setTitle(sTitle); }

      this._aDeletedItems = [];

      var aOrderIds = sSalesOrderId.split(",").map(function (s) { return s.trim(); })
        .filter(function (s, i, a) { return s && a.indexOf(s) === i; });

      this.getView().setBusy(true);

      Promise.all(aOrderIds.map(function (sId) {
        return oThis._readOrder(sId);
      })).then(function (aOrders) {
        if (sDeliveryNumber && (sMode === "change" || sOpenedFrom === "Delivery")) {
          return oThis._loadDeliveryIntoOrder(aOrders[0], sDeliveryNumber).then(function () { return aOrders; });
        }
        return aOrders;
      }).then(function (aOrders) {
        oThis.getView().setBusy(false);
        oThis._buildCurrentSO(aOrders, aOrderIds);
      }).catch(function (sMsg) {
        oThis.getView().setBusy(false);
        MessageBox.error(sMsg || oThis.getText("msgSalesOrderNotFound", [sSalesOrderId]), {
          onClose: oThis.onNavBack.bind(oThis)
        });
      });
    },
    onEditDelivery: function () {
      var oH = this.getModel("headerModel").getData();
      this.getRouter().navTo("detail", {
        salesOrderId: oH.SalesOrder,
        deliveryNumber: oH.DeliveryNumber || "NA",
        openedFrom: "Delivery",
        "?query": { mode: "change" }
      });
    },
    _trim: function (v) {
      return (v === null || v === undefined) ? "" : String(v).trim();
    },

    _num: function (v) {
      var f = parseFloat(this._trim(v));
      return isNaN(f) ? 0 : f;
    },

    // "20260730" -> "2026-07-30"; "00000000" or empty -> ""
    _toIso: function (s) {
      s = this._trim(s);
      if (!/^\d{8}$/.test(s) || s === "00000000") { return ""; }
      return s.substr(0, 4) + "-" + s.substr(4, 2) + "-" + s.substr(6, 2);
    },

    _toDisplayDate: function (sIso) {
      if (!sIso) { return ""; }
      var a = sIso.split("-");
      var aMon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return a[2] + " " + aMon[parseInt(a[1], 10) - 1] + " " + a[0];
    },

    // Header: GET /SalesOrderHeaderSet('<id>')
    // Header: read the list (the supported call) and pick the order.
    _readHeader: function (sId) {
      var oThis = this;
      var oODataModel = this.getOwnerComponent().getModel("salesOrderModel");

      return new Promise(function (resolve, reject) {
        oODataModel.read("/SalesOrderHeaderSet", {
          success: function (oData) {
            var o = ((oData && oData.results) || []).filter(function (r) {
              return String(r.Salesorderno || "").trim() === sId;
            })[0];

            if (!o) {
              reject(oThis.getText("msgSalesOrderNotFound", [sId]));
              return;
            }
            console.log("SalesOrderHeader " + sId + ":", o);
            resolve(o);
          },
          error: function (oError) {
            var sMsg = oThis.getText("msgSalesOrderNotFound", [sId]);
            try { sMsg = JSON.parse(oError.responseText).error.message.value; } catch (e) { /* keep fallback */ }
            reject(sMsg);
          }
        });
      });
    },

    // Items: GET /SalesOrderHeaderSet('<id>')/ToItems  (SalesOrderItem entity)
    _readItems: function (sId) {
      var oThis = this;
      var oODataModel = this.getOwnerComponent().getModel("salesOrderModel");

      return new Promise(function (resolve, reject) {
        oODataModel.read("/SalesOrderItemSet", {
          success: function (oAll) {
            // var oData = {
            //   results: ((oAll && oAll.results) || []).filter(function (r) {
            //     return String(r.Salesorderno || "").trim() === sId;
            //   })
            // };
            // console.log("SalesOrderItems " + sId + ":", oData);

            // resolve(((oData && oData.results) || []).map(function (it) {

            //   // var fOrder = oThis._num(it.Orderqty);
            //   // var fOpen = oThis._num(it.Openqty);
            //   var fOrder = oThis._num(it.Orderqty);
            //   // Openqty is not reliable (always 0), so calculate it.
            //   //var fOpen = Math.max(fOrder - oThis._num(it.Deliveryqty), 0);
            //   var fLocalDel = localStatus.getAll()[localStatus.key(sId, it.Itemno)] || 0;
            //   var fOpen = Math.max(fOrder - Math.max(oThis._num(it.Deliveryqty), fLocalDel), 0);

            //   return {
            //     Item: oThis._trim(it.Itemno),
            //     Material: oThis._trim(it.Material),
            //     Description: oThis._trim(it.Materialdesc),
            //     OrderQty: fOrder,
            //     OpenQty: fOpen,
            //     AlreadyDeliveredQty: oThis._num(it.Deliveryqty),
            //     // Default the quantity to deliver to what is still open.
            //     DeliveryQty: fOpen,
            //     UoM: oThis._trim(it.Uom),
            //     Plant: oThis._trim(it.Plant),
            //     StorageLocation: oThis._trim(it.Storagelocation),
            //     StorageLocationDesc: oThis._trim(it.Storagelocationdesc),
            //     Batch: oThis._trim(it.Batch),
            //     ItemCategory: oThis._trim(it.Itemcategory),
            //     NetWeight: oThis._num(it.Netweight),
            //     PickingStatus: oThis._trim(it.Pickingstatustext) || oThis._trim(it.Pickingstatus)
            //   };
            // }));
            var aRows = ((oAll && oAll.results) || []).filter(function (r) {
              return String(r.Salesorderno || "").trim() === sId && String(r.Itemno || "").trim();
            });
            console.log("SalesOrderItems " + sId + ":", aRows);

            // Group the rows per item (one row per delivery can exist).
            var mItems = {}, aKeys = [];
            aRows.forEach(function (r) {
              var k = oThis._trim(r.Itemno);
              if (!mItems[k]) { mItems[k] = []; aKeys.push(k); }
              mItems[k].push(r);
            });

            var mState = { "Open": "Error", "Partial": "Warning", "Fully Picked": "Success" };

            resolve(aKeys.map(function (k) {
              var it = mItems[k][0];
              var fOrder = oThis._num(it.Orderqty);
              var fDelivered = localStatus.delivered(mItems[k], fOrder, sId, k);
              var fOpen = Math.max(fOrder - fDelivered, 0);
              var sStatus = localStatus.statusOf(fDelivered, fOrder);

              return {
                Item: k,
                Material: oThis._trim(it.Material),
                Description: oThis._trim(it.Materialdesc),
                OrderQty: fOrder,
                OpenQty: fOpen,
                AlreadyDeliveredQty: fDelivered,
                DeliveryQty: fOpen,               // default: what is still to deliver
                ItemStatus: sStatus,
                ItemStatusState: mState[sStatus],
                UoM: oThis._trim(it.Uom),
                Plant: oThis._trim(it.Plant),
                StorageLocation: oThis._trim(it.Storagelocation),
                StorageLocationDesc: oThis._trim(it.Storagelocationdesc),
                Batch: oThis._trim(it.Batch),
                ItemCategory: oThis._trim(it.Itemcategory),
                NetWeight: oThis._num(it.Netweight)
              };
            }));
          },
          error: function (oError) {
            var sMsg = "Could not load the items of sales order " + sId + ".";
            try { sMsg = JSON.parse(oError.responseText).error.message.value; } catch (e) { /* keep fallback */ }
            reject(sMsg);
          }
        });
      });
    },

    // Combines header + items into one mapped order
    _readOrder: function (sId) {
      var oThis = this;

      if (!this.getOwnerComponent().getModel("salesOrderModel")) {
        return Promise.reject("The 'salesOrderModel' is not configured. Check manifest.json.");
      }

      return Promise.all([this._readHeader(sId), this._readItems(sId)]).then(function (a) {

        var o = a[0];
        var sPlanned = oThis._toIso(o.Plannedgidate);
        var sDocDate = oThis._toIso(o.Documentdate);

        var aAddr = [
          oThis._trim(o.Addrname),
          oThis._trim(o.Addrstreet),
          (oThis._trim(o.Addrpostalcode) + " " + oThis._trim(o.Addrcity)).trim(),
          oThis._trim(o.Addrcountry)
        ].filter(function (s) { return !!s; });

        return {
          SalesOrder: oThis._trim(o.Salesorderno),
          SoldToPartyId: oThis._trim(o.Soldtoparty),
          SoldToParty: oThis._trim(o.Soldtoname),
          ShipToPartyId: oThis._trim(o.Shiptoparty),
          ShipToParty: oThis._trim(o.Shiptoname),
          ShippingPoint: oThis._trim(o.Shippingpoint),
          ShippingPointName: oThis._trim(o.Shippingpointdesc),
          PlannedGIDateRaw: sPlanned,
          PlannedGIDate: oThis._toDisplayDate(sPlanned),
          DocumentDate: oThis._toDisplayDate(sDocDate),
          Incoterms: oThis._trim(o.Incoterms1),
          GrossWeight: (oThis._trim(o.Grossweight) + " " + oThis._trim(o.Weightunit)).trim(),
          CustomerPO: oThis._trim(o.Customerporef),
          ShipToAddress: aAddr.join("\n"),
          Status: oThis._trim(o.Statustext) || "Open",
          StatusState: "Error",
          Items: a[1]
        };
      });
    },
    // Change mode: GET /DeliveryNoteHeaderSet and /DeliveryNoteItemSet filtered on Deliveryno
    _loadDeliveryIntoOrder: function (oOrder, sDelNo) {
      var oThis = this;
      var oModel = this.getOwnerComponent().getModel("salesOrderModel");
      var sNo = this._pad(sDelNo, 10);

      var fRead = function (sPath) {
        return new Promise(function (resolve, reject) {
          oModel.read(sPath, {
            filters: [new Filter("Deliveryno", FilterOperator.EQ, sNo)],
            success: function (o) { resolve((o && o.results) || []); },
            error: function (e) {
              var s = "Could not load " + sPath + ".";
              try { s = JSON.parse(e.responseText).error.message.value; } catch (x) { /* keep fallback */ }
              reject(s);
            }
          });
        });
      };

      return Promise.all([fRead("/DeliveryNoteHeaderSet"), fRead("/DeliveryNoteItemSet")]).then(function (a) {
        var h = a[0][0];
        var aRows = a[1];
        if (!h && !aRows.length) { throw "Delivery " + sDelNo + " was not found."; }

        // Order quantity of each sales order item (needed for the over-delivery check)
        var mOrd = {};
        oOrder.Items.forEach(function (it) { mOrd[oThis._pad(it.Item, 6)] = it; });

        var mState = { "Open": "Error", "Partial": "Warning", "Complete": "Success" };

        oOrder.Items = aRows.map(function (r) {
          var fQty = oThis._num(r.Deliveryqty);
          var oSrc = mOrd[oThis._pad(r.Refitem, 6)];
          var fOrd = oSrc ? oSrc.OrderQty : fQty;
          var sStatus = localStatus.statusOf(fQty, fOrd);
          return {
            Item: oThis._trim(r.Refitem),
            DeliveryItem: oThis._trim(r.Deliveryitem),
            Material: oThis._trim(r.Material),
            Description: oThis._trim(r.Materialdesc),
            OrderQty: fOrd,
            DeliveryQty: fQty,
            OriginalQty: fQty,
            ItemStatus: sStatus,
            ItemStatusState: mState[sStatus],
            UoM: oThis._trim(r.Uom),
            Plant: oThis._trim(r.Plant),
            StorageLocation: oThis._trim(r.Storagelocation),
            Batch: oThis._trim(r.Batch),
            IsExisting: true
          };
        });

        oOrder.DeliveryNo = sNo;
        var sGi = oThis._trim(h && h.Actualgidate);
        oOrder.ActualGIDateIso = /^\d{4}-\d{2}-\d{2}$/.test(sGi) ? sGi : oThis._toIso(sGi);
      });
    },
    // Same logic as before (single / consolidated order), now on real data.
    _buildCurrentSO: function (aMatchedOrders, aOrderIds) {
      var oThis = this;
      var oActiveSO;

      if (aMatchedOrders.length === 1) {
        oActiveSO = JSON.parse(JSON.stringify(aMatchedOrders[0]));
      } else {
        oActiveSO = JSON.parse(JSON.stringify(aMatchedOrders[0]));
        oActiveSO.SalesOrder = aOrderIds.join(" + ");
        oActiveSO.Items = [];

        aMatchedOrders.forEach(function (order) {
          order.Items.forEach(function (item) {
            var oCloned = JSON.parse(JSON.stringify(item));
            oCloned.SalesOrderRef = order.SalesOrder;
            oCloned.Description = "[" + order.SalesOrder + "] " + oCloned.Description;
            oActiveSO.Items.push(oCloned);
          });
        });
      }

      oActiveSO.ShipToAddressSingleLine = (oActiveSO.ShipToAddress || "").replace(/\r?\n/g, ", ");

      if (!oActiveSO.CustomerPO) {
        oActiveSO.CustomerPO = "PO-2026-" + oActiveSO.SalesOrder.substring(4);
      }
      oActiveSO.CustomerPOValueState = "None";
      oActiveSO.CustomerPOValueStateText = "";
      oActiveSO.IncotermsValueState = "None";
      oActiveSO.IncotermsValueStateText = "";

      (oActiveSO.Items || []).forEach(function (item) {
        item.SalesOrderRef = item.SalesOrderRef || oActiveSO.SalesOrder;
        item.Selected = false;
        item.QtyValueState = "None";
        item.QtyValueStateText = "";
        item.SlocValueState = item.StorageLocation ? "None" : "Error";
        item.SlocValueStateText = item.StorageLocation ? "" : oThis.getText("msgSlocRequired");
        item.SerialValueState = "None";
        item.SerialValueStateText = "";
      });

      this.setModel(new JSONModel(oActiveSO), "currentSO");

      var oUIModel = this.getModel("ui");
      // oUIModel.setProperty("/actualGIDate", new Date().toISOString().split("T")[0]);
      oUIModel.setProperty("/actualGIDate", oActiveSO.ActualGIDateIso || new Date().toISOString().split("T")[0]);
      oUIModel.setProperty("/actualGIDateValueState", "None");
      oUIModel.setProperty("/actualGIDateValueStateText", "");

      this._runValidationPass();
    },

    // -------------------------------------------------------------
    // Client-Side Field Validation: Header Inputs
    // -------------------------------------------------------------
    onIncotermsLiveChange: function (oEvent) {
      var sVal = (oEvent.getParameter("value") || "").trim();
      var oCurrentSO = this.getModel("currentSO");

      if (!sVal) {
        oCurrentSO.setProperty("/IncotermsValueState", "Warning");
        oCurrentSO.setProperty("/IncotermsValueStateText", this.getText("msgIncotermsEmpty"));
      } else {
        oCurrentSO.setProperty("/IncotermsValueState", "None");
        oCurrentSO.setProperty("/IncotermsValueStateText", "");
      }
      this._runValidationPass();
    },

    onIncotermsChange: function (oEvent) {
      this.onIncotermsLiveChange(oEvent);
    },

    onActualGIDateChange: function (oEvent) {
      var sVal = oEvent.getParameter("value");
      var bValid = oEvent.getParameter("valid");
      var oUIModel = this.getModel("ui");

      if (!bValid || !sVal) {
        oUIModel.setProperty("/actualGIDateValueState", "Error");
        oUIModel.setProperty("/actualGIDateValueStateText", this.getText("msgActualGIDateInvalid"));
      } else {
        var dDate = new Date(sVal);
        var dNow = new Date();
        var dMaxFuture = new Date();
        dMaxFuture.setDate(dNow.getDate() + 14);

        if (dDate > dMaxFuture) {
          oUIModel.setProperty("/actualGIDateValueState", "Error");
          oUIModel.setProperty("/actualGIDateValueStateText", this.getText("msgActualGIDateFuture"));
        } else {
          oUIModel.setProperty("/actualGIDateValueState", "Success");
          oUIModel.setProperty("/actualGIDateValueStateText", this.getText("msgActualGIDateValid"));
        }
      }
      this._runValidationPass();
    },

    // -------------------------------------------------------------
    // Client-Side Field Validation: Line Items
    // -------------------------------------------------------------
    onDeliveryQtyChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var oContext = oInput.getBindingContext("currentSO");
      var fNewVal = parseFloat(oEvent.getParameter("value")) || 0;
      var fOrderQty = parseFloat(oContext.getProperty("OrderQty")) || 0;
      var sPath = oContext.getPath();
      var oModel = oContext.getModel();

      // Over-Delivery Tolerance validation (Page 11 requirement: 0% tolerance)
      if (fNewVal > fOrderQty) {
        oModel.setProperty(sPath + "/QtyValueState", "Error");
        oModel.setProperty(sPath + "/QtyValueStateText", this.getText("msgOverOrderQty", [fOrderQty]));
      } else if (fNewVal === 0) {
        oModel.setProperty(sPath + "/QtyValueState", "Warning");
        oModel.setProperty(sPath + "/QtyValueStateText", this.getText("msgZeroQtyWarning"));
      } else if (fNewVal < fOrderQty) {
        oModel.setProperty(sPath + "/QtyValueState", "Information");
        oModel.setProperty(sPath + "/QtyValueStateText", this.getText("msgPartialDelivery", [fNewVal, fOrderQty]));
      } else {
        oModel.setProperty(sPath + "/QtyValueState", "Success");
        oModel.setProperty(sPath + "/QtyValueStateText", this.getText("msgFullDelivery", [fNewVal, oContext.getProperty("UoM")]));
      }

      this._runValidationPass();
    },
    _slocKey: function (oItem) {
      var sSO = oItem.SalesOrderRef || this.getModel("currentSO").getProperty("/SalesOrder");
      return this._pad(sSO, 10) + "|" + this._pad(oItem.Material, 18) + "|" + oItem.Plant;
    },

    onStorageLocationLiveChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var oContext = oInput.getBindingContext("currentSO");
      var sVal = (oEvent.getParameter("value") || "").trim().toUpperCase();
      var sPlant = oContext.getProperty("Plant");
      var sPath = oContext.getPath();
      var oModel = oContext.getModel();

      if (!sVal) {
        oModel.setProperty(sPath + "/SlocValueState", "Error");
        oModel.setProperty(sPath + "/SlocValueStateText", this.getText("msgSlocRequired"));
      } else {
        // Validate against plant storage locations
        // var aAllSlocs = this.getModel().getProperty("/StorageLocations") || [];
        var aForPlant = aAllSlocs.filter(function (sloc) { return sloc.plant === sPlant; });
        // Only validate against the list when it has entries for this plant.
        // Validate against the F4 list once it has been loaded for this item; otherwise the backend validates.
        var aKnown = (this._mSloc || {})[this._slocKey(oContext.getObject())];
        var bValidForPlant = !aKnown || aKnown.indexOf(sVal) !== -1;

        if (!bValidForPlant) {
          oModel.setProperty(sPath + "/SlocValueState", "Error");
          oModel.setProperty(sPath + "/SlocValueStateText", this.getText("msgSlocNotAssigned", [sVal, sPlant]));
        } else {
          oModel.setProperty(sPath + "/SlocValueState", "Success");
          oModel.setProperty(sPath + "/SlocValueStateText", this.getText("msgSlocValid"));
        }
      }

      this._runValidationPass();
    },

    onStorageLocationChange: function (oEvent) {
      this.onStorageLocationLiveChange(oEvent);
    },

    onSerialNoLiveChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var oContext = oInput.getBindingContext("currentSO");
      var sVal = (oEvent.getParameter("value") || "").trim();
      var sPath = oContext.getPath();
      var oModel = oContext.getModel();

      if (sVal) {
        // Alphanumeric with hyphens/slashes, max 18 chars
        var bValid = /^[a-zA-Z0-9\-_/]{1,18}$/.test(sVal);
        if (!bValid) {
          oModel.setProperty(sPath + "/SerialValueState", "Error");
          oModel.setProperty(sPath + "/SerialValueStateText", this.getText("msgSerialInvalid"));
        } else {
          oModel.setProperty(sPath + "/SerialValueState", "Success");
          oModel.setProperty(sPath + "/SerialValueStateText", this.getText("msgSerialValid"));
        }
      } else {
        oModel.setProperty(sPath + "/SerialValueState", "None");
        oModel.setProperty(sPath + "/SerialValueStateText", "");
      }

      this._runValidationPass();
    },

    // -------------------------------------------------------------
    // Comprehensive Validation Pass & MessageManager Aggregation
    // -------------------------------------------------------------
    _runValidationPass: function () {
      var oCurrentSOModel = this.getModel("currentSO");
      if (!oCurrentSOModel) return;

      var oSO = oCurrentSOModel.getData();
      var aItems = oSO.Items || [];
      var aMessages = [];
      var iErrors = 0;
      var iWarnings = 0;

      // Check Actual GI Date
      var oUI = this.getModel("ui");
      var sGiDate = oUI.getProperty("/actualGIDate");
      var sGiState = oUI.getProperty("/actualGIDateValueState");
      if (!sGiDate || sGiState === "Error") {
        iErrors++;
        aMessages.push({
          type: "Error",
          title: this.getText("valErrInvalidActualGI"),
          description: oUI.getProperty("/actualGIDateValueStateText") || this.getText("valErrActualGIMandatory"),
          subtitle: this.getText("valSecShippingData")
        });
      }

      // Check Line Items
      var iTotalDeliverableQty = 0;
      var that = this;
      aItems.forEach(function (item) {
        var fDeliv = parseFloat(item.DeliveryQty) || 0;
        var fOrder = parseFloat(item.OrderQty) || 0;
        iTotalDeliverableQty += fDeliv;

        // Check Over-delivery
        if (fDeliv > fOrder) {
          iErrors++;
          aMessages.push({
            type: "Error",
            title: that.getText("valErrItemOverDeliveryTitle", [item.Item]),
            description: that.getText("valErrItemOverDeliveryDesc", [fDeliv, fOrder]),
            subtitle: item.Description
          });
        } else if (fDeliv === 0) {
          iWarnings++;
          aMessages.push({
            type: "Warning",
            title: that.getText("valWarnItemZeroQtyTitle", [item.Item]),
            description: that.getText("valWarnItemZeroQtyDesc"),
            subtitle: item.Description
          });
        }

        // Check Storage Location
        if (!item.StorageLocation || item.StorageLocation.trim() === "") {
          iErrors++;
          aMessages.push({
            type: "Error",
            title: that.getText("valErrItemMissingSlocTitle", [item.Item]),
            description: that.getText("valErrItemMissingSlocDesc", [item.Plant]),
            subtitle: item.Description
          });
        } else if (item.SlocValueState === "Error") {
          iErrors++;
          aMessages.push({
            type: "Error",
            title: that.getText("valErrItemInvalidSlocTitle", [item.Item]),
            description: item.SlocValueStateText || that.getText("valErrItemInvalidSlocDesc", [item.Plant]),
            subtitle: item.Description
          });
        }

        // Check Serial Number format if provided
        if (item.SerialValueState === "Error") {
          iErrors++;
          aMessages.push({
            type: "Error",
            title: that.getText("valErrItemInvalidSerialTitle", [item.Item]),
            description: item.SerialValueStateText,
            subtitle: item.Description
          });
        }
      });

      // Check deliverable quantity across entire order
      if (iTotalDeliverableQty === 0) {
        iErrors++;
        aMessages.push({
          type: "Error",
          title: this.getText("valErrZeroOverallQtyTitle"),
          description: this.getText("valErrZeroOverallQtyDesc"),
          subtitle: this.getText("valSecLineItemsTable")
        });
      }

      this.getModel("messages").setData(aMessages);

      oUI.setProperty("/hasValidationErrors", iErrors > 0);
      oUI.setProperty("/hasAttentionItems", iErrors > 0 || iWarnings > 0);
      oUI.setProperty("/validationErrorsCount", iErrors);
      oUI.setProperty("/validationWarningsCount", iWarnings);

      var sSummary = "";
      if (iErrors > 0) {
        sSummary = iErrors + " Error" + (iErrors > 1 ? "s" : "") + (iWarnings > 0 ? ", " + iWarnings + " Warning" + (iWarnings > 1 ? "s" : "") : "");
      } else if (iWarnings > 0) {
        sSummary = iWarnings + " Warning" + (iWarnings > 1 ? "s" : "");
      } else {
        sSummary = "All Inputs Valid";
      }
      oUI.setProperty("/validationSummaryText", sSummary);

      return {
        hasErrors: iErrors > 0,
        errorsCount: iErrors,
        warningsCount: iWarnings,
        messages: aMessages
      };
    },

    onMessagePopoverPress: function (oEvent) {
      var oSource = oEvent.getSource();
      if (!this._oMessagePopover) {
        var oMessageTemplate = new MessageItem({
          type: "{messages>type}",
          title: "{messages>title}",
          description: "{messages>description}",
          subtitle: "{messages>subtitle}"
        });

        this._oMessagePopover = new MessagePopover({
          items: {
            path: "messages>/",
            template: oMessageTemplate
          }
        });
        this.getView().addDependent(this._oMessagePopover);
      }

      this._oMessagePopover.toggle(oSource);
    },

    // -------------------------------------------------------------
    // Save Action with Client-Side Validation Gate
    // -------------------------------------------------------------
    // _pad: function (s, n) {
    //   s = this._trim(s);
    //   return /^\d+$/.test(s) ? ("0000000000" + s).slice(-n) : s;
    // },
    _pad: function (s, n) {
      s = this._trim(s);
      return /^\d+$/.test(s) ? ("000000000000000000" + s).slice(-n) : s;
    },

    // POST /DeliveryNoteHeaderSet with ToDelItems (deep insert)
    _createDelivery: function (sSoId, oSO, aItems, sGiDate) {
      var oThis = this;
      var oModel = this.getOwnerComponent().getModel("salesOrderModel");
      var sSO = this._pad(sSoId, 10);
      var sSP = oSO.ShippingPoint;
      var sToday = new Date().toISOString().split("T")[0];

      var oPayload = {
        Shippingpoint: sSP,
        Refsalesorder: sSO,
        Deliveryno: "",
        Deliverytype: "",
        Documentdate: sToday,
        Plannedgidate: oSO.PlannedGIDateRaw || sGiDate,
        Actualgidate: sGiDate,
        Deliverystatus: "",
        Messagetype: "",
        Messagetext: "",
        Createdby: "",
        Createdon: sToday,
        ToDelItems: aItems.map(function (it) {
          return {
            Refsalesorder: sSO,
            Shippingpoint: sSP,
            Refitem: oThis._pad(it.Item, 6),
            Deliveryno: "",
            Deliveryitem: "",
            Material: it.Material,
            Materialdesc: "",
            Deliveryqty: (parseFloat(it.DeliveryQty) || 0).toFixed(3),
            Uom: it.UoM,
            Plant: it.Plant,
            Storagelocation: it.StorageLocation,
            Batch: it.Batch || "",
            Itemcategory: "",
            Pickingstatus: ""
          };
        })
      };

      return new Promise(function (resolve, reject) {
        oModel.create("/DeliveryNoteHeaderSet", oPayload, {

          success: function (oData) {
            console.log("Delivery created:", oData);
            if (oThis._trim(oData && oData.Messagetype) === "E") {
              reject("Sales order " + sSoId + ": " + oThis._trim(oData.Messagetext));
              return;
            }
            var sNo = oThis._trim(oData && oData.Deliveryno);


            deliveryNoteLoader.loadHeader(oModel, sNo).then(function (h) {
              if (h && h.Status === "Error") {
                reject("Delivery " + sNo + ": " + h.Message);
              } else {
                aItems.forEach(function (it) {
                  localStatus.add(sSoId, it.Item, parseFloat(it.DeliveryQty) || 0);
                });
                resolve({ SalesOrder: sSoId, DeliveryNo: sNo });
              }
            }).catch(function () {
              aItems.forEach(function (it) {
                localStatus.add(sSoId, it.Item, parseFloat(it.DeliveryQty) || 0);
              });
              resolve({ SalesOrder: sSoId, DeliveryNo: sNo });   // created; confirmation read failed
            });
          },
          error: function (oError) {
            var sMsg = "Could not create the delivery for sales order " + sSoId + ".";
            try {
              var oErr = JSON.parse(oError.responseText).error;
              var aDet = (oErr.innererror && oErr.innererror.errordetails || [])
                .filter(function (d) { return d.message && (d.severity === "error" || d.severity === "warning"); })
                .map(function (d) { return d.message; });
              sMsg = aDet.length ? aDet.join("\n") : oErr.message.value;
            } catch (e) { /* keep fallback */ }
            reject(sMsg);
          }
        });
      });
    },
    onSaveDelivery: function () {
      var oValidationResult = this._runValidationPass();

      if (oValidationResult.hasErrors) {
        var aErrorList = oValidationResult.messages.filter(function (m) { return m.type === "Error"; }).map(function (m) {
          return "• " + m.title + ": " + m.description;
        }).join("\n");

        MessageBox.error(
          this.getText("msgValidationGateError", [aErrorList]),
          {
            title: this.getText("msgValidationGateTitle"),
            actions: [MessageBox.Action.CLOSE],
            onClose: function () {
              var btnPop = this.byId("btnMessagePopover");
              if (btnPop) {
                this.onMessagePopoverPress({ getSource: function () { return btnPop; } });
              }
            }.bind(this)
          }
        );
        return;
      }

      var oSO = this.getModel("currentSO").getData();
      var aItems = oSO.Items || [];
      var aDeliverableItems = aItems.filter(function (it) {
        return (parseFloat(it.DeliveryQty) || 0) > 0;
      });

      // Validation check: Stock availability in MMBE
      var oNoStockItem = aDeliverableItems.find(function (it) {
        return typeof it.Stock === "number" && isFinite(it.Stock) &&
          (parseFloat(it.DeliveryQty) || 0) > it.Stock;
      });
      if (oNoStockItem) {
        MessageBox.error(
          this.getText("msgNoStockError", [oNoStockItem.Item, oNoStockItem.DeliveryQty, oNoStockItem.Stock]),
          { title: this.getText("msgNoStockTitle") }
        );
        return;
      }
      if (this.getModel("ui").getProperty("/detailMode") === "change") {
        this._saveChange();
        return;
      }

      var that = this;
      var aOrderIds = (oSO.SalesOrder || "").split("+").map(function (s) { return s.trim(); });
      var sGiDate = this.getModel("ui").getProperty("/actualGIDate");
      var aDone = [];

      this.getView().setBusy(true);

      // One delivery per sales order, one after another; stop at the first error.
      aOrderIds.reduce(function (oPrev, sSoId) {
        return oPrev.then(function () {
          var aSoItems = aDeliverableItems.filter(function (it) {
            return String(it.SalesOrderRef || sSoId).trim() === sSoId;
          });
          if (!aSoItems.length) { return null; }
          return that._createDelivery(sSoId, oSO, aSoItems, sGiDate).then(function (r) {
            aDone.push(r);
          });
        });
      }, Promise.resolve()).then(function () {
        that.getView().setBusy(false);
        var oMain = that.getModel();
        var iStamp = Date.now();
        (oMain.getProperty("/SalesOrders") || []).forEach(function (so) {
          if (aDone.some(function (r) { return r.SalesOrder === so.SalesOrder; })) { so.LastCreatedAt = iStamp; }
        });
        MessageBox.success(
          aDone.map(function (r) {
            return "Outbound Delivery " + r.DeliveryNo + " created against Sales Order " + r.SalesOrder;
          }).join("\n"),
          {
            title: that.getText("successTitle"),
            onClose: function () { that.getRouter().navTo("worklist", {}, true); }
          }
        );
      }).catch(function (sMsg) {
        that.getView().setBusy(false);
        var sDone = aDone.length
          ? "\n\nAlready created: " + aDone.map(function (r) { return r.DeliveryNo; }).join(", ")
          : "";
        MessageBox.error(sMsg + sDone, { title: "Delivery creation failed" });
      });
    },
    // Change mode: items are removed from the screen only; they are sent with Del_Ind = "X" on Save.
    onDeleteSelectedItems: function () {
      var that = this;
      var oModel = this.getModel("currentSO");
      var aItems = oModel.getProperty("/Items") || [];
      var aSel = aItems.filter(function (it) { return it.Selected; });

      if (!aSel.length) {
        MessageToast.show("Select at least one item to delete.");
        return;
      }
      if (aSel.length >= aItems.length) {
        MessageBox.error("A delivery must keep at least one item.");
        return;
      }

      MessageBox.confirm("Delete " + aSel.length + " item(s)? They are removed from the delivery when you click Save.", {
        onClose: function (sAction) {
          if (sAction !== MessageBox.Action.OK) { return; }
          aSel.forEach(function (it) {
            if (it.IsExisting) { that._aDeletedItems.push(it); }
          });
          oModel.setProperty("/Items", aItems.filter(function (it) { return !it.Selected; }));
          var oTable = that.byId("detailItemsTable");
          if (oTable) { oTable.removeSelections(true); }
          that._runValidationPass();
        }
      });
    },

    // POST /DeliveryNoteHeaderSet with Deliveryno filled (change); deleted items get Del_Ind = "X"
    _changeDelivery: function (oSO, sDelNo, aKeep, aDeleted, sGiDate) {
      var oThis = this;
      var oModel = this.getOwnerComponent().getModel("salesOrderModel");
      var sSO = this._pad(oSO.SalesOrder, 10);
      var sSP = oSO.ShippingPoint;
      var sNo = this._pad(sDelNo, 10);
      var sToday = new Date().toISOString().split("T")[0];

      var fItem = function (it, sDel) {
        return {
          Refsalesorder: sSO,
          Shippingpoint: sSP,
          Refitem: oThis._pad(it.Item, 6),
          Deliveryno: sNo,
          Deliveryitem: oThis._pad(it.DeliveryItem || it.Item, 6),
          Material: oThis._pad(it.Material, 18),
          Materialdesc: it.Description || "",
          Deliveryqty: (parseFloat(it.DeliveryQty) || 0).toFixed(3),
          Uom: it.UoM,
          Plant: it.Plant,
          Storagelocation: it.StorageLocation,
          Batch: it.Batch || "",
          Itemcategory: "",
          Pickingstatus: "",
          Del_Ind: sDel
        };
      };

      var oPayload = {
        Shippingpoint: sSP,
        Refsalesorder: sSO,
        Deliveryno: sNo,
        Deliverytype: "",
        Documentdate: sToday,
        Plannedgidate: oSO.PlannedGIDateRaw || sGiDate,
        Actualgidate: sGiDate,
        Deliverystatus: "",
        Messagetype: "",
        Messagetext: "",
        Createdby: "",
        Createdon: sToday,
        ToDelItems: aKeep.map(function (it) { return fItem(it, ""); })
          .concat(aDeleted.map(function (it) { return fItem(it, "X"); }))
      };

      return new Promise(function (resolve, reject) {
        oModel.create("/DeliveryNoteHeaderSet", oPayload, {
          success: function (oData) {
            console.log("Delivery changed:", oData);
            if (oThis._trim(oData && oData.Messagetype) === "E") {
              reject("Delivery " + sDelNo + ": " + oThis._trim(oData.Messagetext));
              return;
            }
            resolve();
          },
          error: function (oError) {
            var sMsg = "Could not change delivery " + sDelNo + ".";
            try {
              var oErr = JSON.parse(oError.responseText).error;
              var aDet = (oErr.innererror && oErr.innererror.errordetails || [])
                .filter(function (d) { return d.message && (d.severity === "error" || d.severity === "warning"); })
                .map(function (d) { return d.message; });
              sMsg = aDet.length ? aDet.join("\n") : oErr.message.value;
            } catch (e) { /* keep fallback */ }
            reject(sMsg);
          }
        });
      });
    },

    _saveChange: function () {
      var that = this;
      var oSO = this.getModel("currentSO").getData();
      var sDelNo = this.getModel("headerModel").getProperty("/DeliveryNumber");
      var sGiDate = this.getModel("ui").getProperty("/actualGIDate");

      this.getView().setBusy(true);

      this._changeDelivery(oSO, sDelNo, oSO.Items || [], this._aDeletedItems || [], sGiDate)
        .then(function () {
          that.getView().setBusy(false);
          MessageBox.success("Delivery " + sDelNo + " was updated.", {
            title: that.getText("successTitle"),
            onClose: function () { that.getRouter().navTo("worklist", {}, true); }
          });
        }).catch(function (sMsg) {
          that.getView().setBusy(false);
          MessageBox.error(sMsg, { title: "Delivery change failed" });
        });
    },

    // GET /StoreStorageLocSet?$filter=Saleorder eq '..' and Material eq '..' and Site eq '..'
    onStorageLocationValueHelp: function (oEvent) {
      var that = this;
      var oCtx = oEvent.getSource().getBindingContext("currentSO");
      var oItem = oCtx.getObject();
      var oModel = this.getOwnerComponent().getModel("salesOrderModel");
      var sCacheKey = this._slocKey(oItem);
      var aParts = sCacheKey.split("|");

      this._oActiveItemContext = oCtx;
      this.getView().setBusy(true);

      oModel.read("/StoreStorageLocSet", {
        filters: [
          new Filter("Saleorder", FilterOperator.EQ, aParts[0]),
          new Filter("Material", FilterOperator.EQ, aParts[1]),
          new Filter("Site", FilterOperator.EQ, aParts[2])
        ],
        success: function (oData) {
          that.getView().setBusy(false);
          var aSeen = [];
          var aList = ((oData && oData.results) || []).filter(function (r) {
            var k = that._trim(r.StrogLoc);
            if (!k || aSeen.indexOf(k) !== -1) { return false; }
            aSeen.push(k);
            return true;
          }).map(function (r) {
            return { key: that._trim(r.StrogLoc), name: "Site " + that._trim(r.Site), plant: that._trim(r.Site) };
          });

          that._mSloc = that._mSloc || {};
          that._mSloc[sCacheKey] = aSeen;

          if (!aList.length) {
            MessageToast.show("No storage locations found for this article.");
            return;
          }
          that.getModel("ui").setProperty("/availableStorageLocations", aList);
          that._openSlocDialog();
        },
        error: function (oError) {
          that.getView().setBusy(false);
          var sMsg = "Could not load storage locations.";
          try { sMsg = JSON.parse(oError.responseText).error.message.value; } catch (e) { /* keep fallback */ }
          MessageBox.error(sMsg);
        }
      });
    },

    _openSlocDialog: function () {
      var oView = this.getView();
      if (!this._pStorageLocationDialog) {
        this._pStorageLocationDialog = Fragment.load({
          id: oView.getId(),
          name: "pepkor.deliverynote.view.fragment.StorageLocationDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        });
      }
      this._pStorageLocationDialog.then(function (oDialog) {
        var oBinding = oDialog.getBinding("items");
        if (oBinding) { oBinding.filter([]); }
        oDialog.open();
      });
    },

    onStorageLocationSearch: function (oEvent) {
      var sValue = oEvent.getParameter("value");
      var aFilters = [];
      if (sValue) {
        aFilters.push(new Filter({
          filters: [
            new Filter("key", FilterOperator.Contains, sValue),
            new Filter("name", FilterOperator.Contains, sValue)
          ],
          and: false
        }));
      }
      var oBinding = oEvent.getSource().getBinding("items");
      oBinding.filter(aFilters);
    },

    onStorageLocationConfirm: function (oEvent) {
      var oSelectedItem = oEvent.getParameter("selectedItem");
      if (oSelectedItem && this._oActiveItemContext) {
        var sKey = oSelectedItem.getTitle();
        var sPath = this._oActiveItemContext.getPath();
        var oModel = this._oActiveItemContext.getModel();
        oModel.setProperty(sPath + "/StorageLocation", sKey);
        oModel.setProperty(sPath + "/SlocValueState", "Success");
        oModel.setProperty(sPath + "/SlocValueStateText", this.getText("msgSlocSelected"));
        this._runValidationPass();
      }
    },

    onStorageLocationCancel: function () { },

    onNavBack: function () {
      this.getRouter().navTo("worklist", {}, true);
    },

    onCancelDetail: function () {
      var that = this;
      MessageBox.confirm(this.getText("msgDiscardDraftConfirm"), {
        title: this.getText("msgDiscardDraftTitle"),
        onClose: function (sAction) {
          if (sAction !== MessageBox.Action.OK) { return; }
          if (that.getModel("ui").getProperty("/detailMode") === "change") {
            var oH = that.getModel("headerModel").getData();
            that.getRouter().navTo("detail", {
              salesOrderId: oH.SalesOrder,
              deliveryNumber: oH.DeliveryNumber || "NA",
              openedFrom: "Delivery",
              "?query": { mode: "display" }
            });
          } else {
            that.onNavBack();
          }
        }
      });
    },
  });
});
