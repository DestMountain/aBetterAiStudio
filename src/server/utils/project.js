const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");

const { safeWriteFile } = require("./safeWrite");
const { renderProjectFiles, defaultUiTree } = require("./uiTree");
const { cloneUiTree, findNodeWithPath, setNodeStyle, setNodeText } = require("./uiTreeOps");
const { listProviders, getProvider } = require("../providers/registry");

const DATA_DIR = path.join(process.cwd(), "data");
const PROJECTS_DIR = path.join(DATA_DIR, "projects");

function projectDir(projectId) {
  return path.join(PROJECTS_DIR, projectId);
}

function workspaceDir(projectId) {
  return path.join(projectDir(projectId), "workspace");
}

function projectMetaPath(projectId) {
  return path.join(projectDir(projectId), "project.json");
}

function uiTreePath(projectId) {
  return path.join(projectDir(projectId), "ui-tree.json");
}

function historyPath(projectId) {
  return path.join(projectDir(projectId), "history.json");
}

function checkpointsDir(projectId) {
  return path.join(projectDir(projectId), "checkpoints");
}

function checkpointsIndexPath(projectId) {
  return path.join(projectDir(projectId), "checkpoints.json");
}

async function ensureDir(p) {
  await fs.mkdir(p, { recursive: true });
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, value) {
  await safeWriteFile(filePath, JSON.stringify(value, null, 2) + "\n");
}

function runNodeSyntaxCheck(filePath, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--check", filePath], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ ok: false, stdout, stderr: stderr || "Build timeout" });
    }, timeoutMs);

    child.stdout.on("data", (d) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d) => (stderr += d.toString("utf8")));
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, stderr });
    });
  });
}

async function ensureDefaultProject() {
  await ensureDir(workspaceDir("default"));
  await ensureDir(checkpointsDir("default"));
  const availableProviders = listProviders();
  const fallbackProviderId = availableProviders[0]?.id || "mock-rules";

  let meta = await readJson(projectMetaPath("default"), null);
  let metaChanged = false;
  if (!meta) {
    meta = { id: "default", createdAt: Date.now() };
    metaChanged = true;
  }
  if (!meta.createdAt) {
    meta.createdAt = Date.now();
    metaChanged = true;
  }
  if (!meta.models) {
    meta.models = {};
    metaChanged = true;
  }

  for (const role of ["chat", "edit", "apply", "autocomplete"]) {
    const providerId = meta.models?.[role]?.provider;
    const nextProviderId = getProvider(providerId) ? providerId : fallbackProviderId;
    if (!meta.models[role] || meta.models[role].provider !== nextProviderId) {
      meta.models[role] = { provider: nextProviderId };
      metaChanged = true;
    }
  }

  if (!meta.intentContext) {
    meta.intentContext = { text: "", locked: false };
    metaChanged = true;
  }
  if (typeof meta.intentContext.text !== "string") {
    meta.intentContext.text = String(meta.intentContext.text || "");
    metaChanged = true;
  }
  if (typeof meta.intentContext.locked !== "boolean") {
    meta.intentContext.locked = Boolean(meta.intentContext.locked);
    metaChanged = true;
  }

  if (!meta.chatContext) {
    meta.chatContext = { maxHistoryEntries: 20 };
    metaChanged = true;
  }
  if (typeof meta.chatContext.maxHistoryEntries !== "number") {
    meta.chatContext.maxHistoryEntries = Number(meta.chatContext.maxHistoryEntries || 20);
    metaChanged = true;
  }

  if (metaChanged) await writeJson(projectMetaPath("default"), meta);
  const tree = await readJson(uiTreePath("default"), null);
  if (!tree) {
    await writeJson(uiTreePath("default"), defaultUiTree());
  }
  const history = await readJson(historyPath("default"), null);
  if (!history) {
    await writeJson(historyPath("default"), []);
  }

  const checkpoints = await readJson(checkpointsIndexPath("default"), null);
  if (!checkpoints) {
    await writeJson(checkpointsIndexPath("default"), []);
  }
}

