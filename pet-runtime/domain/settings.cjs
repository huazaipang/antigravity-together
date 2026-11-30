/**
 * @module pet-runtime/domain/settings
 * Settings persistence and input sanitization for the Star Companion widget.
 * Compatible with existing `~/.antigravity-cat-widget/settings.json` files while
 * adding cross-module integration preferences (`crossModuleNotify`, `autoLaunchPet`).
 */

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { readJson, writeJson, finite, bool } = require("../shared/storage.cjs");

const DEFAULT_SETTINGS = {
  x: null,
  y: null,
  scale: 220,
  alwaysOnTop: true,
  reducedMotion: false,
  sound: false,
  volume: 0.35,
  soundSet: "bubble-pop",
  bubbleOn: true,
  turnCostOn: true,
  turnCostDurationMs: 5000,
  clickThrough: false,
  snap: true,
  hostWindowOnly: false,
  hostOffsetX: 18,
  hostOffsetY: 18,
  hostDock: "",
  easterEggs: true,
  characterPack: "gemini-star-v1",
  currency: "CNY",
  bubblePage: "quota",
  manualQuota: false,
  manualPercent: null,
  manualWeeklyPercent: null,
  crossModuleNotify: true,
  autoLaunchPet: false,
};

const ALLOWED_SCALES = [140, 180, 220, 260, 300];
const ALLOWED_SOUND_SETS = ["original", "wood-tap", "bubble-pop", "soft-spring"];
const ALLOWED_BUBBLE_PAGES = ["quota", "today", "latest", "talk"];
const BOOLEAN_KEYS = [
  "alwaysOnTop",
  "reducedMotion",
  "sound",
  "bubbleOn",
  "turnCostOn",
  "clickThrough",
  "snap",
  "hostWindowOnly",
  "easterEggs",
  "manualQuota",
  "crossModuleNotify",
  "autoLaunchPet",
];

class SettingsManager {
  /**
   * @param {string} [file]
   */
  constructor(file = path.join(os.homedir(), ".antigravity-cat-widget/settings.json")) {
    this.filePath = file;
    this.data = this.sanitize(readJson(file, DEFAULT_SETTINGS));
  }

  /**
   * Normalize and clamp untrusted partial settings against safe defaults.
   * @param {Record<string, any>} input
   */
  sanitize(input) {
    const s = { ...DEFAULT_SETTINGS, ...(input && typeof input === "object" ? input : {}) };

    for (const key of BOOLEAN_KEYS) {
      s[key] = bool(s[key], DEFAULT_SETTINGS[key]);
    }
    for (const key of ["hostOffsetX", "hostOffsetY"]) {
      s[key] = finite(s[key], 18, 0, 100000);
    }
    s.hostDock = ["left", "right", ""].includes(s.hostDock) ? s.hostDock : "";
    s.scale = finite(s.scale, 220, 140, 360);
    s.volume = finite(s.volume, 0.35, 0, 1);

    for (const key of ["x", "y"]) {
      s[key] = typeof s[key] === "number" && Number.isFinite(s[key]) ? Math.round(s[key]) : null;
    }

    s.soundSet = ALLOWED_SOUND_SETS.includes(s.soundSet) ? s.soundSet : "bubble-pop";
    s.turnCostDurationMs = finite(s.turnCostDurationMs, 5000, 0, 60000);
    s.bubblePage = ALLOWED_BUBBLE_PAGES.includes(s.bubblePage) ? s.bubblePage : "quota";
    s.manualPercent = finite(s.manualPercent, null, 0, 100);
    s.manualWeeklyPercent = finite(s.manualWeeklyPercent, null, 0, 100);

    return s;
  }

  save() {
    writeJson(this.filePath, this.data);
    return true;
  }

  /**
   * Merge a partial settings patch, validate, and persist atomically when changed.
   * @param {Record<string, any>} partial
   * @param {{ persist?: boolean }} [options]
   */
  update(partial, options = {}) {
    const next = this.sanitize({ ...this.data, ...(partial || {}) });
    const changed = JSON.stringify(next) !== JSON.stringify(this.data);
    this.data = next;
    if (options.persist !== false && (changed || !fs.existsSync(this.filePath))) {
      this.save();
    }
    return this.getAll();
  }

  /**
   * @param {string} key
   */
  get(key) {
    return this.data[key];
  }

  getAll() {
    return { ...this.data };
  }
}

module.exports = {
  SettingsManager,
  DEFAULT_SETTINGS,
  ALLOWED_SCALES,
  ALLOWED_SOUND_SETS,
};
