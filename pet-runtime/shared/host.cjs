/**
 * @module pet-runtime/shared/host
 * Localhost-only Chrome DevTools Protocol discovery and WebSocket client
 * used by HostQuotaAdapter inside pet-runtime. Uses Node/Electron's native
 * globalThis.WebSocket without external dependencies.
 */

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");

const LOCAL_WS_RE = /^ws:\/\/(127\.0\.0\.1|localhost):\d+\//;

/**
 * Extract numeric TCP port from a URL string, if present.
 * @param {string} urlStr
 * @returns {number | null}
 */
function getUrlPort(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.port ? Number(u.port) : null;
  } catch {
    return null;
  }
}

/**
 * Normalize port exclusion inputs into a Set of valid TCP ports.
 * @param {number[] | Set<number>} [excludePorts]
 * @returns {Set<number>}
 */
function normalizeExcludePorts(excludePorts) {
  if (excludePorts instanceof Set) {
    return excludePorts;
  }
  return new Set(
    Array.isArray(excludePorts)
      ? excludePorts.filter((p) => Number.isInteger(p) && p > 0)
      : []
  );
}

/**
 * Check whether a title matches the real Antigravity desktop host window.
 * @param {string} title
 * @returns {boolean}
 */
function hasAntigravityHostTitle(title) {
  return title === "Antigravity" || /\s-\sAntigravity$/.test(title);
}

/**
 * Determine whether a CDP target belongs to Antigravity Together / Metro Atelier / Hub itself
 * rather than the host Antigravity window.
 * @param {any} target
 * @param {number[] | Set<number>} [excludePorts]
 * @returns {boolean}
 */
function isOwnControlCenterTarget(target, excludePorts = []) {
  const portSet = normalizeExcludePorts(excludePorts);
  const urlPort = getUrlPort(target?.url || "");
  if (urlPort !== null && portSet.has(urlPort)) {
    return true;
  }
  const title = String(target?.title || "");
  const isAntigravityHostTitle = hasAntigravityHostTitle(title);
  return !isAntigravityHostTitle && /^\s*Antigravity\s+(Metro Atelier|Hub|Together)\b/i.test(title);
}

/**
 * Filter and rank CDP page targets so the main Antigravity window comes first.
 * @param {any[]} targets
 * @param {{ excludePorts?: number[] | Set<number> }} [options]
 * @returns {any[]}
 */
function rankTargets(targets, options = {}) {
  if (!Array.isArray(targets)) return [];
  const portSet = normalizeExcludePorts(options.excludePorts);

  const scored = [];
  for (const t of targets) {
    if (!t || t.type !== "page") continue;
    const wsUrl = t.webSocketDebuggerUrl || "";
    if (!LOCAL_WS_RE.test(wsUrl)) continue;

    const url = String(t.url || "");
    const title = String(t.title || "");
    if (
      !url ||
      url.startsWith("devtools://") ||
      url.startsWith("chrome-extension://") ||
      url.startsWith("data:") ||
      url === "about:blank" ||
      isOwnControlCenterTarget(t, portSet)
    ) {
      continue;
    }

    let score = 0;
    if (hasAntigravityHostTitle(title)) {
      score += 120;
    } else if (/antigravity/i.test(title)) {
      score += 40;
    }

    if (/^https:\/\/127\.0\.0\.1:\d+\//.test(url)) {
      score += 80;
    } else if (/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) {
      score += 50;
    } else if (/^https?:\/\/localhost:\d+\//.test(url)) {
      score += 10;
    }

    if (/\/c\/[0-9a-f-]{8,}/i.test(url)) {
      score += 20;
    }
    scored.push({ target: t, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.target);
}

/**
 * Fetch a JSON endpoint from 127.0.0.1 over HTTP.
 * @param {number} port
 * @param {string} resource
 * @returns {Promise<any>}
 */
function getJson(port, resource) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { hostname: "127.0.0.1", port, path: resource, timeout: 1800 },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
          if (data.length > 1048576) {
            req.destroy(new Error("Host response exceeded size limit"));
          }
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error("Host endpoint returned invalid JSON"));
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Host response timed out")));
    req.on("error", reject);
  });
}