async function getProjectState({ projectId }) {
  const meta = await readJson(projectMetaPath(projectId), { id: projectId });
  const uiTree = await readJson(uiTreePath(projectId), defaultUiTree());
  const history = await readJson(historyPath(projectId), []);
  const checkpoints = await readJson(checkpointsIndexPath(projectId), []);
  return { project: meta, uiTree, history, checkpoints, availableProviders: listProviders() };
}

async function updateSettings({ projectId, patch }) {
  const meta = await readJson(projectMetaPath(projectId), { id: projectId });
  let changed = false;

  if (patch?.models && typeof patch.models === "object") {
    meta.models = meta.models || {};
    for (const role of ["chat", "edit", "apply", "autocomplete"]) {
      const nextProvider = patch.models?.[role]?.provider;
      if (!nextProvider) continue;
      if (!getProvider(nextProvider)) {
        return { ok: false, error: `Unknown provider: ${nextProvider}` };
      }
      if (!meta.models[role] || meta.models[role].provider !== nextProvider) {
        meta.models[role] = { provider: nextProvider };
        changed = true;
      }
    }
  }

  if (patch?.intentContext && typeof patch.intentContext === "object") {
    meta.intentContext = meta.intentContext || { text: "", locked: false };
    if (typeof patch.intentContext.text === "string" && meta.intentContext.text !== patch.intentContext.text) {
      meta.intentContext.text = patch.intentContext.text;
      changed = true;
    }
    if (typeof patch.intentContext.locked === "boolean" && meta.intentContext.locked !== patch.intentContext.locked) {
      meta.intentContext.locked = patch.intentContext.locked;
      changed = true;
    }
  }

  if (patch?.chatContext && typeof patch.chatContext === "object") {
    meta.chatContext = meta.chatContext || { maxHistoryEntries: 20 };
    if (typeof patch.chatContext.maxHistoryEntries === "number") {
      const n = Math.max(0, Math.floor(patch.chatContext.maxHistoryEntries));
      if (meta.chatContext.maxHistoryEntries !== n) {
        meta.chatContext.maxHistoryEntries = n;
        changed = true;
      }
    }
  }

  if (changed) await writeJson(projectMetaPath(projectId), meta);
  return { ok: true, state: await getProjectState({ projectId }) };
}

async function createCheckpoint({ projectId, reason, build, sourceHistoryId }) {
  const id = `cp_${Date.now()}`;
  const dir = path.join(checkpointsDir(projectId), id);
  const snapshotWorkspaceDir = path.join(dir, "workspace");

  await ensureDir(dir);
  await fs.rm(snapshotWorkspaceDir, { recursive: true, force: true });
  await fs.cp(workspaceDir(projectId), snapshotWorkspaceDir, { recursive: true });

  const tree = await readJson(uiTreePath(projectId), defaultUiTree());
  await writeJson(path.join(dir, "ui-tree.json"), tree);

  const meta = { id, reason, createdAt: Date.now(), sourceHistoryId: sourceHistoryId || null, build };
  await writeJson(path.join(dir, "meta.json"), meta);

  const index = await readJson(checkpointsIndexPath(projectId), []);
  index.unshift(meta);
  await writeJson(checkpointsIndexPath(projectId), index);

  const projectMeta = await readJson(projectMetaPath(projectId), { id: projectId });
  projectMeta.currentCheckpointId = id;
  await writeJson(projectMetaPath(projectId), projectMeta);

  return meta;
}

async function rollbackToCheckpoint({ projectId, checkpointId }) {
  const cpDir = path.join(checkpointsDir(projectId), checkpointId);
  const tree = await readJson(path.join(cpDir, "ui-tree.json"), null);
  if (!tree) {
    return { build: { ok: false, reason: "rollback", durationMs: 0, files: [], errors: [{ message: "Checkpoint not found" }] } };
  }

  await writeJson(uiTreePath(projectId), tree);
  const build = await buildProject({ projectId, reason: "rollback" });

  const projectMeta = await readJson(projectMetaPath(projectId), { id: projectId });
  projectMeta.currentCheckpointId = checkpointId;
  await writeJson(projectMetaPath(projectId), projectMeta);

  const history = await readJson(historyPath(projectId), []);
  history.unshift({
    id: String(Date.now()),
    type: "rollback",
    checkpointId,
    createdAt: Date.now(),
    model: { provider: "system", role: "rollback" },
    build,
  });
  await writeJson(historyPath(projectId), history);

  return { build, checkpointId };
}

