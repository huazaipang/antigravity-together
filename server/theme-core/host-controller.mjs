import crypto from "node:crypto";
import { CdpClient } from "./cdp-client.mjs";
import { discoverHost } from "./host-discovery.mjs";
import { installMetroTheme } from "./host-payload.mjs";

const SNAPSHOT_EXPR =
  "({ready:document.readyState,hasRoot:!!(document.querySelector('#root')||document.querySelector('#app')),hasShell:!!document.querySelector('.agy-sheet,.bg-sidebar'),themed:!!(window.__agyMetroTheme?.isApplied?window.__agyMetroTheme.isApplied():window.__agyMetroTheme?.status().applied),owner:window.__agyMetroTheme?.owner,ownerPid:window.__agyMetroTheme?.ownerPid||null})";

function defaultIsPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

export class HostController {
  /**
   * @param {{ assemble: (settings: object) => object, onStatus: (status: object) => void, discover?: Function, createClient?: Function, getExcludePorts?: () => number[], noHostDiscovery?: boolean, loadInstallFn?: Function, isPidAlive?: (pid: number) => boolean }} options
   */
  constructor(options) {
    this.owner = crypto.randomUUID();
    this.assemble = options.assemble;
    this.onStatus = options.onStatus || (() => {});
    this.discover = options.discover || discoverHost;
    this.createClient = options.createClient || ((url) => new CdpClient(url));
    this.getExcludePorts = options.getExcludePorts || (() => []);
    this.noHostDiscovery = Boolean(options.noHostDiscovery);
    this.isPidAlive = options.isPidAlive || defaultIsPidAlive;

    this.client = null;
    this.loadInstallFn = options.loadInstallFn || (async () => installMetroTheme);
    this.payloadVersion = 1;
    this.pendingTakeover = false;
    this.settings = { enabled: false };
    this.status = {
      connected: false,
      applied: false,
      foreignOwner: false,
      coexistingDreamSkin: false,
      port: null,
      message: this.noHostDiscovery ? "预览隔离模式 · 未探测宿主" : "等待连接 Antigravity"
    };
    this.signature = null;
    this.revision = 0;
    this.stopping = false;
    this.inflight = null;
    this.timer = null;
  }

  report(patch) {
    this.status = { ...this.status, ...patch };
    try {
      this.onStatus(this.status);
    } catch {
      // Ignore listener errors so host loop keeps running.
    }
  }

