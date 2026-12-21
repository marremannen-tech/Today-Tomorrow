const { app, BrowserWindow, ipcMain, shell, Tray, Menu, Notification } = require("electron");
const path = require("path");
const fs = require("fs");

const mcpPreview = !app.isPackaged && process.argv.includes("--mcp-preview");
const testBoard = mcpPreview || (!app.isPackaged && process.argv.includes("--test-board"));
const windowTitle = mcpPreview ? "Today Tomorrow Whenever – MCP-labb" : testBoard ? "Today Tomorrow Whenever – Testtavla" : "Today Tomorrow Whenever";

// Separate the test profile before Electron acquires its single-instance lock.
if (testBoard) {
  const profile = path.join(app.getPath("appData"), mcpPreview ? "ttw-mcp-preview" : "today-tomorrow-whenever-dev");
  fs.mkdirSync(profile, { recursive: true });
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
}

if (process.platform === "win32") {
  const id = "se.martinlarsson.todaytomorrowwhenever";
  app.setAppUserModelId(testBoard ? id + ".dev" : id);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

let mainWindow;
let tray;
let isQuiting = false;

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    ensureDataFile();
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  });
}

function getDataFilePath() {
  return path.join(app.getPath("userData"), "notes.json");
}

const { readBoard, writeBoard } = require("./board-storage");

function ensureDataFile() {
  const filePath = getDataFilePath();

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify({ today: [], tomorrow: [], whenever: [], finished: [] }, null, 2), "utf-8");
  }

  return filePath;
}

function createTray(en) {
  if (!tray) {

  tray = new Tray(path.join(__dirname, "assets", "icon.png"));
  tray.setToolTip(windowTitle);

    tray.on("double-click", () => showMainWindow());
  }
  const contextMenu = Menu.buildFromTemplate([
    {
      label: en ? "Show app" : "Visa appen",
      click: () => showMainWindow()
    },
    {
      label: en ? "Hide app" : "Dölj appen",
      click: () => {
        if (mainWindow) mainWindow.hide();
      }
    },
    { type: "separator" },
    {
      label: en ? "Quit" : "Avsluta",
      click: () => {
        isQuiting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
}

function showMainWindow() {
  if (!mainWindow) return;

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.show();
  mainWindow.focus();

  if (process.platform === "win32") {
    mainWindow.moveTop();
  }
}

function createWindow() {
  const placement = require("./preferences").windowPlacement(app, require("electron").screen);
  mainWindow = new BrowserWindow({
    ...placement.bounds,
    minWidth: Math.min(760, placement.bounds.width),
    minHeight: Math.min(520, placement.bounds.height),
    backgroundColor: "#F9BFDE",
    title: windowTitle,
    icon: path.join(__dirname, "assets", "icon.png"),
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      additionalArguments: mcpPreview ? ["--ttw-lab"] : [],
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  placement.track(mainWindow);
  if (testBoard) {
    mainWindow.on("page-title-updated", (event) => event.preventDefault());
  }
  require("./preferences").registerPreferences({ app, ipcMain, window: mainWindow, changed(prefs) {
    createTray(prefs.language === "en");
  }});
  if (mcpPreview) require("./mcp-preview/bridge").start(app, mainWindow, ipcMain);
  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));

  mainWindow.on("close", (event) => {
    if (!isQuiting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });


}

app.on("before-quit", () => {
  isQuiting = true;
});

app.on("window-all-closed", () => {
  // På Windows behåller vi appen i bakgrunden/tray tills användaren väljer Avsluta.
});

ipcMain.handle("notes:load", async () => {
  const filePath = ensureDataFile();

  return readBoard(filePath);
});

ipcMain.handle("notes:save", async (_event, notes) => {
  const filePath = ensureDataFile();
  writeBoard(filePath, notes);
  return true;
});

ipcMain.handle("notes:openDataFolder", async () => {
  shell.openPath(app.getPath("userData"));
});

ipcMain.handle("window:hide", async () => {
  if (mainWindow) mainWindow.hide();
});

ipcMain.handle("link:open", async (_event, value) => {
  if (typeof value !== "string") return false;

  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    if (!url.hostname || url.username || url.password) return false;

    await shell.openExternal(url.toString());
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle("notify:show", async (_event, payload) => {
  const title = payload && payload.title ? String(payload.title) : "Påminnelse";
  const body = payload && payload.body ? String(payload.body) : "";

  if (Notification.isSupported()) {
    const notification = new Notification({
      title,
      body,
      icon: path.join(__dirname, "assets", "icon.png")
    });

    notification.on("click", () => showMainWindow());
    notification.show();
    return true;
  }

  return false;
});