async function deployCurrent({ projectId }) {
  const projectMeta = await readJson(projectMetaPath(projectId), { id: projectId });
  const checkpointId = projectMeta.currentCheckpointId || null;
  if (!checkpointId) {
    const build = await buildProject({ projectId, reason: "deploy" });
    if (!build.ok) return { ok: false, build, url: null, checkpointId: null };
    const cp = await createCheckpoint({ projectId, reason: "deploy", build });
    return { ok: true, build, url: `/share/${cp.id}/`, checkpointId: cp.id };
  }
  return { ok: true, build: null, url: `/share/${checkpointId}/`, checkpointId };
}

function parseAnnotationInstruction(instruction) {
  const text = String(instruction || "").trim();
  const patch = { text: null, style: {} };

  const quoted =
    text.match(/[“”]([^“”]+)[“”]/)?.[1] ||
    text.match(/\"([^\"]+)\"/)?.[1] ||
    text.match(/'([^']+)'/)?.[1];
  if (quoted) patch.text = quoted.trim();
  else {
    const m = text.match(/文案.*?(改成|修改为|变成)\s*([^\n]+)$/);
    if (m) patch.text = m[2].replace(/^[:：]/, "").trim();
  }

  const lower = text.toLowerCase();
  const setGreen = text.includes("绿色") || lower.includes("green");
  const setRed = text.includes("红色") || lower.includes("red");
  const setBlue = text.includes("蓝色") || lower.includes("blue");

  if (setGreen) Object.assign(patch.style, { background: "rgba(34,197,94,.18)", border: "1px solid rgba(34,197,94,.55)" });
  if (setRed) Object.assign(patch.style, { background: "rgba(239,68,68,.18)", border: "1px solid rgba(239,68,68,.55)" });
  if (setBlue) Object.assign(patch.style, { background: "rgba(56,189,248,.12)", border: "1px solid rgba(56,189,248,.55)" });

  if (text.includes("按钮")) {
    Object.assign(patch.style, { borderRadius: "12px", padding: "10px 14px", cursor: "pointer" });
  }

  if (Object.keys(patch.style).length === 0) patch.style = null;
  return patch;
}

