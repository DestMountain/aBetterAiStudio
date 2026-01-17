const { cloneUiTree, ensureUniqueIds, findNodeById, setNodeText, setNodeStyle, insertAfterNode } = require("./uiTreeOps");

function includesAny(text, keywords) {
  return keywords.some((k) => text.includes(k));
}

function landingTemplate() {
  return {
    id: "root",
    type: "container",
    props: {
      style: {
        minHeight: "100vh",
        padding: "64px 28px",
        display: "flex",
        justifyContent: "center",
        background:
          "radial-gradient(900px 500px at 20% 0%, rgba(56,189,248,.18), transparent 60%), radial-gradient(900px 600px at 80% 10%, rgba(99,102,241,.18), transparent 60%), #0b1220",
        color: "#e2e8f0",
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, "Apple Color Emoji", "Segoe UI Emoji"',
      },
    },
    children: [
      {
        id: "container",
        type: "container",
        props: {
          style: {
            width: "min(920px, 100%)",
            border: "1px solid rgba(148,163,184,.18)",
            borderRadius: "18px",
            padding: "28px",
            background: "rgba(15,23,42,.72)",
            backdropFilter: "blur(10px)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          },
        },
        children: [
          {
            id: "heroTitle",
            type: "heading",
            props: { level: 1, text: "把想法变成可运行原型", style: { margin: "0" } },
            children: [],
          },
          {
            id: "heroSubtitle",
            type: "text",
            props: {
              text: "输入一句话 → 自动构建 → 预览运行 → Inspect 定点修改 → Checkpoint 回退",
              style: { margin: "0", color: "#cbd5e1" },
            },
            children: [],
          },
          {
            id: "ctaRow",
            type: "container",
            props: { style: { display: "flex", gap: "10px", marginTop: "10px", flexWrap: "wrap" } },
            children: [
              {
                id: "ctaPrimary",
                type: "button",
                props: {
                  text: "开始体验",
                  onClick: { type: "alert", message: "这里只是原型演示" },
                  style: {
                    padding: "10px 14px",
                    borderRadius: "12px",
                    border: "1px solid rgba(56,189,248,.55)",
                    background: "rgba(56,189,248,.12)",
                    color: "#e2e8f0",
                    cursor: "pointer",
                  },
                },
                children: [],
              },
              {
                id: "ctaSecondary",
                type: "button",
                props: {
                  text: "查看文档",
                  onClick: { type: "alert", message: "把这里替换成跳转/打开链接" },
                  style: {
                    padding: "10px 14px",
                    borderRadius: "12px",
                    border: "1px solid rgba(148,163,184,.22)",
                    background: "rgba(2,6,23,.35)",
                    color: "#e2e8f0",
                    cursor: "pointer",
                  },
                },
                children: [],
              },
            ],
          },
        ],
      },
    ],
  };
}

function loginTemplate() {
  return {
    id: "root",
    type: "container",
    props: {
      style: {
        minHeight: "100vh",
        padding: "48px 18px",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background: "#0b1220",
        color: "#e2e8f0",
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, "Apple Color Emoji", "Segoe UI Emoji"',
      },
    },
    children: [
      {
        id: "card",
        type: "container",
        props: {
          style: {
            width: "min(420px, 100%)",
            border: "1px solid rgba(148,163,184,.18)",
            borderRadius: "16px",
            padding: "22px",
            background: "rgba(15,23,42,.72)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          },
        },
        children: [
          { id: "title", type: "heading", props: { level: 2, text: "登录", style: { margin: "0" } }, children: [] },
          {
            id: "hint",
            type: "text",
            props: { text: "这是一个静态原型（后续可接入真实后端）", style: { margin: "0", color: "#cbd5e1" } },
            children: [],
          },
          {
            id: "cta",
            type: "button",
            props: {
              text: "提交",
              onClick: { type: "alert", message: "提交" },
              style: {
                marginTop: "8px",
                padding: "10px 14px",
                borderRadius: "12px",
                border: "1px solid rgba(56,189,248,.55)",
                background: "rgba(56,189,248,.12)",
                color: "#e2e8f0",
                cursor: "pointer",
              },
            },
            children: [],
          },
        ],
      },
    ],
  };
}

function applyPromptToUiTree({ uiTree, prompt }) {
  const normalized = prompt.replace(/\s+/g, " ").trim();
  const model = { provider: "mock-rules", role: "apply" };

  // 1) 如果显式要求“做一个/生成一个/新建”，直接套模板
  if (includesAny(normalized, ["做一个", "生成一个", "新建", "创建"])) {
    if (includesAny(normalized, ["登录", "注册"])) {
      return { uiTree: ensureUniqueIds(loginTemplate()), model, summary: "使用登录页模板生成原型" };
    }
    if (includesAny(normalized, ["落地页", "landing", "CTA", "营销"])) {
      return { uiTree: ensureUniqueIds(landingTemplate()), model, summary: "使用落地页模板生成原型" };
    }
  }

  // 2) 否则当作增量修改：尝试改标题、改按钮颜色、添加按钮
  const next = cloneUiTree(uiTree);

  const titleCandidate = findNodeById(next, "title") || findNodeById(next, "heroTitle");
  const ctaCandidate = findNodeById(next, "cta") || findNodeById(next, "ctaPrimary") || findNodeById(next, "cta");

  let summaryParts = [];

  const mTitle = normalized.match(/标题.*?(改成|修改为|变成)\\s*([^\n]+)$/);
  if (mTitle && titleCandidate) {
    setNodeText(titleCandidate, mTitle[2].replace(/^[:：]/, "").trim());
    summaryParts.push("更新标题");
  }

  if (ctaCandidate && includesAny(normalized, ["按钮", "CTA"])) {
    if (includesAny(normalized, ["绿色", "绿"])) {
      setNodeStyle(ctaCandidate, { background: "rgba(34,197,94,.18)", border: "1px solid rgba(34,197,94,.55)" });
      summaryParts.push("更新按钮为绿色");
    } else if (includesAny(normalized, ["红色", "红"])) {
      setNodeStyle(ctaCandidate, { background: "rgba(239,68,68,.18)", border: "1px solid rgba(239,68,68,.55)" });
      summaryParts.push("更新按钮为红色");
    } else if (includesAny(normalized, ["蓝色", "蓝"])) {
      setNodeStyle(ctaCandidate, { background: "rgba(56,189,248,.12)", border: "1px solid rgba(56,189,248,.55)" });
      summaryParts.push("更新按钮为蓝色");
    }
  }

  const mAddBtn = normalized.match(/添加.*?按钮\\s*([^\n]*)$/);
  if (mAddBtn) {
    const label = (mAddBtn[1] || "").trim().replace(/^[:：-]/, "").trim() || "新增按钮";
    const newNode = {
      id: `btn_${Date.now()}`,
      type: "button",
      props: {
        text: label,
        onClick: { type: "alert", message: label },
        style: {
          padding: "10px 14px",
          borderRadius: "12px",
          border: "1px solid rgba(148,163,184,.22)",
          background: "rgba(2,6,23,.35)",
          color: "#e2e8f0",
          cursor: "pointer",
        },
      },
      children: [],
    };

    // 优先插入到 CTA Row，其次插到 root 末尾
    const ctaRow = findNodeById(next, "ctaRow") || next;
    insertAfterNode(ctaRow, ctaCandidate?.id || null, newNode);
    summaryParts.push("添加按钮");
  }

  if (summaryParts.length === 0) {
    summaryParts.push("记录指令（未匹配到可执行规则）");
  }

  return { uiTree: ensureUniqueIds(next), model, summary: summaryParts.join("，") };
}

module.exports = { applyPromptToUiTree };
