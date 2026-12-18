import fs from "node:fs";
import path from "node:path";

export const REQUIRED_COLOR_KEYS = [
  "canvasBg",
  "sidebarBg",
  "headerBg",
  "tileBg",
  "tileHoverBg",
  "tileActiveBg",
  "composerBg",
  "popoverBg",
  "textPrimary",
  "textSecondary",
  "textMuted",
  "textOnAccent",
  "borderSubtle",
  "borderStrong",
  "revealBorder",
  "tile1",
  "tile2",
  "tile3",
  "tile4",
  "tile5"
];

const COLOR_VALUE_PATTERN = /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))$/;

/**
 * Validate whether a CSS color token is a safe hex or rgb/rgba string.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidColorValue(value) {
  return typeof value === "string" && COLOR_VALUE_PATTERN.test(value.trim());
}

/**
 * Normalize and validate a palette JSON object.
 * @param {unknown} raw
 * @param {string} sourceName
 */
export function validatePalette(raw, sourceName = "palette") {
  if (!raw || typeof raw !== "object") {
    throw new Error(`Invalid palette format in ${sourceName}`);
  }
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!/^[a-z0-9-]+$/.test(id)) {
    throw new Error(`Invalid palette id "${id}" in ${sourceName}`);
  }
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id;
  const subtitle = typeof raw.subtitle === "string" ? raw.subtitle.trim() : "";
  const mode = raw.mode === "light" ? "light" : "dark";
  const category = raw.category === "modern" ? "modern" : "art";
  const author = typeof raw.author === "string" && raw.author.trim() ? raw.author.trim() : "Custom";
  const rawColors = raw.colors && typeof raw.colors === "object" ? raw.colors : null;
  if (!rawColors) {
    throw new Error(`Missing colors object in ${sourceName}`);
  }
  const colors = {};
  for (const key of REQUIRED_COLOR_KEYS) {
    const val = rawColors[key];
    if (!isValidColorValue(val)) {
      throw new Error(`Invalid color "${key}" in ${sourceName}`);
    }
    colors[key] = val.trim();
  }
  return { id, name, subtitle, mode, category, author, colors };
}

const MODERN_PRIORITY = [
  "win10-fluent-dark",
  "future-prism-light",
  "christmas-festive-light",
  "win10-fluent-light",
  "win81-cobalt-dark"
];

/**
 * Load all valid palette JSON files from palettesDir.
 * Modern Win10/Win8.1 palettes are prioritized ahead of archived artistic palettes.
 * @param {string} palettesDir
 */
export function loadPalettes(palettesDir) {
  if (!fs.existsSync(palettesDir)) {
    return [];
  }
  const entries = fs.readdirSync(palettesDir, { withFileTypes: true });
  const palettes = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const fullPath = path.join(palettesDir, entry.name);
    try {
      const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      palettes.push(validatePalette(parsed, entry.name));
    } catch {
      // Skip malformed palette files so a single bad edit does not break the studio.
    }
  }
  palettes.sort((a, b) => {
    const aMod = a.category === "modern" ? 0 : 1;
    const bMod = b.category === "modern" ? 0 : 1;
    if (aMod !== bMod) return aMod - bMod;
    if (aMod === 0) {
      const ai = MODERN_PRIORITY.indexOf(a.id);
      const bi = MODERN_PRIORITY.indexOf(b.id);
      if (ai !== -1 || bi !== -1) {
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      }
    }
    if (a.id === "bauhaus-atelier") return -1;
    if (b.id === "bauhaus-atelier") return 1;
    return a.id.localeCompare(b.id);
  });
  return palettes;
}

/**
 * Persist a custom palette JSON safely inside palettesDir.
 * @param {string} palettesDir
 * @param {object} paletteInput
 */
export function saveCustomPalette(palettesDir, paletteInput) {
  const palette = validatePalette(paletteInput, "custom-palette");
  const resolvedDir = path.resolve(palettesDir);
  const targetPath = path.resolve(resolvedDir, `${palette.id}.json`);
  if (!targetPath.startsWith(resolvedDir + path.sep)) {
    throw new Error("Invalid palette file path");
  }
  fs.mkdirSync(resolvedDir, { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(palette, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, targetPath);
  return palette;
}

/**
 * Resolve the active palette and merge safe customColors overrides.
 * @param {Array} palettes
 * @param {string} paletteId
 * @param {Record<string, string>} customColors
 */
export function resolvePalette(palettes, paletteId, customColors = {}) {
  const base = palettes.find((p) => p.id === paletteId) || palettes[0];
  if (!base) {
    throw new Error("No palettes available");
  }
  const colors = { ...base.colors };
  if (customColors && typeof customColors === "object") {
    for (const key of REQUIRED_COLOR_KEYS) {
      if (isValidColorValue(customColors[key])) {
        colors[key] = customColors[key].trim();
      }
    }
  }
  return {
    ...base,
    colors
  };
}
