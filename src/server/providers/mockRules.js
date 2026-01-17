const { applyPromptToUiTree } = require("../utils/promptGenerator");

function applyPrompt({ uiTree, prompt }) {
  const { uiTree: next, summary } = applyPromptToUiTree({ uiTree, prompt });
  return { uiTree: next, summary };
}

module.exports = { applyPrompt };

