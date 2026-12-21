const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
test("the standard Windows build excludes the experimental connector", () => {
  const pkg = require("../package.json");
  assert.ok(!pkg.build.extraResources);
  assert.doesNotMatch(pkg.scripts.dist,/mcp/i);
  assert.doesNotMatch(JSON.stringify(pkg.build.files),/mcp|ai-bridge|integrations/i);
  for (const file of ["main.js","preload.js","renderer/app.js","renderer/index.html"]) {
    assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname,"..",file),"utf8"),/ttw-live|aiApi|ai-bridge|ai-settings.js|ai:commit/);
  }
  const prefs = require("../preferences").normalizePreferences({aiEnabled:true});
  assert.ok(!prefs.aiEnabled);
});
