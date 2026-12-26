/**
 * Electron entry point.
 *
 * The game is built from native ES modules, and Chromium refuses to load
 * module scripts over file://, so the app serves itself over a loopback port
 * chosen by the OS and points the window at that. It reuses tools/server.js
 * unchanged rather than keeping a second server implementation alive.
 */

const { app, BrowserWindow, screen, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

/** Preferred window size, in CSS pixels. */
const WANTED = { width: 1280, height: 880 };

/**
 * The preferred size, shrunk to fit the display it will open on.
 *
 * A Steam Deck's screen is 1280x800, so the preferred height alone opens a
 * window taller than the panel and pushes the sidebar off the bottom. Asking
 * the display for its work area also keeps the window clear of panels and
 * docks on an ordinary desktop.
 */
function windowSize() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return {
    width: Math.min(WANTED.width, width),
    height: Math.min(WANTED.height, height),
  };
}

let server = null;
let win = null;

async function start() {
  const root = path.join(__dirname, "app");
  const { startServer } = await import(
    pathToFileURL(path.join(root, "tools", "server.mjs")).href
  );

  server = await startServer(root, 0);

  const { width, height } = windowSize();

  win = new BrowserWindow({
    width,
    height,
    // Floors, not demands: a window may not be given its minimum on a small
    // panel, and refusing to shrink below one is worse than a tight layout.
    minWidth: Math.min(900, width),
    minHeight: Math.min(640, height),
    backgroundColor: "#14161a",
    autoHideMenuBar: true,
    title: "EinsteinTile",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Anything that tries to open a new window goes to the real browser instead.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  await win.loadURL(server.url);
}

app.whenReady().then(start);

app.on("window-all-closed", async () => {
  if (server) await server.close();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) start();
});