/**
 * Read-only discovery of the running Antigravity main window CDP endpoint.
 * Excludes Antigravity Together / Hub / Metro Atelier control center windows.
 * @param {{ excludePorts?: number[] }} [options]
 * @returns {Promise<{ port: number, target: any, targets: any[] } | null>}
 */
async function discover(options = {}) {
  const excludePorts = options.excludePorts || [];
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData/Roaming");
  const candidates = [
    path.join(appData, "Antigravity/DevToolsActivePort"),
    path.join(os.homedir(), "Library/Application Support/Antigravity/DevToolsActivePort"),
    path.join(os.homedir(), ".config/Antigravity/DevToolsActivePort"),
  ];

  for (const file of candidates) {
    try {
      const port = Number(fs.readFileSync(file, "utf8").split(/\r?\n/)[0]?.trim());
      if (!Number.isInteger(port) || port < 1 || port > 65535) continue;

      const targets = await getJson(port, "/json/list");
      const ranked = rankTargets(targets, { excludePorts });
      if (ranked.length > 0) {
        return { port, target: ranked[0], targets: ranked };
      }
    } catch {
      // Ignore missing or inactive DevToolsActivePort entries.
    }
  }
  return null;
}

/**
 * Minimal localhost-only CDP WebSocket client using globalThis.WebSocket.
 */
class Cdp {
  /**
   * @param {string} url
   * @param {{ handshakeTimeout?: number, commandTimeout?: number }} [options]
   */
  constructor(url, options = {}) {
    if (!LOCAL_WS_RE.test(url)) {
      throw new Error("Only localhost CDP WebSocket endpoints are permitted");
    }
    const handshakeTimeout = Number.isFinite(options.handshakeTimeout)
      ? Math.max(20, Math.min(10000, options.handshakeTimeout))
      : 4000;
    this.commandTimeout = Number.isFinite(options.commandTimeout)
      ? Math.max(100, Math.min(30000, options.commandTimeout))
      : 7000;

    this.pending = new Map();
    this.id = 0;
    this.closed = false;
    this.socket = new globalThis.WebSocket(url);

    this.ready = new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.closed = true;
        try {
          this.socket.close();
        } catch {
          // ignore
        }
        reject(new Error("CDP WebSocket handshake timed out"));
      }, handshakeTimeout);

      this.socket.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      });

      this.socket.addEventListener("error", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.closed = true;
        reject(new Error("CDP WebSocket connection error"));
      });

      this.socket.addEventListener("close", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error("CDP WebSocket closed before ready"));
        }
      });
    });

    this.socket.addEventListener("message", (event) => {
      try {
        const raw = typeof event.data === "string" ? event.data : String(event.data);
        const msg = JSON.parse(raw);
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(msg.error.message || "CDP error"));
          } else {
            entry.resolve(msg.result);
          }
        }
      } catch {
        // Ignore malformed CDP message
      }
    });

    this.socket.addEventListener("close", () => {
      this.closed = true;
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error("Host disconnected"));
      }
      this.pending.clear();
    });
  }

  /**
   * @param {string} method
   * @param {Record<string, any>} [params]
   */
  async send(method, params = {}) {
    await this.ready;
    if (this.closed) {
      throw new Error("Host disconnected");
    }
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Host command timed out: ${method}`));
      }, this.commandTimeout);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * @param {string} expression
   */
  async evaluate(expression) {
    const out = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (out?.exceptionDetails) {
      throw new Error(
        out.exceptionDetails.exception?.description ||
          out.exceptionDetails.text ||
          "Host evaluation failed"
      );
    }
    return out?.result?.value;
  }

  close() {
    this.closed = true;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("CDP client closed"));
    }
    this.pending.clear();
    try {
      this.socket.close();
    } catch {
      // ignore
    }
  }
}

module.exports = { discover, Cdp, rankTargets, isOwnControlCenterTarget };
