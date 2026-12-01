sap.ui.define([], () => {
  "use strict";

  const ABAP_STRONG_PATTERNS = [
    /\bREPORT\s+[a-zA-Z0-9_/]+\s*\./i,
    /\bPROGRAM\s+[a-zA-Z0-9_/]+\s*\./i,
    /\b(CLASS|INTERFACE|FUNCTION|FORM|METHOD)\s+[a-zA-Z0-9_]+/i,
    /\bDATA:\s*[a-zA-Z0-9_]+/i,
    /\b(TYPES|CONSTANTS|PARAMETERS|SELECT-OPTIONS):\s*[a-zA-Z0-9_]+/i,
    /\bWRITE:\s*/i,
    /\b(START-OF-SELECTION|END-OF-SELECTION|ENDFORM|ENDCLASS|ENDMETHOD|ENDIF|ENDLOOP|ENDCASE)\s*\./i,
    /\bSELECT\b[\s\S]*?\bFROM\b/i
  ];

  const ABAP_CANDIDATE_REGEX =
    /(?:^|\n)((?:(?:REPORT|PROGRAM|CLASS|INTERFACE|FUNCTION|FORM|DATA|TYPES|CONSTANTS|PARAMETERS|SELECT-OPTIONS|START-OF-SELECTION|END-OF-SELECTION|WRITE|CLEAR|REFRESH|APPEND|MODIFY|DELETE|SELECT|LOOP|IF|ELSE|ELSEIF|ENDIF|CASE|WHEN|ENDCASE|DO|ENDDO|WHILE|ENDWHILE|TRY|CATCH|ENDTRY|METHOD|ENDMETHOD)\b[^\n]*\.(?:[ \t]*\n)*)+)/g;

  const FENCE_LINE_REGEX = /^\s*```[a-zA-Z0-9_-]*\s*$/;
  const SIZE_UNITS = ["Bytes", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];

  const _hasFencedCode = (sText) => /(^|\n)\s*```/.test(sText);

  const _looksLikeAbapSnippet = (sBlock) => {
    const sTrimmed = (sBlock || "").trim();
    if (!sTrimmed || sTrimmed.indexOf(".") === -1) {
      return false;
    }
    return ABAP_STRONG_PATTERNS.some((rx) => rx.test(sTrimmed));
  };

  const _fenceUnfencedAbap = (sText) => {
    if (!sText || _hasFencedCode(sText)) {
      return sText;
    }

    return sText.replace(ABAP_CANDIDATE_REGEX, (sMatch, sCode) => {
      if (!_looksLikeAbapSnippet(sCode)) {
        return sMatch;
      }
      const sCleanCode = sCode.trim();
      const sPrefix = sMatch.startsWith("\n") ? "\n" : "";
      return `${sPrefix}\`\`\`abap\n${sCleanCode}\n\`\`\`\n`;
    });
  };

  const _normalizeLineBreaks = (sText) => {
    let sNormalized = String(sText ?? "").replace(/\r\n/g, "\n");
    if (sNormalized.indexOf("\n") === -1 && sNormalized.indexOf("\\n") !== -1) {
      sNormalized = sNormalized.replace(/\\n/g, "\n");
    }
    return sNormalized;
  };

  const _escapeHtml = (sValue) => {
    const oDiv = document.createElement("div");
    oDiv.textContent = String(sValue ?? "");
    return oDiv.innerHTML;
  };

  const _createCardId = () => {
    if (
      typeof self !== "undefined" &&
      self.crypto &&
      typeof self.crypto.randomUUID === "function"
    ) {
      return `pdf-${self.crypto.randomUUID()}`;
    }
    return `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  };

  const _isMarkdownFenceLine = (sLine) => FENCE_LINE_REGEX.test(String(sLine || ""));

  const _extractJsonObjectContainingPages = (sRaw) => {
    const sText = String(sRaw || "");
    const iPagesIdx = sText.indexOf('"pages"');
    if (iPagesIdx === -1) {
      return null;
    }

    const iStart = sText.lastIndexOf("{", iPagesIdx);
    if (iStart === -1) {
      return null;
    }

    let iDepth = 0;
    let sQuoteChar = null;
    let bEscaped = false;

    for (let i = iStart; i < sText.length; i++) {
      const ch = sText[i];

      if (bEscaped) {
        bEscaped = false;
        continue;
      }

      if (ch === "\\" && sQuoteChar) {
        bEscaped = true;
        continue;
      }

      if (sQuoteChar) {
        if (ch === sQuoteChar) {
          sQuoteChar = null;
        }
        continue;
      }

      if (ch === '"' || ch === "`") {
        sQuoteChar = ch;
        continue;
      }

      if (ch === "{") {
        iDepth++;
      } else if (ch === "}") {
        iDepth--;
        if (iDepth === 0) {
          return sText.slice(iStart, i + 1);
        }
      }
    }

    const iLastBrace = sText.lastIndexOf("}");
    return iLastBrace > iStart ? sText.slice(iStart, iLastBrace + 1) : null;
  };

  const _convertBacktickValueAt = (sInput, iBacktickStart) => {
    let k = iBacktickStart + 1;
    let sBody = "";

    while (k < sInput.length) {
      if (sInput[k] === "\\" && k + 1 < sInput.length) {
        sBody += sInput[k] + sInput[k + 1];
        k += 2;
        continue;
      }

      if (sInput[k] === "`") {
        let m = k + 1;
        while (m < sInput.length && /\s/.test(sInput[m])) {
          m++;
        }
        const sNext = sInput[m] || "";
        if (sNext === "" || sNext === "," || sNext === "}" || sNext === "]") {
          const sEscaped = sBody
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r\n/g, "\n")
            .replace(/\r/g, "\n")
            .replace(/\n/g, "\\n");

          return {
            literal: `"${sEscaped}"`,
            nextIndex: k + 1
          };
        }
      }

      sBody += sInput[k];
      k++;
    }

    return null;
  };

  const _normalizeBacktickStringsInJson = (sInput) => {
    let sOut = "";
    let i = 0;

    while (i < sInput.length) {
      if (sInput[i] === ":") {
        let j = i + 1;
        while (j < sInput.length && /\s/.test(sInput[j])) {
          j++;
        }

        if (sInput[j] === "`") {
          const oConverted = _convertBacktickValueAt(sInput, j);
          if (oConverted) {
            sOut += `: ${oConverted.literal}`;
            i = oConverted.nextIndex;
            continue;
          }
        }
      }

      sOut += sInput[i];
      i++;
    }

    return sOut;
  };

  const _normalizeJsonLikeString = (sJsonLike) => {
    let sOut = "";
    let bInString = false;
    let bEscaped = false;

    for (let i = 0; i < sJsonLike.length; i++) {
      const ch = sJsonLike[i];

      if (bEscaped) {
        sOut += ch;
        bEscaped = false;
        continue;
      }

      if (ch === "\\" && bInString) {
        sOut += ch;
        bEscaped = true;
        continue;
      }

      if (ch === '"') {
        if (!bInString) {
          bInString = true;
          sOut += ch;
        } else {
          let j = i + 1;
          while (j < sJsonLike.length && /\s/.test(sJsonLike[j])) {
            j++;
          }
          const sNext = sJsonLike[j] || "";
          if (sNext === "" || sNext === ":" || sNext === "," || sNext === "}" || sNext === "]") {
            bInString = false;
            sOut += ch;
          } else {
            sOut += '\\"';
          }
        }
        continue;
      }

      if (bInString && ch === "\n") {
        sOut += "\\n";
      } else if (bInString && ch === "\r") {
        // Ignore stray CR inside JSON string
      } else {
        sOut += ch;
      }
    }

    return sOut;
  };

  const _cleanPdfSpecContent = (oSpec) => {
    if (!oSpec || !Array.isArray(oSpec.pages)) {
      return oSpec;
    }

    oSpec.pages.forEach((oPage) => {
      if (!Array.isArray(oPage?.content)) {
        return;
      }

      oPage.content = oPage.content
        .filter((oItem) => oItem && !(oItem.type === "text" && _isMarkdownFenceLine(oItem.text)))
        .map((oItem) => {
          if (oItem.type === "code" && typeof oItem.code === "string") {
            const aFiltered = oItem.code
              .replace(/\r\n/g, "\n")
              .split("\n")
              .filter((sLine) => !_isMarkdownFenceLine(sLine));
            return {
              ...oItem,
              code: aFiltered.join("\n").trim()
            };
          }
          return oItem;
        });
    });

    return oSpec;
  };

  const _parsePdfSpecJson = (sRaw) => {
    const sExtracted = _extractJsonObjectContainingPages((sRaw || "").trim());
    if (!sExtracted) {
      return null;
    }

    const sBacktickFixed = _normalizeBacktickStringsInJson(sExtracted);
    const aCandidates = [
      sExtracted,
      _normalizeJsonLikeString(sExtracted),
      sBacktickFixed,
      _normalizeJsonLikeString(sBacktickFixed)
    ];

    for (const sCandidate of aCandidates) {
      try {
        const oParsed = JSON.parse(sCandidate);
        if (oParsed && Array.isArray(oParsed.pages) && oParsed.pages.length > 0) {
          return _cleanPdfSpecContent(oParsed);
        }
      } catch (e) {
        // Try next normalized candidate
      }
    }

    return null;
  };

  const _getPdfTitle = (oSpec) => {
    const sFirstText = oSpec?.pages?.[0]?.content?.find(
      (oItem) => oItem && oItem.type === "text" && oItem.text
    )?.text;
    return _escapeHtml(sFirstText || "Generated PDF");
  };

  const _createPdfAttachmentCard = (oSpec) => {
    const iPageCount = oSpec.pages.length;
    const sSafeTitle = _getPdfTitle(oSpec);
    const sPageLabel = `${iPageCount} ${iPageCount === 1 ? "page" : "pages"}`;
    const sCardId = _createCardId();

    const oWrapper = document.createElement("div");
    oWrapper.className = "pdfPreviewCard pdfAttachmentCard";
    oWrapper.dataset.pdfId = sCardId;
    oWrapper.dataset.pdfKey = sCardId;
    oWrapper.dataset.pdfSpec = encodeURIComponent(JSON.stringify(oSpec));

    oWrapper.innerHTML = `
      <div class="pdfAttachmentBar">
        <div class="pdfAttachmentMeta" title="Click to open PDF in new tab">
          <span class="pdfAttachmentIcon">📄</span>
          <span class="pdfPreviewTitle">${sSafeTitle}</span>
          <span class="pdfAttachmentPages">(${sPageLabel})</span>
        </div>
        <div class="pdfPreviewActions">
          <button type="button" class="pdfOpenTabBtn" title="View PDF in new tab">View PDF</button>
          <button type="button" class="pdfDownloadBtn" title="Download PDF">Download</button>
        </div>
      </div>
    `;

    return oWrapper;
  };

  const _removeRawPdfJsonText = (oRoot, sRawJson) => {
    if (!oRoot || !sRawJson) {
      return;
    }

    const oWalker = document.createTreeWalker(oRoot, NodeFilter.SHOW_TEXT);
    let oNode = oWalker.nextNode();
    while (oNode) {
      const sVal = oNode.nodeValue || "";
      const iIdx = sVal.indexOf(sRawJson);
      if (iIdx !== -1) {
        oNode.nodeValue = sVal.slice(0, iIdx) + sVal.slice(iIdx + sRawJson.length);
        return;
      }
      oNode = oWalker.nextNode();
    }
  };

  const _replaceFencedPdfSpecs = (oRoot) => {
    let bReplacedAny = false;

    oRoot.querySelectorAll("pre code").forEach((oCode) => {
      const oSpec = _parsePdfSpecJson(oCode.textContent) || _parsePdfSpecJson(oCode.innerHTML);
      if (!oSpec) {
        return;
      }

      const oCard = _createPdfAttachmentCard(oSpec);
      const oTarget = oCode.closest(".codeContainer") || oCode.closest("pre");
      if (oTarget && oTarget.parentNode) {
        oTarget.parentNode.replaceChild(oCard, oTarget);
        bReplacedAny = true;
      }
    });

    return bReplacedAny;
  };

  const _replaceUnfencedPdfSpec = (oRoot) => {
    const sFullText = oRoot.textContent || "";
    const sExtractedJson = _extractJsonObjectContainingPages(sFullText);
    const oFallbackSpec = _parsePdfSpecJson(sExtractedJson || sFullText);

    if (!oFallbackSpec) {
      return;
    }

    const oCard = _createPdfAttachmentCard(oFallbackSpec);
    if (sExtractedJson) {
      _removeRawPdfJsonText(oRoot, sExtractedJson);
      oRoot.querySelectorAll("p, pre, .codeContainer").forEach((oEl) => {
        if (!oEl.querySelector(".pdfPreviewCard") && !oEl.textContent.trim()) {
          oEl.remove();
        }
      });
      oRoot.appendChild(oCard);
    } else {
      oRoot.innerHTML = "";
      oRoot.appendChild(oCard);
    }
  };

  const _extractAndReplacePdfSpec = (sHtml) => {
    const oTemp = document.createElement("div");
    oTemp.innerHTML = sHtml;

    const bReplacedFenced = _replaceFencedPdfSpecs(oTemp);
    if (!bReplacedFenced) {
      _replaceUnfencedPdfSpec(oTemp);
    }

    return oTemp.innerHTML;
  };

  const _wrapCodeBlocksInContainers = (sHtml) => {
    const oTemp = document.createElement("div");
    oTemp.innerHTML = sHtml;

    oTemp.querySelectorAll("pre").forEach((oPre) => {
      if (oPre.closest(".codeContainer") || oPre.closest(".pdfPreviewCard")) {
        return;
      }

      const oCode = oPre.querySelector("code");
      const sCodeText = oCode ? oCode.textContent : oPre.textContent;
      if (!sCodeText || !sCodeText.trim()) {
        return;
      }

      const sLangClass = oCode
        ? Array.from(oCode.classList).find((cls) => cls.startsWith("language-")) || ""
        : "";
      const sLangLabel = sLangClass
        ? sLangClass.replace("language-", "").trim().toUpperCase()
        : "CODE";

      const oContainer = document.createElement("div");
      oContainer.className = "codeContainer";

      const oHeader = document.createElement("div");
      oHeader.className = "codeContainerHeader";

      const oLangSpan = document.createElement("span");
      oLangSpan.className = "codeLangLabel";
      oLangSpan.textContent = sLangLabel || "CODE";

      const oCopyBtn = document.createElement("button");
      oCopyBtn.type = "button";
      oCopyBtn.className = "codeCopyBtn";
      oCopyBtn.textContent = "Copy";

      oHeader.appendChild(oLangSpan);
      oHeader.appendChild(oCopyBtn);

      oPre.parentNode.insertBefore(oContainer, oPre);
      oContainer.appendChild(oHeader);
      oContainer.appendChild(oPre);
    });

    return oTemp.innerHTML;
  };

  const _renderMarkdownToHtml = (sNormalized) => {
    if (window.marked && typeof window.marked.parse === "function") {
      let sHtml = window.marked.parse(sNormalized).trim();
      if (!sHtml.startsWith("<")) {
        sHtml = `<p>${_escapeHtml(sHtml)}</p>`;
      }
      return _wrapCodeBlocksInContainers(_extractAndReplacePdfSpec(sHtml));
    }
    return `<p>${_escapeHtml(sNormalized)}</p>`;
  };

  return {
    formattingFileSize(bytes) {
      if (bytes === null || bytes === undefined) {
        return "0 Bytes";
      }

      const sCleanBytes = typeof bytes === "string" ? bytes.replace(/,/g, "") : bytes;
      const nBytes = Number(sCleanBytes);
      if (Number.isNaN(nBytes) || nBytes < 0) {
        return "0 Bytes";
      }

      const k = 1000;
      const dm = 2;
      const iIdx = nBytes === 0 ? 0 : Math.floor(Math.log(nBytes) / Math.log(k));
      return `${parseFloat((nBytes / Math.pow(k, iIdx)).toFixed(dm))} ${SIZE_UNITS[iIdx]}`;
    },

    formattingDate(sDateIso) {
      if (!sDateIso) {
        return "";
      }
      const oDate = new Date(sDateIso);
      if (isNaN(oDate.getTime())) {
        return sDateIso;
      }

      return oDate.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "medium"
      });
    },

    formatMarkdown(sText) {
      if (!sText || typeof sText !== "string") {
        return "";
      }

      const sTrimmed = sText.trim();
      if (/^Error:\s*prediction aborted/i.test(sTrimmed)) {
        const sNotice = `${sTrimmed} — try asking for a specific number of rows (e.g., 5 rows) instead of open-ended random data.`;
        return `<p class="chatErrorNotice">${_escapeHtml(sNotice)}</p>`;
      }

      const sBaseNormalized = sText.replace(/\r\n/g, "\n").trim();
      const bHasPdfSpec = sBaseNormalized.indexOf('"pages"') !== -1;
      const sNormalized = bHasPdfSpec
        ? sBaseNormalized
        : _fenceUnfencedAbap(_normalizeLineBreaks(sBaseNormalized));

      return _renderMarkdownToHtml(sNormalized);
    }
  };
});
