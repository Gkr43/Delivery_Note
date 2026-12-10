sap.ui.define([
  "sap/ui/core/UIComponent",
  "sap/ui/Device",
  "pepkor/deliverynote/model/models"
], function (UIComponent, Device, models) {
  "use strict";

  return UIComponent.extend("pepkor.deliverynote.Component", {
    metadata: {
      manifest: "json"
    },

    init: function () {
      // Call standard UIComponent init
      UIComponent.prototype.init.apply(this, arguments);

      // Set the device model
      this.setModel(models.createDeviceModel(), "device");

      // Set the UI state model
      var oUIModel = models.createUIStateModel();
      this.setModel(oUIModel, "ui");

      // Initialize the router
      this.getRouter().initialize();

      // Dynamic calculation of table scroll container height via JS / jQuery
      this._initScrollContainerHeightCalc();
    },

    /**
     * Calculates the height for the table ScrollContainer dynamically using jQuery / JavaScript
     * so that the outer page never overflows or displays a vertical page scrollbar.
     */
    _initScrollContainerHeightCalc: function () {
      var that = this;
      this._fnResizeHandler = function () {
        that.calculateScrollContainerHeight();
      };

      // Recalculate on window resize
      if (window.jQuery) {
        window.jQuery(window).on("resize", this._fnResizeHandler);
      } else {
        window.addEventListener("resize", this._fnResizeHandler);
      }

      // Initial calculations after render cycles
      setTimeout(function () {
        that.calculateScrollContainerHeight();
      }, 100);

      setTimeout(function () {
        that.calculateScrollContainerHeight();
      }, 400);
    },

    /**
     * Compute scroll container height using DOM/jQuery measurements
     */
    calculateScrollContainerHeight: function () {
      var oUIModel = this.getModel("ui");
      if (!oUIModel) {
        return;
      }

      var $ = window.jQuery;
      var iWindowHeight = $ ? $(window).height() : (window.innerHeight || document.documentElement.clientHeight);

      // Find FilterBar and Breadcrumbs or container elements
      var iFilterBarBottom = 0;
      var $filterBar = $ ? $(".sapUiCompFilterBar, .sapUiRespGrid, [id$='--filterBar']") : null;
      if ($filterBar && $filterBar.length > 0 && $filterBar.is(":visible")) {
        var oOffset = $filterBar.offset();
        var iFbHeight = $filterBar.outerHeight(true) || 0;
        iFilterBarBottom = (oOffset ? oOffset.top : 0) + iFbHeight;
      }

      var iCalculatedHeight = 400; // default fallback

      if (iFilterBarBottom > 0) {
        // Reserve a safe margin (30px) below the table to guarantee NO page scrollbar appears
        iCalculatedHeight = iWindowHeight - iFilterBarBottom - 20;
      } else {
        // Approximate overhead if filterBar is not yet measured (header, margins, FilterBar ~ 240px)
        iCalculatedHeight = iWindowHeight - 270;
      }

      // Floor to minimum 250px so table remains easily usable on compact screens
      if (iCalculatedHeight < 250) {
        iCalculatedHeight = 250;
      }

      var sHeightPx = Math.floor(iCalculatedHeight) + "px";
      oUIModel.setProperty("/tableScrollHeight", sHeightPx);

      // Apply directly to DOM element for immediate rendering without waiting for binding refresh
      var $scroll = $ ? $("[id$='--tableScrollContainer']") : null;
      if ($scroll && $scroll.length > 0) {
        $scroll.css({
          "height": sHeightPx,
          "max-height": sHeightPx
        });
      }
    },

    destroy: function () {
      if (this._fnResizeHandler) {
        if (window.jQuery) {
          window.jQuery(window).off("resize", this._fnResizeHandler);
        } else {
          window.removeEventListener("resize", this._fnResizeHandler);
        }
      }
      UIComponent.prototype.destroy.apply(this, arguments);
    }
  });
});
