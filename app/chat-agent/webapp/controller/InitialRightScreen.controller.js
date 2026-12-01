sap.ui.define(
  ["./BaseController", "sap/f/library", "sap/ui/model/json/JSONModel"],
  (BaseController, Library, JSONModel) => {
    "use strict";

    const LayoutType = Library.LayoutType;

    return BaseController.extend("com.project.chatagent.controller.InitialRightScreen", {
      onInit() {
        this._initModel();
        this._modifyTextChatBehavior();
        const oDevice = this.getDeviceData();

        if (oDevice?.system.phone) {
          this.getView()?.byId("idLeftMenuButton").setVisible(true);
          var oFCL = this.getFlexibleColumnLayout();
          if (oFCL) {
            oFCL.setLayout(LayoutType.TwoColumnsMidExpanded);
          }
        } else {
          this.getView()?.byId("idLeftMenuButton").setVisible(false);
        }

        this.getRouter().getRoute("home").attachPatternMatched(this.onRouteMatched, this);
      },

      onAfterRendering() {
        this._syncModelSelectWidth();
      },

      onRouteMatched() {
        const chatModel = this.getViewModel("viewModel");
        let chatData = chatModel.getData();
        chatData.isChatStarted = false;
        chatData.conversationId = "";
        chatData.chatHistory = [];
        chatData.userQuery = "";

        chatModel.refresh();
      },

      onLeftMenuOpen: function () {
        const oFCL = this.getFlexibleColumnLayout();

        if (!oFCL) {
          return;
        }

        const sCurrentLayout = oFCL.getLayout();

        if (
          sCurrentLayout === LayoutType.TwoColumnsMidExpanded ||
          sCurrentLayout === LayoutType.OneColumn
        ) {
          oFCL.setLayout(LayoutType.BeginColumnExpanded);
        }
      },

      async onBtnChatbotSendPress(oEvent) {
        const oChatBox = oEvent.getSource().getParent();

        oChatBox.setBusy(true);

        try {
          const message = this.getViewModel("viewModel").getProperty("/userQuery");
          this._setUserQueryInChat(message);
          if (this.getViewModel("viewModel").getProperty("/isChatStarted")) {
            const conversationId = this.getViewModel("viewModel").getProperty("/conversationId");
            await this._sendMessage(message);
            this.navTo("conversation", {
              conversationID: conversationId
            });
          }
          // eslint-disable-next-line no-unused-vars
        } catch (err) {
          this.showMessageToast(this.getI18Text("message.error.SubmitQuery"));
        } finally {
          oChatBox.setBusy(false);
        }
      },

      onChatModelChange() {
        this._syncModelSelectWidth();
      },

      //--- helper

      _initModel() {
        this.setViewModel(
          new JSONModel({
            isChatStarted: false,
            userQuery: "",
            conversationId: "",
            selectedModel: "llama3.1:8b",
            chatHistory: []
          }),
          "viewModel"
        );

        setTimeout(() => this._syncModelSelectWidth(), 0);
      },

      _syncModelSelectWidth() {
        const oSelect = this.byId("idModelSelectInitRightScreen");
        if (!oSelect) {
          return;
        }

        const oSelectedItem = oSelect.getSelectedItem();
        const sLabelText = oSelectedItem ? oSelectedItem.getText() : "";

        const oCanvas =
          this._oMeasureCanvas || (this._oMeasureCanvas = document.createElement("canvas"));
        const oCtx = oCanvas.getContext("2d");
        if (!oCtx) {
          return;
        }

        const oLabelDom = oSelect.getDomRef()?.querySelector(".sapMSltLabel");
        const sFont = oLabelDom
          ? window.getComputedStyle(oLabelDom).font
          : '500 11px "72", "72full", Arial, sans-serif';

        oCtx.font = sFont;
        const fTextWidth = oCtx.measureText(sLabelText).width;

        // Tighter fit without arrow icon: label text + tiny padding buffer
        const iTargetPx = Math.max(32, Math.min(180, Math.ceil(fTextWidth + 8)));
        oSelect.setWidth(`${iTargetPx}px`);
      },

      _setUserQueryInChat(msg) {
        const chatModel = this.getViewModel("viewModel");
        let chatData = chatModel.getData();
        const userData = this.getComponentModel("userAuth")?.getData();

        chatData.isChatStarted = true;
        chatData.conversationId = this.generateUuid();

        chatData.chatHistory.push({
          messageId: this.generateUuid(),
          messageTime: new Date().toISOString(),
          userId: userData.userId,
          content: msg
        });
        chatData.userQuery = "";
        chatModel.refresh();
      },

      _modifyTextChatBehavior() {
        const chatText = this.getView().byId("idInputChatInitRightScreen");

        if (chatText) {
          chatText.addEventDelegate({
            onAfterRendering: () => {
              const oDomRef = chatText.getFocusDomRef();
              if (oDomRef) {
                // Remove previous listener to prevent duplicate binding
                oDomRef.removeEventListener("keydown", this._onKeyDownHandler);

                this._onKeyDownHandler = async (oEvent) => {
                  // Check if Enter is pressed WITHOUT the Shift key
                  if (oEvent.key === "Enter" && !oEvent.shiftKey) {
                    oEvent.preventDefault(); // Stop default newline insertion

                    const oTextBox = chatText.getParent();
                    oTextBox.setBusy(true);
                    try {
                      const message = chatText.getValue();
                      this._setUserQueryInChat(message);
                      chatText.setValue("");

                      if (this.getViewModel("viewModel").getProperty("/isChatStarted")) {
                        const conversationId =
                          this.getViewModel("viewModel").getProperty("/conversationId");
                        await this._sendMessage(message);
                        this.navTo("conversation", {
                          conversationID: conversationId
                        });
                      }
                    } catch (err) {
                      // eslint-disable-next-line no-console
                      console.error("Error contacting the agent:", err);
                      this.showMessageToast(this.getI18Text("message.error.SubmitQuery"));
                    } finally {
                      oTextBox.setBusy(false);
                    }
                  }
                };

                oDomRef.addEventListener("keydown", this._onKeyDownHandler);
              }
            }
          });
        }
      },

      async _sendMessage(message) {
        if (!message) {
          return;
        }

        const chatData = this.getViewModel("viewModel").getData();

        const [chatLog] = chatData.chatHistory;
        return this.executeOdataOperation(null, "/ChatService.getChatResponse(...)", {
          conversationId: chatData.conversationId,
          messageId: chatLog.messageId,
          messageTime: chatLog.messageTime,
          userId: chatLog.userId,
          userQuery: message,
          aiChatModel: chatData.selectedModel
        });
      }
    });
  }
);
