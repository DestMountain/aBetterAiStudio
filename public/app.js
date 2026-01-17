const historyEl = document.getElementById("history");
const buildLogEl = document.getElementById("buildLog");
const promptForm = document.getElementById("promptForm");
const promptInput = document.getElementById("promptInput");
const refreshBtn = document.getElementById("refreshBtn");
const deployBtn = document.getElementById("deployBtn");
const deployUrl = document.getElementById("deployUrl");
const preview = document.getElementById("preview");
const modelChat = document.getElementById("modelChat");
const modelEdit = document.getElementById("modelEdit");
const modelApply = document.getElementById("modelApply");
const modelAutocomplete = document.getElementById("modelAutocomplete");
const intentText = document.getElementById("intentText");
const intentLockBtn = document.getElementById("intentLockBtn");
const chatTurns = document.getElementById("chatTurns");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const settingsHint = document.getElementById("settingsHint");
const importImageBtn = document.getElementById("importImageBtn");
const imageFile = document.getElementById("imageFile");
const inspectToggle = document.getElementById("inspectToggle");
const undoBtn = document.getElementById("undoBtn");
const annotateToggle = document.getElementById("annotateToggle");
const inspectMeta = document.getElementById("inspectMeta");
const inspectForm = document.getElementById("inspectForm");
const inspectText = document.getElementById("inspectText");
const inspectColor = document.getElementById("inspectColor");
const inspectBg = document.getElementById("inspectBg");
const annotateOverlay = document.getElementById("annotateOverlay");
const annotateRect = document.getElementById("annotateRect");

let inspectEnabled = false;
let selectedNodeId = null;
let intentLocked = false;
let annotateEnabled = false;
const pendingPreviewRequests = new Map();

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderHistory(items) {
  historyEl.innerHTML = items
    .map((it) => {
      const meta = new Date(it.createdAt || Date.now()).toLocaleString();
      const mainText =
        it.prompt ||
        it.instruction ||
        (it.type === "inspect-edit" ? `Inspect: ${it.nodeId}` : "") ||
        (it.type === "rollback" ? `Rollback: ${it.checkpointId}` : "") ||
        (it.type === "undo" ? `Undo: ${it.undoneId}` : "") ||
        (it.type === "image-import" ? `Image import (boxes: ${it.image?.boxes ?? 0})` : "") ||
        it.type ||
        "";
      const text = escapeHtml(mainText);
      const status = it.build?.ok === false ? "FAIL" : it.build?.ok === true ? "OK" : "";
      const summary = it.summary ? `<div class=\"meta\">${escapeHtml(it.summary)}</div>` : "";
      const statusHtml = status ? `<span style=\"float:right;color:${status === "OK" ? "#86efac" : "#fca5a5"}\">${status}</span>` : "";
      const cp = it.checkpointId
        ? `<div class=\"meta\">checkpoint: <a href=\"/share/${encodeURIComponent(it.checkpointId)}/\" target=\"_blank\" rel=\"noreferrer\">${escapeHtml(
            it.checkpointId,
          )}</a> <button class=\"btn small\" data-rollback=\"${escapeHtml(it.checkpointId)}\">回退</button></div>`
        : "";
      return `<div class=\"history-item\"><div class=\"meta\">${meta}${statusHtml}</div>${summary}${cp}<div class=\"text\">${text}</div></div>`;
    })
    .join("");
}

function renderBuild(build) {
  if (!build) {
    buildLogEl.textContent = "（暂无 build）";
    return;
  }
  const lines = [
    `ok: ${build.ok}`,
    `reason: ${build.reason || ""}`,
    `durationMs: ${build.durationMs ?? ""}`,
    build.files ? `files: ${build.files.join(", ")}` : "",
    build.suggestion ? `suggestion: ${build.suggestion}` : "",
    ...(build.errors || []).flatMap((e) => [``, `error: ${(e.file ? e.file + ": " : "") + (e.message || "")}`]),
  ].filter(Boolean);
  buildLogEl.textContent = lines.join("\\n");
}

function setDeployUrl(url) {
  if (!url) {
    deployUrl.textContent = "";
    deployUrl.removeAttribute("href");
    return;
  }
  const abs = new URL(url, location.origin).toString();
  deployUrl.href = abs;
  deployUrl.textContent = abs;
}