async function importImage({ projectId, dataUrl, width, height, boxes }) {
  const src = String(dataUrl || "").trim();
  if (!src.startsWith("data:image/")) {
    return { build: { ok: false, reason: "image-import", durationMs: 0, files: [], errors: [{ message: "Invalid image data" }] } };
  }

  const w = Number(width) > 0 ? Number(width) : 16;
  const h = Number(height) > 0 ? Number(height) : 9;
  const aspectRatio = `${w} / ${h}`;

  const normalizedBoxes = Array.isArray(boxes)
    ? boxes
        .filter((b) => b && Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.w) && Number.isFinite(b.h))
        .slice(0, 16)
    : [];

  const stageChildren = [
    {
      id: "refImage",
      type: "image",
      props: {
        src,
        alt: "reference",
        style: { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "fill", opacity: "0.35" },
      },
      children: [],
    },
    ...normalizedBoxes.map((b, i) => {
      const left = `${Math.max(0, Math.min(100, b.x * 100)).toFixed(2)}%`;
      const top = `${Math.max(0, Math.min(100, b.y * 100)).toFixed(2)}%`;
      const bw = `${Math.max(0, Math.min(100, b.w * 100)).toFixed(2)}%`;
      const bh = `${Math.max(0, Math.min(100, b.h * 100)).toFixed(2)}%`;
      return {
        id: `box_${i + 1}`,
        type: "container",
        props: {
          style: {
            position: "absolute",
            left,
            top,
            width: bw,
            height: bh,
            border: "2px dashed rgba(56,189,248,.55)",
            borderRadius: "10px",
            background: "rgba(56,189,248,.08)",
            overflow: "hidden",
          },
        },
        children: [
          {
            id: `box_${i + 1}_label`,
            type: "text",
            props: {
              text: `区域 ${i + 1}`,
              style: {
                margin: "0",
                padding: "6px 8px",
                fontSize: "12px",
                color: "#e2e8f0",
                background: "rgba(2,6,23,.55)",
                width: "fit-content",
              },
            },
            children: [],
          },
        ],
      };
    }),
  ];

  const tree = {
    id: "root",
    type: "container",
    props: {
      style: {
        minHeight: "100vh",
        padding: "32px",
        background: "#0b1220",
        color: "#e2e8f0",
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, "Apple Color Emoji", "Segoe UI Emoji"',
      },
    },
    children: [
      { id: "title", type: "heading", props: { level: 2, text: "图像复刻（原型）", style: { margin: "0" } }, children: [] },
      {
        id: "hint",
        type: "text",
        props: {
          text: "提示：这是启发式解析结果（非视觉模型），可用 Inspect/标注继续精修。",
          style: { margin: "6px 0 0 0", color: "#cbd5e1" },
        },
        children: [],
      },
      {
        id: "stage",
        type: "container",
        props: {
          style: {
            position: "relative",
            width: "min(960px, 100%)",
            margin: "16px auto 0",
            aspectRatio,
            border: "1px solid rgba(148,163,184,.18)",
            borderRadius: "14px",
            overflow: "hidden",
            background: "rgba(15,23,42,.35)",
          },
        },
        children: stageChildren,
      },
    ],
  };

  await writeJson(uiTreePath(projectId), tree);
  const build = await buildProject({ projectId, reason: "image-import" });

  const history = await readJson(historyPath(projectId), []);
  const createdAt = Date.now();
  const historyId = String(createdAt);
  let checkpoint = null;
  if (build.ok) checkpoint = await createCheckpoint({ projectId, reason: "image-import", build, sourceHistoryId: historyId });
  history.unshift({
    id: historyId,
    type: "image-import",
    createdAt,
    model: { provider: "vision-mock", role: "apply" },
    image: { width: w, height: h, boxes: normalizedBoxes.length },
    build,
    checkpointId: checkpoint?.id || null,
  });
  await writeJson(historyPath(projectId), history);

  return { build, checkpointId: checkpoint?.id || null, shareUrl: checkpoint ? `/share/${checkpoint.id}/` : null };
}

async function applyAnnotation({ projectId, nodeId, instruction, rect }) {
  const trimmed = String(instruction || "").trim();
  if (!trimmed) {
    return { build: { ok: false, reason: "annotate", durationMs: 0, files: [], errors: [{ message: "Empty instruction" }] } };
  }

  const beforeTree = await readJson(uiTreePath(projectId), defaultUiTree());
  const nextTree = cloneUiTree(beforeTree);
  const hit = findNodeWithPath(nextTree, nodeId);
  if (!hit) {
    return { build: { ok: false, reason: "annotate", durationMs: 0, files: [], errors: [{ message: "Node not found" }] } };
  }

  const patch = parseAnnotationInstruction(trimmed);
  if (typeof patch.text === "string" && patch.text) {
    if (["heading", "text", "button"].includes(hit.node.type)) {
      setNodeText(hit.node, patch.text);
    } else {
      hit.node.children = hit.node.children || [];
      hit.node.children.unshift({
        id: `anno_text_${Date.now()}`,
        type: "text",
        props: { text: patch.text, style: { margin: "0" } },
        children: [],
      });
    }
  }
  if (patch.style) setNodeStyle(hit.node, patch.style);

  await writeJson(uiTreePath(projectId), nextTree);
  const build = await buildProject({ projectId, reason: "annotate" });

  const history = await readJson(historyPath(projectId), []);
  const createdAt = Date.now();
  const historyId = String(createdAt);
  let checkpoint = null;
  if (build.ok) checkpoint = await createCheckpoint({ projectId, reason: "annotate", build, sourceHistoryId: historyId });
  history.unshift({
    id: historyId,
    type: "annotate",
    createdAt,
    model: { provider: "manual-annotate", role: "apply" },
    nodeId,
    instruction: trimmed,
    rect: rect || null,
    patch,
    undoUiTree: beforeTree,
    build,
    checkpointId: checkpoint?.id || null,
  });
  await writeJson(historyPath(projectId), history);

  return { build, checkpointId: checkpoint?.id || null, shareUrl: checkpoint ? `/share/${checkpoint.id}/` : null };
}

