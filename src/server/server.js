const http = require("node:http");
const path = require("node:path");

const { serveStaticFile, serveStaticDir } = require("./utils/static");
const { readJsonBody, sendJson, sendText, sendNotFound } = require("./utils/http");
const {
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
} = require("./utils/project");

const PORT = Number(process.env.PORT || 3030);
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(process.cwd(), "public");

async function main() {
  await ensureDefaultProject();
  await buildProject({ projectId: "default", reason: "startup" });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        return serveStaticFile(res, path.join(PUBLIC_DIR, "index.html"));
      }

      if (req.method === "GET" && url.pathname.startsWith("/public/")) {
        return serveStaticDir(req, res, { routePrefix: "/public/", dir: PUBLIC_DIR });
      }

      if (req.method === "GET" && url.pathname.startsWith("/preview/")) {
        return serveStaticDir(req, res, { routePrefix: "/preview/", dir: path.join(process.cwd(), "data/projects/default/workspace") });
      }

      if (req.method === "GET" && url.pathname.startsWith("/share/")) {
        const parts = url.pathname.split("/"); // ["", "share", "<id>", ...]
        const checkpointId = parts[2] || "";
        if (!checkpointId) return sendNotFound(res);
        const prefix = `/share/${checkpointId}/`;
        if (!url.pathname.endsWith("/")) {
          res.writeHead(302, { location: prefix });
          return res.end();
        }
        return serveStaticDir(req, res, {
          routePrefix: prefix,
          dir: path.join(process.cwd(), "data/projects/default/checkpoints", checkpointId, "workspace"),
        });
      }

      if (req.method === "GET" && url.pathname === "/api/state") {
        return sendJson(res, 200, await getProjectState({ projectId: "default" }));
      }

      if (req.method === "POST" && url.pathname === "/api/settings") {
        const body = await readJsonBody(req);
        const result = await updateSettings({ projectId: "default", patch: body || {} });
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && url.pathname === "/api/node") {
        const nodeId = url.searchParams.get("nodeId");
        return sendJson(res, 200, await getNodeInfo({ projectId: "default", nodeId: String(nodeId || "") }));
      }

      if (req.method === "POST" && url.pathname === "/api/prompt") {
        const body = await readJsonBody(req);
        const result = await applyPrompt({ projectId: "default", prompt: String(body?.prompt || "") });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && url.pathname === "/api/node") {
        const body = await readJsonBody(req);
        const result = await patchNode({
          projectId: "default",
          nodeId: String(body?.nodeId || ""),
          patch: body?.patch || {},
        });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && url.pathname === "/api/undo") {
        const result = await undoLast({ projectId: "default" });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && url.pathname === "/api/rollback") {
        const body = await readJsonBody(req);
        const result = await rollbackToCheckpoint({ projectId: "default", checkpointId: String(body?.checkpointId || "") });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && url.pathname === "/api/deploy") {
        const result = await deployCurrent({ projectId: "default" });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && url.pathname === "/api/image/import") {
        const body = await readJsonBody(req);
        const result = await importImage({
          projectId: "default",
          dataUrl: body?.dataUrl,
          width: body?.width,
          height: body?.height,
          boxes: body?.boxes,
        });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && url.pathname === "/api/annotate") {
        const body = await readJsonBody(req);
        const result = await applyAnnotation({
          projectId: "default",
          nodeId: String(body?.nodeId || ""),
          instruction: body?.instruction,
          rect: body?.rect || null,
        });
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && url.pathname === "/healthz") {
        return sendText(res, 200, "ok\n");
      }

      return sendNotFound(res);
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || String(err) });
    }
  });

  server.listen(PORT, HOST, () => {
    // eslint-disable-next-line no-console
    console.log(`[vs-ai-studio] http://${HOST}:${PORT}`);
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exitCode = 1;
});
