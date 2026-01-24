(() => {
  const SOURCE = "vs-ai-studio-ext";
  const ROOT_ID = "vs-ai-studio-extension-root";
  if (document.getElementById(ROOT_ID)) return;

  const isTopFrame = (() => {
    try {
      return window.top === window;
    } catch {
      return false;
    }
  })();

  // Marker (created in every frame to avoid double-init)
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.setAttribute("data-vs-ai-studio-ext-root", "true");
  root.style.display = "none";
  document.documentElement.appendChild(root);

  const state = {
    selectMode: false,
    annotateMode: false,
    hovered: null,
    selected: null,
    rect: null,
    dragStart: null,
  };

  let selectionSnapshot = null;
  let rectOverlay = null;
  let rectEl = null;
  let onSelection = null;

  function isUiEvent(event) {
    if (!event?.composedPath) return false;
    return event.composedPath().includes(root);
  }

  function isExtensionElement(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el.id === ROOT_ID) return true;
    if (el.closest?.(`#${ROOT_ID}`)) return true;
    if (el.closest?.("[data-vs-ai-studio-ext-overlay]")) return true;
    return false;
  }

  function ensureHighlightStyle() {
    const id = "vs-ai-studio-extension-style";
    if (document.getElementById(id)) return;
    const styleTag = document.createElement("style");
    styleTag.id = id;
    styleTag.textContent = `
      [data-vs-ai-studio-hover] { outline: 2px solid #38bdf8 !important; outline-offset: 2px !important; }
      [data-vs-ai-studio-selected] { outline: 2px solid #7c3aed !important; outline-offset: 2px !important; }
    `;
    document.head.appendChild(styleTag);
  }

  function ensureRectOverlay() {
    if (rectOverlay) return;
    rectOverlay = document.createElement("div");
    rectOverlay.setAttribute("data-vs-ai-studio-ext-overlay", "true");
    rectOverlay.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      pointer-events: none;
      display: none;
    `;
    rectEl = document.createElement("div");
    rectEl.style.cssText = `
      position: absolute;
      border: 2px dashed rgba(124, 58, 237, 0.85);
      background: rgba(124, 58, 237, 0.18);
      border-radius: 10px;
      left: 0;
      top: 0;
      width: 0;
      height: 0;
    `;
    rectOverlay.appendChild(rectEl);
    document.documentElement.appendChild(rectOverlay);
  }

  function showRect(rect) {
    ensureRectOverlay();
    rectOverlay.style.display = "block";
    rectEl.style.left = `${rect.x}px`;
    rectEl.style.top = `${rect.y}px`;
    rectEl.style.width = `${rect.w}px`;
    rectEl.style.height = `${rect.h}px`;
  }

  function hideRect() {
    if (!rectOverlay) return;
    rectOverlay.style.display = "none";
  }

  function clearHover() {
    if (state.hovered) {
      state.hovered.removeAttribute("data-vs-ai-studio-hover");
      state.hovered = null;
    }
  }

  function clearSelected() {
    if (state.selected) {
      state.selected.removeAttribute("data-vs-ai-studio-selected");
    }
  }

  function setSelected(el) {
    clearSelected();
    state.selected = el instanceof Element ? el : null;
    if (state.selected) state.selected.setAttribute("data-vs-ai-studio-selected", "true");
  }

  function setHover(el) {
    if (state.hovered === el) return;
    clearHover();
    state.hovered = el instanceof Element ? el : null;
    if (state.hovered) state.hovered.setAttribute("data-vs-ai-studio-hover", "true");
  }

  function getDataHint(el, attr) {
    if (!el) return "";
    const value = el.getAttribute(attr);
    if (value) return value;
    return "";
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

  function rectFromElement(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }

  function buildSelectionSnapshot() {
    const el = state.selected;
    const rect = state.rect || rectFromElement(el);
    const selector = getCssSelector(el);
    const tag = el ? el.tagName.toLowerCase() : "unknown";
    const hint = el ? findSourceHint(el) : "unknown";
    const textPreview = el ? (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120) : "";

    const id = el?.id ? `#${el.id}` : "";
    const classList = el ? Array.from(el.classList || []).slice(0, 4).join(".") : "";
    const classes = classList ? `.${classList}` : "";

    const metaLines = [];
    if (el) {
      metaLines.push(`元素: ${tag}${id}${classes}`);
      if (textPreview) metaLines.push(`文本: ${textPreview.slice(0, 60)}`);
    }
    if (rect) metaLines.push(`矩形(px): ${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.w)}x${Math.round(rect.h)}`);

    return {
      frameUrl: location.href,
      selector: selector || "unknown",
      tag,
      hint,
      textPreview: textPreview || "none",
      rect,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      meta: metaLines.join("\n") || "尚未选择",
    };
  }

  function setModes({ selectMode, annotateMode }) {
    state.selectMode = Boolean(selectMode);
    state.annotateMode = Boolean(annotateMode);
    if (state.selectMode && state.annotateMode) state.selectMode = false;
    if (!state.selectMode) clearHover();
    if (!state.annotateMode) {
      state.dragStart = null;
      hideRect();
    }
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

  function notifySelection({ doneMode } = {}) {
    selectionSnapshot = buildSelectionSnapshot();
    if (isTopFrame) {
      onSelection?.({ selection: selectionSnapshot, doneMode: doneMode || null });
      return;
    }
    try {
      window.top.postMessage({ source: SOURCE, type: "selection", selection: selectionSnapshot, doneMode: doneMode || null }, "*");
    } catch {
      // ignore
    }
  }

  ensureHighlightStyle();
  ensureRectOverlay();

  // Frame listeners (run in every frame; mode is controlled by top-frame UI via postMessage)
  document.addEventListener(
    "mousemove",
    (event) => {
      if (!state.selectMode) return;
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
      if (!state.selectMode) return;
      if (isUiEvent(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || isExtensionElement(target)) return;
      event.preventDefault();
      event.stopPropagation();
      setSelected(target);
      state.rect = null;
      notifySelection({ doneMode: "select" });
      setModes({ selectMode: false, annotateMode: false });
    },
    true,
  );

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!state.annotateMode) return;
      if (isUiEvent(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && isExtensionElement(target)) return;
      event.preventDefault();
      event.stopPropagation();
      state.dragStart = { x: event.clientX, y: event.clientY };
      showRect({ x: state.dragStart.x, y: state.dragStart.y, w: 0, h: 0 });
      try {
        (target || document.documentElement).setPointerCapture?.(event.pointerId);
      } catch {
        // ignore
      }
    },
    true,
  );

  document.addEventListener(
    "pointermove",
    (event) => {
      if (!state.annotateMode || !state.dragStart) return;
      event.preventDefault();
      event.stopPropagation();
      const x1 = Math.min(state.dragStart.x, event.clientX);
      const y1 = Math.min(state.dragStart.y, event.clientY);
      const x2 = Math.max(state.dragStart.x, event.clientX);
      const y2 = Math.max(state.dragStart.y, event.clientY);
      showRect({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    },
    true,
  );

  document.addEventListener(
    "pointerup",
    (event) => {
      if (!state.annotateMode || !state.dragStart) return;
      event.preventDefault();
      event.stopPropagation();
      const x1 = Math.min(state.dragStart.x, event.clientX);
      const y1 = Math.min(state.dragStart.y, event.clientY);
      const x2 = Math.max(state.dragStart.x, event.clientX);
      const y2 = Math.max(state.dragStart.y, event.clientY);
      state.dragStart = null;
      hideRect();
      const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      if (rect.w < 6 || rect.h < 6) return;

      const centerX = rect.x + rect.w / 2;
      const centerY = rect.y + rect.h / 2;
      const centerEl = document.elementFromPoint(centerX, centerY);
      if (centerEl instanceof Element && !isExtensionElement(centerEl)) setSelected(centerEl);
      state.rect = rect;
      notifySelection({ doneMode: "annotate" });
      setModes({ selectMode: false, annotateMode: false });
    },
    true,
  );

  // Cross-frame mode control + selection sync
  window.addEventListener("message", (ev) => {
    const msg = ev?.data;
    if (!msg || msg.source !== SOURCE) return;
    if (msg.type === "setModes") {
      setModes({ selectMode: msg.selectMode, annotateMode: msg.annotateMode });
      relayToChildFrames(msg);
    }
  });

  if (!isTopFrame) {
    try {
      window.top.postMessage({ source: SOURCE, type: "frameReady", frameUrl: location.href }, "*");
    } catch {
      // ignore
    }
    return;
  }

  // Top-frame UI (only rendered in the top document)
  root.style.display = "block";
  const shadow = root.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .dock {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483647;
        font-family: "Inter", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      .toggle {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 999px;
        background: #111827;
        color: #e5e7eb;
        border: 1px solid #1f2937;
        cursor: pointer;
        box-shadow: 0 12px 24px rgba(0, 0, 0, 0.2);
      }
      .panel {
        margin-top: 10px;
        width: 340px;
        padding: 12px;
        background: #0f172a;
        color: #e2e8f0;
        border-radius: 16px;
        border: 1px solid #1f2937;
        box-shadow: 0 12px 24px rgba(0, 0, 0, 0.35);
        display: none;
      }
      .panel.open { display: block; }
      .title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 14px;
        font-weight: 600;
        margin-bottom: 10px;
      }
      .close {
        border: none;
        background: transparent;
        color: #94a3b8;
        cursor: pointer;
      }
      .row {
        display: flex;
        gap: 8px;
        margin-bottom: 8px;
      }
      .btn {
        flex: 1;
        padding: 8px 10px;
        border-radius: 10px;
        border: 1px solid #334155;
        background: #111827;
        color: #e2e8f0;
        font-size: 12px;
        cursor: pointer;
      }
      .btn.active {
        border-color: #7c3aed;
        color: #f5f3ff;
        background: rgba(124, 58, 237, 0.2);
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 8px;
      }
      .field label {
        font-size: 12px;
        color: #94a3b8;
      }
      textarea {
        resize: vertical;
        min-height: 64px;
        border-radius: 10px;
        border: 1px solid #334155;
        padding: 8px;
        background: #0b1120;
        color: #e2e8f0;
        font-size: 12px;
        font-family: inherit;
      }
      .meta {
        font-size: 11px;
        color: #94a3b8;
        line-height: 1.4;
        background: rgba(15, 23, 42, 0.6);
        border-radius: 10px;
        padding: 8px;
        white-space: pre-wrap;
      }
      .hint {
        font-size: 11px;
        color: #94a3b8;
        margin: 2px 0 10px;
      }
      .output {
        width: 100%;
        min-height: 120px;
      }
      .copy {
        width: 100%;
        padding: 8px 10px;
        border-radius: 10px;
        border: 1px solid #2563eb;
        background: #1d4ed8;
        color: #eff6ff;
        font-size: 12px;
        cursor: pointer;
      }
    </style>
    <div class="dock">
      <button class="toggle" type="button">VS Inspect</button>
      <div class="panel">
        <div class="title">
          <span>VS AI Studio Inspector</span>
          <button class="close" type="button">✕</button>
        </div>
        <div class="row">
          <button class="btn" data-action="select">选中元素</button>
          <button class="btn" data-action="annotate">标注矩形</button>
        </div>
        <div class="hint">提示：支持 iframe 内选取（例如 AI Studio 预览区），请直接在预览中点击/拖拽。</div>
        <div class="field">
          <label>当前选中</label>
          <div class="meta" data-role="selection">尚未选择</div>
        </div>
        <div class="field">
          <label>修改指令</label>
          <textarea data-role="instruction" placeholder="例如：将按钮改为紫色、文本保持一行"></textarea>
        </div>
        <div class="row">
          <button class="btn" data-action="generate">生成 Prompt</button>
        </div>
        <div class="field">
          <label>Prompt（粘贴给外部 AI）</label>
          <textarea class="output" data-role="output" readonly></textarea>
        </div>
        <button class="copy" data-action="copy">复制 Prompt</button>
      </div>
    </div>
  `;

  const toggleBtn = shadow.querySelector(".toggle");
  const panel = shadow.querySelector(".panel");
  const closeBtn = shadow.querySelector(".close");
  const selectBtn = shadow.querySelector("[data-action='select']");
  const annotateBtn = shadow.querySelector("[data-action='annotate']");
  const generateBtn = shadow.querySelector("[data-action='generate']");
  const copyBtn = shadow.querySelector("[data-action='copy']");
  const selectionMeta = shadow.querySelector("[data-role='selection']");
  const instructionInput = shadow.querySelector("[data-role='instruction']");
  const output = shadow.querySelector("[data-role='output']");

  const ui = {
    open: false,
    selectMode: false,
    annotateMode: false,
    selection: null,
  };

  function renderModeButtons() {
    selectBtn.classList.toggle("active", ui.selectMode);
    annotateBtn.classList.toggle("active", ui.annotateMode);
  }

  function broadcastModes() {
    const msg = { source: SOURCE, type: "setModes", selectMode: ui.selectMode, annotateMode: ui.annotateMode };
    relayToChildFrames(msg);
  }

  function applyModes() {
    setModes({ selectMode: ui.selectMode, annotateMode: ui.annotateMode });
    broadcastModes();
    renderModeButtons();
  }

  function setOpen(next) {
    ui.open = next;
    panel.classList.toggle("open", ui.open);
    if (!ui.open) {
      ui.selectMode = false;
      ui.annotateMode = false;
      applyModes();
    }
  }

  function renderSelectionMeta(selection) {
    if (!selection) {
      selectionMeta.textContent = "尚未选择";
      return;
    }
    const lines = [];
    lines.push(selection.meta || "尚未选择");
    if (selection.frameUrl) lines.push(`frame: ${selection.frameUrl}`);
    selectionMeta.textContent = lines.join("\n");
  }

  function generatePrompt() {
    const instruction = instructionInput.value.trim();
    if (!instruction) {
      output.value = "请先输入修改指令。";
      return;
    }
    const sel = ui.selection;
    if (!sel) {
      output.value = "请先选中元素或标注矩形区域。";
      return;
    }

    const rect = sel.rect;
    const lines = [
      "你是一个前端修改助手，只修改我选中的区域，不要影响其它内容。",
      `页面(顶层): ${location.href}`,
      sel.frameUrl && sel.frameUrl !== location.href ? `页面(frame): ${sel.frameUrl}` : null,
      sel.selector ? `CSS Selector: ${sel.selector}` : "CSS Selector: unknown",
      sel.tag ? `标签: ${sel.tag}` : "标签: unknown",
      sel.hint ? `来源线索: ${sel.hint}` : "来源线索: unknown",
      sel.textPreview ? `文本预览: ${sel.textPreview}` : "文本预览: none",
      rect
        ? `矩形区域(px, 相对 frame 视口): x=${Math.round(rect.x)}, y=${Math.round(rect.y)}, w=${Math.round(rect.w)}, h=${Math.round(rect.h)}`
        : "矩形区域: unknown",
      "修改指令:",
      instruction,
    ].filter(Boolean);
    output.value = lines.join("\n");
  }

  function handleCopy() {
    if (!output.value) return;
    navigator.clipboard.writeText(output.value).catch(() => {
      output.select();
      document.execCommand("copy");
    });
  }

  function handleSelectionFromFrame({ selection, doneMode }) {
    ui.selection = selection || null;
    renderSelectionMeta(ui.selection);
    if (doneMode) {
      ui.selectMode = false;
      ui.annotateMode = false;
      applyModes();
    }
  }

  toggleBtn.addEventListener("click", () => setOpen(!ui.open));
  closeBtn.addEventListener("click", () => setOpen(false));

  selectBtn.addEventListener("click", () => {
    ui.selectMode = !ui.selectMode;
    if (ui.selectMode) ui.annotateMode = false;
    applyModes();
  });

  annotateBtn.addEventListener("click", () => {
    ui.annotateMode = !ui.annotateMode;
    if (ui.annotateMode) ui.selectMode = false;
    applyModes();
  });

  generateBtn.addEventListener("click", generatePrompt);
  copyBtn.addEventListener("click", handleCopy);

  onSelection = ({ selection, doneMode }) => handleSelectionFromFrame({ selection, doneMode });

  window.addEventListener("message", (ev) => {
    const msg = ev?.data;
    if (!msg || msg.source !== SOURCE) return;
    if (msg.type === "selection") {
      handleSelectionFromFrame({ selection: msg.selection, doneMode: msg.doneMode });
      return;
    }
    if (msg.type === "frameReady") {
      try {
        ev.source?.postMessage({ source: SOURCE, type: "setModes", selectMode: ui.selectMode, annotateMode: ui.annotateMode }, "*");
      } catch {
        // ignore
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "toggle") {
      setOpen(!ui.open);
    }
  });
})();