async function findNodeSource({ projectId, nodeId }) {
  try {
    const indexHtmlPath = path.join(workspaceDir(projectId), "index.html");
    const raw = await fs.readFile(indexHtmlPath, "utf8");
    const needle = `data-node-id="${nodeId}"`;
    const lines = raw.split("\n");
    const idx = lines.findIndex((l) => l.includes(needle));
    return { file: "index.html", line: idx === -1 ? null : idx + 1 };
  } catch {
    return { file: "index.html", line: null };
  }
}

async function getNodeInfo({ projectId, nodeId }) {
  const uiTree = await readJson(uiTreePath(projectId), defaultUiTree());
  const hit = findNodeWithPath(uiTree, nodeId);
  if (!hit) return { ok: false, error: "Node not found" };
  const source = await findNodeSource({ projectId, nodeId });
  return {
    ok: true,
    node: { id: hit.node.id, type: hit.node.type, props: hit.node.props || {} },
    path: hit.path.map((n) => ({ id: n.id, type: n.type })),
    source,
  };
}

async function patchNode({ projectId, nodeId, patch }) {
  const beforeTree = await readJson(uiTreePath(projectId), defaultUiTree());
  const nextTree = cloneUiTree(beforeTree);
  const hit = findNodeWithPath(nextTree, nodeId);
  if (!hit) {
    return { build: { ok: false, reason: "inspect", durationMs: 0, files: [], errors: [{ message: "Node not found" }] } };
  }

  if (typeof patch?.text === "string") setNodeText(hit.node, patch.text);
  if (patch?.style && typeof patch.style === "object") setNodeStyle(hit.node, patch.style);

  await writeJson(uiTreePath(projectId), nextTree);
  const build = await buildProject({ projectId, reason: "inspect" });

  const history = await readJson(historyPath(projectId), []);
  const createdAt = Date.now();
  const historyId = String(createdAt);
  let checkpoint = null;
  if (build.ok) checkpoint = await createCheckpoint({ projectId, reason: "inspect", build, sourceHistoryId: historyId });
  history.unshift({
    id: historyId,
    type: "inspect-edit",
    nodeId,
    patch,
    createdAt,
    model: { provider: "manual", role: "edit" },
    undoUiTree: beforeTree,
    build,
    checkpointId: checkpoint?.id || null,
  });
  await writeJson(historyPath(projectId), history);

  return { build, checkpointId: checkpoint?.id || null, shareUrl: checkpoint ? `/share/${checkpoint.id}/` : null };
}

async function undoLast({ projectId }) {
  const history = await readJson(historyPath(projectId), []);
  const target = history.find((h) => h && h.undoUiTree && !h.undoneAt);
  if (!target) {
    return { build: { ok: false, reason: "undo", durationMs: 0, files: [], errors: [{ message: "Nothing to undo" }] } };
  }

  await writeJson(uiTreePath(projectId), target.undoUiTree);
  const build = await buildProject({ projectId, reason: "undo" });
  target.undoneAt = Date.now();
  const createdAt = Date.now();
  const historyId = String(createdAt);
  let checkpoint = null;
  if (build.ok) checkpoint = await createCheckpoint({ projectId, reason: "undo", build, sourceHistoryId: historyId });
  history.unshift({
    id: historyId,
    type: "undo",
    undoneId: target.id,
    createdAt,
    model: { provider: "system", role: "undo" },
    build,
    checkpointId: checkpoint?.id || null,
  });
  await writeJson(historyPath(projectId), history);
  return { build, checkpointId: checkpoint?.id || null, shareUrl: checkpoint ? `/share/${checkpoint.id}/` : null };
}

