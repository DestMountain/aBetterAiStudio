function defaultUiTree() {
  return {
    id: "root",
    type: "container",
    props: {
      style: {
        minHeight: "100vh",
        padding: "32px",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, "Apple Color Emoji", "Segoe UI Emoji"',
      },
    },
    children: [
      {
        id: "title",
        type: "heading",
        props: { level: 1, text: "VS AI Studio", style: { margin: "0" } },
        children: [],
      },
      {
        id: "subtitle",
        type: "text",
        props: {
          text: "可控的 AI 原型 IDE（本地原型）",
          style: { margin: "0", color: "#334155" },
        },
        children: [],
      },
      {
        id: "cta",
        type: "button",
        props: {
          text: "点我试试（交互示例）",
          onClick: { type: "alert", message: "Hello from preview!" },
          style: {
            padding: "10px 14px",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            background: "#ffffff",
            cursor: "pointer",
            width: "fit-content",
          },
        },
        children: [],
      },
    ],
  };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function styleToCss(style) {
  if (!style) return "";
  return Object.entries(style)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${v}`)
    .join(";");
}

function buttonActionAttrs(onClick) {
  if (!onClick) return "";

  // Legacy string support (最小兼容)
  if (typeof onClick === "string") {
    const m = onClick.match(/^alert\\((['\"])(.*)\\1\\)$/);
    if (m) {
      return ` data-action="alert" data-action-message="${escapeHtml(m[2])}"`;
    }
    return "";
  }

  if (typeof onClick === "object" && onClick.type === "alert") {
    return ` data-action="alert" data-action-message="${escapeHtml(onClick.message || "")}"`;
  }
  return "";
}

function renderNode(node, indentLevel = 0) {
  const { id, type, props, children } = node;
  const indent = "  ".repeat(indentLevel);
  const style = styleToCss(props?.style);
  const attrs = [`data-node-id="${escapeHtml(id)}"`, `data-node-type="${escapeHtml(type)}"`];
  if (style) attrs.push(`style="${escapeHtml(style)}"`);

  if (type === "heading") {
    const level = Number(props?.level || 1);
    const tag = `h${Math.min(6, Math.max(1, level))}`;
    return `${indent}<${tag} ${attrs.join(" ")}>${escapeHtml(props?.text || "")}</${tag}>\n`;
  }

  if (type === "text") {
    return `${indent}<p ${attrs.join(" ")}>${escapeHtml(props?.text || "")}</p>\n`;
  }

  if (type === "button") {
    const action = buttonActionAttrs(props?.onClick);
    return `${indent}<button ${attrs.join(" ")}${action}>${escapeHtml(props?.text || "")}</button>\n`;
  }

  if (type === "image") {
    const src = escapeHtml(props?.src || "");
    const alt = escapeHtml(props?.alt || "");
    return `${indent}<img ${attrs.join(" ")} src="${src}" alt="${alt}" />\n`;
  }

  const renderedChildren = (children || []).map((c) => renderNode(c, indentLevel + 1)).join("");
  return `${indent}<div ${attrs.join(" ")}>\n${renderedChildren}${indent}</div>\n`;
}

function renderProjectFiles({ uiTree }) {
  const body = renderNode(uiTree, 2);

  const indexHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VS AI Studio Preview</title>
    <link rel="stylesheet" href="/preview/styles.css" />
  </head>
  <body>
    ${body}
    <script src="/preview/app.js"></script>
  </body>
</html>
`;

  const stylesCss = `html,body{height:100%;margin:0}
`;

  const appJs = `// Preview runtime helpers (Inspect / handlers)
(function(){
  var inspectEnabled = false;
  var selected = null;

  function ensureStyle() {
    if (document.getElementById('__vs_ai_studio_style')) return;
    var style = document.createElement('style');
    style.id = '__vs_ai_studio_style';
    style.textContent = '.vs-ai-studio-selected{outline:2px solid #38bdf8;outline-offset:2px}';
    document.head.appendChild(style);
  }

  function select(el) {
    if (selected) selected.classList.remove('vs-ai-studio-selected');
    selected = el;
    if (selected) selected.classList.add('vs-ai-studio-selected');
  }

  ensureStyle();

  window.addEventListener('message', function(ev){
    var msg = ev && ev.data;
    if (!msg || msg.source !== 'vs-ai-studio') return;
    if (msg.type === 'setInspect') {
      inspectEnabled = !!msg.enabled;
      if (!inspectEnabled) select(null);
      return;
    }
    if (msg.type === 'getNodeRects' && msg.requestId) {
      var nodes = [];
      var list = document.querySelectorAll('[data-node-id]');
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (!(el instanceof Element)) continue;
        var r = el.getBoundingClientRect();
        nodes.push({ nodeId: el.getAttribute('data-node-id'), rect: { x: r.x, y: r.y, width: r.width, height: r.height } });
      }
      window.parent && window.parent.postMessage({ source: 'vs-ai-studio', type: 'nodeRects', requestId: msg.requestId, nodes: nodes }, '*');
      return;
    }
    if (msg.type === 'highlight' && msg.nodeId) {
      try {
        var el = document.querySelector('[data-node-id=\"' + CSS.escape(msg.nodeId) + '\"]');
        if (el) select(el);
      } catch (err) {}
    }
  });

  document.addEventListener('click', function(e){
    var el = e && e.target instanceof Element ? e.target.closest('[data-node-id]') : null;
    if (!el) return;

    if (inspectEnabled) {
      e.preventDefault();
      e.stopPropagation();
      select(el);
      var rect = el.getBoundingClientRect();
      window.parent && window.parent.postMessage({
        source: 'vs-ai-studio',
        type: 'inspect',
        nodeId: el.getAttribute('data-node-id'),
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
      }, '*');
      return;
    }

    var action = el.getAttribute('data-action');
    if (action === 'alert') {
      var message = el.getAttribute('data-action-message') || '';
      alert(message);
    }
  }, true);
})();
`;

  return {
    "index.html": indexHtml,
    "styles.css": stylesCss,
    "app.js": appJs,
  };
}

module.exports = { defaultUiTree, renderProjectFiles };
