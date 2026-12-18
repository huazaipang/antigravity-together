/**
 * @module src/theme/palettes
 * Console theme registry and storage helpers for Antigravity Together.
 * Prioritizes Modern Futuristic Win10/Win8.1 Fluent-Metro themes (`modern`)
 * while preserving the original curated artistic palettes under `art`.
 */

import type { ThemeSettings } from '../../shared/types';

export type ArtPaletteId =
  | 'win10-fluent'
  | 'future-prism'
  | 'christmas-festive'
  | 'win10-aero'
  | 'win81-cobalt'
  | 'morandi'
  | 'monet'
  | 'bauhaus'
  | 'atelier';

export type ConsolePaletteId = ArtPaletteId;

export interface ArtPaletteMeta {
  id: ArtPaletteId;
  group: 'modern' | 'art';
  shortLabel: string;
  label: string;
  subtitle: string;
  swatches: [string, string, string, string];
}

export const ART_PALETTES: readonly ArtPaletteMeta[] = [
  {
    id: 'win10-fluent',
    group: 'modern',
    shortLabel: 'Win10 暗黑',
    label: 'Win10 未来暗黑',
    subtitle: '深空黑曜亚克力 · 系统钴蓝与冰青微光边框',
    swatches: ['#0A0D12', '#151C28', '#0078D4', '#38BDF8'],
  },
  {
    id: 'future-prism',
    group: 'modern',
    shortLabel: '未来智境',
    label: '未来智境 · 霓虹棱镜',
    subtitle: '纯净雪白画布 · 智谱风格蓝紫青粉高饱和渐变',
    swatches: ['#2563EB', '#7C3AED', '#06B6D4', '#EC4899'],
  },
  {
    id: 'christmas-festive',
    group: 'modern',
    shortLabel: '圣诞欢歌',
    label: '圣诞欢歌 · 冰雪流金',
    subtitle: '初雪暖白画布 · 圣诞绯红松绿与金色星光',
    swatches: ['#E11D48', '#059669', '#D97706', '#0284C7'],
  },
  {
    id: 'win10-aero',
    group: 'modern',
    shortLabel: 'Win10 亮白',
    label: 'Win10 极简亮白',
    subtitle: '极简晴空云母 · 纯净系统蓝与精密冷灰线',
    swatches: ['#F2F5F9', '#FFFFFF', '#0067C0', '#0099BC'],
  },
  {
    id: 'win81-cobalt',
    group: 'modern',
    shortLabel: 'Win8.1 钴蓝',
    label: 'Win8.1 经典钴蓝',
    subtitle: '经典开始屏幕深钴底 · 冰蓝光幕与锐利磁贴',
    swatches: ['#091529', '#12274A', '#0078D4', '#00BCF2'],
  },
  {
    id: 'morandi',
    group: 'art',
    shortLabel: '莫兰迪',
    label: '莫兰迪浅彩',
    subtitle: '素瓷底色 · 柔雾岩彩砖块',
    swatches: ['#3460B2', '#1F7A6E', '#C44D42', '#B87B1E'],
  },
  {
    id: 'monet',
    group: 'art',
    shortLabel: '莫奈',
    label: '莫奈水彩',
    subtitle: '晴空淡青 · 柔和印象派水色',
    swatches: ['#286EC7', '#1A8775', '#D24C56', '#C08414'],
  },
  {
    id: 'bauhaus',
    group: 'art',
    shortLabel: '包豪斯',
    label: '包豪斯晴白',
    subtitle: '画廊纸白 · 纯正包豪斯色块',
    swatches: ['#2D5BB5', '#1E7E70', '#CC4438', '#C4831A'],
  },
  {
    id: 'atelier',
    group: 'art',
    shortLabel: '暗岩彩',
    label: '古典暗岩彩',
    subtitle: '夜间深邃黑曜 · 饱和矿物彩',
    swatches: ['#23479B', '#1B6B65', '#AE3B32', '#9A6318'],
  },
] as const;

const VALID_IDS = new Set<ArtPaletteId>(ART_PALETTES.map((p) => p.id));
const STORAGE_KEY = 'ag-together-palette-v2';
const SYNC_KEY = 'ag-together-sync-console-palette';

