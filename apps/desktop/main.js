/**
 * Electron entry point.
 *
 * The game is built from native ES modules, and Chromium refuses to load
 * module scripts over file://, so the app serves itself over a loopback port
 * chosen by the OS and points the window at that. It reuses tools/server.js
 * unchanged rather than keeping a second server implementation alive.
 */

const { app, BrowserWindow, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

let server = null;
let win = null;

async function start() {
  const root = path.join(__dirname, "app");
  const { startServer } = await import(
    pathToFileURL(path.join(root, "tools", "server.mjs")).href
  );

  server = await startServer(root, 0);

  win = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 900,
    minHeight: 640,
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
