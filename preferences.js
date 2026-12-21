const fs = require("node:fs");
const path = require("node:path");

const defaults = { today: "Today", tomorrow: "Tomorrow", whenever: "Whenever", finished: "Finished" };

function normalizePreferences(input) {
  const labels = {};
  for (const [lane, fallback] of Object.entries(defaults)) {
    const text = input?.labels?.[lane];
    labels[lane] = typeof text === "string" && text.trim() && text.length <= 32 ? text.trim() : fallback;
  }
  const size = input?.size;
  return {
    language: input?.language === "en" ? "en" : "sv",
    labels,
    theme: ["pink", "gray", "sand", "blue", "mint", "lilac", "peach", "sage"].includes(input?.theme) ? input.theme : "pink",
    size: Number.isInteger(size) && size >= 12 && size <= 22 ? size : 14,
    onTop: input?.onTop === true,
    showTools: input?.showTools === true
  };
}

function registerPreferences({ app, ipcMain, window, changed = () => {} }) {
  const file = path.join(app.getPath("userData"), "preferences.json");
  const canLaunch = process.platform === "win32" && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;
  let prefs;
  try {
    prefs = normalizePreferences(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    prefs = normalizePreferences();
  }
  changed(prefs);
  window.setAlwaysOnTop(prefs.onTop);

  function read() {
    return { ...prefs, canLaunch, launch: canLaunch && app.getLoginItemSettings().openAtLogin };
  }

  ipcMain.handle("preferences:load", read);
  ipcMain.handle("preferences:save", (event, input) => {
    if (event.sender !== window.webContents) throw new Error("Okänt fönster");
    const next = normalizePreferences(input);
    fs.writeFileSync(file + ".tmp", JSON.stringify(next, null, 2));
    fs.renameSync(file + ".tmp", file);
    prefs = next;
    changed(next);
    window.setAlwaysOnTop(next.onTop);
    if (canLaunch && typeof input.launch === "boolean" && input.launch !== read().launch) {
      app.setLoginItemSettings({ openAtLogin: input.launch });
    }
    return read();
  });
  window.once("closed", () => {
    ipcMain.removeHandler("preferences:load");
    ipcMain.removeHandler("preferences:save");
  });
}

function fitBounds(saved, areas) {
  const valid = saved && ["x", "y", "width", "height"].every(key => Number.isSafeInteger(saved[key]));
  const overlap = area => Math.max(0, Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x))
    * Math.max(0, Math.min(saved.y + saved.height, area.y + area.height) - Math.max(saved.y, area.y));
  const area = valid ? areas.reduce((best, item) => overlap(item) > overlap(best) ? item : best) : areas[0];
  const width = Math.min(area.width, Math.max(760, valid ? saved.width : 1080));
  const height = Math.min(area.height, Math.max(520, valid ? saved.height : 680));
  if (!valid || !overlap(area)) return { width, height };
  return {
    width, height,
    x: Math.max(area.x, Math.min(saved.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(saved.y, area.y + area.height - height))
  };
}

function windowPlacement(app, screen) {
  const file = path.join(app.getPath("userData"), "window.json");
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    saved = null;
  }
  const areas = [screen.getPrimaryDisplay().workArea, ...screen.getAllDisplays().map(d => d.workArea)];
  return {
    bounds: fitBounds(saved, areas),
    track(win) {
      if (saved?.maximized === true) win.maximize();
      let timer;
      function persist() {
        clearTimeout(timer);
        if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
        const placement = { ...win.getNormalBounds(), maximized: win.isMaximized() };
        try {
          fs.writeFileSync(file, JSON.stringify(placement));
        } catch (error) {
          console.warn("Kunde inte spara fönsterplaceringen", error.message);
        }
      }
      for (const event of ["resize", "move", "maximize", "unmaximize"]) {
        win.on(event, () => {
          clearTimeout(timer);
          timer = setTimeout(persist, 300);
        });
      }
      win.on("close", persist);
      win.on("hide", persist);
    }
  };
}

module.exports = { normalizePreferences, registerPreferences, fitBounds, windowPlacement };
