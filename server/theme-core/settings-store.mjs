import fs from "node:fs";
import path from "node:path";
import { isValidColorValue, REQUIRED_COLOR_KEYS } from "./palette-registry.mjs";
import { LOCKED_MODULES } from "./style-assembler.mjs";

const CHAT_MODES = new Set(["tiled", "clean"]);
const BACKDROP_PATTERNS = new Set([
  "fluent-grid",
  "win8-horizon",
  "future-prism",
  "christmas-festive",
  "bauhaus-blocks",
  "mondrian-grid",
  "metro-mosaic",
  "none"
]);

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Normalize and validate a settings object against defaults and bounds.
 * @param {object} raw
 * @param {object} defaults
 */
export function sanitizeSettings(raw, defaults) {
  const input = raw && typeof raw === "object" ? raw : {};
  const customColors = {};
  if (input.customColors && typeof input.customColors === "object") {
    for (const key of REQUIRED_COLOR_KEYS) {
      if (isValidColorValue(input.customColors[key])) {
        customColors[key] = input.customColors[key].trim();
      }
    }
  }

  let hostPort = null;
  if (input.hostPort !== null && input.hostPort !== undefined && input.hostPort !== "") {
    const portNum = Number(input.hostPort);
    if (Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535) {
      hostPort = portNum;
    }
  }

  const disabledModules = Array.isArray(input.disabledModules)
    ? [...new Set(input.disabledModules.filter((id) => typeof id === "string" && !LOCKED_MODULES.has(id)))]
    : [...(defaults.disabledModules || [])];

  return {
    enabled: Boolean(input.enabled ?? defaults.enabled),
    paletteId: typeof input.paletteId === "string" && input.paletteId.trim() ? input.paletteId.trim() : defaults.paletteId,
    customColors,
    tileRadius: clampNumber(input.tileRadius, 0, 6, defaults.tileRadius),
    tileGap: clampNumber(input.tileGap, 2, 10, defaults.tileGap),
    chatMode: CHAT_MODES.has(input.chatMode) ? input.chatMode : defaults.chatMode,
    backdropPattern: BACKDROP_PATTERNS.has(input.backdropPattern) ? input.backdropPattern : defaults.backdropPattern,
    backdropOpacity: clampNumber(input.backdropOpacity, 0, 45, defaults.backdropOpacity),
    tileStripeWidth: clampNumber(input.tileStripeWidth, 0, 8, defaults.tileStripeWidth),
    hostPort,
    disabledModules
  };
}

export class SettingsStore {
  /**
   * @param {{ filePath: string, defaultsPath: string }} options
   */
  constructor({ filePath, defaultsPath }) {
    this.filePath = filePath;
    this.defaults = JSON.parse(fs.readFileSync(defaultsPath, "utf8"));
    this.history = [];
    this.current = this.#load();
  }

  #load() {
    if (!fs.existsSync(this.filePath)) {
      return sanitizeSettings(this.defaults, this.defaults);
    }
    try {
      const saved = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      return sanitizeSettings({ ...this.defaults, ...saved }, this.defaults);
    } catch {
      return sanitizeSettings(this.defaults, this.defaults);
    }
  }

  #save(next) {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, this.filePath);
  }

  getAll() {
    return structuredClone(this.current);
  }

  canUndo() {
    return this.history.length > 0;
  }

  /**
   * Merge a partial settings patch, record undo history, and persist atomically.
   * @param {object} patch
   */
  update(patch) {
    if (!patch || typeof patch !== "object") {
      return this.getAll();
    }
    const prev = this.getAll();
    const merged = {
      ...prev,
      ...patch,
      customColors: patch.customColors === null
        ? {}
        : patch.customColors !== undefined
          ? { ...patch.customColors }
          : prev.customColors
    };
    const next = sanitizeSettings(merged, this.defaults);
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      this.history.push(prev);
      if (this.history.length > 30) {
        this.history.shift();
      }
      this.current = next;
      this.#save(next);
    }
    return this.getAll();
  }

  reset() {
    return this.update({ ...this.defaults, customColors: {} });
  }

  undo() {
    if (this.history.length === 0) {
      return this.getAll();
    }
    const prev = this.history.pop();
    this.current = sanitizeSettings(prev, this.defaults);
    this.#save(this.current);
    return this.getAll();
  }
}
