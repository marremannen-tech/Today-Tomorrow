# Local MCP preview for Windows

This developer preview runs a separate Electron board named **MCP preview**. It uses Node.js over STDIO and a Windows named pipe. It cannot connect to your installed 1.4.0 board. No custom executable or public server is needed.

Use fictional tasks only. Clients can read and change preview cards without a confirmation dialog. Any process with access to the profile endpoint can use the preview. Your AI provider may process tool results in the cloud.

## Start the preview

1. Install Node.js 24 with npm if you do not already have it. [Download this branch](https://github.com/marremannen-tech/Today-Tomorrow/archive/refs/heads/mcp-preview.zip) and extract it to a stable location.
2. Open PowerShell in the extracted folder containing the top-level package.json. Run the following commands. The first two install dependencies inside the project.

```powershell
npm.cmd ci
npm.cmd ci --prefix mcp-preview --ignore-scripts
npm.cmd run mcp:config
npm.cmd run mcp:preview
```

3. Keep the preview running. On later starts only the last command is needed. The preview stores data under `%APPDATA%\ttw-mcp-preview`. Closing its window hides it. Use the preview tray menu **Quit / Avsluta** to disconnect.

## Connect ChatGPT Desktop

In a desktop client that offers local MCP, open **Settings → Plugins → Add → MCP**. Use **STDIO**. Copy the name, command and single argument printed by `npm.cmd run mcp:config` into their respective fields. Paste paths without extra quotes, even when they contain spaces. Leave the working directory and environment empty. Other compatible clients can use the printed JSON. Do not post the generated paths publicly.

Save, then try **@ttw-preview list the columns on my preview board** in a new chat. Check that the board is **MCP preview** before testing a write. If the client accepts only a remote URL, this configuration is unavailable. If an older preview is running, quit that instance before starting this one.

## Build your own integration

Edit **server.cjs** for tool schemas and the STDIO client, **bridge.js** for the local pipe, and **handleLabRequest** in **renderer/app.js** for board actions. JavaScript runs from source. There is no compilation step. Keep the preview separate from personal data. The available tools are board_info, list_notes, create_note, move_note and set_reminder. Use local time in YYYY-MM-DDTHH:mm format.

Run `node mcp-preview/check.cjs --offline` to check tool discovery and isolation. With the preview running, `node mcp-preview/check.cjs` creates a sample card with a reminder and moves it. Remove the sample before repeating the test.

**Security notice**
When installing in windows it may trigger security detection because of integrations localy in windows.
Security software may respond differently depending on the environment and organizational policies. Never disable or bypass security protections to install this integration.
All AI connections are disabled by default.
