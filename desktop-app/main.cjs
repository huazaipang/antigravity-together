/**
 * @module desktop-app/main
 * Native Electron desktop shell for Antigravity Together.
 * Supervises the unified Express backend (`server/index.ts`), renders the React
 * Control Center inside a frameless-chrome-free native desktop window, maintains
 * a single unified System Tray icon synced via localhost SSE, and coordinates
 * clean shutdown (restoring Antigravity CDP skin and closing the floating pet).
 */

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  shell,
} = require("electron");
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..");
const RUNTIME_DIR = path.join(ROOT_DIR, ".runtime");
const USER_DATA_DIR = path.join(RUNTIME_DIR, "desktop-electron-userdata");
const ICON_PATH = path.join(ROOT_DIR, "assets", "together.ico");
const PORT = Number(process.env.TOGETHER_PORT || 4320);
const BASE_URL = `http://127.0.0.1:${PORT}`;

app.setPath("userData", USER_DATA_DIR);
app.setName("Antigravity Together");
app.setAppUserModelId("com.antigravity.together");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow = null;
  let tray = null;
  let serverChild = null;
  let ownedServer = false;
  let quitting = false;

  let themeEnabled = false;
  let petRunning = false;
  const sseRequests = new Map();
  const sseRetryTimers = new Map();

  function buildSplashHtml() {
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
    html, body {
      margin: 0;
      width: 100%;
      height: 100%;
      background: #0A0D12;
      background-image:
        linear-gradient(to right, rgba(56,189,248,0.045) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(56,189,248,0.045) 1px, transparent 1px);
      background-size: 48px 48px;
      color: #F1F5F9;
      font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .box {
      border: 1px solid rgba(56,189,248,0.28);
      border-top: 2px solid #0078D4;
      background: #10151E;
      padding: 28px 36px;
      text-align: center;
    }
    .grid {
      display: inline-grid;
      grid-template-columns: repeat(2, 14px);
      gap: 3px;
      margin-bottom: 14px;
    }
    .grid span { display: block; width: 14px; height: 14px; }
    h1 { margin: 0; font-size: 20px; font-weight: 400; letter-spacing: 0.01em; }
    p { margin: 8px 0 0; font-size: 12px; color: #A9B7C9; }
  </style>
</head>
<body>
  <div class="box">
    <div class="grid">
      <span style="background:#0078D4"></span>
      <span style="background:#0099BC"></span>
      <span style="background:#2B88D8"></span>
      <span style="background:#00B7C3"></span>
    </div>
    <h1>Antigravity Together</h1>
    <p>正在启动本地中枢服务…</p>
  </div>
</body>
</html>`;
    return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  }

  function httpJson(method, apiPath, body) {
    return new Promise((resolve, reject) => {
      const target = new URL(apiPath, BASE_URL);
      const payload = body !== undefined ? JSON.stringify(body) : null;
      const req = http.request(
        {
          hostname: target.hostname,
          port: target.port,
          path: target.pathname + target.search,
          method,
          timeout: 2500,
          headers: payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
              }
            : undefined,
        },
        (res) => {
          let raw = "";
          res.on("data", (chunk) => {
            raw += chunk;
          });
          res.on("end", () => {
            if (res.statusCode && res.statusCode >= 400) {
              reject(new Error(`HTTP ${res.statusCode}`));
              return;
            }
            try {
              resolve(raw ? JSON.parse(raw) : {});
            } catch {
              resolve({});
            }
          });
        }
      );
      req.on("timeout", () => req.destroy(new Error("Request timeout")));
      req.on("error", reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  async function isServerHealthy() {
    try {
      const res = await httpJson("GET", "/api/health");
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  function resolveNodeLaunchSpec() {
    const tsxCli = path.join(ROOT_DIR, "node_modules", "tsx", "dist", "cli.mjs");
    const serverEntry = path.join(ROOT_DIR, "server", "index.ts");

    const candidateNodes = [
      process.env.TOGETHER_NODE_EXE,
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Program Files (x86)\\nodejs\\node.exe",
    ].filter(Boolean);

    for (const exe of candidateNodes) {
      if (fs.existsSync(exe)) {
        return { exe, args: [tsxCli, serverEntry], env: {} };
      }
    }

    try {
      const resolved = execFileSync("where.exe", ["node"], { encoding: "utf8" })
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line && fs.existsSync(line));
      if (resolved) {
        return { exe: resolved, args: [tsxCli, serverEntry], env: {} };
      }
    } catch {
      // Fallback to Electron executable running in Node mode
    }

    return {
      exe: process.execPath,
      args: [tsxCli, serverEntry],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    };
  }

  async function ensureBackendRunning() {
    if (await isServerHealthy()) {
      ownedServer = false;
      return;
    }

    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
    const outFd = fs.openSync(path.join(RUNTIME_DIR, "server.out.log"), "a");
    const errFd = fs.openSync(path.join(RUNTIME_DIR, "server.err.log"), "a");
    const spec = resolveNodeLaunchSpec();

    const child = spawn(spec.exe, spec.args, {
      cwd: ROOT_DIR,
      windowsHide: true,
      detached: false,
      stdio: ["ignore", outFd, errFd],
      env: {
        ...process.env,
        ...spec.env,
        TOGETHER_PORT: String(PORT),
        TOGETHER_MANAGED_BY_SHELL: "1",
      },
    });
    fs.closeSync(outFd);
    fs.closeSync(errFd);

    serverChild = child;
    ownedServer = true;
    try {
      fs.writeFileSync(path.join(RUNTIME_DIR, "server.pid"), String(child.pid || ""), "ascii");
    } catch {
      // ignore pid file errors
    }

    child.on("exit", () => {
      if (serverChild === child) {
        serverChild = null;
      }
    });

    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (await isServerHealthy()) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("后台中枢服务启动超时，请检查 .runtime/server.err.log");
  }

  function focusMainWindow(navigateTab) {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.setSkipTaskbar(false);
    mainWindow.show();
    if (typeof mainWindow.moveTop === "function") {
      mainWindow.moveTop();
    }
    // Brief always-on-top pulse defeats Windows foreground focus lock on second-instance activation
    mainWindow.setAlwaysOnTop(true);
    mainWindow.focus();
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(false);
      }
    }, 120);
    if (navigateTab) {
      mainWindow.webContents.send("desktop:navigate", navigateTab);
    }
  }

  function updateTrayMenu() {
    if (!tray) return;
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Antigravity Together · 一体化中枢", enabled: false },
        { label: "打开主控制窗口", click: () => focusMainWindow() },
        { type: "separator" },
        {
          label: "Antigravity 磁贴皮肤",
          type: "checkbox",
          checked: themeEnabled,
          click: () => {
            httpJson("POST", "/api/theme/toggle", { enabled: !themeEnabled }).catch(() => {});
          },
        },
        {
          label: "星语桌宠挂件",
          type: "checkbox",
          checked: petRunning,
          click: () => {
            httpJson("POST", petRunning ? "/api/pet/stop" : "/api/pet/launch", {}).catch(
              () => {}
            );
          },
        },
        { type: "separator" },
        { label: "彻底退出并恢复原样", click: () => void quitAll() },
      ])
    );
  }

  function subscribeSse(key, apiPath, onEvent) {
    if (quitting) return;
    const prevReq = sseRequests.get(key);
    if (prevReq) {
      try {
        prevReq.destroy();
      } catch {
        // ignore
      }
    }

    const target = new URL(apiPath, BASE_URL);
    const req = http.get(
      {
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        headers: { Accept: "text/event-stream" },
      },
      (res) => {
        let buffer = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          buffer += chunk.replace(/\r\n/g, "\n");
          let splitIdx;
          while ((splitIdx = buffer.indexOf("\n\n")) >= 0) {
            const rawBlock = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);
            let evName = "message";
            const dataLines = [];
            for (const line of rawBlock.split("\n")) {
              if (line.startsWith("event:")) {
                evName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length > 0) {
              try {
                onEvent(evName, JSON.parse(dataLines.join("\n")));
              } catch {
                // ignore malformed JSON
              }
            }
          }
        });
        res.on("end", () => {
          if (!quitting) {
            clearTimeout(sseRetryTimers.get(key));
            sseRetryTimers.set(
              key,
              setTimeout(() => subscribeSse(key, apiPath, onEvent), 2000)
            );
          }
        });
      }
    );

    req.on("error", () => {
      if (!quitting) {
        clearTimeout(sseRetryTimers.get(key));
        sseRetryTimers.set(
          key,
          setTimeout(() => subscribeSse(key, apiPath, onEvent), 2000)
        );
      }
    });
    sseRequests.set(key, req);
  }

  function createMainWindow() {
    mainWindow = new BrowserWindow({
      width: 1420,
      height: 880,
      minWidth: 1080,
      minHeight: 680,
      show: false,
      title: "Antigravity Together",
      icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
      autoHideMenuBar: true,
      backgroundColor: "#0A0D12",
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    mainWindow.setMenuBarVisibility(false);
    mainWindow.once("ready-to-show", () => {
      focusMainWindow();
    });
    mainWindow.loadURL(buildSplashHtml());

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url).catch(() => {});
      }
      return { action: "deny" };
    });

    mainWindow.on("close", (e) => {
      if (!quitting) {
        e.preventDefault();
        mainWindow.hide();
      }
    });

    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  }

  async function quitAll() {
    if (quitting) return;
    quitting = true;

    for (const timer of sseRetryTimers.values()) clearTimeout(timer);
    sseRetryTimers.clear();
    for (const req of sseRequests.values()) {
      try {
        req.destroy();
      } catch {
        // ignore
      }
    }
    sseRequests.clear();

    try {
      await httpJson("POST", "/api/shutdown", {});
    } catch {
      // Backend may already be offline
    }

    if (ownedServer && serverChild && serverChild.exitCode === null && !serverChild.killed) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        serverChild.once("exit", done);
        setTimeout(() => {
          try {
            if (serverChild && serverChild.exitCode === null && !serverChild.killed) {
              serverChild.kill();
            }
          } catch {
            // ignore
          }
          done();
        }, 1200);
      });
    }

    tray?.destroy();
    tray = null;
    app.quit();
  }

  ipcMain.on("desktop:hide-to-tray", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  });

  ipcMain.handle("desktop:quit-all", async () => {
    await quitAll();
    return { ok: true };
  });

  app.on("second-instance", () => {
    focusMainWindow();
  });

  app.whenReady().then(async () => {
    createMainWindow();

    if (fs.existsSync(ICON_PATH)) {
      tray = new Tray(nativeImage.createFromPath(ICON_PATH).resize({ width: 24, height: 24 }));
      tray.setToolTip("Antigravity Together · 皮肤 · 桌宠 · 工作台");
      tray.on("click", () => focusMainWindow());
      tray.on("double-click", () => focusMainWindow());
      updateTrayMenu();
    }

    try {
      await ensureBackendRunning();
      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.loadURL(BASE_URL);
      }

      subscribeSse("theme", "/api/theme/events", (ev, data) => {
        if (ev === "state" && data?.settings) {
          themeEnabled = Boolean(data.settings.enabled);
          updateTrayMenu();
        }
      });

      subscribeSse("pet", "/api/pet/events", (ev, data) => {
        if (ev === "state" && data?.overlay) {
          petRunning = Boolean(data.overlay.running);
          updateTrayMenu();
        } else if (ev === "command" && data?.command === "open-console") {
          focusMainWindow(data?.payload?.tab || "pet");
        }
      });
    } catch (err) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        const msg = err instanceof Error ? err.message : String(err);
        await mainWindow.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(
            `<body style="font-family:'Segoe UI',sans-serif;padding:40px;background:#F7F6F2;color:#1B2028"><h2>启动失败</h2><pre>${msg}</pre></body>`
          )}`
        );
      }
    }
  });

  app.on("window-all-closed", (e) => {
    if (!quitting) {
      e.preventDefault();
    }
  });
}
