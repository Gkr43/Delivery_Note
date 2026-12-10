sap.ui.define([
  "sap/ui/model/json/JSONModel",
  "sap/ui/Device"
], function (JSONModel, Device) {
  "use strict";

  return {
    createDeviceModel: function () {
      var oModel = new JSONModel(Device);
      oModel.setDefaultBindingMode("OneWay");
      return oModel;
    },

    createUIStateModel: function () {
      var oModel = new JSONModel({
        searchKeyword: "",
        filterShippingPoint: "ALL",
        filterStatus: "ALL",
        filterCustomer: "ALL",
        filterPlannedDate: null,
        filterDateFrom: null,
        filterDateTo: null,
        filterSalesOrder: "",
        filteredCount: 6,
        totalCount: 6,
        selectedOrderCount: 0,
        detailMode: "create",
        detailPageTitle: "Create Delivery Note",
        showSaveAndCancel: true,
        hasValidationErrors: false,
        validationMessage: "",
        validationErrorsCount: 0,
        validationWarningsCount: 0,
        validationSummaryText: "All inputs valid",
        hasAttentionItems: false,
        isBusy: false,
        isDataLoading: false,
        activeTab: "all",
        currentDeliveryNumber: "80001234",
        currentSalesOrder: "45002122",
        actualGIDate: new Date().toISOString().split("T")[0],
        tableScrollHeight: "420px"
      });
      return oModel;
    }
  };
});
