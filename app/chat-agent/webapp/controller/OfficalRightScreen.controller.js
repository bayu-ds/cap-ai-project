sap.ui.define(
  ["./BaseController", "sap/f/library", "sap/ui/model/json/JSONModel", "sap/m/MessageBox"],
  (BaseController, Library, JSONModel, MessageBox) => {
    "use strict";

    const LayoutType = Library.LayoutType;
    const FENCE_ONLY_REGEX = /^\s*```[a-zA-Z0-9_-]*\s*$/;
    const A4_PORTRAIT = [595.28, 841.89];
    const A4_LANDSCAPE = [841.89, 595.28];

    const _toWinAnsiSafe = (sVal) => {
      return String(sVal ?? "")
        .replace(/[\r\n]+/g, " ")
        .replace(/\t/g, "    ")
        .replace(/[^\x20-\x7E]/g, " ");
    };

    const _isFenceOnly = (sVal) => FENCE_ONLY_REGEX.test(String(sVal || ""));

    const _dedupeChatHistory = (aMessages) => {
      const oSeenIds = new Set();
      const aResult = [];

      for (const oMsg of aMessages || []) {
        if (!oMsg) {
          continue;
        }
        const sKey = oMsg.messageId || oMsg.ID;
        if (sKey) {
          if (oSeenIds.has(sKey)) {
            continue;
          }
          oSeenIds.add(sKey);
        }
        aResult.push(oMsg);
      }

      return aResult;
    };

    return BaseController.extend("com.project.chatagent.controller.OfficalRightScreen", {
      onInit() {
        this._mPdfSpecs = new Map();
        this._mPdfBlobUrls = new Map();
        this._wmCardPdfUrl = new WeakMap();
        this._sActiveConversationId = "";
        this._bHydratingPdfs = false;

        this._initModel();
        this._configureLayoutForDevice();
        this._modifyTextChatBehavior();

        this.getRouter().getRoute("conversation").attachPatternMatched(this.onRouteMatched, this);
        this.getView().getModel("viewModel")?.attachPropertyChange(this._onViewModelChange, this);
      },

      onAfterRendering() {
        this._schedulePostRenderEnhancements();
        this._syncModelSelectWidth();
      },

      onExit() {
        clearTimeout(this._iRenderTimer);
        if (this._iRafId) {
          // eslint-disable-next-line no-undef
          cancelAnimationFrame(this._iRafId);
          this._iRafId = null;
        }
        this._sActiveConversationId = "";
        this._bHydratingPdfs = false;
        this._clearPdfRegistry();

        if (BaseController.prototype.onExit) {
          BaseController.prototype.onExit.apply(this, arguments);
        }
      },

      async onRouteMatched(oEvent) {
        const { conversationID } = oEvent.getParameter("arguments");
        const oViewModel = this.getViewModel("viewModel");
        const oCurrentData = oViewModel.getData() || {};
        const aPreviousBlobUrls = Array.from(this._mPdfBlobUrls.values());

        this._sActiveConversationId = conversationID;
        this._bHydratingPdfs = false;
        this._resetPdfRegistry();

        oViewModel.setData({
          ...oCurrentData,
          conversationId: conversationID,
          chatHistory: []
        });

        try {
          const aRawMessages = await this.executeOdataGet(
            this.getComponentModel(),
            `/Conversation(${conversationID})/message`,
            true,
            { $orderby: "creationTime asc" }
          );

          if (this._sActiveConversationId !== conversationID) {
            return;
          }

          const aMappedHistory = _dedupeChatHistory(
            (aRawMessages || []).map((oMsg) => ({
              messageId: oMsg.ID,
              messageTime: oMsg.creationTime,
              userId: oMsg.createdBy,
              content: oMsg.content,
              role: oMsg.role
            }))
          );

          const oLatestData = oViewModel.getData() || {};
          oViewModel.setData({
            ...oLatestData,
            conversationId: conversationID,
            chatHistory: aMappedHistory
          });

          this._revokeUrlList(aPreviousBlobUrls);
          this._schedulePostRenderEnhancements();
        } catch (err) {
          if (this._sActiveConversationId !== conversationID) {
            return;
          }
          // eslint-disable-next-line no-console
          console.error("Error contacting the agent:", err);
          MessageBox.error(err.message);
        }
      },

      onLeftMenuOpen() {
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
        const sMessage = this.getViewModel("viewModel").getProperty("/userQuery");
        if (!sMessage) {
          return;
        }

        const sMessageId = this.generateUuid();
        const sMessageTime = new Date().toISOString();
        const sConversationId = this.getViewModel("viewModel").getProperty("/conversationId");

        this._appendChatMessage(sMessage, "user", sMessageId, sMessageTime);

        oChatBox.setBusy(true);
        try {
          await this._sendMessage(sMessage, sMessageId, sMessageTime, sConversationId);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Error contacting the agent:", err);
          this.showMessageToast(this.getI18Text("message.error.SubmitQuery"));
        } finally {
          oChatBox.setBusy(false);
        }
      },

      onChatModelChange() {
        this._syncModelSelectWidth();
      },

      // --- Layout & Model Helpers ---

      _syncModelSelectWidth() {
        const oSelect = this.byId("idModelSelectRightScreen");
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

      _configureLayoutForDevice() {
        const oDevice = this.getDeviceData();
        const oMenuBtn = this.getView()?.byId("idButtonMenu");

        if (oDevice?.system?.phone) {
          oMenuBtn?.setVisible(true);
          const oFCL = this.getFlexibleColumnLayout();
          if (oFCL) {
            oFCL.setLayout(LayoutType.TwoColumnsMidExpanded);
          }
        } else {
          oMenuBtn?.setVisible(false);
        }
      },

      _initModel() {
        this.setViewModel(
          new JSONModel({
            userQuery: "",
            conversationId: "",
            selectedModel: "llama3.1:8b",
            chatHistory: []
          }),
          "viewModel"
        );

        setTimeout(() => this._syncModelSelectWidth(), 0);
      },

      _appendChatMessage(sContent, sRole, sMessageId, sMessageTime) {
        const oChatModel = this.getViewModel("viewModel");
        const aCurrent = oChatModel.getProperty("/chatHistory") || [];
        const aUpdated = _dedupeChatHistory([
          ...aCurrent,
          {
            messageId: sMessageId,
            messageTime: sMessageTime,
            userId: "dummy",
            content: sContent,
            role: sRole
          }
        ]);

        oChatModel.setProperty("/chatHistory", aUpdated);
        if (sRole === "user") {
          oChatModel.setProperty("/userQuery", "");
        }
        this._schedulePostRenderEnhancements();
      },

      _onViewModelChange(oEvent) {
        const sPath = oEvent.getParameter("path");
        if (!sPath || sPath.indexOf("/chatHistory") === 0) {
          this._schedulePostRenderEnhancements();
        }
      },

      _schedulePostRenderEnhancements() {
        clearTimeout(this._iRenderTimer);
        if (this._iRafId) {
          // eslint-disable-next-line no-undef
          cancelAnimationFrame(this._iRafId);
          this._iRafId = null;
        }
        this._iRenderTimer = setTimeout(() => {
          // eslint-disable-next-line no-undef
          this._iRafId = requestAnimationFrame(() => {
            this._iRafId = null;
            this._enhanceRenderedChat();
          });
        }, 80);
      },

      async _enhanceRenderedChat(iRetryCount = 0) {
        const oScrollContainer = this.getView()?.byId("idChatScrollContainerMain");
        const oDomRef = oScrollContainer && oScrollContainer.getDomRef();
        if (!oDomRef || !oDomRef.isConnected) {
          return;
        }

        this._bindContainerDelegation(oDomRef);
        await this._hydratePdfAttachments(oDomRef);
        this._highlightCodeBlocks(oDomRef, iRetryCount);
      },

      _highlightCodeBlocks(oDomRef, iRetryCount = 0) {
        if (!window.hljs) {
          if (iRetryCount < 10) {
            setTimeout(() => this._highlightCodeBlocks(oDomRef, iRetryCount + 1), 150);
          }
          return;
        }

        oDomRef.querySelectorAll("pre code").forEach((oCodeBlock) => {
          const bNeedsHighlight =
            !oCodeBlock.dataset.highlighted || !oCodeBlock.querySelector("span");
          if (bNeedsHighlight) {
            delete oCodeBlock.dataset.highlighted;
            try {
              window.hljs.highlightElement(oCodeBlock);
              // eslint-disable-next-line no-unused-vars
            } catch (e) {
              // Keep clean code block if language is not registered
            }
          }
        });
      },

      // --- PDF Registry & Generation ---

      _resetPdfRegistry() {
        this._mPdfSpecs = new Map();
        this._mPdfBlobUrls = new Map();
        this._wmCardPdfUrl = new WeakMap();
      },

      _revokeUrlList(aUrls) {
        if (!Array.isArray(aUrls) || !aUrls.length) {
          return;
        }
        aUrls.forEach((sUrl) => {
          if (sUrl && typeof sUrl === "string" && sUrl.startsWith("blob:")) {
            try {
              URL.revokeObjectURL(sUrl);
              // eslint-disable-next-line no-unused-vars
            } catch (e) {
              // Ignore already-revoked URLs
            }
          }
        });
      },

      _clearPdfRegistry() {
        const aUrls = Array.from((this._mPdfBlobUrls && this._mPdfBlobUrls.values()) || []);
        this._revokeUrlList(aUrls);
        this._resetPdfRegistry();
      },

      _getCardKey(oCard, iFallbackIndex = 0) {
        if (!oCard) {
          return `pdf-card-${iFallbackIndex}`;
        }
        if (!oCard.dataset.pdfKey) {
          oCard.dataset.pdfKey = oCard.dataset.pdfId || `pdf-card-${iFallbackIndex}`;
        }
        return oCard.dataset.pdfKey;
      },

      _getCardBlobUrl(oCard) {
        if (!oCard) {
          return "";
        }
        const sFromDom = oCard.dataset.pdfUrl;
        if (sFromDom && sFromDom.startsWith("blob:")) {
          return sFromDom;
        }
        const sFromMap = this._wmCardPdfUrl?.get(oCard);
        if (sFromMap && sFromMap.startsWith("blob:")) {
          oCard.dataset.pdfUrl = sFromMap;
          return sFromMap;
        }
        return "";
      },

      _setCardBlobUrl(oCard, sKey, sBlobUrl) {
        if (!oCard || !sBlobUrl || !sBlobUrl.startsWith("blob:")) {
          return;
        }
        oCard.dataset.pdfUrl = sBlobUrl;
        this._wmCardPdfUrl?.set(oCard, sBlobUrl);
        if (sKey) {
          this._mPdfBlobUrls?.set(sKey, sBlobUrl);
        }
      },

      _getSpecForCard(oCard, iFallbackIndex = 0) {
        const sKey = this._getCardKey(oCard, iFallbackIndex);
        if (this._mPdfSpecs?.has(sKey)) {
          return this._mPdfSpecs.get(sKey);
        }

        const sRawSpec = oCard?.dataset?.pdfSpec;
        if (!sRawSpec) {
          return null;
        }

        try {
          const oSpec = JSON.parse(decodeURIComponent(sRawSpec));
          this._mPdfSpecs?.set(sKey, oSpec);
          return oSpec;
          // eslint-disable-next-line no-unused-vars
        } catch (err) {
          return null;
        }
      },

      async _ensureCardPdfUrl(oCard, iFallbackIndex = 0) {
        if (!oCard) {
          return null;
        }

        const sExisting = this._getCardBlobUrl(oCard);
        if (sExisting) {
          return sExisting;
        }

        const sKey = this._getCardKey(oCard, iFallbackIndex);
        const sCachedUrl = this._mPdfBlobUrls?.get(sKey);
        if (sCachedUrl && sCachedUrl.startsWith("blob:")) {
          this._setCardBlobUrl(oCard, sKey, sCachedUrl);
          return sCachedUrl;
        }

        const oSpec = this._getSpecForCard(oCard, iFallbackIndex);
        if (!oSpec) {
          return null;
        }

        const sBlobUrl = await this._buildPdfBlobUrlFromSpec(oSpec);
        if (sBlobUrl && sBlobUrl.startsWith("blob:")) {
          this._setCardBlobUrl(oCard, sKey, sBlobUrl);
          return sBlobUrl;
        }

        return null;
      },

      _renderPdfPageItems(oPage, oPdfDoc, oFontRegular, oFontBold) {
        const { rgb } = window.PDFLib;
        const bLandscape = oPage?.orientation === "landscape";
        const oPdfPage = oPdfDoc.addPage(bLandscape ? A4_LANDSCAPE : A4_PORTRAIT);
        const { width, height } = oPdfPage.getSize();
        const nMarginX = 45;
        let nY = height - 50;

        for (const oItem of oPage?.content || []) {
          if (!oItem || nY < 70) {
            break;
          }

          if (oItem.type === "text") {
            const nFontSize = Math.max(8, Math.min(48, Number(oItem.size) || 12));
            const sRawText = String(oItem.text || "");
            if (_isFenceOnly(sRawText)) {
              continue;
            }

            oPdfPage.drawText(_toWinAnsiSafe(sRawText), {
              x: nMarginX,
              y: nY,
              size: nFontSize,
              font: nFontSize >= 18 ? oFontBold : oFontRegular,
              color: rgb(0, 0, 0),
              maxWidth: Math.max(50, width - nMarginX * 2)
            });
            nY -= nFontSize + 12;
          } else if (oItem.type === "table") {
            const aCols = Array.isArray(oItem.columns) ? oItem.columns : [];
            const aRows = Array.isArray(oItem.rows) ? oItem.rows : [];
            const nRowHeight = 22;

            for (const oRow of aRows) {
              if (!oRow || nY < 60) {
                break;
              }
              let nX = nMarginX;
              (oRow.cells || []).forEach((oCell, iColIdx) => {
                const nColWidth = Math.max(30, Number(aCols[iColIdx]?.width) || 110);
                oPdfPage.drawText(_toWinAnsiSafe(oCell?.text || ""), {
                  x: nX + 4,
                  y: nY,
                  size: 10,
                  font: oFontRegular,
                  color: rgb(0.1, 0.1, 0.1),
                  maxWidth: Math.max(20, nColWidth - 8)
                });
                nX += nColWidth;
              });
              nY -= nRowHeight;
            }
            nY -= 10;
          } else if (oItem.type === "code") {
            const aLines = String(oItem.code || "")
              .replace(/\r\n/g, "\n")
              .split("\n")
              .filter((sLine) => !_isFenceOnly(sLine));

            for (const sLine of aLines) {
              if (nY < 60) {
                break;
              }
              oPdfPage.drawText(_toWinAnsiSafe(sLine) || " ", {
                x: nMarginX,
                y: nY,
                size: 9.5,
                font: oFontRegular,
                color: rgb(0.1, 0.1, 0.1),
                maxWidth: Math.max(50, width - nMarginX * 2)
              });
              nY -= 13;
            }
            nY -= 8;
          }
        }
      },

      async _buildPdfBlobUrlFromSpec(oSpec) {
        if (!window.PDFLib || !oSpec || typeof oSpec !== "object") {
          return null;
        }

        try {
          const { PDFDocument, StandardFonts } = window.PDFLib;
          const oPdfDoc = await PDFDocument.create();
          const oFontRegular = await oPdfDoc.embedFont(StandardFonts.Helvetica);
          const oFontBold = await oPdfDoc.embedFont(StandardFonts.HelveticaBold);

          const aPages =
            Array.isArray(oSpec.pages) && oSpec.pages.length
              ? oSpec.pages
              : [{ orientation: "portrait", content: [] }];

          for (const oPage of aPages) {
            this._renderPdfPageItems(oPage, oPdfDoc, oFontRegular, oFontBold);
          }

          const aPdfBytes = await oPdfDoc.save();
          if (!aPdfBytes || !aPdfBytes.byteLength) {
            return null;
          }

          // eslint-disable-next-line no-undef
          const oBlob = new Blob([aPdfBytes], { type: "application/pdf" });
          const sBlobUrl = URL.createObjectURL(oBlob);
          return sBlobUrl && sBlobUrl.startsWith("blob:") ? sBlobUrl : null;
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error("Failed to build PDF blob URL:", err);
          return null;
        }
      },

      async _hydratePdfAttachments(oDomRef) {
        if (!oDomRef || !oDomRef.isConnected || this._bHydratingPdfs) {
          return;
        }

        this._bHydratingPdfs = true;
        const sExpectedConvId = this._sActiveConversationId;

        try {
          const aCards = Array.from(oDomRef.querySelectorAll(".pdfPreviewCard"));
          for (let iIdx = 0; iIdx < aCards.length; iIdx++) {
            if (this._sActiveConversationId !== sExpectedConvId) {
              return;
            }

            const oCard = aCards[iIdx];
            if (!oCard.isConnected) {
              continue;
            }

            const sBlobUrl = await this._ensureCardPdfUrl(oCard, iIdx);
            if (this._sActiveConversationId !== sExpectedConvId) {
              if (sBlobUrl) {
                this._revokeUrlList([sBlobUrl]);
              }
              return;
            }
          }
        } finally {
          this._bHydratingPdfs = false;
        }
      },

      // --- Event Delegation & Messaging ---

      _triggerPdfDownload(sPdfUrl, sFileName) {
        const oLink = document.createElement("a");
        oLink.href = sPdfUrl;
        oLink.download = sFileName;
        oLink.style.display = "none";
        document.body.appendChild(oLink);
        oLink.click();
        setTimeout(() => {
          oLink.remove();
        }, 200);
      },

      _openPdfInNewTab(sPdfUrl) {
        window.open(sPdfUrl, "_blank", "noopener,noreferrer");
      },

      _bindContainerDelegation(oDomRef) {
        if (!oDomRef || oDomRef.dataset.containerDelegationBound === "true") {
          return;
        }
        oDomRef.dataset.containerDelegationBound = "true";

        oDomRef.addEventListener("click", async (oEvent) => {
          const oCopyBtn = oEvent.target.closest(".codeCopyBtn");
          if (oCopyBtn) {
            const oContainer = oCopyBtn.closest(".codeContainer");
            const sRawCode = oContainer?.querySelector("pre code")?.textContent || "";
            // eslint-disable-next-line no-undef
            if (sRawCode && navigator.clipboard?.writeText) {
              // eslint-disable-next-line no-undef
              navigator.clipboard.writeText(sRawCode).then(() => {
                oCopyBtn.textContent = "Copied";
                setTimeout(() => {
                  oCopyBtn.textContent = "Copy";
                }, 1500);
              });
            }
            return;
          }

          const oCard = oEvent.target.closest(".pdfPreviewCard");
          if (!oCard) {
            return;
          }

          const aAllCards = Array.from(oDomRef.querySelectorAll(".pdfPreviewCard"));
          const iCardIndex = Math.max(0, aAllCards.indexOf(oCard));

          if (oEvent.target.closest(".pdfDownloadBtn")) {
            const sPdfUrl = await this._ensureCardPdfUrl(oCard, iCardIndex);
            if (sPdfUrl) {
              this._triggerPdfDownload(sPdfUrl, `document-${iCardIndex + 1}.pdf`);
            } else {
              this.showMessageToast("Unable to generate PDF for download.");
            }
            return;
          }

          if (
            oEvent.target.closest(".pdfOpenTabBtn") ||
            oEvent.target.closest(".pdfAttachmentMeta")
          ) {
            const sPdfUrl = await this._ensureCardPdfUrl(oCard, iCardIndex);
            if (sPdfUrl) {
              this._openPdfInNewTab(sPdfUrl);
            } else {
              this.showMessageToast("Unable to open PDF.");
            }
          }
        });
      },

      _modifyTextChatBehavior() {
        const oChatInput = this.getView()?.byId("idInputChatRightScreen");
        if (!oChatInput) {
          return;
        }

        oChatInput.addEventDelegate({
          onAfterRendering: () => {
            const oDomRef = oChatInput.getFocusDomRef();
            if (!oDomRef) {
              return;
            }

            oDomRef.removeEventListener("keydown", this._onKeyDownHandler);
            this._onKeyDownHandler = async (oEvent) => {
              if (oEvent.key !== "Enter" || oEvent.shiftKey) {
                return;
              }
              oEvent.preventDefault();

              const oTextBox = oChatInput.getParent();
              oTextBox?.setBusy(true);
              try {
                const sMessage = oChatInput.getValue();
                const sConversationId =
                  this.getViewModel("viewModel").getProperty("/conversationId");
                const sMessageId = this.generateUuid();
                const sMessageTime = new Date().toISOString();

                this._appendChatMessage(sMessage, "user", sMessageId, sMessageTime);
                oChatInput.setValue("");
                await this._sendMessage(sMessage, sMessageId, sMessageTime, sConversationId);
              } catch (err) {
                this.showMessageToast(err.message);
              } finally {
                oTextBox?.setBusy(false);
              }
            };

            oDomRef.addEventListener("keydown", this._onKeyDownHandler);
          }
        });
      },

      async _sendMessage(sMessage, sMessageId, sMessageTime, sConversationId) {
        if (!sMessage) {
          return;
        }

        const aiModel = this.getViewModel("viewModel").getProperty("/selectedModel");
        const userData = this.getComponentModel("userAuth")?.getData();
        const oResponse = await this.executeOdataOperation(
          "",
          "/ChatService.getChatResponse(...)",
          {
            conversationId: sConversationId,
            messageId: sMessageId,
            messageTime: sMessageTime,
            userId: userData.userId,
            userQuery: sMessage,
            aiChatModel: aiModel
          }
        );

        this._appendChatMessage(
          oResponse.content,
          oResponse.role,
          oResponse.messageId,
          oResponse.messageTime
        );
      }
    });
  }
);
