const { app, BrowserWindow, dialog, Menu, shell } = require("electron");
const { spawn } = require("node:child_process");
const { createServer } = require("node:net");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");

let serverProcess;
let mainWindow;
let appUrl;
let quitting = false;
let serverError;

const userDataOverride = app.commandLine.getSwitchValue("user-data-dir");
if (userDataOverride) app.setPath("userData", userDataOverride);

// A stable origin lets Chromium retain the account session between launches.
async function choosePort() {
  const preference = path.join(app.getPath("userData"), "server-port.json");
  let preferred = 38473;
  try {
    const saved = JSON.parse(readFileSync(preference, "utf8"));
    if (Number.isInteger(saved.port) && saved.port > 1023 && saved.port < 65536) {
      preferred = saved.port;
    }
  } catch {}
  const available = (port) => new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(port, "127.0.0.1", () => {
      const chosen = probe.address().port;
      probe.close((error) => error ? reject(error) : resolve(chosen));
    });
  });
  const port = await available(preferred).catch(() => available(0));
  writeFileSync(preference, JSON.stringify({ port }));
  return port;
}

async function startServer() {
  const port = await choosePort();
  const serverRoot = app.isPackaged
    ? path.join(process.resourcesPath, "tempo-server")
    : path.resolve(__dirname, "../.next/standalone");
  const entry = path.join(serverRoot, "server.js");
  if (!existsSync(entry)) {
    throw new Error("The app files are missing. Reinstall Tempo Chess or run npm run desktop:prepare.");
  }
  serverProcess = spawn(process.execPath, [entry], {
    cwd: serverRoot,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      NODE_PATH: path.join(serverRoot, "runtime-modules"),
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let log = "";
  for (const stream of [serverProcess.stdout, serverProcess.stderr]) {
    stream.on("data", (chunk) => { log = (log + chunk.toString()).slice(-4000); });
  }
  serverProcess.once("error", (error) => { serverError = error; });
  serverProcess.once("exit", () => {
    if (!quitting && mainWindow) {
      dialog.showErrorBox("Tempo Chess stopped", "Please reopen the app.\n\n" + log);
      app.quit();
    }
  });
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (serverError) throw serverError;
    if (serverProcess.exitCode !== null) {
      throw new Error(`Tempo could not start its local server.\n\n${log}`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      await response.body?.cancel();
      if (response.ok) return url;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Tempo took too long to start. Please reopen the app.\n\n" + log);
}

function externalLink(url) {
  try {
    const parsed = new URL(url);
    if (["https:", "http:"].includes(parsed.protocol) && parsed.origin !== appUrl) {
      void shell.openExternal(parsed.href).catch(console.error);
    }
  } catch {}
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 480,
    minHeight: 600,
    title: "Tempo Chess",
    icon: path.join(__dirname, "assets", "tempo.ico"),
    backgroundColor: "#f5f2eb",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  mainWindow.webContents.session.setPermissionCheckHandler(() => false);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    externalLink(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (new URL(targetUrl).origin !== appUrl) {
      event.preventDefault();
      externalLink(targetUrl);
    }
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = undefined; });
  mainWindow.webContents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3 && !quitting) {
      dialog.showErrorBox("Tempo could not load", description);
      app.quit();
    }
  });
  void mainWindow.loadURL(appUrl).catch(console.error);
}

// Explicit, one-way migration. Never copy Chromium's account or session data.
async function exportTraining() {
  try {
    if (!mainWindow || new URL(mainWindow.webContents.getURL()).origin !== appUrl) return;
    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: "tempo-guest.json", filters: [{ name: "Tempo guest progress", extensions: ["json"] }],
    });
    if (!filePath) return;
    const snapshot = await mainWindow.webContents.executeJavaScript(`({
      format: 'tempo-local', version: 1,
      'tempo-last-lesson-v1': localStorage.getItem('tempo-last-lesson-v1'),
      'tempo-locale-v1': localStorage.getItem('tempo-locale-v1'),
      'tempo-play-difficulty': localStorage.getItem('tempo-play-difficulty'),
      'tempo-move-sound': localStorage.getItem('tempo-move-sound'),
      'tempo-opening-srs-v1': JSON.parse(localStorage.getItem('tempo-opening-srs-v1') || '{}')
    })`);
    writeFileSync(filePath, JSON.stringify(snapshot), { encoding: "utf8", flag: "wx" });
  } catch (error) {
    dialog.showErrorBox("Could not export progress. Choose a new file.", error.message);
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId("com.tempochess.desktop");
  app.on("second-instance", () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.whenReady().then(async () => {
    try {
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: "Tempo", submenu: [
          { label: "Export guest progress…", click: exportTraining },
          { label: "About Tempo Chess", click: () => dialog.showMessageBox({ type: "info", title: "Tempo Chess", message: `Tempo Chess ${app.getVersion()}`, detail: "Lessons, puzzles and Stockfish practice.\nGPL-3.0-or-later. License and source links are available in the app footer." }) },
          { type: "separator" },
          { role: "quit" },
        ] },
        { role: "editMenu" },
        { role: "viewMenu" },
      ]));
      appUrl = await startServer();
      if (!quitting) createWindow();
    } catch (error) {
      dialog.showErrorBox("Tempo Chess could not start", error instanceof Error ? error.message : String(error));
      app.quit();
    }
  });
}

app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  quitting = true;
  serverProcess?.kill();
});
