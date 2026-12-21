const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { randomUUID } = require("node:crypto");

function start(app, win, ipc) {
  const marker = path.join(app.getPath("userData"), "lab-endpoint.json");
  const pipe = "\\\\.\\pipe\\ttw-preview-" + randomUUID();
  const token = randomUUID();
  const waiting = new Map();
  let ready = false;
  ipc.on("lab:ready", event => {
    if (event.sender === win.webContents) ready = true;
  });
  win.webContents.on("did-start-loading", () => { ready = false; });
  ipc.on("lab:result", (event, id, result) => {
    if (event.sender === win.webContents) waiting.get(id)?.(result);
  });

  const server = net.createServer(socket => {
    const id = randomUUID();
    let buffer = "";
    let sent = false;
    function finish(result) {
      waiting.delete(id);
      if (!socket.destroyed) socket.end(JSON.stringify(result) + "\n");
    }
    socket.on("error", () => socket.destroy());
    socket.on("close", () => waiting.delete(id));
    socket.setTimeout(8000, () => socket.destroy());
    socket.setEncoding("utf8");
    socket.on("data", chunk => {
      if (sent) return;
      buffer += chunk;
      if (buffer.length > 8192) return socket.destroy();
      if (!buffer.includes("\n")) return;
      sent = true;
      if (!ready || win.isDestroyed()) return finish({ error: "Preview is not ready." });
      try {
        const request = JSON.parse(buffer.trim());
        if (request.token !== token) return finish({error:"Preview token mismatch."});
        waiting.set(id, finish);
        win.webContents.send("lab:call", id, request);
      } catch {
        finish({ error: "Invalid request." });
      }
    });
  });
  server.listen(pipe, () => fs.writeFileSync(marker, JSON.stringify({ pipe, token })));
  app.once("before-quit", () => {
    ready = false;
    server.close();
    fs.rmSync(marker, { force: true });
  });
}

module.exports = { start };
