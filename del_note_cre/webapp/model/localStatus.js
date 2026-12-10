sap.ui.define([], function () {
  "use strict";
  var KEY = "deliveryNote.delivered";
  function norm(s) { return String(s || "").trim().replace(/^0+/, "") || "0"; }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }

  return {
    // { "<SO>/<item>": deliveredQty }
    getAll: load,
    key: function (sSO, sItem) { return norm(sSO) + "/" + norm(sItem); },
    add: function (sSO, sItem, fQty) {
      var m = load(), k = norm(sSO) + "/" + norm(sItem);
      m[k] = (m[k] || 0) + fQty;
      try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { /* ignore */ }
    },
        // aRows = all backend rows of ONE item (the same item can appear once per delivery)
    delivered: function (aRows, fOrd, sSO, sItem) {
      var n = function (v) { var x = parseFloat(String(v || "").trim()); return isNaN(x) ? 0 : x; };
      var fBack = 0, bHasDel = false;
      aRows.forEach(function (r) {
        fBack += n(r.Deliveryqty);
        if (String(r.Deliveryno || "").trim()) { bHasDel = true; }
      });
      // A delivery number exists but the backend gives no quantity: treat as delivered in full.
      if (bHasDel && fBack <= 0) { fBack = fOrd; }
      var fLocal = load()[norm(sSO) + "/" + norm(sItem)] || 0;
      return Math.min(Math.max(fBack, fLocal), fOrd);
    },

    statusOf: function (fDelivered, fOrd) {
      if (fDelivered <= 0) { return "Open"; }
      if (fDelivered >= fOrd) { return "Complete"; }
      return "Partial";
    }
  };
});