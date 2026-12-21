const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("preferencesApi", {
  load: () => ipcRenderer.invoke("preferences:load"),
  save: (prefs) => ipcRenderer.invoke("preferences:save", prefs)
});

contextBridge.exposeInMainWorld("notesApi", {
  load: () => ipcRenderer.invoke("notes:load"),
  save: (notes) => ipcRenderer.invoke("notes:save", notes),
  openDataFolder: () => ipcRenderer.invoke("notes:openDataFolder")
});

contextBridge.exposeInMainWorld("appWindow", {
  hide: () => ipcRenderer.invoke("window:hide")
});

contextBridge.exposeInMainWorld("reminderApi", {
  show: (payload) => ipcRenderer.invoke("notify:show", payload)
});

contextBridge.exposeInMainWorld("linkApi", {
  open: (url) => ipcRenderer.invoke("link:open", url)
});

if (process.argv.includes("--ttw-lab")) {
  contextBridge.exposeInMainWorld("labApi", {
    connect(handler) {
      ipcRenderer.on("lab:call", async (_event, id, request) => {
        try {
          ipcRenderer.send("lab:result", id, await handler(request));
        } catch {
          ipcRenderer.send("lab:result", id, { error: "Board operation failed. Check the board before retrying." });
        }
      });
      ipcRenderer.send("lab:ready");
    }
  });
}
