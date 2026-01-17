const mockRules = require("./mockRules");
const mockMinimal = require("./mockMinimal");

const PROVIDERS = new Map([
  ["mock-rules", { id: "mock-rules", label: "Mock Rules", applyPrompt: mockRules.applyPrompt }],
  ["mock-minimal", { id: "mock-minimal", label: "Mock Minimal", applyPrompt: mockMinimal.applyPrompt }],
]);

function listProviders() {
  return [...PROVIDERS.values()].map((p) => ({ id: p.id, label: p.label }));
}

function getProvider(id) {
  return PROVIDERS.get(id) || null;
}

module.exports = { listProviders, getProvider };

