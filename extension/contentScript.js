(() => {
  const ROOT_ID = "vs-ai-studio-extension-root";
  if (document.getElementById(ROOT_ID)) return;

  const root = document.createElement("div");
  root.id = ROOT_ID;
  const shadow = root.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
      }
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
        width: 320px;
        padding: 12px;
        background: #0f172a;
        color: #e2e8f0;
        border-radius: 16px;
        border: 1px solid #1f2937;
        box-shadow: 0 12px 24px rgba(0, 0, 0, 0.35);
        display: none;
      }
      .panel.open {
        display: block;
      }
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
      .overlay {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        cursor: crosshair;
        background: rgba(15, 23, 42, 0.03);
        display: none;
      }
      .overlay.active {
        display: block;
      }
      .rect {
        position: absolute;
        border: 2px dashed rgba(124, 58, 237, 0.8);
        background: rgba(124, 58, 237, 0.2);
        border-radius: 10px;
        pointer-events: none;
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
    <div class="overlay">
      <div class="rect"></div>
    </div>
  `;

  document.documentElement.appendChild(root);

  const styleTag = document.createElement("style");
  styleTag.textContent = `
    [data-vs-ai-studio-hover] { outline: 2px solid #38bdf8 !important; outline-offset: 2px !important; }
    [data-vs-ai-studio-selected] { outline: 2px solid #7c3aed !important; outline-offset: 2px !important; }
  `;
  document.head.appendChild(styleTag);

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
  const overlay = shadow.querySelector(".overlay");
  const rectEl = shadow.querySelector(".rect");

  const state = {
    open: false,
    selectMode: false,
    annotateMode: false,
    hovered: null,
    selected: null,
    rect: null,
    dragStart: null,
  };

  const ignoreTargets = new WeakSet([root]);

  function isUiEvent(event) {
    if (!event.composedPath) return false;
    return event.composedPath().includes(root);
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
    state.selected = el;
    if (state.selected) state.selected.setAttribute("data-vs-ai-studio-selected", "true");
    updateSelectionMeta();
  }

  function setHover(el) {
    if (state.hovered === el) return;
    clearHover();
    state.hovered = el;
    if (state.hovered) state.hovered.setAttribute("data-vs-ai-studio-hover", "true");
  }

  function updateSelectionMeta() {
    if (!state.selected && !state.rect) {
      selectionMeta.textContent = "尚未选择";
      return;
    }

    const lines = [];
    if (state.selected) {
      const tag = state.selected.tagName.toLowerCase();
      const id = state.selected.id ? `#${state.selected.id}` : "";
      const classList = Array.from(state.selected.classList || []).slice(0, 4).join(".");
      const classes = classList ? `.${classList}` : "";
      const textPreview = (state.selected.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
      lines.push(`元素: ${tag}${id}${classes}`);
      if (textPreview) lines.push(`文本: ${textPreview}`);
    }
    if (state.rect) {
      lines.push(`矩形: ${Math.round(state.rect.x)},${Math.round(state.rect.y)} ${Math.round(state.rect.w)}x${Math.round(state.rect.h)}`);
    }
    selectionMeta.textContent = lines.join("\n");
  }

  function setOpen(next) {
    state.open = next;
    panel.classList.toggle("open", state.open);
    if (!state.open) {
      disableModes();
    }
  }

  function disableModes() {
    state.selectMode = false;
    state.annotateMode = false;
    selectBtn.classList.remove("active");
    annotateBtn.classList.remove("active");
    overlay.classList.remove("active");
    clearHover();
  }

  function toggleSelectMode() {
    state.selectMode = !state.selectMode;
    if (state.selectMode) {
      state.annotateMode = false;
      annotateBtn.classList.remove("active");
      overlay.classList.remove("active");
    }
    selectBtn.classList.toggle("active", state.selectMode);
  }

  function toggleAnnotateMode() {
    state.annotateMode = !state.annotateMode;
    if (state.annotateMode) {
      state.selectMode = false;
      selectBtn.classList.remove("active");
    }
    annotateBtn.classList.toggle("active", state.annotateMode);
    overlay.classList.toggle("active", state.annotateMode);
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
    while (cur && cur.nodeType === 1 && parts.length < 5) {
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
    const rect = el.getBoundingClientRect();
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
  }

  function generatePrompt() {
    const instruction = instructionInput.value.trim();
    if (!instruction) {
      output.value = "请先输入修改指令。";
      return;
    }
    if (!state.selected && !state.rect) {
      output.value = "请先选中元素或标注矩形区域。";
      return;
    }

    const selectedRect = state.rect || rectFromElement(state.selected);
    const selector = getCssSelector(state.selected);
    const hint = findSourceHint(state.selected);
    const textPreview = state.selected ? (state.selected.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120) : "";
    const lines = [
      "你是一个前端修改助手，只修改我选中的区域，不要影响其它内容。",
      `页面: ${location.href}`,
      selector ? `CSS Selector: ${selector}` : "CSS Selector: unknown",
      state.selected ? `标签: ${state.selected.tagName.toLowerCase()}` : "标签: unknown",
      hint ? `来源线索: ${hint}` : "来源线索: unknown",
      textPreview ? `文本预览: ${textPreview}` : "文本预览: none",
      selectedRect ? `矩形区域(px): x=${Math.round(selectedRect.x)}, y=${Math.round(selectedRect.y)}, w=${Math.round(selectedRect.w)}, h=${Math.round(selectedRect.h)}` : "矩形区域: unknown",
      "修改指令:",
      instruction,
    ];
    output.value = lines.join("\n");
  }

  function handleCopy() {
    if (!output.value) return;
    navigator.clipboard.writeText(output.value).catch(() => {
      output.select();
      document.execCommand("copy");
    });
  }

  toggleBtn.addEventListener("click", () => setOpen(!state.open));
  closeBtn.addEventListener("click", () => setOpen(false));
  selectBtn.addEventListener("click", toggleSelectMode);
  annotateBtn.addEventListener("click", toggleAnnotateMode);
  generateBtn.addEventListener("click", generatePrompt);
  copyBtn.addEventListener("click", handleCopy);

  document.addEventListener(
    "mousemove",
    (event) => {
      if (!state.selectMode) return;
      if (isUiEvent(event)) return;
      const target = event.target instanceof Element ? event.target.closest("body *") : null;
      if (!target || ignoreTargets.has(target)) return;
      setHover(target);
    },
    true,
  );

  document.addEventListener(
    "click",
    (event) => {
      if (!state.selectMode) return;
      if (isUiEvent(event)) return;
      const target = event.target instanceof Element ? event.target.closest("body *") : null;
      if (!target || ignoreTargets.has(target)) return;
      event.preventDefault();
      event.stopPropagation();
      setSelected(target);
      state.rect = null;
      updateSelectionMeta();
      toggleSelectMode();
    },
    true,
  );

  overlay.addEventListener("pointerdown", (event) => {
    if (!state.annotateMode) return;
    overlay.setPointerCapture(event.pointerId);
    state.dragStart = { x: event.clientX, y: event.clientY };
    rectEl.style.left = `${state.dragStart.x}px`;
    rectEl.style.top = `${state.dragStart.y}px`;
    rectEl.style.width = "0px";
    rectEl.style.height = "0px";
  });

  overlay.addEventListener("pointermove", (event) => {
    if (!state.annotateMode || !state.dragStart) return;
    const x1 = Math.min(state.dragStart.x, event.clientX);
    const y1 = Math.min(state.dragStart.y, event.clientY);
    const x2 = Math.max(state.dragStart.x, event.clientX);
    const y2 = Math.max(state.dragStart.y, event.clientY);
    rectEl.style.left = `${x1}px`;
    rectEl.style.top = `${y1}px`;
    rectEl.style.width = `${x2 - x1}px`;
    rectEl.style.height = `${y2 - y1}px`;
  });

  overlay.addEventListener("pointerup", (event) => {
    if (!state.annotateMode || !state.dragStart) return;
    const x1 = Math.min(state.dragStart.x, event.clientX);
    const y1 = Math.min(state.dragStart.y, event.clientY);
    const x2 = Math.max(state.dragStart.x, event.clientX);
    const y2 = Math.max(state.dragStart.y, event.clientY);
    state.dragStart = null;
    const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    if (rect.w < 6 || rect.h < 6) return;

    overlay.style.pointerEvents = "none";
    const centerX = rect.x + rect.w / 2;
    const centerY = rect.y + rect.h / 2;
    const centerEl = document.elementFromPoint(centerX, centerY);
    overlay.style.pointerEvents = "auto";

    if (centerEl instanceof Element) {
      setSelected(centerEl);
    }
    state.rect = rect;
    updateSelectionMeta();
    toggleAnnotateMode();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "toggle") {
      setOpen(!state.open);
    }
  });
})();