  tick() {
    if (this.stopping) return Promise.resolve();
    if (!this.inflight) {
      this.inflight = this.#drain().finally(() => {
        this.inflight = null;
      });
    }
    return this.inflight;
  }

  async #drain() {
    let revision;
    do {
      revision = this.revision;
      await this.#runTick(revision);
    } while (!this.stopping && revision !== this.revision);
  }

  async #connectTarget(found) {
    const candidates = Array.isArray(found.targets) && found.targets.length > 0
      ? found.targets
      : found.target
        ? [found.target]
        : [];

    if (candidates.length === 0) return null;
    if (candidates.length === 1) {
      return this.createClient(candidates[0].webSocketDebuggerUrl);
    }

    let fallbackClient = null;
    for (const candidate of candidates) {
      let probe = null;
      try {
        probe = this.createClient(candidate.webSocketDebuggerUrl);
        const snap = await probe.evaluate(SNAPSHOT_EXPR);
        if (snap?.hasShell) {
          fallbackClient?.close();
          return probe;
        }
        if (snap?.hasRoot && !fallbackClient) {
          fallbackClient = probe;
          continue;
        }
        probe.close();
      } catch {
        probe?.close();
      }
    }
    return fallbackClient;
  }

  async #runTick(revision) {
    const settings = structuredClone(this.settings);
    if (this.noHostDiscovery) {
      this.report({
        connected: false,
        applied: false,
        foreignOwner: false,
        port: null,
        message: settings.enabled
          ? "预览隔离模式（当前未连接真实 Antigravity）"
          : "预览隔离模式 · 已暂停宿主探测"
      });
      return;
    }

    try {
      if (!this.client || this.client.closed) {
        const found = await this.discover({
          port: settings.hostPort ?? null,
          excludePorts: this.getExcludePorts()
        });
        if (revision !== this.revision || this.stopping) return;
        if (!found) {
          this.report({
            connected: false,
            applied: false,
            foreignOwner: false,
            port: null,
            message: "未检测到 Antigravity 本地调试端口，请先以调试端口启动或等待连接"
          });
          return;
        }
        const connectedClient = await this.#connectTarget(found);
        if (revision !== this.revision || this.stopping) {
          connectedClient?.close();
          return;
        }
        if (!connectedClient) {
          this.report({
            connected: false,
            applied: false,
            foreignOwner: false,
            port: found.port ?? null,
            message: "已发现调试端口，但未找到 Antigravity 主窗口，等待重试"
          });
          return;
        }
        this.client = connectedClient;
        this.lastPort = found.port;
        this.signature = null;
      }

      const current = await this.client.evaluate(SNAPSHOT_EXPR);
      if (revision !== this.revision || this.stopping) return;

      if (current && current.hasRoot === false) {
        this.client?.close();
        this.client = null;
        this.signature = null;
        this.report({
          connected: false,
          applied: false,
          foreignOwner: false,
          port: null,
          message: "当前调试页签不是 Antigravity 主窗口，正在重新定位主窗口…"
        });
        return;
      }

      const hasForeignTheme = Boolean(current?.themed && current.owner !== this.owner);
      const isDeadOrphan =
        hasForeignTheme &&
        Number.isInteger(current.ownerPid) &&
        current.ownerPid !== process.pid &&
        !this.isPidAlive(current.ownerPid);
      const allowTakeover = this.pendingTakeover || isDeadOrphan;

      if (!settings.enabled) {
        if ((current?.themed && current.owner === this.owner) || (hasForeignTheme && allowTakeover)) {
          await this.client.evaluate("window.__agyMetroTheme?.destroy()");
          this.pendingTakeover = false;
          this.signature = null;
          this.report({
            connected: true,
            applied: false,
            foreignOwner: false,
            port: this.lastPort ?? null,
            message: "已连接 · 皮肤已关闭，Antigravity 已恢复原样"
          });
          return;
        }
        this.signature = null;
        this.report({
          connected: true,
          applied: false,
          foreignOwner: hasForeignTheme,
          port: this.lastPort ?? null,
          message: hasForeignTheme
            ? "已连接 · 皮肤由另一个实例或上次残留占用（可点击按钮接管）"
            : "已连接 · 皮肤已关闭，Antigravity 已恢复原样"
        });
        return;
      }

      if (hasForeignTheme && !allowTakeover) {
        this.report({
          connected: true,
          applied: false,
          foreignOwner: true,
          port: this.lastPort ?? null,
          message: "已连接 · 皮肤由另一个实例或上次残留占用（可点击按钮接管）"
        });
        return;
      }

      const assembled = this.assemble(settings);
      const nextSignature = `${assembled.hash}:${settings.enabled}:v${this.payloadVersion}`;
      if (!current?.themed || hasForeignTheme || nextSignature !== this.signature) {
        const installFn = await this.loadInstallFn(this.payloadVersion);
        if (revision !== this.revision || this.stopping) return;
        const payload = {
          owner: this.owner,
          ownerPid: process.pid,
          forceTakeover: Boolean(hasForeignTheme && allowTakeover),
          payloadVersion: this.payloadVersion,
          paletteId: assembled.palette?.id || "",
          css: assembled.css,
          backdropDataUri: assembled.backdropDataUri,
          backdropOpacity: assembled.backdropOpacity,
          canvasBg: assembled.palette?.colors?.canvasBg || "",
          chatMode: assembled.chatMode,
          mode: assembled.palette?.mode || "dark"
        };
        const result = await this.client.evaluate(
          `(${installFn.toString()})(${JSON.stringify(payload)})`
        );
        if (revision !== this.revision || this.stopping) return;
        if (result?.applied) {
          this.pendingTakeover = false;
          this.signature = nextSignature;
          this.report({
            connected: true,
            applied: true,
            foreignOwner: false,
            coexistingDreamSkin: Boolean(result.coexistingDreamSkin),
            port: this.lastPort ?? null,
            message: "已热插拔应用到 Antigravity · 可随时开关恢复原样"
          });
        } else {
          this.client?.close();
          this.client = null;
          this.signature = null;
          this.report({
            connected: false,
            applied: false,
            foreignOwner: false,
            port: null,
            message: "当前页面非 Antigravity 主窗口或布局未就绪，正在重新定位…"
          });
        }
      }
    } catch (error) {
      this.client?.close();
      this.client = null;
      this.signature = null;
      this.report({
        connected: false,
        applied: false,
        foreignOwner: false,
        port: null,
        message: `暂未接入宿主：${error.message}`
      });
    }
  }

  start(settings) {
    clearInterval(this.timer);
    this.stopping = false;
    this.update(settings);
    if (!this.noHostDiscovery) {
      this.timer = setInterval(() => {
        this.tick();
      }, 2500);
      this.timer.unref?.();
    }
  }

  update(settings) {
    this.settings = structuredClone(settings);
    this.revision++;
    return this.tick();
  }

  takeover(settings) {
    this.pendingTakeover = true;
    this.signature = null;
    return this.update(settings);
  }

  forceRefresh(bumpPayload = false) {
    if (bumpPayload) {
      this.payloadVersion++;
    }
    this.signature = null;
    this.revision++;
    return this.tick();
  }

  async stop() {
    this.stopping = true;
    clearInterval(this.timer);
    try {
      await this.inflight;
    } catch {
      // Ignore pending tick error during shutdown.
    }
    try {
      if (this.client && !this.client.closed) {
        await this.client.evaluate(
          `window.__agyMetroTheme?.owner === ${JSON.stringify(this.owner)} ? window.__agyMetroTheme.destroy() : null`
        );
      }
    } catch {
      // Ignore disconnect errors during shutdown.
    }
    this.client?.close();
    this.client = null;
  }
}
