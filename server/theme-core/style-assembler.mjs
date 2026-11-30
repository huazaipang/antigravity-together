import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { generateBackdropDataUri } from "./backdrop-generator.mjs";
import { loadPalettes, resolvePalette } from "./palette-registry.mjs";

export const LOCKED_MODULES = new Set(["00-tokens", "90-protections"]);

const HEADER_RE = /\/\*\s*@title\s*([^|*]+?)\s*\|\s*@desc\s*([^|*]+?)(?:\s*\|\s*@locked\s*(true|false))?\s*\*\//i;

/**
 * Parse module metadata from the top comment of a CSS layer file.
 * @param {string} id
 * @param {string} cssText
 */
function parseModuleHeader(id, cssText) {
  const firstLine = cssText.split(/\r?\n/, 2)[0] || "";
  const match = firstLine.match(HEADER_RE);
  const lockedByList = LOCKED_MODULES.has(id);
  return {
    id,
    title: match ? match[1].trim() : id,
    description: match ? match[2].trim() : "",
    locked: lockedByList || (match?.[3]?.toLowerCase() === "true")
  };
}

/**
 * List all modular CSS layers in themes/styles sorted lexicographically.
 * @param {string} stylesDir
 */
export function listStyleModules(stylesDir) {
  if (!fs.existsSync(stylesDir)) {
    return [];
  }
  const files = fs
    .readdirSync(stylesDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".css"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  return files.map((filename) => {
    const id = filename.replace(/\.css$/i, "");
    const css = fs.readFileSync(path.join(stylesDir, filename), "utf8");
    const meta = parseModuleHeader(id, css);
    return {
      ...meta,
      filename,
      css
    };
  });
}

/**
 * Build the CSS variable block reflecting the resolved palette and geometry settings.
 * @param {object} palette
 * @param {object} settings
 */
export function buildCssVariablesBlock(palette, settings) {
  const c = palette.colors;
  const radius = `${Math.max(0, Math.min(6, Number(settings.tileRadius ?? 0)))}px`;
  const gap = `${Math.max(2, Math.min(10, Number(settings.tileGap ?? 4)))}px`;
  const stripe = `${Math.max(0, Math.min(8, Number(settings.tileStripeWidth ?? 4)))}px`;

  return `:root, html.agy-metro-active {
  --metro-canvas-bg: ${c.canvasBg};
  --metro-sidebar-bg: ${c.sidebarBg};
  --metro-header-bg: ${c.headerBg};
  --metro-tile-bg: ${c.tileBg};
  --metro-tile-hover-bg: ${c.tileHoverBg};
  --metro-tile-active-bg: ${c.tileActiveBg};
  --metro-composer-bg: ${c.composerBg};
  --metro-popover-bg: ${c.popoverBg};
  --metro-text-primary: ${c.textPrimary};
  --metro-text-secondary: ${c.textSecondary};
  --metro-text-muted: ${c.textMuted};
  --metro-text-on-accent: ${c.textOnAccent};
  --metro-border-subtle: ${c.borderSubtle};
  --metro-border-strong: ${c.borderStrong};
  --metro-reveal-border: ${c.revealBorder};
  --metro-tile-1: ${c.tile1};
  --metro-tile-2: ${c.tile2};
  --metro-tile-3: ${c.tile3};
  --metro-tile-4: ${c.tile4};
  --metro-tile-5: ${c.tile5};
  --metro-radius: ${radius};
  --metro-gap: ${gap};
  --metro-stripe: ${stripe};
}`;
}

/**
 * Assemble the active palette, enabled CSS modules, and geometric backdrop into a complete payload.
 * @param {{ palettesDir: string, stylesDir: string, settings: object }} options
 */
export function assembleTheme({ palettesDir, stylesDir, settings }) {
  const palettes = loadPalettes(palettesDir);
  const palette = resolvePalette(palettes, settings.paletteId, settings.customColors);
  const disabledSet = new Set(Array.isArray(settings.disabledModules) ? settings.disabledModules : []);
  const rawModules = listStyleModules(stylesDir);

  const modules = rawModules.map((mod) => ({
    id: mod.id,
    filename: mod.filename,
    title: mod.title,
    description: mod.description,
    locked: mod.locked,
    enabled: mod.locked || !disabledSet.has(mod.id)
  }));

  const cssParts = [buildCssVariablesBlock(palette, settings)];
  for (let i = 0; i < rawModules.length; i++) {
    if (modules[i].enabled) {
      cssParts.push(rawModules[i].css);
    }
  }
  const css = cssParts.join("\n\n");
  const backdropPattern = settings.backdropPattern || "bauhaus-blocks";
  const backdropDataUri = generateBackdropDataUri(backdropPattern, palette.colors);
  const backdropOpacity = Math.max(0, Math.min(45, Number(settings.backdropOpacity ?? 18))) / 100;
  const chatMode = settings.chatMode === "clean" ? "clean" : "tiled";

  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ css, backdropDataUri, backdropOpacity, chatMode, mode: palette.mode }))
    .digest("hex")
    .slice(0, 16);

  return {
    css,
    backdropDataUri,
    backdropOpacity,
    backdropPattern,
    chatMode,
    palette,
    palettes,
    modules,
    hash
  };
}
