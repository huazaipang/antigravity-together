import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const LOCAL_WS_RE = /^ws:\/\/(127\.0\.0\.1|localhost):\d+\//;

export function getDefaultDevToolsFiles() {
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData/Roaming");
  return [
    path.join(appData, "Antigravity/DevToolsActivePort"),
    path.join(os.homedir(), "Library/Application Support/Antigravity/DevToolsActivePort"),
    path.join(os.homedir(), ".config/Antigravity/DevToolsActivePort")
  ];
}

export function fetchLocalJson(port, resource) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { hostname: "127.0.0.1", port, path: resource, timeout: 1800 },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
          if (data.length > 1048576) {
            req.destroy(new Error("响应体过大"));
          }
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error("宿主调试端点返回无效 JSON"));
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("宿主调试端点响应超时")));
    req.on("error", reject);
  });
}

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
 * rather than the host Antigravity window. Workspaces named e.g. "antigravity together" end with
 * " - Antigravity" and must NOT be excluded.
 * @param {any} target
 * @param {number[] | Set<number>} [excludePorts]
 * @returns {boolean}
 */
export function isOwnControlCenterTarget(target, excludePorts = []) {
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
 * Filter and rank CDP page targets so the main Antigravity window comes first
 * and built-in browser tabs / our own Studio URLs are deprioritized or excluded.
 * @param {any[]} targets
 * @param {{ excludePorts?: number[] | Set<number> }} [options]
 * @returns {any[]}
 */
export function rankTargets(targets, options = {}) {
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
 * Read-only discovery of a running local Antigravity CDP debugging target.
 * Never mutates host files or restarts the host process.
 * @param {{ port?: number | null, excludePorts?: number[], devToolsFiles?: string[], fetchJson?: (port: number, path: string) => Promise<any> }} options
 */
export async function discoverHost(options = {}) {
  const fetchJson = options.fetchJson || fetchLocalJson;
  const excludePorts = options.excludePorts || [];

  if (Number.isInteger(options.port) && options.port >= 1 && options.port <= 65535) {
    try {
      const targets = await fetchJson(options.port, "/json/list");
      const ranked = rankTargets(targets, { excludePorts });
      if (ranked.length > 0) {
        return { port: options.port, target: ranked[0], targets: ranked };
      }
    } catch {
      return null;
    }
  }

  const candidates = options.devToolsFiles || getDefaultDevToolsFiles();
  for (const file of candidates) {
    try {
      const content = fs.readFileSync(file, "utf8");
      const port = Number(content.split(/\r?\n/)[0]?.trim());
      if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
      const targets = await fetchJson(port, "/json/list");
      const ranked = rankTargets(targets, { excludePorts });
      if (ranked.length > 0) {
        return { port, target: ranked[0], targets: ranked };
      }
    } catch {
      // Ignore missing or unreadable DevToolsActivePort entries.
    }
  }
  return null;
}