function renderProviders(selectEl, providers, value) {
  const html = providers
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.label || p.id)}</option>`)
    .join("");
  if (selectEl.innerHTML !== html) selectEl.innerHTML = html;
  if (value) selectEl.value = value;
}

function renderSettings(state) {
  const providers = state.availableProviders || [];
  const models = state.project?.models || {};

  renderProviders(modelChat, providers, models.chat?.provider);
  renderProviders(modelEdit, providers, models.edit?.provider);
  renderProviders(modelApply, providers, models.apply?.provider);
  renderProviders(modelAutocomplete, providers, models.autocomplete?.provider);

  intentText.value = state.project?.intentContext?.text || "";
  intentLocked = Boolean(state.project?.intentContext?.locked);
  intentLockBtn.textContent = intentLocked ? "Lock: ON" : "Lock: OFF";
  intentText.disabled = intentLocked;

  const turns = state.project?.chatContext?.maxHistoryEntries ?? 20;
  chatTurns.value = String(turns);
}

async function fetchState() {
  const res = await fetch("/api/state");
  if (!res.ok) throw new Error(`state ${res.status}`);
  return res.json();
}

function postToPreview(msg) {
  try {
    preview.contentWindow?.postMessage({ source: "vs-ai-studio", ...msg }, "*");
  } catch {
    // ignore
  }
}

function syncPreviewInspectState() {
  postToPreview({ type: "setInspect", enabled: inspectEnabled });
  if (selectedNodeId) postToPreview({ type: "highlight", nodeId: selectedNodeId });
}

function requestNodeRectsFromPreview(timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const requestId = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const timer = setTimeout(() => {
      pendingPreviewRequests.delete(requestId);
      reject(new Error("Timeout waiting for preview layout"));
    }, timeoutMs);
    pendingPreviewRequests.set(requestId, { resolve, reject, timer });
    postToPreview({ type: "getNodeRects", requestId });
  });
}

function renderInspectInfo(payload) {
  if (!payload?.ok) {
    inspectMeta.textContent = payload?.error ? `Inspect: ${payload.error}` : "Inspect: 未选择元素";
    inspectText.value = "";
    inspectColor.value = "";
    inspectBg.value = "";
    return;
  }

  const path = (payload.path || []).map((p) => `${p.id}(${p.type})`).join(" > ");
  const src = payload.source?.line ? `${payload.source.file}:${payload.source.line}` : payload.source?.file || "";
  inspectMeta.textContent = `node: ${payload.node.id} (${payload.node.type})\npath: ${path}\nsource: ${src}`;

  inspectText.value = payload.node?.props?.text ?? "";
  inspectColor.value = payload.node?.props?.style?.color ?? "";
  inspectBg.value = payload.node?.props?.style?.background ?? "";
}

async function fetchNode(nodeId) {
  const res = await fetch(`/api/node?nodeId=${encodeURIComponent(nodeId)}`);
  return res.json();
}

function overlayRectFromPoints(a, b) {
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x, b.x);
  const y2 = Math.max(a.y, b.y);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function intersects(a, b) {
  return a.x < b.x + b.width && a.x + a.w > b.x && a.y < b.y + b.height && a.y + a.h > b.y;
}

function intersectionArea(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.width);
  const y2 = Math.min(a.y + a.h, b.y + b.height);
  const w = Math.max(0, x2 - x1);
  const h = Math.max(0, y2 - y1);
  return w * h;
}

function pickTargetNode(nodes, anno) {
  const cx = anno.x + anno.w / 2;
  const cy = anno.y + anno.h / 2;
  const containing = nodes
    .filter((n) => cx >= n.rect.x && cx <= n.rect.x + n.rect.width && cy >= n.rect.y && cy <= n.rect.y + n.rect.height)
    .sort((a, b) => a.rect.width * a.rect.height - b.rect.width * b.rect.height);
  if (containing[0]) return containing[0].nodeId;

  const annoArea = Math.max(1, anno.w * anno.h);
  let best = null;
  let bestScore = 0;
  for (const n of nodes) {
    if (!intersects(anno, n.rect)) continue;
    const score = intersectionArea(anno, n.rect) / annoArea;
    if (score > bestScore) {
      bestScore = score;
      best = n.nodeId;
    }
  }
  return best;
}

async function refresh() {
  const state = await fetchState();
  renderSettings(state);
  renderHistory(state.history || []);
  if (state.history?.[0]?.build) renderBuild(state.history[0].build);
  // 预览始终指向 /preview/；当 build 成功时后端会重写文件，这里强刷 iframe。
  preview.contentWindow?.location?.reload?.();
}

promptForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = promptInput.value.trim();
  if (!prompt) return;
  promptInput.value = "";
  buildLogEl.textContent = "building…";

  const res = await fetch("/api/prompt", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
  const payload = await res.json();
  renderBuild(payload.build);
  setDeployUrl(payload.shareUrl);
  await refresh();
});

inspectToggle.addEventListener("click", () => {
  inspectEnabled = !inspectEnabled;
  inspectToggle.textContent = inspectEnabled ? "Inspect: ON" : "Inspect: OFF";
  syncPreviewInspectState();
});

annotateToggle.addEventListener("click", () => {
  annotateEnabled = !annotateEnabled;
  annotateToggle.textContent = annotateEnabled ? "Annotate: ON" : "Annotate: OFF";
  annotateOverlay.classList.toggle("hidden", !annotateEnabled);

  // 标注模式优先：关闭 Inspect，避免同时竞争点击事件
  if (annotateEnabled && inspectEnabled) {
    inspectEnabled = false;
    inspectToggle.textContent = "Inspect: OFF";
    syncPreviewInspectState();
  }
});

intentLockBtn.addEventListener("click", () => {
  intentLocked = !intentLocked;
  intentLockBtn.textContent = intentLocked ? "Lock: ON" : "Lock: OFF";
  intentText.disabled = intentLocked;
});

saveSettingsBtn.addEventListener("click", async () => {
  settingsHint.textContent = "";
  const patch = {
    models: {
      chat: { provider: modelChat.value },
      edit: { provider: modelEdit.value },
      apply: { provider: modelApply.value },
      autocomplete: { provider: modelAutocomplete.value },
    },
    intentContext: { text: intentText.value, locked: intentLocked },
    chatContext: { maxHistoryEntries: Number(chatTurns.value || 0) },
  };

  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  const payload = await res.json();
  if (!payload.ok) {
    settingsHint.textContent = `保存失败：${payload.error || "unknown"}`;
    return;
  }
  renderSettings(payload.state);
  settingsHint.textContent = "已保存";
});

undoBtn.addEventListener("click", async () => {
  const res = await fetch("/api/undo", { method: "POST" });
  const payload = await res.json();
  renderBuild(payload.build);
  setDeployUrl(payload.shareUrl);
  await refresh();
});

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("File read failed"));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = dataUrl;
  });
}

async function detectBoxesFromImage(dataUrl, maxWidth = 220) {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const cw = Math.max(1, Math.round(img.naturalWidth * scale));
  const ch = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, cw, ch);
  const { data } = ctx.getImageData(0, 0, cw, ch);

  function rgbAt(x, y) {
    const i = (y * cw + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  }

  const corners = [rgbAt(0, 0), rgbAt(cw - 1, 0), rgbAt(0, ch - 1), rgbAt(cw - 1, ch - 1)];
  const bg = corners.reduce((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]], [0, 0, 0]).map((v) => v / corners.length);

  const mask = new Uint8Array(cw * ch);
  const threshold = 70;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      const a = data[i + 3];
      if (a < 20) continue;
      const diff = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
      if (diff > threshold) mask[y * cw + x] = 1;
    }
  }

  const visited = new Uint8Array(cw * ch);
  const boxes = [];
  const neighbors = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const start = y * cw + x;
      if (!mask[start] || visited[start]) continue;
      const stack = [start];
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      while (stack.length) {
        const idx = stack.pop();
        count++;
        const px = idx % cw;
        const py = (idx / cw) | 0;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        for (const [dx, dy] of neighbors) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
          const nidx = ny * cw + nx;
          if (!mask[nidx] || visited[nidx]) continue;
          visited[nidx] = 1;
          stack.push(nidx);
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (count < 80) continue;
      if (bw < 10 || bh < 10) continue;
      boxes.push({ minX, minY, maxX, maxY, area: bw * bh });
    }
  }

  boxes.sort((a, b) => b.area - a.area);
  const top = boxes.slice(0, 12);
  return {
    width: img.naturalWidth,
    height: img.naturalHeight,
    boxes: top.map((b) => ({
      x: b.minX / cw,
      y: b.minY / ch,
      w: (b.maxX - b.minX + 1) / cw,
      h: (b.maxY - b.minY + 1) / ch,
    })),
  };
}

importImageBtn.addEventListener("click", () => {
  imageFile.click();
});

imageFile.addEventListener("change", async () => {
  const file = imageFile.files?.[0];
  imageFile.value = "";
  if (!file) return;

  try {
    buildLogEl.textContent = "importing image…";
    const dataUrl = await readFileAsDataUrl(file);
    const detected = await detectBoxesFromImage(dataUrl);

    const res = await fetch("/api/image/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dataUrl, width: detected.width, height: detected.height, boxes: detected.boxes }),
    });
    const payload = await res.json();
    renderBuild(payload.build);
    setDeployUrl(payload.shareUrl);
    await refresh();
  } catch (err) {
    buildLogEl.textContent = String(err?.message || err);
  }
});

inspectForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selectedNodeId) return;

  const patch = {};
  if (inspectText.value.trim()) patch.text = inspectText.value;
  const style = {};
  if (inspectColor.value.trim()) style.color = inspectColor.value.trim();
  if (inspectBg.value.trim()) style.background = inspectBg.value.trim();
  if (Object.keys(style).length) patch.style = style;

  const res = await fetch("/api/node", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nodeId: selectedNodeId, patch }),
  });
  const payload = await res.json();
  renderBuild(payload.build);
  setDeployUrl(payload.shareUrl);
  await refresh();
});

deployBtn.addEventListener("click", async () => {
  const res = await fetch("/api/deploy", { method: "POST" });
  const payload = await res.json();
  if (payload.build) renderBuild(payload.build);
  setDeployUrl(payload.url);
});

historyEl.addEventListener("click", async (e) => {
  const target = e.target instanceof Element ? e.target : null;
  const btn = target?.closest?.("[data-rollback]");
  if (!btn) return;
  const checkpointId = btn.getAttribute("data-rollback");
  if (!checkpointId) return;

  const res = await fetch("/api/rollback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ checkpointId }),
  });
  const payload = await res.json();
  renderBuild(payload.build);
  await refresh();
});

window.addEventListener("message", async (ev) => {
  const msg = ev?.data;
  if (!msg || msg.source !== "vs-ai-studio") return;
  if (msg.type === "inspect" && msg.nodeId) {
    selectedNodeId = msg.nodeId;
    const payload = await fetchNode(selectedNodeId);
    renderInspectInfo(payload);
    return;
  }
  if (msg.type === "nodeRects" && msg.requestId) {
    const pending = pendingPreviewRequests.get(msg.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingPreviewRequests.delete(msg.requestId);
    pending.resolve(Array.isArray(msg.nodes) ? msg.nodes : []);
  }
});

preview.addEventListener("load", () => {
  syncPreviewInspectState();
});

// Annotation drawing
let dragStart = null;
annotateOverlay.addEventListener("pointerdown", (e) => {
  if (!annotateEnabled) return;
  annotateOverlay.setPointerCapture(e.pointerId);
  const r = annotateOverlay.getBoundingClientRect();
  dragStart = { x: e.clientX - r.left, y: e.clientY - r.top };
  annotateRect.style.display = "block";
  annotateRect.style.left = `${dragStart.x}px`;
  annotateRect.style.top = `${dragStart.y}px`;
  annotateRect.style.width = "0px";
  annotateRect.style.height = "0px";
});

annotateOverlay.addEventListener("pointermove", (e) => {
  if (!annotateEnabled || !dragStart) return;
  const r = annotateOverlay.getBoundingClientRect();
  const cur = { x: e.clientX - r.left, y: e.clientY - r.top };
  const rect = overlayRectFromPoints(dragStart, cur);
  annotateRect.style.left = `${rect.x}px`;
  annotateRect.style.top = `${rect.y}px`;
  annotateRect.style.width = `${rect.w}px`;
  annotateRect.style.height = `${rect.h}px`;
});

annotateOverlay.addEventListener("pointerup", async (e) => {
  if (!annotateEnabled || !dragStart) return;
  const r = annotateOverlay.getBoundingClientRect();
  const end = { x: e.clientX - r.left, y: e.clientY - r.top };
  const rect = overlayRectFromPoints(dragStart, end);
  dragStart = null;
  annotateRect.style.display = "none";

  if (rect.w < 6 || rect.h < 6) return;
  const instruction = window.prompt("标注指令：", "把这里改成绿色按钮");
  if (!instruction) return;

  try {
    buildLogEl.textContent = "annotating…";
    const nodes = await requestNodeRectsFromPreview();
    const targetId = pickTargetNode(nodes, rect);
    if (!targetId) {
      buildLogEl.textContent = "未命中目标节点";
      return;
    }

    const normalizedRect = { x: rect.x / r.width, y: rect.y / r.height, w: rect.w / r.width, h: rect.h / r.height };
    const res = await fetch("/api/annotate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nodeId: targetId, instruction, rect: normalizedRect }),
    });
    const payload = await res.json();
    renderBuild(payload.build);
    setDeployUrl(payload.shareUrl);
    await refresh();
  } catch (err) {
    buildLogEl.textContent = String(err?.message || err);
  }
});

refreshBtn.addEventListener("click", () => {
  refresh().catch((err) => {
    buildLogEl.textContent = String(err);
  });
});

refresh().catch((err) => {
  buildLogEl.textContent = String(err);
});
