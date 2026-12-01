sap.ui.define(
  [
    "./BaseController",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/json/JSONModel",
    "sap/f/library"
  ],
  (BaseController, MessageBox, Filter, FilterOperator, JSONModel, Library) => {
    "use strict";

    const BUTTON_REMOVE = "Remove";
    const LayoutType = Library.LayoutType;

    return BaseController.extend("com.project.chatagent.controller.LeftScreen", {
      onInit() {
        this._sSelectedConversationId = "";
        this.initModel();

        const oDevice = this.getDeviceData();
        this.getView()?.byId("idLeftScreenMenu").setVisible(oDevice?.system.phone);

        const oChatList = this.getView()?.byId("leftScreenChatList");
        oChatList?.attachUpdateFinished(this._onChatListUpdateFinished, this);

        this.getRouter().getRoute("home").attachPatternMatched(this.onRouteMatched, this);
        this.getRouter().getRoute("conversation").attachPatternMatched(this.onRouteMatched, this);
      },

      onAfterRendering() {
        this._applySelectedCardHighlight();
      },

      onRouteMatched(oEvent) {
        const sRouteName = oEvent?.getParameter("name") || "";
        const sRouteConvId = oEvent?.getParameter("arguments")?.conversationID || "";

        if (sRouteName === "conversation" && sRouteConvId) {
          this._sSelectedConversationId = String(sRouteConvId);
        } else if (sRouteName === "home") {
          this._sSelectedConversationId = "";
        } else {
          this._sSelectedConversationId = this._extractConversationIdFromHash();
        }

        this.getView()?.byId("leftScreenChatList")?.getBinding("items")?.refresh();
        this._applySelectedCardHighlight();
      },

      onCreateNewChat() {
        this._sSelectedConversationId = "";
        this._applySelectedCardHighlight("");
        this.navTo("home");
      },

      onLeftScreenMenuClose() {
        const oFCL = this.getFlexibleColumnLayout();

        if (!oFCL) {
          return;
        }

        const sCurrentLayout = oFCL.getLayout();

        if (sCurrentLayout === LayoutType.OneColumn) {
          oFCL.setLayout(LayoutType.TwoColumnsMidExpanded);
        }
      },

      onConversationPress(oEvent) {
        const oListItem = oEvent.getParameter("listItem") || oEvent.getSource();
        const oContext = oListItem?.getBindingContext();
        const sConversationId = oContext ? String(oContext.getProperty("ID") || "") : "";

        if (sConversationId) {
          this._sSelectedConversationId = sConversationId;
          this._applySelectedCardHighlight(sConversationId);
        }

        this.navTo("conversation", {
          conversationID: sConversationId
        });
      },

      onConversationDelete(oEvent) {
        // Stop the click from bubbling up to the list item press event
        oEvent.cancelBubble();

        const oButton = oEvent.getSource();
        const oContext = oButton.getBindingContext();

        if (!oContext) {
          return;
        }

        const sDeletedId = String(oContext.getProperty("ID") || "");
        const conversationTitle = oContext.getProperty("title").toString();

        MessageBox.warning(
          this.getI18Text("message.warn.DeleteConversation", [conversationTitle]),
          {
            icon: MessageBox.Icon.WARNING,
            actions: [BUTTON_REMOVE, MessageBox.Action.CANCEL],
            emphasizedAction: BUTTON_REMOVE,
            styleClass: "sapMUSTRemovePopoverContainer",
            initialFocus: MessageBox.Action.CANCEL,
            onClose: (sAction) => {
              if (sAction === BUTTON_REMOVE) {
                this.executeConversationDelete(oContext, sDeletedId);
              }
            }
          }
        );
      },

      async executeConversationDelete(itemContext, sDeletedId = "") {
        const curRouteHash = this.getRouter().getHashChanger().getHash();
        const curRouteName = this.getRouter().getRouteInfoByHash(curRouteHash);

        if (!itemContext) {
          MessageBox.error(this.getI18Text("message.error.EmptyItemContext"));
          return;
        }

        const sTargetId = sDeletedId || String(itemContext.getProperty("ID") || "");

        try {
          // Deletes the entity on the server and automatically updates table bindings
          await itemContext.delete("$auto");

          if (sTargetId && this._sSelectedConversationId === sTargetId) {
            this._sSelectedConversationId = "";
          }

          this.showMessageToast(this.getI18Text("message.success.ConversationDelete"));
          if (curRouteName.name !== "home") {
            this.navTo("home");
          }
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Deletion failed:", err);
          this.showMessageToast(this.getI18Text("message.error.FailDeleteConversation"));
        }
      },

      async onManageFileBtnSelect() {
        const oFrgment = await this.loadFragment("FileManagement");

        oFrgment?.open();
      },

      onCloseFragment(oEvent) {
        const oDialog = oEvent.getSource()?.getParent();
        oDialog?.close();
      },

      onDialogAfterClose(oEvent) {
        oEvent.getSource()?.destroy();
      },

      onUpdateFinished(oEvent) {
        const iTotal = oEvent.getParameter("total");

        this.getViewModel("viewModel").setProperty(
          "/totalFiles",
          `Documents (${iTotal.toString()})`
        );
      },

      onSearchFile(oEvent) {
        const aFilters = [];
        const sQuery = oEvent.getSource().getValue();
        if (sQuery && sQuery.length > 0) {
          const filter = new Filter("fileName", FilterOperator.Contains, sQuery);
          aFilters.push(filter);
        }

        // update list binding
        const oTable = oEvent.getSource().getParent().getParent();
        const oBinding = oTable.getBinding("items");
        oBinding.filter(aFilters, "Application");
      },

      onItemFilePreview(oEvent) {
        const oContext = oEvent.getSource()?.getBindingContext("files");
        if (!oContext) {
          return;
        }

        try {
          const oModel = oContext.getModel();
          const sPath = oContext.getPath();
          let serviceUrl = oModel.sServiceUrl || "";

          // Clean up slashes to avoid double slashes in URL construction
          serviceUrl = serviceUrl.endsWith("/") ? serviceUrl.slice(0, -1) : serviceUrl;
          const sCleanPath = sPath.startsWith("/") ? sPath : `/${sPath}`;

          const sMediaUrl = `${serviceUrl}${sCleanPath}/content`;

          // Open the PDF directly in a new browser tab/window for instant preview
          window.open(sMediaUrl, "_blank");
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Preview failed:", err);
        }
      },

      async onFileDelete(oEvent) {
        const oTab = oEvent.getSource().getParent().getParent();
        const selectedContexts = oTab.getSelectedContexts();

        if (!selectedContexts.length) {
          this.showMessageToast(this.getI18Text("message.error.NoFileSelected"));
          return;
        }

        try {
          const isActiveFileSelected = selectedContexts.find((ctx) =>
            ctx.getProperty("isEbeddingGenerated")
          );
          if (isActiveFileSelected) {
            MessageBox.warning(this.getI18Text("message.warn.ActiveVerDeleted"));
            return;
          }
          for (const oContext of selectedContexts) {
            await oContext.delete("$auto");
          }
          this.showMessageToast(this.getI18Text("message.success.FileDeleted"));
          oTab.clearSelection();
        } catch (err) {
          this.showMessageToast(err.message);
        }
      },

      async onBeforeUploadStarts(oEvent) {
        const oTab = oEvent.getSource()?.getParent();
        const oTabBinding = oTab.getBinding("items") || null;
        const oItem = oEvent.getParameter("item");
        const sFileName = oItem.getFileName();
        const sMediaType = oItem.getMediaType() || "application/octet-stream";
        const serviceUrl = this.getComponentModel("files")?.getServiceUrl()?.slice(0, -1) ?? "";

        // Strict validation for PDF file extension and MIME type
        const bIsPdfExtension = sFileName.toLowerCase().endsWith(".pdf");
        const bIsPdfMimeType = sMediaType === "application/pdf";

        if (!bIsPdfExtension || !bIsPdfMimeType) {
          oEvent.preventDefault();
          this.showMessageToast(this.getI18Text("message.error.OnlyPdfAllowed"));
          return;
        }

        if (!oTabBinding) {
          this.showMessageToast(this.getI18Text("message.error.MissingTableBinding"));
          return;
        }

        // Prevent the default plugin upload action to avoid 415 error on the collection URL
        oEvent.preventDefault();

        try {
          const oFile = oItem.getFileObject() ?? null;
          if (!oFile) {
            // eslint-disable-next-line no-console
            console.error("File object could not be retrieved from UploadItem.");
            return;
          }

          // create entries
          const oContext = oTabBinding.create({
            mediaType: sMediaType,
            fileName: sFileName,
            size: oItem.getFileObject()?.size.toString() || 0
          });

          await oContext.created();

          const sPath = oContext.getPath();
          const sUploadUrl = `${serviceUrl}${sPath}/content`;

          const oTokenResponse = await fetch(serviceUrl || "/", {
            method: "GET",
            headers: {
              "x-csrf-token": "fetch"
            }
          });

          const sCsrfToken = oTokenResponse.headers.get("x-csrf-token");
          const oResponse = await fetch(sUploadUrl, {
            method: "PUT",
            headers: {
              "Content-Type": sMediaType,
              ...(sCsrfToken ? { "x-csrf-token": sCsrfToken } : {})
            },
            body: oFile
          });

          if (oResponse.ok || oResponse.status === 204) {
            this.showMessageToast(this.getI18Text("message.success.FileUploaded"));
            oTabBinding.refresh();
          } else {
            throw new Error(`Binary upload failed with status ${oResponse.status}`);
          }
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Error on before upload start:", err);
        }
      },

      async onGenerateVectorBtnClick(oEvent) {
        const oDialog = oEvent
          .getSource()
          .getParent()
          .getParent()
          .getParent()
          .getParent()
          .getParent();
        const oTab = oEvent.getSource().getParent().getParent().getParent().getParent();
        const oContext = oEvent.getSource()?.getBindingContext("files");
        if (!oContext) {
          return;
        }

        if (oContext.getProperty("isEbeddingGenerated")) {
          this.showMessageToast(this.getI18Text("message.info.FileActivated"));
          return;
        }

        try {
          const fileId = oContext.getProperty("ID");
          oDialog.setBusy(true);
          const response = await this.executeOdataOperation(
            "files",
            "/StorageService.storeEmbeddings(...)",
            { uuid: fileId }
          );

          this.showMessageToast(response.value);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Error on generating embedding:", err);
          MessageBox.error(
            this.getI18Text("message.error.GenerateEmbedingFail", [
              oContext.getProperty("fileName")
            ])
          );
        } finally {
          oTab.getBinding("items").refresh();
          oDialog.setBusy(false);
        }
      },

      async onDeleteVectorBtnClick(oEvent) {
        const oDialog = oEvent
          .getSource()
          .getParent()
          .getParent()
          .getParent()
          .getParent()
          .getParent();
        const oTab = oEvent.getSource().getParent().getParent().getParent().getParent();
        const oContext = oEvent.getSource()?.getBindingContext("files");
        if (!oContext) {
          return;
        }

        if (!oContext.getProperty("isEbeddingGenerated")) {
          this.showMessageToast(this.getI18Text("message.info.FileNotActive"));
          return;
        }

        try {
          const fileId = oContext.getProperty("ID");
          oDialog.setBusy(true);
          const response = await this.executeOdataOperation(
            "files",
            "/StorageService.deleteEmbeddings(...)",
            { uuid: fileId }
          );

          this.showMessageToast(response.value);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Error on generating embedding:", err);
          MessageBox.error(
            this.getI18Text("message.error.GenerateEmbedingFail", [
              oContext.getProperty("fileName")
            ])
          );
        } finally {
          oTab.getBinding("items").refresh();
          oDialog.setBusy(false);
        }
      },

      // helper
      async initModel() {
        this.setViewModel(new JSONModel(), "viewModel");
        const reponse = await this.getUserData();
        this.getComponentModel("userAuth").setData(reponse);
      },

      _extractConversationIdFromHash() {
        const sHash = this.getRouter?.()?.getHashChanger?.()?.getHash?.() || "";
        const aMatch = sHash.match(/conversation\/([^/?#]+)/i);
        return aMatch ? decodeURIComponent(aMatch[1]) : "";
      },

      _getActiveConversationId() {
        if (this._sSelectedConversationId) {
          return String(this._sSelectedConversationId);
        }
        const sFromHash = this._extractConversationIdFromHash();
        if (sFromHash) {
          this._sSelectedConversationId = sFromHash;
          return sFromHash;
        }
        return "";
      },

      _onChatListUpdateFinished() {
        this._applySelectedCardHighlight();
      },

      _applySelectedCardHighlight(sExplicitId) {
        const sTargetId =
          sExplicitId !== undefined ? String(sExplicitId || "") : this._getActiveConversationId();
        const oList = this.getView()?.byId("leftScreenChatList");

        if (!oList) {
          return;
        }

        oList.getItems().forEach((oItem) => {
          const oCardDom = oItem.getDomRef()?.querySelector(".modernChatCard");
          if (!oCardDom) {
            return;
          }

          const oCtx = oItem.getBindingContext();
          const sItemId = oCtx ? String(oCtx.getProperty("ID") || "") : "";
          const bIsSelected = Boolean(sTargetId && sItemId && sItemId === sTargetId);

          oCardDom.classList.toggle("modernChatCardSelected", bIsSelected);
        });
      }
    });
  }
);
