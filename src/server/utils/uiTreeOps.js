function cloneUiTree(uiTree) {
  return JSON.parse(JSON.stringify(uiTree));
}

function walk(node, visit, path = []) {
  visit(node, path);
  for (const child of node.children || []) {
    walk(child, visit, [...path, node.id]);
  }
}

function findNodeById(root, nodeId) {
  let found = null;
  walk(root, (node) => {
    if (node.id === nodeId) found = node;
  });
  return found;
}

function findNodeWithPath(root, nodeId) {
  let result = null;
  function rec(node, pathNodes) {
    if (result) return;
    const nextPath = [...pathNodes, node];
    if (node.id === nodeId) {
      result = { node, path: nextPath };
      return;
    }
    for (const child of node.children || []) rec(child, nextPath);
  }
  rec(root, []);
  return result;
}

function setNodeText(node, text) {
  node.props = node.props || {};
  node.props.text = text;
}

function setNodeStyle(node, stylePatch) {
  node.props = node.props || {};
  node.props.style = node.props.style || {};
  Object.assign(node.props.style, stylePatch);
}

function insertAfterNode(parent, afterId, newNode) {
  parent.children = parent.children || [];
  if (!afterId) {
    parent.children.push(newNode);
    return;
  }
  const idx = parent.children.findIndex((c) => c.id === afterId);
  if (idx === -1) {
    parent.children.push(newNode);
    return;
  }
  parent.children.splice(idx + 1, 0, newNode);
}

function ensureUniqueIds(root) {
  const seen = new Set();
  walk(root, (node) => {
    let nextId = node.id;
    while (seen.has(nextId)) {
      nextId = `${node.id}_${Math.random().toString(16).slice(2, 6)}`;
    }
    node.id = nextId;
    seen.add(nextId);
  });
  return root;
}

module.exports = {
  cloneUiTree,
  findNodeById,
  findNodeWithPath,
  setNodeText,
  setNodeStyle,
  insertAfterNode,
  ensureUniqueIds,
};
