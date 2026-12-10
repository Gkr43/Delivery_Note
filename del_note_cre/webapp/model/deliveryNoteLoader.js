sap.ui.define([], function () {
  "use strict";

  function t(v) { return (v === null || v === undefined) ? "" : String(v).trim(); }
  function n(v) { var f = parseFloat(t(v)); return isNaN(f) ? 0 : f; }

  // "20260730" -> "30 Jul 2026"; "00000000" / empty -> ""
  function d(s) {
    s = t(s);
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) { s = m[1] + m[2] + m[3]; }
    if (!/^\d{8}$/.test(s) || s === "00000000") { return ""; }
    var mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return s.substr(6, 2) + " " + mo[parseInt(s.substr(4, 2), 10) - 1] + " " + s.substr(0, 4);
  }

  function read(oModel, sPath) {
    return new Promise(function (resolve, reject) {
      oModel.read(sPath, {
        success: function (o) { console.log(sPath + ":", o); resolve((o && o.results) || []); },
        error: function (e) {
          var s = "Could not load " + sPath + ".";
          try { s = JSON.parse(e.responseText).error.message.value; } catch (x) { /* keep fallback */ }
          reject(s);
        }
      });
    });
  }

  function mapHeader(h) {
    var bError = t(h.Messagetype) === "E";
    var sSO = t(h.Refsalesorder), sDel = t(h.Deliveryno);
    return {
      DeliveryNumber: sDel,
      SalesOrderRef: sSO,
      ShippingPoint: t(h.Shippingpoint),
      DeliveryType: t(h.Deliverytype),
      DocumentDate: d(h.Documentdate),
      PlannedGIDate: d(h.Plannedgidate),
      ActualGIDate: d(h.Actualgidate),
      CreationDate: d(h.Createdon),
      CreatedBy: t(h.Createdby),
      Status: bError ? "Error" : "Created",
      StatusState: bError ? "Error" : "Success",
      Message: t(h.Messagetext),
      ItemsLoaded: false,
      TotalItems: 0,
      Items: [],
      DocumentFlow: [
        { DocType: "Sales Order", DocNumber: sSO, Date: d(h.Documentdate), Status: "Completed", StatusState: "Success" },
        { DocType: "Outbound Delivery", DocNumber: sDel, Date: d(h.Createdon), Status: bError ? "Error" : "Created", StatusState: bError ? "Error" : "Information" }
      ]
    };
  }

  function readFiltered(oModel, sPath, aFilters) {
    return new Promise(function (resolve, reject) {
      oModel.read(sPath, {
        filters: aFilters,
        success: function (o) { resolve((o && o.results) || []); },
        error: function (e) {
          var s = "Could not load " + sPath + ".";
          try { s = JSON.parse(e.responseText).error.message.value; } catch (x) { /* keep fallback */ }
          reject(s);
        }
      });
    });
  }

  return {
    // Headers only: one request.
    loadHeaders: function (oModel) {
      return read(oModel, "/DeliveryNoteHeaderSet").then(function (a) { return a.map(mapHeader); });
    },
        // One delivery header: GET /DeliveryNoteHeaderSet?$filter=Deliveryno eq '<no>'
    loadHeader: function (oModel, sDeliveryNo) {
      var sNo = /^\d+$/.test(sDeliveryNo) ? ("0000000000" + sDeliveryNo).slice(-10) : sDeliveryNo;
      return readFiltered(oModel, "/DeliveryNoteHeaderSet", [
        new sap.ui.model.Filter("Deliveryno", "EQ", sNo)
      ]).then(function (a) { return a.length ? mapHeader(a[0]) : null; });
    },

    // Items of ONE delivery, on demand: one request.
    loadItems: function (oModel, sDeliveryNo) {
      return readFiltered(oModel, "/DeliveryNoteItemSet", [
        new sap.ui.model.Filter("Deliveryno", "EQ", sDeliveryNo)
      ]).then(function (a) {
        return a.map(function (i) {
          return {
            Item: t(i.Deliveryitem) || t(i.Refitem),
            RefItem: t(i.Refitem),
            Material: t(i.Material),
            Description: t(i.Materialdesc),
            DeliveryQty: n(i.Deliveryqty),
            UoM: t(i.Uom),
            Plant: t(i.Plant),
            StorageLocation: t(i.Storagelocation),
            Batch: t(i.Batch),
            PickingStatus: t(i.Pickingstatus),
            Message: t(i.Messagetext)
          };
        });
      });
    }
  };
});