export function loadStoredPalette(): ArtPaletteId {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) as ArtPaletteId | null;
    if (raw && VALID_IDS.has(raw)) {
      return raw;
    }
  } catch {
    // ignore storage access errors
  }
  return 'win10-fluent';
}

export function saveStoredPalette(palette: ArtPaletteId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, palette);
  } catch {
    // ignore storage access errors
  }
}

export function loadSyncConsolePalette(): boolean {
  try {
    return window.localStorage.getItem(SYNC_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveSyncConsolePalette(enabled: boolean): void {
  try {
    window.localStorage.setItem(SYNC_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage access errors
  }
}

/**
 * Map a Metro Theme Studio host palette ID + mode to the closest Control Center palette.
 */
export function mapAtelierToConsolePalette(
  atelierPaletteId: string,
  mode: 'light' | 'dark',
): ArtPaletteId {
  if (atelierPaletteId === 'future-prism-light') return 'future-prism';
  if (atelierPaletteId === 'christmas-festive-light') return 'christmas-festive';
  if (atelierPaletteId === 'win10-fluent-dark') return 'win10-fluent';
  if (atelierPaletteId === 'win10-fluent-light') return 'win10-aero';
  if (atelierPaletteId === 'win81-cobalt-dark') return 'win81-cobalt';
  if (mode === 'dark') return 'atelier';
  if (atelierPaletteId.includes('monet')) return 'monet';
  if (atelierPaletteId.includes('bauhaus') || atelierPaletteId.includes('mondrian')) {
    return 'bauhaus';
  }
  return 'morandi';
}

/**
 * Build an IDE skin preset patch that pairs specialized themes with their bespoke backdrop.
 */
export function buildPalettePresetPatch(paletteId: string): Partial<ThemeSettings> {
  if (paletteId === 'future-prism-light') {
    return {
      paletteId,
      customColors: {},
      backdropPattern: 'future-prism',
      backdropOpacity: 24,
      tileStripeWidth: 3,
    };
  }
  if (paletteId === 'christmas-festive-light') {
    return {
      paletteId,
      customColors: {},
      backdropPattern: 'christmas-festive',
      backdropOpacity: 24,
      tileStripeWidth: 3,
    };
  }
  return {
    paletteId,
    customColors: {},
  };
}

export function pickTileTone(seed: string, tokens: readonly string[]): string {
  if (tokens.length === 0) return 'var(--tile-muted-bg)';
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return tokens[Math.abs(hash) % tokens.length];
}

const VIVID_FOR_TILE_TOKEN: Record<string, string> = {
  'var(--tile-plugins)': 'var(--vivid-plugins)',
  'var(--tile-plugins-2)': 'var(--vivid-plugins)',
  'var(--tile-plugins-3)': 'var(--vivid-plugins)',
  'var(--tile-builtin)': 'var(--vivid-builtin)',
  'var(--tile-skills)': 'var(--vivid-skills)',
  'var(--tile-skills-2)': 'var(--vivid-skills)',
  'var(--tile-skills-3)': 'var(--vivid-skills)',
  'var(--tile-skill-plugin)': 'var(--vivid-plugins)',
  'var(--tile-mcp)': 'var(--vivid-mcp)',
  'var(--tile-mcp-2)': 'var(--vivid-mcp)',
  'var(--tile-mcp-3)': 'var(--vivid-mcp)',
  'var(--tile-mcp-plugin)': 'var(--vivid-import)',
  'var(--tile-rules)': 'var(--vivid-rules)',
  'var(--tile-rules-2)': 'var(--vivid-rules)',
  'var(--tile-import)': 'var(--vivid-import)',
  'var(--tile-backups)': 'var(--vivid-backups)',
  'var(--tile-wine)': 'var(--vivid-wine)',
  'var(--tile-theme)': 'var(--vivid-theme)',
  'var(--tile-pet)': 'var(--vivid-pet)',
};

export function getVividAccent(tileToken: string | undefined): string {
  if (!tileToken) return 'var(--accent-primary)';
  return VIVID_FOR_TILE_TOKEN[tileToken] || 'var(--accent-primary)';
}
