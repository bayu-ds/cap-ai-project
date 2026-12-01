sap.ui.define(
  ["sap/ui/core/UIComponent", "com/project/chatagent/model/models"],
  (UIComponent, models) => {
    "use strict";

    return UIComponent.extend("com.project.chatagent.Component", {
      metadata: {
        manifest: "json",
        interfaces: ["sap.ui.core.IAsyncContentCreation"]
      },

      init() {
        // Load local third-party libraries before initializing views/routing
        this._loadScriptOnce(sap.ui.require.toUrl("com/project/chatagent/libs/marked.min.js"));
        this._loadScriptOnce(sap.ui.require.toUrl("com/project/chatagent/libs/highlight.min.js"));
        this._loadScriptOnce(sap.ui.require.toUrl("com/project/chatagent/libs/pdf-lib.min.js"));

        // call the base component's init function
        UIComponent.prototype.init.apply(this, arguments);

        // set the device model
        this.setModel(models.createDeviceModel(), "device");

        // enable routing
        this.getRouter().initialize();
      },

      _loadScriptOnce(sUrl) {
        if (!sUrl || document.querySelector(`script[src="${sUrl}"]`)) {
          return;
        }

        const oScript = document.createElement("script");
        oScript.src = sUrl;
        oScript.async = false;
        document.head.appendChild(oScript);
      }
    });
  }
);
