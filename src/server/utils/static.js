const fs = require("node:fs/promises");
const path = require("node:path");

const MIME = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".svg", "image/svg+xml"],
]);

function contentTypeFor(filePath) {
  return MIME.get(path.extname(filePath).toLowerCase()) || "application/octet-stream";
}

async function serveStaticFile(res, filePath) {
  try {
    const buf = await fs.readFile(filePath);
    res.writeHead(200, {
      "content-type": contentTypeFor(filePath),
      "cache-control": "no-store",
    });
    res.end(buf);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not Found\n");
  }
}

function safeJoin(baseDir, relPath) {
  const cleaned = relPath.replaceAll("\\\\", "/").replace(/^\//, "");
  const resolved = path.resolve(baseDir, cleaned);
  const baseResolved = path.resolve(baseDir);
  if (!resolved.startsWith(baseResolved + path.sep) && resolved !== baseResolved) {
    return null;
  }
  return resolved;
}

async function serveStaticDir(req, res, { routePrefix, dir }) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const rel = url.pathname.slice(routePrefix.length);
  const wanted = rel === "" ? "index.html" : rel;
  const filePath = safeJoin(dir, wanted);
  if (!filePath) {
    res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    return res.end("Bad Request\n");
  }
  return serveStaticFile(res, filePath);
}

module.exports = { serveStaticFile, serveStaticDir };
