sap.ui.define([], function () {
  "use strict";

  return {
    statusState: function (sStatus) {
      switch (sStatus) {
        case "Late":
          return "Error";
        case "Today":
          return "Warning";
        case "Ready":
          return "Success";
        case "Locked":
          return "None";
        case "Fully Picked":
          return "Success";
        case "Partial":
          return "Warning";
        case "Not Picked":
          return "Error";
        case "Open":
          return "Error";
        case "Complete":
          return "Success";
        default:
          return "None";
      }
    },

    itemStatusText: function (iDeliveryQty, iOrderQty) {
      var d = parseFloat(iDeliveryQty) || 0;
      var o = parseFloat(iOrderQty) || 0;
      var oBundle = (this && typeof this.getResourceBundle === "function") ? this.getResourceBundle() : null;
      if (d === 0) {
        return oBundle ? oBundle.getText("statusNotPicked") : "Not Picked";
      } else if (d < o) {
        return oBundle ? oBundle.getText("statusPartial") : "Partial";
      } else if (d === o) {
        return oBundle ? oBundle.getText("statusFullyPicked") : "Fully Picked";
      } else {
        return oBundle ? oBundle.getText("statusOverDelivery") : "Over-Delivery";
      }
    },

    itemStatusState: function (iDeliveryQty, iOrderQty) {
      var d = parseFloat(iDeliveryQty) || 0;
      var o = parseFloat(iOrderQty) || 0;
      if (d === 0) {
        return "Error";
      } else if (d < o) {
        return "Warning";
      } else if (d === o) {
        return "Success";
      } else {
        return "Error";
      }
    },

    itemStatusIcon: function (iDeliveryQty, iOrderQty) {
      var d = parseFloat(iDeliveryQty) || 0;
      var o = parseFloat(iOrderQty) || 0;
      if (d === 0) {
        return "sap-icon://sys-cancel";
      } else if (d < o) {
        return "sap-icon://alert";
      } else if (d === o) {
        return "sap-icon://sys-enter-2";
      } else {
        return "sap-icon://error";
      }
    },

    totalGrossWeight: function (aItems) {
      if (!aItems || !Array.isArray(aItems)) {
        return "0.00 KG";
      }
      var total = 0;
      aItems.forEach(function (item) {
        var qty = parseFloat(item.DeliveryQty) || 0;
        total += qty * 18.5; // average weight calculation
      });
      return total.toFixed(2) + " KG";
    }
  };
});
