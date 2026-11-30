/**
 * @module pet-runtime/main
 * Electron transparent desktop overlay process for the Star Companion widget.
 * Connects to the unified Antigravity Together backend over localhost SSE
 * (`GET /api/pet/events`) for live transcript/quota/cross-module events while
 * managing native Windows window placement, drag/snap physics, ForegroundHost
 * attachment, global shortcuts, audio playback, and system tray controls.
 */

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  powerMonitor,
  screen,
  shell,
} = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { SettingsManager } = require("./domain/settings.cjs");
const { AudioManager } = require("./domain/audio-manager.cjs");
const {
  ForegroundMonitor,
  characterPlacement,
  hostPlacement,
  snapToEdges,
} = require("./domain/host-visibility.cjs");

const dataDir =
  process.argv.find((a) => a.startsWith("--data-dir="))?.slice(11) ||
  path.join(os.homedir(), ".antigravity-cat-widget");

const serverUrlArg =
  process.argv.find((a) => a.startsWith("--server-url="))?.slice(13) ||
  "http://127.0.0.1:4320";
const SERVER_URL = serverUrlArg.replace(/\/$/, "");
const MANAGED_BY_SHELL = process.argv.includes("--managed-by-shell");

app.setPath("userData", path.join(dataDir, "runtime"));
app.setName("Antigravity Together · 星语桌宠");
// Transparent Chromium surfaces can stop presenting after GPU/desktop transitions.
app.disableHardwareAcceleration();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else if (process.argv.includes("--quit")) {
  app.quit();
} else {
  let quitting = false;
  let win = null;
  let tray = null;
  let drag = null;
  let displayScale = null;
  let hostArea = null;
  let hostLayout = null;
  let facing = "right";
  let dockSide = "";
  let artShift = 0;

  let recoveryTimer = null;
  let visualTimer = null;
  let uptimeCheckTimer = null;
  let sseRetryTimer = null;
  let sseRequest = null;
  let telemetryTimer = null;
  let visualChecking = false;
  let blankFrames = 0;
  let visualCheckInterval = 15000;
  let lastVisualCheck = 0;

  const settings = new SettingsManager(path.join(dataDir, "settings.json"));
  const audio = new AudioManager({ rootDir: __dirname });
  const dialogue = require("./assets/dialogue/zh-CN.json");
  const foreground = new ForegroundMonitor();

  let serverSnapshot = {
    state: "offline",
    persistentState: "offline",
    quotaWindows: { fiveHour: null, weekly: null, fetchedAt: null, online: false },
    ledger: {
      date: new Date().toISOString().slice(0, 10),
      todayTokens: { prompt: null, cache: null, output: null, total: null },
      todaySteps: 0,
      latest: null,
      partial: false,
    },
    source: { online: false, source: "等待中枢服务连接", files: 0 },
    presets: audio.getPresetList(),
    dialogue: dialogue.lines,
    settings: settings.getAll(),
  };

  function recoveryLog(reason) {
    try {
      fs.appendFileSync(
        path.join(dataDir, "recovery.log"),
        `${new Date().toISOString()} ${reason}\n`
      );
    } catch {
      // Ignore diagnostic log write failures
    }
  }

  function httpJson(method, apiPath, body) {
    return new Promise((resolve, reject) => {
      let target;
      try {
        target = new URL(apiPath, SERVER_URL);
      } catch (err) {
        reject(err);
        return;
      }
      const payload = body !== undefined ? JSON.stringify(body) : null;
      const req = http.request(
        {
          hostname: target.hostname,
          port: target.port,
          path: target.pathname + target.search,
          method,
          timeout: 3000,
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

  function buildRendererSnapshot() {
    const curSettings = settings.getAll();
    return {
      artShift,
      dockSide,
      facing,
      displayScale: displayScale || curSettings.scale,
      state: serverSnapshot.state || "offline",
      persistentState: serverSnapshot.persistentState || "offline",
      quotaWindows: serverSnapshot.quotaWindows,
      ledger: serverSnapshot.ledger,
      source: serverSnapshot.source,
      dialogue: serverSnapshot.dialogue || dialogue.lines,
      presets: serverSnapshot.presets || audio.getPresetList(),
      settings: curSettings,
      visibility: {
        supported: process.platform === "win32",
        foreground: foreground.state.kind,
        nativeAttached: foreground.state.attached === true,
        withinHost: Boolean(hostArea),
      },
    };
  }

  function sendToRenderer(channel, data) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, data);
    }
  }

  function publish() {
    sendToRenderer("widget:snapshot", buildRendererSnapshot());
  }

  function scheduleTelemetryPush(extra = {}) {
    if (telemetryTimer) clearTimeout(telemetryTimer);
    telemetryTimer = setTimeout(() => {
      httpJson("POST", "/api/pet/overlay-telemetry", {
        running: true,
        pid: process.pid,
        foreground: foreground.state.kind,
        nativeAttached: foreground.state.attached === true,
        withinHost: Boolean(hostArea),
        facing,
        dockSide,
        ...extra,
      }).catch(() => {});
    }, 120);
  }

  function bounds(size = settings.get("scale")) {
    return {
      width: Math.max(360, size + 80),
      height: Math.round((size * 1146) / 1372 + 340),
    };
  }

  function safePosition(x, y, w, h) {
    const area = screen.getDisplayNearestPoint({
      x: Number.isFinite(x) ? x : screen.getPrimaryDisplay().workArea.x,
      y: Number.isFinite(y) ? y : 0,
    }).workArea;
    return {
      x: Math.round(
        Number.isFinite(x)
          ? Math.max(area.x, Math.min(area.x + area.width - w, x))
          : area.x + area.width - w - 18
      ),
      y: Math.round(
        Number.isFinite(y)
          ? Math.max(area.y, Math.min(area.y + area.height - h, y))
          : area.y + area.height - h - 18
      ),
    };
  }

  function syncVisibility() {
    if (!win || win.isDestroyed()) return false;
    if (!settings.get("hostWindowOnly")) {
      hostArea = null;
      hostLayout = null;
      displayScale = settings.get("scale");
      if (!win.isVisible()) win.showInactive();
      return true;
    }
    if (drag) return false;

    const previousArea = hostArea;
    let state = foreground.state;
    if (state.bounds) {
      state = { ...state, bounds: screen.screenToDipRect(null, state.bounds) };
    }
    const placement = hostPlacement(
      state,
      settings.get("scale"),
      settings.get("hostOffsetX"),
      settings.get("hostOffsetY"),
      settings.get("hostDock")
    );

    if (!placement) {
      hostArea = null;
      hostLayout = null;
      if (win.isVisible()) win.hide();
      return true;
    }

    hostArea = state.bounds;
    displayScale = placement.scale;
    artShift = placement.artShift;
    dockSide =
      Math.abs(placement.visualX - hostArea.x) < 2
        ? "left"
        : Math.abs(placement.visualX + displayScale - hostArea.x - hostArea.width) < 2
          ? "right"
          : "";
    facing =
      placement.visualX + displayScale / 2 < hostArea.x + hostArea.width / 2
        ? "left"
        : "right";

    const nextLayout = JSON.stringify([
      state.hostId,
      state.restoreGeneration,
      displayScale,
      hostArea.width,
      hostArea.height,
      settings.get("hostOffsetX"),
      settings.get("hostOffsetY"),
      settings.get("hostDock"),
    ]);

    const nativeTranslation =
      state.nativeFollowing && previousArea && hostLayout === nextLayout;
    const layoutChanged = hostLayout !== nextLayout;
    hostLayout = nextLayout;

    if (!nativeTranslation) {
      const old = win.getBounds();
      if (
        Object.keys(placement.bounds).some(
          (key) => Math.abs(old[key] - placement.bounds[key]) > 2
        )
      ) {
        win.setBounds(placement.bounds);
      }
    }

    if (!win.isVisible()) {
      win.showInactive();
      if (layoutChanged) {
        setTimeout(() => {
          if (win && !win.isDestroyed()) {
            win.webContents.send("widget:preload-frames");
            win.webContents.invalidate();
          }
        }, 50);
      }
    }
    return !nativeTranslation;
  }

  function show() {
    if (!win || win.isDestroyed()) createWindow();
    if (settings.get("hostWindowOnly")) {
      foreground.start(win.getNativeWindowHandle());
    }
    if (!settings.get("hostWindowOnly") && !win.isVisible()) {
      win.showInactive();
    }
    syncVisibility();
    win.setIgnoreMouseEvents(settings.get("clickThrough"), { forward: true });
  }

  function applySettingsLocal(partial, syncServer = false) {
    const oldScale = settings.get("scale");
    const oldHostOnly = settings.get("hostWindowOnly");

    if (!oldHostOnly && partial?.hostWindowOnly === true && win) {
      const pos = win.getBounds();
      settings.update({ x: pos.x, y: pos.y }, { persist: syncServer });
    }

    settings.update(partial || {}, { persist: syncServer });

    if (settings.get("hostWindowOnly")) {
      foreground.start(win?.getNativeWindowHandle());
    } else {
      foreground.stop();
    }

    if (win && !win.isDestroyed()) {
      if (
        !settings.get("hostWindowOnly") &&
        (settings.get("scale") !== oldScale || oldHostOnly)
      ) {
        const old = win.getBounds();
        const dim = bounds();
        const pos = oldHostOnly
          ? safePosition(settings.get("x"), settings.get("y"), dim.width, dim.height)
          : safePosition(
              old.x + old.width - dim.width,
              old.y + old.height - dim.height,
              dim.width,
              dim.height
            );
        win.setBounds({ ...pos, ...dim });
      }
      win.setAlwaysOnTop(!settings.get("hostWindowOnly") && settings.get("alwaysOnTop"));
      win.setIgnoreMouseEvents(settings.get("clickThrough"), { forward: true });
      syncVisibility();
    }

    audio.setEnabled(settings.get("sound"));
    audio.setVolume(settings.get("volume"));
    audio.setPreset(settings.get("soundSet"));
    publish();
    updateTrayMenu();

    if (syncServer && partial && Object.keys(partial).length > 0) {
      httpJson("PATCH", "/api/pet/settings", partial).catch(() => {});
    }
    return buildRendererSnapshot();
  }

  function dock(side) {
    if (!win || win.isDestroyed()) return;
    if (settings.get("hostWindowOnly")) syncVisibility();
    const size = displayScale || settings.get("scale");
    const b = { ...win.getBounds(), ...bounds(size) };
    const area = hostArea || screen.getDisplayMatching(b).workArea;
    const placement = characterPlacement(
      area,
      size,
      b,
      side === "left" ? area.x : area.x + area.width - size,
      area.y + area.height - b.height
    );
    win.setBounds(placement.bounds);
    artShift = placement.artShift;
    dockSide = side;
    facing = side;

    const updatePatch = hostArea
      ? {
          hostOffsetX: side === "left" ? area.width - size : 0,
          hostOffsetY: 0,
          hostDock: side,
        }
      : { x: placement.bounds.x, y: placement.bounds.y };

    settings.update(updatePatch);
    httpJson("PATCH", "/api/pet/settings", updatePatch).catch(() => {});
    publish();
    scheduleTelemetryPush();
  }

  function resetPosition() {
    if (settings.get("hostWindowOnly")) {
      const patch = { hostOffsetX: 18, hostOffsetY: 18, hostDock: "" };
      settings.update(patch);
      httpJson("PATCH", "/api/pet/settings", patch).catch(() => {});
      syncVisibility();
      publish();
      return;
    }
    const dim = bounds();
    const pos = safePosition(null, null, dim.width, dim.height);
    if (win && !win.isDestroyed()) {
      win.setBounds({ ...pos, ...dim });
    }
    settings.update(pos);
    httpJson("PATCH", "/api/pet/settings", pos).catch(() => {});
    show();
    scheduleTelemetryPush();
  }

  function recall() {
    show();
    publish();
  }

  function openControlCenter(tab = "pet") {
    if (MANAGED_BY_SHELL) {
      httpJson("POST", "/api/pet/command", {
        command: "open-console",
        payload: { tab },
      }).catch(() => {});
      return;
    }

    const targetUrl = `${SERVER_URL}/?tab=${encodeURIComponent(tab)}`;
    const browsers = [
      path.join(
        process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)",
        "Microsoft\\Edge\\Application\\msedge.exe"
      ),
      path.join(
        process.env.PROGRAMFILES || "C:\\Program Files",
        "Microsoft\\Edge\\Application\\msedge.exe"
      ),
      path.join(
        process.env.PROGRAMFILES || "C:\\Program Files",
        "Google\\Chrome\\Application\\chrome.exe"
      ),
      path.join(
        process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)",
        "Google\\Chrome\\Application\\chrome.exe"
      ),
    ];
    const exe = browsers.find((p) => fs.existsSync(p));
    if (exe) {
      const child = spawn(exe, [`--app=${targetUrl}`, "--window-size=1420,900"], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
    } else {
      shell.openExternal(targetUrl).catch(() => {});
    }
  }

  function handleCommand(command) {
    if (command === "settings") {
      openControlCenter("pet");
    } else if (command === "menu") {
      if (tray) {
        tray.popUpContextMenu();
      } else if (win && !win.isDestroyed()) {
        buildPetContextMenu().popup({ window: win });
      }
    } else if (command === "quit") {
      app.quit();
    } else if (command === "recall") {
      recall();
    } else if (command === "reset") {
      resetPosition();
    } else if (command === "dock-left") {
      dock("left");
    } else if (command === "dock-right") {
      dock("right");
    } else if (command === "show-bubble") {
      applySettingsLocal({ bubbleOn: true }, true);
    } else if (command === "preview-reaction") {
      sendToRenderer("widget:reaction", {});
    } else if (command === "quota-refresh" || command === "refresh") {
      httpJson("POST", "/api/pet/command", { command }).catch(() => {});
    }
  }

  function buildPetContextMenu() {
    return Menu.buildFromTemplate([
      { label: "Antigravity Together · 星语桌宠", enabled: false },
      { label: "打开主控制台", click: () => openControlCenter("pet") },
      { label: "显示 / 唤回桌宠挂件", click: recall },
      { type: "separator" },
      {
        label: "一键切换 Antigravity 磁贴皮肤",
        click: () => {
          httpJson("POST", "/api/theme/toggle", {}).catch(() => {});
        },
      },
      { type: "separator" },
      {
        label: "仅在 Antigravity 窗口内显示",
        type: "checkbox",
        checked: settings.get("hostWindowOnly"),
        click: () =>
          applySettingsLocal({ hostWindowOnly: !settings.get("hostWindowOnly") }, true),
      },
      {
        label: "显示气泡",
        type: "checkbox",
        checked: settings.get("bubbleOn"),
        click: () => applySettingsLocal({ bubbleOn: !settings.get("bubbleOn") }, true),
      },
      {
        label: "桌面模式始终置顶",
        type: "checkbox",
        enabled: !settings.get("hostWindowOnly"),
        checked: !settings.get("hostWindowOnly") && settings.get("alwaysOnTop"),
        click: () =>
          applySettingsLocal({ alwaysOnTop: !settings.get("alwaysOnTop") }, true),
      },
      {
        label: "鼠标穿透 · Ctrl+Alt+Shift+G 恢复",
        type: "checkbox",
        checked: settings.get("clickThrough"),
        click: () =>
          applySettingsLocal({ clickThrough: !settings.get("clickThrough") }, true),
      },
      { label: "停靠左下角", click: () => dock("left") },
      { label: "停靠右下角", click: () => dock("right") },
      { label: "重置位置", click: resetPosition },
      { type: "separator" },
      { label: "仅关闭桌宠挂件", click: () => app.quit() },
      {
        label: "安全退出整个中枢并恢复皮肤",
        click: () => {
          httpJson("POST", "/api/shutdown", {})
            .catch(() => {})
            .finally(() => app.quit());
        },
      },
    ]);
  }

  function updateTrayMenu() {
    if (!tray) return;
    tray.setContextMenu(buildPetContextMenu());
  }

  function createWindow() {
    const dim = bounds();
    const pos = safePosition(settings.get("x"), settings.get("y"), dim.width, dim.height);
    win = new BrowserWindow({
      ...dim,
      ...pos,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: !settings.get("hostWindowOnly") && settings.get("alwaysOnTop"),
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    win.loadFile(path.join(__dirname, "renderer/index.html"));
    win.once("ready-to-show", show);
    win.on("closed", () => {
      foreground.stop();
      win = null;
      if (!quitting) setTimeout(show, 250);
    });

    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.on("render-process-gone", () => {
      if (!quitting && win && !win.isDestroyed()) win.destroy();
    });
    win.webContents.on("did-finish-load", () => {
      blankFrames = 0;
      publish();
    });

    let unresponsiveTimer;
    win.on("unresponsive", () => {
      const stuck = win;
      clearTimeout(unresponsiveTimer);
      unresponsiveTimer = setTimeout(() => {
        if (!quitting && win === stuck && !stuck.isDestroyed()) stuck.destroy();
      }, 10000);
    });
    win.on("responsive", () => clearTimeout(unresponsiveTimer));
    win.on("closed", () => clearTimeout(unresponsiveTimer));
  }

  function dragMove(point) {
    if (!drag || !win || win.isDestroyed()) return;
    const p = point || drag.last;
    const dx = p.x - drag.point.x;
    const dy = p.y - drag.point.y;
    drag.last = p;
    if (!drag.moved && Math.hypot(dx, dy) <= 8) return;
    if (!drag.moved) {
      drag.moved = true;
    }
    const area = hostArea || screen.getDisplayNearestPoint(p).workArea;
    const size = displayScale || settings.get("scale");
    const placement = characterPlacement(
      area,
      size,
      drag.bounds,
      drag.visualX + dx,
      drag.bounds.y + dy
    );
    win.setBounds(placement.bounds);
    artShift = placement.artShift;
    dockSide = "";
    facing = placement.visualX + size / 2 < area.x + area.width / 2 ? "left" : "right";
    publish();
  }

  function handleSseEvent(eventName, payloadStr) {
    let data;
    try {
      data = JSON.parse(payloadStr);
    } catch {
      return;
    }

    try {
      if (eventName === "state" && data && typeof data === "object") {
        serverSnapshot = data;
        if (data.settings) {
          applySettingsLocal(data.settings, false);
        } else {
          publish();
        }
      } else if (eventName === "step") {
        sendToRenderer("widget:step", data);
      } else if (eventName === "reaction") {
        sendToRenderer("widget:reaction", data || {});
      } else if (eventName === "notification") {
        sendToRenderer("widget:notification", data);
      } else if (eventName === "command" && data?.command) {
        handleCommand(data.command);
      }
    } catch (err) {
      recoveryLog(`sse-event-error ${eventName} ${err?.message || err}`);
    }
  }

  function connectSse() {
    if (quitting) return;
    if (sseRequest) {
      try {
        sseRequest.destroy();
      } catch {
        // ignore
      }
      sseRequest = null;
    }

    let target;
    try {
      target = new URL("/api/pet/events", SERVER_URL);
    } catch {
      return;
    }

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
              handleSseEvent(evName, dataLines.join("\n"));
            }
          }
        });

        res.on("end", () => {
          if (!quitting) {
            clearTimeout(sseRetryTimer);
            sseRetryTimer = setTimeout(connectSse, 2000);
          }
        });
      }
    );

    req.on("error", () => {
      if (!quitting) {
        clearTimeout(sseRetryTimer);
        sseRetryTimer = setTimeout(connectSse, 2000);
      }
    });
    sseRequest = req;
  }

  function trusted(e) {
    return Boolean(win && !win.isDestroyed() && e.sender === win.webContents);
  }

  ipcMain.handle("widget:get", (e) => (trusted(e) ? buildRendererSnapshot() : null));
  ipcMain.handle("widget:settings", (e, v) =>
    trusted(e) ? applySettingsLocal(v, true) : null
  );
  ipcMain.on("widget:command", (e, command) => {
    if (trusted(e)) handleCommand(command);
  });
  ipcMain.on("widget:hit", (e, interactive) => {
    if (trusted(e) && win && !win.isDestroyed() && !drag) {
      win.setIgnoreMouseEvents(settings.get("clickThrough") || interactive !== true, {
        forward: true,
      });
    }
  });
  ipcMain.handle("widget:audio", (e, type) =>
    trusted(e) && ["press", "release"].includes(type) ? audio.getAudioFile(type) : null
  );

  ipcMain.handle("widget:pointer", (e, payload) => {
    if (!trusted(e) || !win || win.isDestroyed()) return { moved: false };
    const action = typeof payload === "string" ? payload : payload?.action;
    const raw = payload?.point;
    const point =
      raw &&
      Number.isFinite(raw.x) &&
      Number.isFinite(raw.y) &&
      Math.abs(raw.x) < 100000 &&
      Math.abs(raw.y) < 100000
        ? { x: raw.x, y: raw.y }
        : null;

    if (action === "down") {
      win.setIgnoreMouseEvents(false);
      const start = point || screen.getCursorScreenPoint();
      const size = displayScale || settings.get("scale");
      const dim = bounds(size);
      drag = {
        point: start,
        last: start,
        bounds: { ...win.getBounds(), ...dim },
        visualX: win.getBounds().x + (dim.width - size) / 2 + artShift,
        moved: false,
      };
      httpJson("POST", "/api/pet/pointer", { action: "press" }).catch(() => {});
    } else if (action === "move" && point) {
      dragMove(point);
    } else if (action === "up" || action === "cancel") {
      if (!drag) return { moved: false };
      dragMove();
      const moved = drag.moved;
      drag = null;
      if (moved) {
        const size = displayScale || settings.get("scale");
        const old = { ...win.getBounds(), ...bounds(size) };
        const area = hostArea || screen.getDisplayMatching(old).workArea;
        let visualX = old.x + (old.width - size) / 2 + artShift;
        let y = old.y;
        if (settings.get("snap")) {
          ({ visualX, y } = snapToEdges(area, size, old.height, visualX, y));
        }
        const placement = characterPlacement(area, size, old, visualX, y);
        win.setBounds(placement.bounds);
        artShift = placement.artShift;
        dockSide =
          Math.abs(visualX - area.x) < 2
            ? "left"
            : Math.abs(visualX + size - area.x - area.width) < 2
              ? "right"
              : "";
        facing = visualX + size / 2 < area.x + area.width / 2 ? "left" : "right";

        const patch = hostArea
          ? {
              hostDock: dockSide,
              hostOffsetX: Math.max(0, area.x + area.width - placement.visualX - size),
              hostOffsetY: Math.max(0, area.y + area.height - placement.bounds.y - old.height),
            }
          : { x: placement.bounds.x, y: placement.bounds.y };

        settings.update(patch);
        httpJson("PATCH", "/api/pet/settings", patch).catch(() => {});
        scheduleTelemetryPush();
      }
      httpJson("POST", "/api/pet/pointer", { action: "release" }).catch(() => {});
      return { moved };
    } else if (action === "pet") {
      httpJson("POST", "/api/pet/pointer", { action: "pet" }).catch(() => {});
    }
    return { moved: Boolean(drag?.moved) };
  });

  foreground.on("change", () => {
    if (syncVisibility() !== false) {
      publish();
      scheduleTelemetryPush();
    }
  });

  app.on("second-instance", (_event, args) => {
    if (args.includes("--quit")) app.quit();
    else if (!args.includes("--background")) recall();
  });

  app.whenReady().then(() => {
    createWindow();
    if (!MANAGED_BY_SHELL) {
      const trayIconPath = path.join(
        __dirname,
        "assets/character-packs/gemini-star-v1/frames/idle.png"
      );
      tray = new Tray(nativeImage.createFromPath(trayIconPath).resize({ width: 24, height: 24 }));
      tray.setToolTip("Antigravity Together · 星语桌宠");
      tray.on("double-click", recall);
      updateTrayMenu();
    }

    globalShortcut.register("CommandOrControl+Alt+G", recall);
    globalShortcut.register("CommandOrControl+Alt+Shift+G", () => {
      applySettingsLocal({ clickThrough: false }, true);
      recall();
    });

    if (settings.get("hostWindowOnly")) {
      foreground.start(win?.getNativeWindowHandle());
    }
    audio.setEnabled(settings.get("sound"));
    audio.setVolume(settings.get("volume"));
    audio.setPreset(settings.get("soundSet"));

    connectSse();
    scheduleTelemetryPush();

    recoveryTimer = setInterval(() => {
      if (!win || win.isDestroyed()) {
        show();
        return;
      }
      if (settings.get("hostWindowOnly")) {
        foreground.start(win.getNativeWindowHandle());
      }
    }, 2000);

    uptimeCheckTimer = setInterval(() => {
      const uptime = process.uptime();
      if (uptime > 7200) visualCheckInterval = 120000;
      else if (uptime > 3600) visualCheckInterval = 60000;
    }, 300000);

    visualTimer = setInterval(async () => {
      if (
        visualChecking ||
        drag ||
        !win ||
        win.isDestroyed() ||
        !win.isVisible() ||
        (settings.get("hostWindowOnly") && !hostArea)
      ) {
        return;
      }
      if (Date.now() - lastVisualCheck < visualCheckInterval) return;
      lastVisualCheck = Date.now();
      visualChecking = true;
      const checked = win;
      try {
        const healthy = await Promise.race([
          checked.webContents.executeJavaScript(
            `(()=>{const face=document.querySelector('.agy-face');if(!face)return false;const r=face.getBoundingClientRect();if(r.width<20||r.height<20)return false;let node=face;while(node){const s=getComputedStyle(node);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;node=node.parentElement;}return [...face.querySelectorAll('img')].some(img=>img.complete&&img.naturalWidth>0&&Number(getComputedStyle(img).opacity)>0);})()`
          ),
          new Promise((_, reject) => {
            const t = setTimeout(() => reject(new Error("renderer-check-timeout")), 4000);
            t.unref();
          }),
        ]);
        if (!healthy) {
          recoveryLog("invalid-character-layout-recreate");
          checked.destroy();
          return;
        }
        const frame = await Promise.race([
          checked.webContents.capturePage(),
          new Promise((_, reject) => {
            const t = setTimeout(() => reject(new Error("capture-timeout")), 4000);
            t.unref();
          }),
        ]);
        const pixels = frame.toBitmap();
        let opaque = 0;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] > 32) opaque++;
        }
        blankFrames = opaque < 500 ? blankFrames + 1 : 0;
        if (blankFrames >= 2 && win === checked && !checked.isDestroyed()) {
          recoveryLog(`blank-surface-recreate opaque=${opaque}`);
          checked.destroy();
        }
      } catch (err) {
        if (win === checked && !checked.isDestroyed()) {
          recoveryLog(`surface-check-recreate ${err.message}`);
          checked.destroy();
        }
      } finally {
        visualChecking = false;
      }
    }, 15000);

    const resume = () => {
      drag = null;
      hostLayout = null;
      foreground.stop();
      show();
      publish();
      if (win && !win.isDestroyed()) {
        win.webContents.send("widget:force-repaint");
        win.webContents.invalidate();
      }
    };
    powerMonitor.on("resume", resume);
    powerMonitor.on("unlock-screen", resume);
    screen.on("display-removed", resetPosition);
    screen.on("display-metrics-changed", () => {
      if (settings.get("hostWindowOnly")) {
        syncVisibility();
        publish();
      }
    });
  });

  app.on("before-quit", () => {
    quitting = true;
    clearInterval(visualTimer);
    clearInterval(uptimeCheckTimer);
    clearInterval(recoveryTimer);
    clearTimeout(sseRetryTimer);
    clearTimeout(telemetryTimer);
    if (sseRequest) {
      try {
        sseRequest.destroy();
      } catch {
        // ignore
      }
    }
    foreground.stop();
    globalShortcut.unregisterAll();
    tray?.destroy();
  });

  app.on("window-all-closed", () => {
    if (quitting || (!tray && !MANAGED_BY_SHELL)) app.quit();
  });
}
