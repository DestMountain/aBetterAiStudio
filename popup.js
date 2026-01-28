(() => {
  const SETTINGS_KEY = "vsInspectSettings";
  const INSTRUCTION_KEY = "vsInspectDraftInstruction";

  const DEFAULT_SETTINGS = {
    enabled: false,
    language: "zh-CN",
    template: "compact", // compact | full
    include: {
      selector: true,
      text: true,
      outerHTML: true,
      styles: false,
      hint: false,
      parent: false,
    },
    defaultScope: "element", // element | similar | global
  };

  const elEnabled = document.getElementById("enabled");
  const elInstruction = document.getElementById("instruction");
  const elLanguage = document.getElementById("language");
  const elTemplate = document.getElementById("template");
  const elDefaultScope = document.getElementById("defaultScope");
  const elIncludeSelector = document.getElementById("includeSelector");
  const elIncludeText = document.getElementById("includeText");
  const elIncludeOuterHTML = document.getElementById("includeOuterHTML");
  const elIncludeStyles = document.getElementById("includeStyles");
  const elIncludeHint = document.getElementById("includeHint");
  const elIncludeParent = document.getElementById("includeParent");
  const elLockedHint = document.getElementById("lockedHint");
  const elStatusText = document.getElementById("statusText");
  const elRecheck = document.getElementById("recheck");

  let settings = structuredClone(DEFAULT_SETTINGS);
  let draftInstruction = "";
  let instructionTimer = null;

  function storageGet(key) {
    return new Promise((resolve) => {
      chrome.storage.sync.get([key], (res) => resolve(res?.[key]));
    });
  }

  function storageSet(value) {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [SETTINGS_KEY]: value }, () => resolve());
    });
  }

  function instructionGet() {
    return new Promise((resolve) => {
      chrome.storage.sync.get([INSTRUCTION_KEY], (res) => resolve(res?.[INSTRUCTION_KEY] || ""));
    });
  }

  function instructionSet(value) {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [INSTRUCTION_KEY]: value }, () => resolve());
    });
  }

  function queryActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs?.[0] || null));
    });
  }

  function sendMessageToActiveTab(message) {
    return queryActiveTab().then((tab) => {
      if (!tab?.id) return null;
      return new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(tab.id, message, (resp) => {
          const err = chrome.runtime.lastError;
          if (err) reject(err);
          else resolve(resp);
        });
      });
    });
  }

  function applyLockedFields() {
    const locked = settings.template === "compact";
    elLockedHint.style.display = locked ? "block" : "none";
    elIncludeSelector.disabled = locked;
    elIncludeText.disabled = locked;
    elIncludeOuterHTML.disabled = locked;
    if (locked) {
      settings.include.selector = true;
      settings.include.text = true;
      settings.include.outerHTML = true;
    }
  }

  function render() {
    elEnabled.checked = Boolean(settings.enabled);
    elLanguage.value = settings.language || "zh-CN";
    elTemplate.value = settings.template || "compact";
    elDefaultScope.value = settings.defaultScope || "element";
    elIncludeSelector.checked = Boolean(settings.include?.selector);
    elIncludeText.checked = Boolean(settings.include?.text);
    elIncludeOuterHTML.checked = Boolean(settings.include?.outerHTML);
    elIncludeStyles.checked = Boolean(settings.include?.styles);
    elIncludeHint.checked = Boolean(settings.include?.hint);
    elIncludeParent.checked = Boolean(settings.include?.parent);
    applyLockedFields();
  }

  async function saveAndNotify() {
    applyLockedFields();
    render();
    await storageSet(settings);
    try {
      await sendMessageToActiveTab({ type: "settingsUpdated", settings });
    } catch {
      // ignore (page might not allow injection)
    }
    await refreshStatus();
  }

  async function saveInstructionAndNotify() {
    const next = (elInstruction.value || "").trim();
    draftInstruction = next;
    await instructionSet(draftInstruction);
    try {
      await sendMessageToActiveTab({ type: "instructionUpdated", instruction: draftInstruction });
    } catch {
      // ignore (page might not allow injection)
    }
  }

  function makeStatusText(status) {
    if (!status) return "未检测到页面脚本。\n可能原因：页面禁止注入（chrome:// / Chrome Web Store）或需要刷新页面。";
    const lines = [];
    lines.push(`页面脚本：已注入`);
    lines.push(`启用：${status.enabled ? "ON" : "OFF"}`);
    lines.push(`选取模式：${status.selectMode ? "ON" : "OFF"}`);
    if (typeof status.iframeCount === "number") {
      lines.push(`iframe：检测到 ${status.iframeCount} 个`);
    }
    if (typeof status.connectedFrames === "number") {
      lines.push(`frame 脚本：已连接 ${status.connectedFrames} 个`);
    }
    if (status.iframeCount > 0 && status.connectedFrames >= 0 && status.connectedFrames < status.iframeCount) {
      lines.push(`提示：部分 iframe 可能未注入（跨域/CSP/尚未加载）。可尝试刷新页面或重新加载扩展。`);
    }
    return lines.join("\n");
  }

  async function refreshStatus() {
    elStatusText.textContent = "检测中…";
    let resp = null;
    try {
      resp = await sendMessageToActiveTab({ type: "ping" });
    } catch {
      resp = null;
    }
    elStatusText.textContent = makeStatusText(resp?.status || null);
  }

  function bindEvents() {
    elEnabled.addEventListener("change", () => {
      settings.enabled = elEnabled.checked;
      void saveAndNotify();
    });

    elInstruction.addEventListener("input", () => {
      if (instructionTimer) clearTimeout(instructionTimer);
      instructionTimer = setTimeout(() => {
        instructionTimer = null;
        void saveInstructionAndNotify();
      }, 250);
    });

    elLanguage.addEventListener("change", () => {
      settings.language = elLanguage.value;
      void saveAndNotify();
    });
    elTemplate.addEventListener("change", () => {
      settings.template = elTemplate.value;
      void saveAndNotify();
    });
    elDefaultScope.addEventListener("change", () => {
      settings.defaultScope = elDefaultScope.value;
      void saveAndNotify();
    });
    elIncludeSelector.addEventListener("change", () => {
      settings.include.selector = elIncludeSelector.checked;
      void saveAndNotify();
    });
    elIncludeText.addEventListener("change", () => {
      settings.include.text = elIncludeText.checked;
      void saveAndNotify();
    });
    elIncludeOuterHTML.addEventListener("change", () => {
      settings.include.outerHTML = elIncludeOuterHTML.checked;
      void saveAndNotify();
    });
    elIncludeStyles.addEventListener("change", () => {
      settings.include.styles = elIncludeStyles.checked;
      void saveAndNotify();
    });
    elIncludeHint.addEventListener("change", () => {
      settings.include.hint = elIncludeHint.checked;
      void saveAndNotify();
    });
    elIncludeParent.addEventListener("change", () => {
      settings.include.parent = elIncludeParent.checked;
      void saveAndNotify();
    });

    elRecheck.addEventListener("click", () => void refreshStatus());
  }

  async function init() {
    const saved = (await storageGet(SETTINGS_KEY)) || null;
    settings = { ...structuredClone(DEFAULT_SETTINGS), ...(saved || {}) };
    settings.include = { ...structuredClone(DEFAULT_SETTINGS.include), ...(saved?.include || {}) };
    draftInstruction = (await instructionGet()) || "";
    render();
    elInstruction.value = draftInstruction;
    bindEvents();
    await refreshStatus();
  }

  void init();
})();
