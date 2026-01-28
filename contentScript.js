(() => {
  const SOURCE = "vs-inspect-ext";
  const ROOT_ID = "vs-inspect-root";
  const STYLE_ID = "vs-inspect-style";
  const SETTINGS_KEY = "vsInspectSettings";
  const INSTRUCTION_KEY = "vsInspectDraftInstruction";

  if (document.getElementById(ROOT_ID)) return;

  const FRAME_ID = `f_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;

  const isTopFrame = (() => {
    try {
      return window.top === window;
    } catch {
      return false;
    }
  })();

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

  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.setAttribute("data-vs-inspect-root", "true");
  root.style.display = "none";
  document.documentElement.appendChild(root);

  const runtime = {
    enabled: false,
    selectMode: false,
    hovered: null,
    selected: null,
  };

  let settings = structuredClone(DEFAULT_SETTINGS);
  let draftInstruction = "";
  let draftInstructionTimer = null;

  const frameRegistry = {
    ids: new Set(),
  };

  function isUiEvent(event) {
    if (!event?.composedPath) return false;
    return event.composedPath().includes(root);
  }

  function isExtensionElement(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el.id === ROOT_ID) return true;
    if (el.closest?.(`#${ROOT_ID}`)) return true;
    if (el.closest?.("[data-vs-inspect-overlay]")) return true;
    return false;
  }

  function ensureHighlightStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const styleTag = document.createElement("style");
    styleTag.id = STYLE_ID;
    styleTag.textContent = `
      [data-vs-inspect-hover="true"] { outline: 2px solid #38bdf8 !important; outline-offset: 2px !important; }
      [data-vs-inspect-selected="true"] { outline: 2px solid #7c3aed !important; outline-offset: 2px !important; }
    `;
    document.head.appendChild(styleTag);
  }

  function clearHover() {
    if (!runtime.hovered) return;
    runtime.hovered.removeAttribute("data-vs-inspect-hover");
    runtime.hovered = null;
  }

  function clearSelected() {
    if (!runtime.selected) return;
    runtime.selected.removeAttribute("data-vs-inspect-selected");
    runtime.selected = null;
  }

  function clearSelection() {
    clearHover();
    clearSelected();
  }

  function setHover(el) {
    if (runtime.hovered === el) return;
    clearHover();
    runtime.hovered = el instanceof Element ? el : null;
    if (runtime.hovered) runtime.hovered.setAttribute("data-vs-inspect-hover", "true");
  }

  function setSelected(el) {
    clearSelected();
    runtime.selected = el instanceof Element ? el : null;
    if (runtime.selected) runtime.selected.setAttribute("data-vs-inspect-selected", "true");
  }

  function getDataHint(el, attr) {
    if (!el) return "";
    const value = el.getAttribute(attr);
    return value || "";
  }

  function findSourceHint(el) {
    const attrs = ["data-source-file", "data-file", "data-component", "data-vs-source", "data-node-id"];
    let cur = el;
    while (cur && cur !== document.documentElement) {
      for (const attr of attrs) {
        const val = getDataHint(cur, attr);
        if (val) return `${attr}: ${val}`;
      }
      cur = cur.parentElement;
    }
    return "unknown";
  }

  function getCssSelector(el) {
    if (!el || !(el instanceof Element)) return "";
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 6) {
      let part = cur.tagName.toLowerCase();
      const classList = Array.from(cur.classList || []).filter(Boolean);
      if (classList.length) part += `.${classList.slice(0, 2).map((c) => CSS.escape(c)).join(".")}`;
      const siblings = Array.from(cur.parentElement ? cur.parentElement.children : []).filter((s) => s.tagName === cur.tagName);
      if (siblings.length > 1) {
        const index = siblings.indexOf(cur) + 1;
        part += `:nth-of-type(${index})`;
      }
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(" > ");
  }

  function getTextHints(el) {
    const visibleTextRaw = ((el.innerText || el.textContent || "") + "").trim();
    const visibleText = visibleTextRaw.replace(/\s+/g, " ").slice(0, 160);

    const attrPairs = [];
    const aria = el.getAttribute("aria-label");
    if (aria) attrPairs.push(`aria-label="${aria}"`);
    const placeholder = el.getAttribute("placeholder");
    if (placeholder) attrPairs.push(`placeholder="${placeholder}"`);
    const title = el.getAttribute("title");
    if (title) attrPairs.push(`title="${title}"`);
    const alt = el.getAttribute("alt");
    if (alt) attrPairs.push(`alt="${alt}"`);
    const name = el.getAttribute("name");
    if (name) attrPairs.push(`name="${name}"`);
    const role = el.getAttribute("role");
    if (role) attrPairs.push(`role="${role}"`);

    const attributesText = attrPairs.join(" ");
    const combined = [visibleText, attributesText].filter(Boolean).join(" | ") || "none";

    return { visibleText: visibleText || "", attributesText: attributesText || "", combined };
  }

  function normalizeHtml(html) {
    return (html || "").replace(/\s+/g, " ").trim();
  }

  function getOuterHTML(el) {
    const maxLen = 2400;
    const raw = normalizeHtml(el?.outerHTML || "");
    if (!raw) return "unknown";
    if (raw.length <= maxLen) return raw;
    return `${raw.slice(0, maxLen)} …(truncated)`;
  }

  function getStyleSnippet(el) {
    if (!el) return "";
    const cs = getComputedStyle(el);
    const props = [
      "display",
      "position",
      "color",
      "background-color",
      "font-size",
      "font-weight",
      "line-height",
      "border",
      "border-radius",
      "padding",
      "margin",
      "width",
      "height",
    ];
    const pairs = props
      .map((p) => `${p}: ${cs.getPropertyValue(p).trim()}`)
      .filter((line) => !line.endsWith(":"));
    return pairs.join("; ");
  }

  function getParentContext(el) {
    const parent = el?.parentElement;
    if (!parent) return "";
    const selector = getCssSelector(parent) || parent.tagName?.toLowerCase?.() || "unknown";
    const outerHTML = getOuterHTML(parent);
    return `parent selector: ${selector}\nparent outerHTML: ${outerHTML}`;
  }

  function buildSelectionSnapshot() {
    const el = runtime.selected;
    if (!el) return null;
    const selector = getCssSelector(el) || "unknown";
    const tag = el.tagName ? el.tagName.toLowerCase() : "unknown";
    const hint = findSourceHint(el);
    const textHints = getTextHints(el);
    const outerHTML = getOuterHTML(el);
    const styles = getStyleSnippet(el);
    const parent = getParentContext(el);
    return {
      frameId: FRAME_ID,
      inIframe: !isTopFrame,
      selector,
      tag,
      hint,
      text: textHints.combined,
      visibleText: textHints.visibleText || "",
      attributesText: textHints.attributesText || "",
      outerHTML,
      styles,
      parent,
    };
  }

  function relayToChildFrames(message) {
    const frames = document.querySelectorAll("iframe");
    for (const f of frames) {
      try {
        f.contentWindow?.postMessage(message, "*");
      } catch {
        // ignore
      }
    }
  }

  function readDraftInstruction() {
    return new Promise((resolve) => {
      chrome.storage.sync.get([INSTRUCTION_KEY], (res) => resolve(res?.[INSTRUCTION_KEY] || ""));
    });
  }

  function persistDraftInstructionDebounced(value) {
    if (draftInstructionTimer) clearTimeout(draftInstructionTimer);
    draftInstructionTimer = setTimeout(() => {
      draftInstructionTimer = null;
      chrome.storage.sync.set({ [INSTRUCTION_KEY]: value });
    }, 300);
  }

  function setDraftInstruction(value, { persist } = {}) {
    draftInstruction = (value || "").toString();
    if (persist) persistDraftInstructionDebounced(draftInstruction);
    if (isTopFrame && topUi.ready) {
      topUi.els.instruction.value = draftInstruction;
      if (!topUi.promptEdited) syncPromptIfVisible({ force: true });
    }
  }

  function setRuntimeState(next) {
    const nextEnabled = Boolean(next.enabled);
    const nextSelectMode = Boolean(next.selectMode);

    const enabledChanged = runtime.enabled !== nextEnabled;
    runtime.enabled = nextEnabled;
    runtime.selectMode = nextSelectMode;

    if (!runtime.selectMode) clearHover();
    if (!runtime.enabled) clearSelection();
    if (enabledChanged && runtime.enabled) ensureHighlightStyle();
  }

  function broadcastRuntimeState() {
    const msg = { source: SOURCE, type: "setRuntimeState", enabled: runtime.enabled, selectMode: runtime.selectMode };
    relayToChildFrames(msg);
  }

  function broadcastClearSelection(exceptFrameId) {
    const msg = { source: SOURCE, type: "clearSelection", exceptFrameId: exceptFrameId || null };
    relayToChildFrames(msg);
  }

  function normalizeSettings(saved) {
    const base = structuredClone(DEFAULT_SETTINGS);
    const merged = { ...base, ...(saved || {}) };
    merged.include = { ...base.include, ...(saved?.include || {}) };
    if (!["zh-CN", "en"].includes(merged.language)) merged.language = "zh-CN";
    if (!["compact", "full"].includes(merged.template)) merged.template = "compact";
    if (!["element", "similar", "global"].includes(merged.defaultScope)) merged.defaultScope = "element";
    return merged;
  }

  function readSettings() {
    return new Promise((resolve) => {
      chrome.storage.sync.get([SETTINGS_KEY], (res) => {
        resolve(res?.[SETTINGS_KEY] || null);
      });
    });
  }

  function applySettings(next) {
    settings = normalizeSettings(next);
    setRuntimeState({ enabled: settings.enabled, selectMode: runtime.selectMode && settings.enabled });
    if (isTopFrame) ensureTopUi();
    if (isTopFrame) renderTopUi();
    if (isTopFrame) broadcastRuntimeState();
  }

  const i18n = {
    "zh-CN": {
      on: "ON",
      off: "OFF",
      selectStart: "开始选取",
      selectStop: "停止选取",
      clear: "清除",
      copy: "复制",
      copied: "已复制，去粘贴即可",
      copiedTarget: "已复制目标信息（请补充修改指令）",
      copyFailed: "复制失败，请重试",
      needInstruction: "请先输入修改指令。",
      needSelection: "请先选中页面元素。",
      collapsedNoSelection: "未选中",
      collapsedSelected: "已选中",
      collapsedSelecting: "选取中",
      instructionLabel: "修改指令 *",
      scopeLabel: "作用范围",
      scopeElement: "仅此元素",
      scopeSimilar: "同类元素",
      scopeGlobal: "全局",
      promptDebug: "查看/编辑 Prompt（调试）",
      resetPrompt: "重置 Prompt",
      copySelector: "复制 selector",
      copyOuterHTML: "复制 outerHTML",
      selectedLabel: "已选中",
    },
    en: {
      on: "ON",
      off: "OFF",
      selectStart: "Pick",
      selectStop: "Stop",
      clear: "Clear",
      copy: "Copy",
      copied: "Copied. Paste it anywhere.",
      copiedTarget: "Copied target info (add instruction).",
      copyFailed: "Copy failed. Please try again.",
      needInstruction: "Please enter an instruction.",
      needSelection: "Please select an element first.",
      collapsedNoSelection: "No selection",
      collapsedSelected: "Selected",
      collapsedSelecting: "Picking",
      instructionLabel: "Instruction *",
      scopeLabel: "Scope",
      scopeElement: "Element",
      scopeSimilar: "Similar",
      scopeGlobal: "Global",
      promptDebug: "View/Edit Prompt (Debug)",
      resetPrompt: "Reset Prompt",
      copySelector: "Copy selector",
      copyOuterHTML: "Copy outerHTML",
      selectedLabel: "Selected",
    },
  };

  function t(key) {
    const lang = settings.language || "zh-CN";
    return i18n[lang]?.[key] || i18n["zh-CN"][key] || key;
  }

  function scopeLabel(scope) {
    if (scope === "similar") return t("scopeSimilar");
    if (scope === "global") return t("scopeGlobal");
    return t("scopeElement");
  }

  function summarizeSelection(selection) {
    if (!selection) return "";
    const text = selection.visibleText || selection.attributesText || selection.text || "";
    const snippet = text ? ` · “${text.slice(0, 40)}”` : "";
    return `${selection.tag || "element"}${snippet}`;
  }

  function shouldInclude(field) {
    if (settings.template === "compact") {
      return ["selector", "text", "outerHTML"].includes(field);
    }
    return Boolean(settings.include?.[field]);
  }

  function buildPrompt({ selection, instruction, scope }) {
    const lines = [];
    const lang = settings.language || "zh-CN";
    const scopeText = scopeLabel(scope);

    if (lang === "en") {
      lines.push("You are a frontend editing assistant. Only change the specified target/scope, and avoid unrelated changes.");
      lines.push(`Scope: ${scopeText}`);
      lines.push("Instruction:");
      lines.push(instruction);
      lines.push("");
      lines.push("Target:");
      if (shouldInclude("selector")) lines.push(`CSS selector: ${selection.selector || "unknown"}`);
      if (shouldInclude("text")) lines.push(`Text/attrs: ${selection.text || "none"}`);
      if (shouldInclude("outerHTML")) {
        lines.push("outerHTML:");
        lines.push(selection.outerHTML || "unknown");
      }
      if (shouldInclude("styles") && selection.styles) lines.push(`Styles: ${selection.styles}`);
      if (shouldInclude("parent") && selection.parent) {
        lines.push("");
        lines.push("Context:");
        lines.push(selection.parent);
      }
      if (shouldInclude("hint") && selection.hint) lines.push(`Hint: ${selection.hint}`);
      if (selection.inIframe) lines.push("Note: The element may be inside an iframe.");
      return lines.filter(Boolean).join("\n");
    }

    lines.push("你是一个前端修改助手，只在指定范围内修改，不要影响其它内容。");
    lines.push(`作用范围：${scopeText}`);
    lines.push("修改指令：");
    lines.push(instruction);
    lines.push("");
    lines.push("目标信息：");
    if (shouldInclude("selector")) lines.push(`CSS selector: ${selection.selector || "unknown"}`);
    if (shouldInclude("text")) lines.push(`文本/关键属性: ${selection.text || "none"}`);
    if (shouldInclude("outerHTML")) {
      lines.push("outerHTML:");
      lines.push(selection.outerHTML || "unknown");
    }
    if (shouldInclude("styles") && selection.styles) lines.push(`样式摘要: ${selection.styles}`);
    if (shouldInclude("parent") && selection.parent) {
      lines.push("");
      lines.push("上下文：");
      lines.push(selection.parent);
    }
    if (shouldInclude("hint") && selection.hint) lines.push(`来源线索: ${selection.hint}`);
    if (selection.inIframe) lines.push("备注：该元素可能位于 iframe 内。");
    return lines.filter(Boolean).join("\n");
  }

  function buildTargetOnlyPrompt({ selection, scope }) {
    const lines = [];
    const lang = settings.language || "zh-CN";
    const scopeText = scopeLabel(scope);

    if (lang === "en") {
      lines.push(`Scope: ${scopeText}`);
      lines.push("");
      lines.push("Target:");
      if (shouldInclude("selector")) lines.push(`CSS selector: ${selection.selector || "unknown"}`);
      if (shouldInclude("text")) lines.push(`Text/attrs: ${selection.text || "none"}`);
      if (shouldInclude("outerHTML")) {
        lines.push("outerHTML:");
        lines.push(selection.outerHTML || "unknown");
      }
      if (shouldInclude("styles") && selection.styles) lines.push(`Styles: ${selection.styles}`);
      if (shouldInclude("parent") && selection.parent) {
        lines.push("");
        lines.push("Context:");
        lines.push(selection.parent);
      }
      if (shouldInclude("hint") && selection.hint) lines.push(`Hint: ${selection.hint}`);
      if (selection.inIframe) lines.push("Note: The element may be inside an iframe.");
      lines.push("");
      lines.push("Instruction:");
      lines.push("<fill in your instruction here>");
      return lines.filter(Boolean).join("\n");
    }

    lines.push(`作用范围：${scopeText}`);
    lines.push("");
    lines.push("目标信息：");
    if (shouldInclude("selector")) lines.push(`CSS selector: ${selection.selector || "unknown"}`);
    if (shouldInclude("text")) lines.push(`文本/关键属性: ${selection.text || "none"}`);
    if (shouldInclude("outerHTML")) {
      lines.push("outerHTML:");
      lines.push(selection.outerHTML || "unknown");
    }
    if (shouldInclude("styles") && selection.styles) lines.push(`样式摘要: ${selection.styles}`);
    if (shouldInclude("parent") && selection.parent) {
      lines.push("");
      lines.push("上下文：");
      lines.push(selection.parent);
    }
    if (shouldInclude("hint") && selection.hint) lines.push(`来源线索: ${selection.hint}`);
    if (selection.inIframe) lines.push("备注：该元素可能位于 iframe 内。");
    lines.push("");
    lines.push("修改指令：");
    lines.push("<请在此填写你的修改指令>");
    return lines.filter(Boolean).join("\n");
  }

  function copyText(text) {
    return navigator.clipboard.writeText(text).catch(() => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "true");
      ta.style.position = "fixed";
      ta.style.left = "-99999px";
      ta.style.top = "-99999px";
      document.documentElement.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    });
  }

  // Top-frame UI
  const topUi = {
    ready: false,
    shadow: null,
    expanded: false,
    selection: null,
    instruction: "",
    scope: null,
    promptOpen: false,
    promptEdited: false,
    promptText: "",
    els: {},
    toastTimer: null,
  };

  function notifyTopToast(text) {
    if (!text) return;
    if (isTopFrame) {
      toast(text);
      return;
    }
    try {
      window.top.postMessage({ source: SOURCE, type: "toast", text }, "*");
    } catch {
      // ignore
    }
  }

  function autoCopyAfterSelection(selection) {
    if (!runtime.enabled || !selection) return;
    const scope = isTopFrame ? topUi.scope || settings.defaultScope : settings.defaultScope;
    const instruction = (draftInstruction || "").trim();
    const text = instruction
      ? buildPrompt({ selection, instruction, scope })
      : buildTargetOnlyPrompt({ selection, scope });
    const toastText = instruction ? t("copied") : t("copiedTarget");
    void copyText(text).then(
      () => notifyTopToast(toastText),
      () => notifyTopToast(t("copyFailed")),
    );
  }

  function ensureTopUi() {
    if (!isTopFrame || topUi.ready) return;
    topUi.ready = true;
    root.style.display = "block";

    topUi.shadow = root.attachShadow({ mode: "open" });
    topUi.shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .dock {
          position: fixed;
          right: 16px;
          bottom: 16px;
          z-index: 2147483647;
          font-family: "Inter", "PingFang SC", "Microsoft YaHei", sans-serif;
        }
        .bar {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 12px;
          border-radius: 999px;
          background: #111827;
          color: #e5e7eb;
          border: 1px solid #1f2937;
          box-shadow: 0 12px 24px rgba(0, 0, 0, 0.25);
        }
        .status {
          max-width: 220px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 12px;
          color: #cbd5e1;
        }
        .pill {
          border: 1px solid #334155;
          background: #0b1120;
          color: #e2e8f0;
          border-radius: 999px;
          padding: 6px 10px;
          font-size: 12px;
          cursor: pointer;
          user-select: none;
        }
        .pill.primary {
          border-color: #2563eb;
          background: #1d4ed8;
          color: #eff6ff;
        }
        .pill.danger {
          border-color: #7c3aed;
          background: rgba(124, 58, 237, 0.22);
          color: #f5f3ff;
        }
        .pill:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .chev {
          border: none;
          background: transparent;
          color: #94a3b8;
          cursor: pointer;
          padding: 2px 4px;
          font-size: 12px;
        }
        .panel {
          margin-top: 10px;
          width: 360px;
          padding: 12px;
          background: #0f172a;
          color: #e2e8f0;
          border-radius: 16px;
          border: 1px solid #1f2937;
          box-shadow: 0 16px 32px rgba(0, 0, 0, 0.35);
          display: none;
        }
        .panel.open { display: block; }
        .panelHeader {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 14px;
          font-weight: 700;
          margin-bottom: 10px;
        }
        .close {
          border: none;
          background: transparent;
          color: #94a3b8;
          cursor: pointer;
          padding: 4px 6px;
        }
        .field {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-bottom: 10px;
        }
        .label {
          font-size: 12px;
          color: #94a3b8;
        }
        textarea {
          resize: vertical;
          min-height: 64px;
          border-radius: 12px;
          border: 1px solid #334155;
          padding: 8px;
          background: #0b1120;
          color: #e2e8f0;
          font-size: 12px;
          font-family: inherit;
        }
        .meta {
          font-size: 12px;
          color: #cbd5e1;
          background: rgba(2, 6, 23, 0.55);
          border: 1px solid #1f2937;
          border-radius: 12px;
          padding: 8px;
          white-space: pre-wrap;
        }
        .scopeRow {
          display: flex;
          gap: 10px;
          align-items: center;
          flex-wrap: wrap;
          font-size: 12px;
          color: #cbd5e1;
        }
        .scopeRow label { display: inline-flex; gap: 6px; align-items: center; }
        .btnRow { display: flex; gap: 8px; margin-top: 4px; }
        details {
          border: 1px solid #1f2937;
          border-radius: 12px;
          padding: 10px;
          background: rgba(2, 6, 23, 0.25);
          margin-top: 10px;
        }
        summary { cursor: pointer; font-size: 12px; color: #cbd5e1; }
        .toast {
          margin-top: 10px;
          font-size: 12px;
          color: #e2e8f0;
          background: rgba(30, 41, 59, 0.85);
          border: 1px solid #334155;
          border-radius: 12px;
          padding: 8px 10px;
          display: none;
          white-space: pre-wrap;
        }
        .toast.show { display: block; }
        .tinyRow { display: flex; gap: 8px; margin-top: 8px; }
        .tinyRow .pill { flex: 1; padding: 6px 10px; }
      </style>
      <div class="dock" data-vs-inspect-overlay="true">
        <div class="bar" data-role="bar">
          <button class="chev" data-action="toggleExpand" type="button">▴</button>
          <div class="status" data-role="status"></div>
          <button class="pill danger" data-action="toggleSelect" type="button"></button>
          <button class="pill" data-action="clear" type="button"></button>
          <button class="pill primary" data-action="copy" type="button"></button>
        </div>

        <div class="panel" data-role="panel">
          <div class="panelHeader">
            <span>VS Inspect</span>
            <button class="close" data-action="toggleExpand" type="button">✕</button>
          </div>

          <div class="field">
            <div class="label" data-role="selectedLabel"></div>
            <div class="meta" data-role="selectionMeta"></div>
          </div>

          <div class="field">
            <div class="label" data-role="instructionLabel"></div>
            <textarea data-role="instruction" placeholder="例如：将按钮改为紫色，文字保持一行"></textarea>
          </div>

          <div class="field">
            <div class="label" data-role="scopeLabel"></div>
            <div class="scopeRow" data-role="scopeRow">
              <label><input type="radio" name="vs_inspect_scope" value="element" /> <span data-role="scopeElement"></span></label>
              <label><input type="radio" name="vs_inspect_scope" value="similar" /> <span data-role="scopeSimilar"></span></label>
              <label><input type="radio" name="vs_inspect_scope" value="global" /> <span data-role="scopeGlobal"></span></label>
            </div>
          </div>

          <div class="btnRow">
            <button class="pill danger" data-action="toggleSelect" type="button"></button>
            <button class="pill" data-action="clear" type="button"></button>
            <button class="pill primary" data-action="copy" type="button"></button>
          </div>

          <details data-role="promptDetails">
            <summary data-role="promptSummary"></summary>
            <div class="field" style="margin-top: 10px;">
              <div class="label">Prompt</div>
              <textarea data-role="prompt"></textarea>
              <div class="tinyRow">
                <button class="pill" data-action="resetPrompt" type="button"></button>
                <button class="pill primary" data-action="copy" type="button"></button>
              </div>
              <div class="tinyRow">
                <button class="pill" data-action="copySelector" type="button"></button>
                <button class="pill" data-action="copyOuterHTML" type="button"></button>
              </div>
            </div>
          </details>

          <div class="toast" data-role="toast"></div>
        </div>
      </div>
    `;

    const $ = (sel) => topUi.shadow.querySelector(sel);
    topUi.els = {
      status: $("[data-role='status']"),
      panel: $("[data-role='panel']"),
      selectionMeta: $("[data-role='selectionMeta']"),
      instruction: $("[data-role='instruction']"),
      toast: $("[data-role='toast']"),
      promptDetails: $("[data-role='promptDetails']"),
      promptSummary: $("[data-role='promptSummary']"),
      prompt: $("[data-role='prompt']"),
      labels: {
        selected: $("[data-role='selectedLabel']"),
        instruction: $("[data-role='instructionLabel']"),
        scope: $("[data-role='scopeLabel']"),
        scopeElement: $("[data-role='scopeElement']"),
        scopeSimilar: $("[data-role='scopeSimilar']"),
        scopeGlobal: $("[data-role='scopeGlobal']"),
      },
      scopeRadios: Array.from(topUi.shadow.querySelectorAll("input[name='vs_inspect_scope']")),
      btns: Array.from(topUi.shadow.querySelectorAll("[data-action]")),
      expandBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='toggleExpand']")),
      toggleSelectBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='toggleSelect']")),
      clearBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='clear']")),
      copyBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='copy']")),
      resetPromptBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='resetPrompt']")),
      copySelectorBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='copySelector']")),
      copyOuterHTMLBtns: Array.from(topUi.shadow.querySelectorAll("[data-action='copyOuterHTML']")),
    };

    for (const btn of topUi.els.expandBtns) {
      btn.addEventListener("click", () => {
        topUi.expanded = !topUi.expanded;
        topUi.promptEdited = false;
        renderTopUi();
      });
    }

    for (const btn of topUi.els.toggleSelectBtns) {
      btn.addEventListener("click", () => {
        if (!runtime.enabled) return;
        runtime.selectMode = !runtime.selectMode;
        if (!runtime.selectMode) clearHover();
        broadcastRuntimeState();
        renderTopUi();
      });
    }

    for (const btn of topUi.els.clearBtns) {
      btn.addEventListener("click", () => clearAndStopEverywhere());
    }

    for (const btn of topUi.els.copyBtns) {
      btn.addEventListener("click", () => void handleCopy());
    }

    topUi.els.instruction.addEventListener("input", () => {
      draftInstruction = topUi.els.instruction.value;
      persistDraftInstructionDebounced(draftInstruction);
      if (!topUi.promptEdited) syncPromptIfVisible();
    });

    for (const radio of topUi.els.scopeRadios) {
      radio.addEventListener("change", () => {
        if (radio.checked) topUi.scope = radio.value;
        if (!topUi.promptEdited) syncPromptIfVisible();
        renderTopUi();
      });
    }

    topUi.els.prompt.addEventListener("input", () => {
      topUi.promptEdited = true;
      topUi.promptText = topUi.els.prompt.value;
    });

    topUi.els.promptDetails.addEventListener("toggle", () => {
      topUi.promptOpen = topUi.els.promptDetails.open;
      if (topUi.promptOpen) syncPromptIfVisible({ force: true });
    });

    for (const btn of topUi.els.resetPromptBtns) {
      btn.addEventListener("click", () => {
        topUi.promptEdited = false;
        syncPromptIfVisible({ force: true });
        toast(t("resetPrompt"));
      });
    }

    for (const btn of topUi.els.copySelectorBtns) {
      btn.addEventListener("click", () => {
        if (!topUi.selection?.selector) return;
        void copyText(topUi.selection.selector).then(() => toast(t("copied")));
      });
    }

    for (const btn of topUi.els.copyOuterHTMLBtns) {
      btn.addEventListener("click", () => {
        if (!topUi.selection?.outerHTML) return;
        void copyText(topUi.selection.outerHTML).then(() => toast(t("copied")));
      });
    }

    topUi.els.instruction.value = draftInstruction;
  }

  function toast(text) {
    if (!isTopFrame || !topUi.ready) return;
    if (!text) return;
    if (topUi.toastTimer) clearTimeout(topUi.toastTimer);
    topUi.els.toast.textContent = text;
    topUi.els.toast.classList.add("show");
    topUi.toastTimer = setTimeout(() => {
      topUi.els.toast.classList.remove("show");
      topUi.toastTimer = null;
    }, 1600);
  }

  function selectionMetaText(selection) {
    if (!selection) return t("collapsedNoSelection");
    const lines = [];
    lines.push(summarizeSelection(selection) || t("collapsedSelected"));
    if (selection.selector) lines.push(`selector: ${selection.selector}`);
    if (selection.text) lines.push(`text: ${selection.text}`);
    return lines.join("\n");
  }

  function statusText() {
    if (!runtime.enabled) return "";
    const bits = [];
    if (runtime.selectMode) bits.push(t("collapsedSelecting"));
    if (topUi.selection) bits.push(`${t("collapsedSelected")}: ${summarizeSelection(topUi.selection)}`);
    else bits.push(t("collapsedNoSelection"));
    return bits.join(" · ");
  }

  function syncPromptIfVisible({ force } = {}) {
    if (!isTopFrame || !topUi.ready) return;
    if (!topUi.els.promptDetails.open) return;
    if (topUi.promptEdited && !force) return;
    const selection = topUi.selection;
    if (!selection) return;
    const instruction = (topUi.els.instruction.value || "").trim();
    const scope = topUi.scope || settings.defaultScope;
    topUi.promptText = instruction
      ? buildPrompt({ selection, instruction, scope })
      : buildTargetOnlyPrompt({ selection, scope });
    topUi.els.prompt.value = topUi.promptText;
  }

  function renderTopUi() {
    if (!isTopFrame || !topUi.ready) return;

    if (!runtime.enabled) {
      root.style.display = "none";
      return;
    }
    root.style.display = "block";

    if (!topUi.scope) topUi.scope = settings.defaultScope || "element";
    for (const radio of topUi.els.scopeRadios) {
      radio.checked = radio.value === topUi.scope;
    }

    topUi.els.panel.classList.toggle("open", topUi.expanded);
    topUi.els.status.textContent = statusText();
    topUi.els.selectionMeta.textContent = selectionMetaText(topUi.selection);

    topUi.els.labels.selected.textContent = t("selectedLabel");
    topUi.els.labels.instruction.textContent = t("instructionLabel");
    topUi.els.labels.scope.textContent = t("scopeLabel");
    topUi.els.labels.scopeElement.textContent = t("scopeElement");
    topUi.els.labels.scopeSimilar.textContent = t("scopeSimilar");
    topUi.els.labels.scopeGlobal.textContent = t("scopeGlobal");

    const selectLabel = runtime.selectMode ? t("selectStop") : t("selectStart");
    const copyLabel = t("copy");
    const clearLabel = t("clear");
    for (const btn of topUi.els.toggleSelectBtns) btn.textContent = selectLabel;
    for (const btn of topUi.els.copyBtns) btn.textContent = copyLabel;
    for (const btn of topUi.els.clearBtns) btn.textContent = clearLabel;
    for (const btn of topUi.els.resetPromptBtns) btn.textContent = t("resetPrompt");
    for (const btn of topUi.els.copySelectorBtns) btn.textContent = t("copySelector");
    for (const btn of topUi.els.copyOuterHTMLBtns) btn.textContent = t("copyOuterHTML");
    topUi.els.promptSummary.textContent = t("promptDebug");

    const canCopy = Boolean(topUi.selection);
    for (const btn of topUi.els.copyBtns) btn.disabled = !canCopy;
  }

  function handleSelectionSnapshot(selection) {
    if (!isTopFrame) return;
    topUi.selection = selection || null;
    if (!topUi.promptEdited) syncPromptIfVisible();
    renderTopUi();
  }

  function clearAndStopEverywhere() {
    clearSelection();
    if (isTopFrame) {
      topUi.selection = null;
      topUi.promptEdited = false;
      topUi.promptText = "";
      runtime.selectMode = false;
      broadcastRuntimeState();
      broadcastClearSelection(null);
      renderTopUi();
    } else {
      try {
        window.top.postMessage({ source: SOURCE, type: "requestClearAndStop" }, "*");
      } catch {
        // ignore
      }
    }
  }

  async function handleCopy() {
    if (!isTopFrame) return;
    if (!topUi.selection) {
      toast(t("needSelection"));
      return;
    }

    let prompt = "";
    const editedPrompt = topUi.els.promptDetails.open && topUi.promptEdited ? (topUi.els.prompt.value || "").trim() : "";
    if (editedPrompt) {
      prompt = editedPrompt;
    } else {
      const instruction = (topUi.els.instruction.value || "").trim();
      const scope = topUi.scope || settings.defaultScope;
      prompt = instruction
        ? buildPrompt({ selection: topUi.selection, instruction, scope })
        : buildTargetOnlyPrompt({ selection: topUi.selection, scope });
      topUi.promptText = prompt;
      if (topUi.els.promptDetails.open && !topUi.promptEdited) topUi.els.prompt.value = prompt;
    }

    await copyText(prompt).then(
      () => toast(editedPrompt || (topUi.els.instruction.value || "").trim() ? t("copied") : t("copiedTarget")),
      () => toast(t("copyFailed")),
    );
  }

  // Frame listeners (run in every frame)
  document.addEventListener(
    "mousemove",
    (event) => {
      if (!runtime.enabled || !runtime.selectMode) return;
      if (isUiEvent(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || isExtensionElement(target)) return;
      setHover(target);
    },
    true,
  );

  document.addEventListener(
    "click",
    (event) => {
      if (!runtime.enabled || !runtime.selectMode) return;
      if (isUiEvent(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || isExtensionElement(target)) return;
      event.preventDefault();
      event.stopPropagation();

      setSelected(target);

      const selection = buildSelectionSnapshot();
      if (!selection) return;

      if (isTopFrame) {
        broadcastClearSelection(selection.frameId);
        handleSelectionSnapshot(selection);
        autoCopyAfterSelection(selection);
        return;
      }

      autoCopyAfterSelection(selection);
      try {
        window.top.postMessage({ source: SOURCE, type: "selection", selection }, "*");
      } catch {
        // ignore
      }
    },
    true,
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (!runtime.enabled) return;
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      clearAndStopEverywhere();
    },
    true,
  );

  // Cross-frame messaging
  window.addEventListener("message", (ev) => {
    const msg = ev?.data;
    if (!msg || msg.source !== SOURCE) return;

    if (msg.type === "setRuntimeState") {
      setRuntimeState({ enabled: msg.enabled, selectMode: msg.selectMode });
      relayToChildFrames(msg);
      if (isTopFrame) renderTopUi();
      return;
    }

    if (msg.type === "setDraftInstruction") {
      setDraftInstruction(msg.instruction || "");
      relayToChildFrames(msg);
      return;
    }

    if (msg.type === "clearSelection") {
      if (msg.exceptFrameId && msg.exceptFrameId === FRAME_ID) return;
      clearSelection();
      relayToChildFrames(msg);
      return;
    }

    if (!isTopFrame) return;

    if (msg.type === "toast") {
      toast(msg.text);
      return;
    }

    if (msg.type === "selection") {
      clearSelection();
      const selection = msg.selection;
      if (selection?.frameId) broadcastClearSelection(selection.frameId);
      else broadcastClearSelection(null);
      handleSelectionSnapshot(selection);
      return;
    }

    if (msg.type === "requestClearAndStop") {
      clearAndStopEverywhere();
      return;
    }

    if (msg.type === "frameReady") {
      frameRegistry.ids.add(msg.frameId);
      try {
        ev.source?.postMessage(
          { source: SOURCE, type: "setRuntimeState", enabled: runtime.enabled, selectMode: runtime.selectMode },
          "*",
        );
        ev.source?.postMessage({ source: SOURCE, type: "setDraftInstruction", instruction: draftInstruction }, "*");
      } catch {
        // ignore
      }
      return;
    }
  });

  // Child frame ready
  if (!isTopFrame) {
    try {
      window.top.postMessage({ source: SOURCE, type: "frameReady", frameId: FRAME_ID }, "*");
    } catch {
      // ignore
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "ping") {
      const iframeCount = isTopFrame ? document.querySelectorAll("iframe").length : 0;
      const connectedFrames = isTopFrame ? frameRegistry.ids.size : 0;
      sendResponse({
        status: {
          enabled: runtime.enabled,
          selectMode: runtime.selectMode,
          iframeCount,
          connectedFrames,
        },
      });
      return;
    }

    if (msg?.type === "settingsUpdated") {
      applySettings(msg.settings || null);
      const iframeCount = isTopFrame ? document.querySelectorAll("iframe").length : 0;
      const connectedFrames = isTopFrame ? frameRegistry.ids.size : 0;
      sendResponse({
        ok: true,
        status: {
          enabled: runtime.enabled,
          selectMode: runtime.selectMode,
          iframeCount,
          connectedFrames,
        },
      });
      return;
    }

    if (msg?.type === "instructionUpdated") {
      setDraftInstruction(msg.instruction || "");
      relayToChildFrames({ source: SOURCE, type: "setDraftInstruction", instruction: draftInstruction });
      sendResponse({ ok: true });
      return;
    }
  });

  void Promise.all([readSettings(), readDraftInstruction()]).then(([saved, instruction]) => {
    setDraftInstruction(instruction || "");
    applySettings(saved);
    if (!isTopFrame) return;
    // Keep top-frame UI hidden until enabled
    if (!runtime.enabled) root.style.display = "none";
  });
})();
