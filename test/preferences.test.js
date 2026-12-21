const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { normalizePreferences, registerPreferences, fitBounds } = require("../preferences");

test("window stays reachable after a display disconnect or resolution change", () => {
  const laptop = { x: 0, y: 0, width: 1366, height: 728 };
  const left = { x: -1920, y: 0, width: 1920, height: 1040 };
  const saved = { x: -1500, y: 50, width: 1000, height: 830 };
  assert.deepEqual(fitBounds(saved, [laptop, left]), saved);
  assert.deepEqual(fitBounds(saved, [laptop]), { width: 1000, height: 728 });
  assert.deepEqual(fitBounds({ ...saved, x: 960 }, [laptop]), { x: 366, y: 0, width: 1000, height: 728 });
});

test("preferences trim labels and reject invalid sizes and flags", () => {
  const prefs = normalizePreferences({
    labels: { today: "  Idag ", tomorrow: " ", finished: "x".repeat(33) },
    size: 99, onTop: "false"
  });
  assert.deepEqual(prefs, {
    labels: { today: "Idag", tomorrow: "Tomorrow", whenever: "Whenever", finished: "Finished" },
    language:"sv", size: 14, theme: "pink", onTop: false, showTools: false
  });
});

test("test board restores settings after restart without touching Windows login", t => {
  const dir = mkdtempSync(join(tmpdir(), "ttw-prefs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const app = { getPath: () => dir, isPackaged: false };
  const handlers = new Map();
  const ipcMain = { handle: (name, fn) => handlers.set(name, fn) };
  let pinned;
  const window = { webContents: {}, setAlwaysOnTop: value => pinned = value, once() {} };
  registerPreferences({ app, ipcMain, window });
  assert.equal(pinned, false);
  const saved = handlers.get("preferences:save")({ sender: window.webContents }, {
    labels: { finished: "Klart" }, size: 19, onTop: true, showTools: true, launch: true, theme: "sage"
  });
  assert.equal(saved.launch, false);
  assert.equal(saved.canLaunch, false);
  pinned = false;
  registerPreferences({ app, ipcMain, window });
  assert.equal(pinned, true);
  assert.equal(saved.labels.finished, "Klart");
  assert.equal(saved.size, 19);
  assert.equal(saved.theme, "sage");
  assert.deepEqual(handlers.get("preferences:load")(), saved);
});
