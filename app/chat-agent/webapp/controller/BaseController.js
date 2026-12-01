sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/UIComponent",
    "sap/m/MessageToast",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/ui/core/routing/History",
    "sap/ui/core/Fragment",
    "../libs/formatter"
  ],
  (Controller, UIComponent, MessageToast, ODataModel, History, Fragment, formatter) => {
    "use strict";

    const FRAGMENT_REPO = "com.project.chatagent.view.fragment.";

    return Controller.extend("com.project.chatagent.controller.BaseController", {
      formatter: formatter,

      /**
       * Returns the router instance associated with the current controller.
       *
       * @returns {sap.ui.core.routing.Router} The application router.
       */
      getRouter() {
        return UIComponent.getRouterFor(this);
      },

      /**
       * Retrieves a model from the current view.
       *
       * @param {string} modelName - The name of the model to read.
       * @returns {sap.ui.model.Model|null} The requested model or null if it is not available.
       */
      getViewModel(modelName) {
        return this.getView()?.getModel(modelName) ?? null;
      },

      /**
       * Sets a model on the current view.
       *
       * @param {object} json - The model data to assign.
       * @param {string} modelName - The model name to use.
       * @returns {void}
       */
      setViewModel(json, modelName) {
        this.getView()?.setModel(json, modelName);
      },

      /**
       * Retrieves a model from the owning component.
       *
       * @param {string} modelName - The name of the component model.
       * @returns {sap.ui.model.Model|null} The component model or null if it is not found.
       */
      getComponentModel(modelName) {
        return modelName
          ? this.getOwnerComponent()?.getModel(modelName)
          : this.getOwnerComponent()?.getModel();
      },

      /**
       * Displays a toast message.
       *
       * @param {string} message - The message text to show.
       * @returns {Promise<void>|void} The result of the message toast call.
       */
      showMessageToast(message) {
        return MessageToast.show(message);
      },

      /**
       * Retrieves an i18n resource text for the given key.
       *
       * @param {string} textId - The resource bundle key.
       * @param {Array<string|number>} [variants=[]] - Optional replacement arguments for the text.
       * @returns {string|undefined} The localized text or undefined if no bundle is available.
       */
      getI18Text(textId, variants = []) {
        return this.getOwnerComponent()
          ?.getModel("i18n")
          ?.getResourceBundle()
          ?.getText(textId, variants);
      },

      /**
       * Navigates to a named route with optional route arguments.
       *
       * @param {string} routeName - The route name to navigate to.
       * @param {object} [args={}] - Route parameters and options.
       * @returns {void}
       */
      navTo(routeName, args = {}) {
        this.getRouter().navTo(routeName, args);
      },

      /**
       * Invokes an OData v4 operation bound to a component model.
       *
       * @param {string} [sModel=""] - The model name to use.
       * @param {string} sPath - The operation binding path.
       * @param {object} [arg={}] - Operation parameters to set before invocation.
       * @returns {Promise<any|undefined>} The operation result object or undefined if nothing is returned.
       * @throws {Error} When the model is missing, is not an OData v4 model, or the path is empty.
       */
      async executeOdataOperation(sModel = "", sPath, arg = {}) {
        const oModel = this.getComponentModel(sModel);

        if (!oModel) {
          throw new Error(this.getI18Text("error.common.ModelNotFound"));
        }

        if (!(oModel instanceof ODataModel)) {
          throw new Error(this.getI18Text("error.common.ModelNotODataV4"));
        }

        if (!sPath) {
          throw new Error(this.getI18Text("error.common.OperationPathEmpty"));
        }

        const operationContext = oModel.bindContext(sPath);
        if (arg && Object.keys(arg).length > 0) {
          Object.entries(arg).forEach(([key, val]) => operationContext.setParameter(key, val));
        }

        await operationContext.invoke();
        return operationContext.getBoundContext()?.getObject() ?? undefined;
      },

      /**
       * Loads a fragment from the chat agent fragment namespace and adds it as a view dependent.
       *
       * @param {string} frgName - The fragment name relative to the fragment namespace.
       * @returns {Promise<sap.ui.core.Control>} The loaded fragment.
       * @throws {Error} Propagates errors raised while loading the fragment.
       */
      async loadFragment(frgName) {
        const oFragment = await Fragment.load({
          // id: this.getView()?.getId(),
          name: `${FRAGMENT_REPO}${frgName}`,
          controller: this
        });

        this.getView()?.addDependent(oFragment);
        return oFragment;
      },

      /**
       * Retrieves the device data from the component's device model.
       *
       * @returns {object} The device data, or an empty object if no data is available.
       */
      getDeviceData() {
        return this.getOwnerComponent().getModel("device")?.getData() || {};
      },

      /**
       * Finds the flexible column layout in the current view, core, or component root.
       *
       * @returns {sap.f.FlexibleColumnLayout|undefined} The flexible column layout, if found.
       */
      getFlexibleColumnLayout() {
        return (
          this.getView().byId("flexColumnLayout") ||
          sap.ui.getCore().byId("flexColumnLayout") ||
          this.getOwnerComponent().getRootControl().byId("flexColumnLayout")
        );
      },

      /**
       * Reads entities or a single object from an OData v4 model.
       *
       * @param {sap.ui.model.odata.v4.ODataModel} oModel - The OData v4 model to read from.
       * @param {string} sPath - The entity set or entity path.
       * @param {boolean} [bIsList=true] - Whether to read a list of entities.
       * @param {object} [mParameters={}] - Binding parameters for the list or context binding.
       * @returns {Promise<Array<object>|object>} The requested entities or object.
       * @throws {Error} Propagates errors raised while creating the binding or reading the data.
       */
      async executeOdataGet(oModel, sPath, bIsList = true, mParameters = {}) {
        if (bIsList) {
          const oListBinding = oModel.bindList(sPath, null, [], [], mParameters);
          const aContexts = await oListBinding.requestContexts();

          return aContexts.map((oContext) => oContext.getObject());
        } else {
          // Handle single entity bindings
          const oContextBinding = oModel.bindContext(sPath, null, mParameters);
          const oData = await oContextBinding.requestObject();
          return oData;
        }
      },

      async getUserData() {
        return await this.executeOdataOperation("", "/ChatService.getUserAuth(...)");
      },

      /**
       * Generates a UUID using the Web Crypto API when available, or creates
       * a fallback UUID using cryptographically secure random values when possible.
       *
       * @returns {string} A UUID in RFC 4122 version 4 format.
       */
      generateUuid() {
        const cryptoObj = globalThis.crypto;
        if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
          return cryptoObj.randomUUID();
        }

        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
          let randomByte = Math.floor(Math.random() * 16);
          if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
            const buf = new Uint8Array(1);
            cryptoObj.getRandomValues(buf);
            randomByte = buf[0] % 16;
          }
          const value = char === "x" ? randomByte : (randomByte & 0x3) | 0x8;
          return value.toString(16);
        });
      },

      /**
       * Navigates back to the previous browser history entry if available.
       *
       * @returns {void}
       */
      onNavBack() {
        const sPreviousHash = History.getInstance().getPreviousHash();
        if (sPreviousHash !== undefined) {
          window.history.go(-1);
        } else {
          //this.navTo("AdhocPayList", {}, true);
        }
      }
    });
  }
);
