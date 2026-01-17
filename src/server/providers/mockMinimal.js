const { cloneUiTree, ensureUniqueIds, findNodeById, setNodeText } = require("../utils/uiTreeOps");

function applyPrompt({ uiTree, prompt }) {
  const next = cloneUiTree(uiTree);

  const title = findNodeById(next, "title") || findNodeById(next, "heroTitle");
  if (title) {
    setNodeText(title, prompt);
    return { uiTree: ensureUniqueIds(next), summary: "将标题替换为指令文本" };
  }

  return {
    uiTree: ensureUniqueIds({
      id: "root",
      type: "container",
      props: { style: { minHeight: "100vh", padding: "32px" } },
      children: [
        { id: "title", type: "heading", props: { level: 1, text: prompt, style: { margin: "0" } }, children: [] },
        { id: "hint", type: "text", props: { text: "（mock-minimal）", style: { margin: "8px 0 0 0" } }, children: [] },
      ],
    }),
    summary: "生成最小页面（标题=指令）",
  };
}

module.exports = { applyPrompt };

