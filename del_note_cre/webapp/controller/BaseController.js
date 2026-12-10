sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/ui/core/UIComponent",
  "sap/ui/core/routing/History",
  "sap/m/MessageToast",
  "sap/m/MessageBox"
], function (Controller, UIComponent, History, MessageToast, MessageBox) {
  "use strict";

  return Controller.extend("pepkor.deliverynote.controller.BaseController", {
    getRouter: function () {
      return UIComponent.getRouterFor(this);
    },

    getModel: function (sName) {
      return this.getView().getModel(sName) || (this.getOwnerComponent() && this.getOwnerComponent().getModel(sName));
    },

    setModel: function (oModel, sName) {
      return this.getView().setModel(oModel, sName);
    },

    getResourceBundle: function () {
      return this.getOwnerComponent().getModel("i18n").getResourceBundle();
    },

    getText: function (sKey, aArgs) {
      var oBundle = this.getResourceBundle();
      return oBundle ? oBundle.getText(sKey, aArgs) : sKey;
    },

    onNavBack: function () {
      var oRouter = this.getRouter();
      if (oRouter) {
        oRouter.navTo("worklist", {}, true);
      }
    },

    showToast: function (sMessage) {
      MessageToast.show(sMessage, {
        duration: 3500,
        closeOnBrowserNavigation: false
      });
    },

    showErrorDialog: function (sTitle, sMessage) {
      MessageBox.error(sMessage, {
        title: sTitle || this.getText("errorTitle")
      });
    },

    showWarningDialog: function (sTitle, sMessage) {
      MessageBox.warning(sMessage, {
        title: sTitle
      });
    }
  });
});