async function buildProject({ projectId, reason }) {
  const startedAt = Date.now();
  const uiTree = await readJson(uiTreePath(projectId), defaultUiTree());
  const files = renderProjectFiles({ uiTree });

  await ensureDir(workspaceDir(projectId));
  await Promise.all(
    Object.entries(files).map(async ([relativePath, content]) => {
      const filePath = path.join(workspaceDir(projectId), relativePath);
      await safeWriteFile(filePath, content);
    }),
  );

  const appJsPath = path.join(workspaceDir(projectId), "app.js");
  const check = await runNodeSyntaxCheck(appJsPath, 5000);
  const ok = check.ok;
  return {
    ok,
    reason,
    durationMs: Date.now() - startedAt,
    files: Object.keys(files),
    suggestion: ok ? null : "可尝试：1) Undo 撤销上次修改；2) 回退到历史中的 checkpoint；3) 检查预览脚本语法错误。",
    errors: ok
      ? []
      : [
          {
            file: "app.js",
            message: (check.stderr || check.stdout || "Build failed").trim(),
          },
        ],
  };
}

async function applyPrompt({ projectId, prompt }) {
  const trimmed = String(prompt || "").trim();
  if (!trimmed) {
    return { build: { ok: false, reason: "prompt", durationMs: 0, files: [], errors: [{ message: "Empty prompt" }] } };
  }

  const meta = await readJson(projectMetaPath(projectId), { id: projectId });
  const providerId = meta.models?.apply?.provider || "mock-rules";
  const provider = getProvider(providerId) || getProvider("mock-rules");
  if (!provider) {
    return { build: { ok: false, reason: "prompt", durationMs: 0, files: [], errors: [{ message: "No provider available" }] } };
  }

  const historyAll = await readJson(historyPath(projectId), []);
  const chatLimit = Math.max(0, Math.floor(meta.chatContext?.maxHistoryEntries ?? 20));
  const chatContext = historyAll
    .filter((h) => h?.type === "prompt")
    .slice(0, chatLimit)
    .map((h) => ({ prompt: h.prompt, summary: h.summary, createdAt: h.createdAt }))
    .reverse();
  const intentContext = meta.intentContext || { text: "", locked: false };

  const beforeTree = await readJson(uiTreePath(projectId), defaultUiTree());
  const gen = provider.applyPrompt({ uiTree: beforeTree, prompt: trimmed, projectContext: meta, intentContext, chatContext });
  await writeJson(uiTreePath(projectId), gen.uiTree);

  const build = await buildProject({ projectId, reason: "prompt" });

  const history = await readJson(historyPath(projectId), []);
  const createdAt = Date.now();
  const historyId = String(createdAt);
  let checkpoint = null;
  if (build.ok) checkpoint = await createCheckpoint({ projectId, reason: "prompt", build, sourceHistoryId: historyId });
  history.unshift({
    id: historyId,
    type: "prompt",
    prompt: trimmed,
    createdAt,
    model: { provider: providerId, role: "apply" },
    summary: gen.summary || "",
    build,
    checkpointId: checkpoint?.id || null,
  });
  await writeJson(historyPath(projectId), history);

  return { build, summary: gen.summary || "", checkpointId: checkpoint?.id || null, shareUrl: checkpoint ? `/share/${checkpoint.id}/` : null };
}

module.exports = {
  ensureDefaultProject,
  getProjectState,
  updateSettings,
  applyPrompt,
  buildProject,
  getNodeInfo,
  patchNode,
  undoLast,
  rollbackToCheckpoint,
  deployCurrent,
  importImage,
  applyAnnotation,
};
