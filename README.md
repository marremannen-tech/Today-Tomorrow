# MCP preview · Windows development branch

**[Start here — setup and ChatGPT connection](mcp-preview/README.md)** · [Standard Windows app](https://github.com/marremannen-tech/Today-Tomorrow/releases/tag/v1.4.0)

This branch runs a separate test board. The Windows download below is the standard edition without MCP.

# Today, Tomorrow, Whenever

A personal Kanban board for Windows. Put a task in **Today**, drag it to **Tomorrow** if plans change, or keep it in **Whenever** until you have time. Your board stays on your computer and works offline without an account.

[![Download for Windows x64](https://img.shields.io/badge/Download_for_Windows_x64-v1.4.0-35624b?style=for-the-badge&logo=windows)](https://github.com/marremannen-tech/Today-Tomorrow/releases/download/v1.4.0/Today-Tomorrow-Whenever-Setup-1.4.0.exe)

[Download the Windows installer · 96.2 MiB](https://github.com/marremannen-tech/Today-Tomorrow/releases/download/v1.4.0/Today-Tomorrow-Whenever-Setup-1.4.0.exe) · [Release notes](https://github.com/marremannen-tech/Today-Tomorrow/releases/tag/v1.4.0) · [MIT license](LICENSE)

**Language** · Switch between Swedish and English in **Inställningar → Språk / Language**. Select **Spara** to apply. This guide uses the Swedish button names.

![A sample board with three columns, a starred workshop card and its checklist, color labels and progress bars](docs/screenshots/board.png)

## Install on Windows

1. On a Windows x64 PC, [download the installer](https://github.com/marremannen-tech/Today-Tomorrow/releases/download/v1.4.0/Today-Tomorrow-Whenever-Setup-1.4.0.exe). If you are on the Releases page, choose the **.exe** under **Assets**. The source archives are for developers.
2. Open **Today-Tomorrow-Whenever-Setup-1.4.0.exe** and follow the setup wizard. Keep the default folder or choose your own.
3. Launch **Today Tomorrow Whenever** from the Start menu or desktop shortcut.

The installer includes Electron and everything needed to run the app. You do not need Node.js, npm, Git, Python or a GitHub account.

**Windows notice** · This release is unsigned. Windows may show an unknown publisher warning, and managed computers may block installation. Download only from this project's releases. On a managed PC, follow your organization's software policy.

<details>
<summary>Verify the downloaded file with PowerShell (optional)</summary>

Run this in the folder containing the installer.

```powershell
Get-FileHash -Algorithm SHA256 ".\Today-Tomorrow-Whenever-Setup-1.4.0.exe"
```

The expected SHA-256 digest is `a6c9184c7b357d18daac50379dcd5778a7567a0f460ca7abc6952381d1e3e565`.

</details>

## Your first board

| To do this | Use this control |
| --- | --- |
| Add a task | Type in **Ny anteckning…** and press **Enter**. |
| Plan your day | Drag a card between columns. Drag a column by its heading to reorder the board. |
| Prioritize | Hover over a card and select the star. Right-click for **Färgmarkering** (color), **Duplicera** (duplicate), **Flytta till** (move) or **Arkivera** (archive). |
| Break down a task | Open **⋯** to edit the checklist, link, weekly schedule or progress. Click the checklist count on the board to tick off items. |
| Get a reminder | Click the clock and choose a date or a shortcut. Keep the app running for reminders. |
| Find a task | Press **Ctrl+F** to search cards, checklists, links and color names, including archived cards. Press **Esc** to clear the search. |
| Finish work | Check a card and select **Arkivera klara** to archive completed cards. Open **Arkiv** to see them again. |
| Customize | Open **Inställningar** to add columns, name colors, choose from eight themes, change text size or keep the window on top. Select **Spara** to save. |

Closing the window keeps the app in the system tray. Double-click the tray icon to reopen it. Right-click the icon and select **Avsluta** to quit completely.

| Edit a card | Choose a theme |
| --- | --- |
| ![Card editor showing color choices, a checklist and weekly scheduling options](docs/screenshots/card.png) | ![Settings with eight themes, custom columns and the archive name](docs/screenshots/themes.png) |

## Data, backups and upgrades

Open **Inställningar → Datamapp** to find your files in `%APPDATA%\today-tomorrow-whenever`. The board is stored in `notes.json`. Appearance and window placement are stored separately in `preferences.json` and `window.json`.

The app keeps up to five daily board snapshots in `backups`. They live on the same drive, so keep an extra copy elsewhere if you need protection from disk failure.

- **Upgrade** — Quit from the tray, copy your data folder to a safe location, then run the new installer under the same Windows account. Avoid opening a board with custom columns in version 1.2.0, which cannot preserve them.
- **Restore a board** — Quit from the tray. Rename the current `notes.json` to keep it safe. Copy the desired dated snapshot from `backups` into the data folder, rename the copy to `notes.json` and reopen the app.

## AI Integration

The standard Windows installer does not include a connector. Settings shows the integration as **Not installed**. The optional [MCP preview branch](https://github.com/marremannen-tech/Today-Tomorrow/tree/mcp-preview) includes the source and [setup guide](https://github.com/marremannen-tech/Today-Tomorrow/blob/mcp-preview/mcp-preview/README.md) for a separate test board. It cannot access your installed board.

[Download MCP preview source (.zip)](https://github.com/marremannen-tech/Today-Tomorrow/archive/refs/heads/mcp-preview.zip)

**Security notice**
When installing in windows it may trigger security detection because of integrations localy in windows.
Security software may respond differently depending on the environment and organizational policies. Never disable or bypass security protections to install this integration.
All AI connections are disabled by default.

## Run from source

For development on Windows, use Node.js 24 and npm. From the project directory, run the following in PowerShell.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run dev
```

The development board uses `%APPDATA%\today-tomorrow-whenever-dev`. It starts empty and stays separate from the installed app. **`npm.cmd start` uses your regular board.**

Build the standard Windows installer with `npm.cmd run dist`. Output goes to `dist/standard-1.4.0`.

[Changelog](CHANGELOG.md) · [Report an issue](https://github.com/marremannen-tech/Today-Tomorrow/issues) · [MIT license](LICENSE)

Please use fictional examples in bug reports. Your board files and backups may contain private information.
