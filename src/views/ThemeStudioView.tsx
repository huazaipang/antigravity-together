/**
 * @module src/views/ThemeStudioView
 * Full Metro Theme Studio view integrated inside Antigravity Together:
 * power switch deck, optional Console palette sync, 7 artistic palettes with
 * light/dark filtering, 8-color live customizer, geometry & geometric SVG backdrop
 * controls, CSS module hot-switches, CDP port configuration, and live WYSIWYG iframe preview.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Eye,
  Lock,
  Palette,
  Power,
  RotateCcw,
  Save,
  Undo2,
} from 'lucide-react';
import type {
  ThemeBackdropPattern,
  ThemeChatMode,
  ThemeSettings,
  ThemeState,
} from '../../shared/types';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { buildPalettePresetPatch } from '../theme/palettes';
import { buildMockAntigravityDocument } from '../utils/mockAntigravity';

interface ThemeStudioViewProps {
  themeState: ThemeState | null;
  installSource: string | null;
  syncConsolePalette: boolean;
  onToggleSyncConsolePalette: (next: boolean) => void;
  onPatchSettings: (patch: Partial<ThemeSettings>) => Promise<void>;
  onToggleEnabled: (enabled: boolean) => Promise<void>;
  onTakeover: () => Promise<void>;
  onUndo: () => Promise<void>;
  onReset: () => Promise<void>;
  onSaveCustomPalette: (payload: {
    id: string;
    name: string;
    subtitle?: string;
    mode?: 'light' | 'dark';
    colors: Record<string, string>;
  }) => Promise<void>;
}

const COLOR_FIELDS = [
  { key: 'tile1', label: '主色块 1' },
  { key: 'tile2', label: '主色块 2' },
  { key: 'tile3', label: '主色块 3' },
  { key: 'tile4', label: '主色块 4' },
  { key: 'tile5', label: '主色块 5' },
  { key: 'canvasBg', label: '主画布底色' },
  { key: 'sidebarBg', label: '侧栏底色' },
  { key: 'tileBg', label: '磁贴底色' },
];

const BACKDROP_OPTIONS: Array<{ id: ThemeBackdropPattern; label: string }> = [
  { id: 'fluent-grid', label: 'Win10 未来网格' },
  { id: 'future-prism', label: '未来霓虹棱镜' },
  { id: 'christmas-festive', label: '圣诞星雪彩带' },
  { id: 'win8-horizon', label: 'Win8.1 锐角光束' },
  { id: 'bauhaus-blocks', label: '包豪斯几何块' },
  { id: 'mondrian-grid', label: '蒙德里安网格' },
  { id: 'metro-mosaic', label: 'Win8 磁贴马赛克' },
  { id: 'none', label: '纯色无底纹' },
];

const CHAT_MODE_OPTIONS: Array<{ id: ThemeChatMode; label: string }> = [
  { id: 'tiled', label: '磁贴卡片排版' },
  { id: 'clean', label: '极简画廊排版' },
];

function toHexColor(value: string | undefined, fallback = '#1f5ea8'): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

export function ThemeStudioView({
  themeState,
  installSource,
  syncConsolePalette,
  onToggleSyncConsolePalette,
  onPatchSettings,
  onToggleEnabled,
  onTakeover,
  onUndo,
  onReset,
  onSaveCustomPalette,
}: ThemeStudioViewProps) {
  const [paletteFilter, setPaletteFilter] = useState<'all' | 'modern' | 'art' | 'light' | 'dark'>('all');
  const [newPaletteName, setNewPaletteName] = useState('');
  const [portInput, setPortInput] = useState('');
  const [showMetroInPreview, setShowMetroInPreview] = useState(true);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const patchTimerRef = useRef<number | null>(null);
  const pendingPatchRef = useRef<Partial<ThemeSettings>>({});
  const mockDocHtml = useMemo(() => buildMockAntigravityDocument(), []);

  useEffect(() => {
    setPortInput(themeState?.settings.hostPort ? String(themeState.settings.hostPort) : '');
  }, [themeState?.settings.hostPort]);

  // Synchronize live theme payload into the isolated preview iframe
  useEffect(() => {
    if (!iframeLoaded || !themeState || !installSource) return;
    const iframeWin = iframeRef.current?.contentWindow as
      | (Window & {
          __agyMetroTheme?: { destroy: () => void };
          eval: (code: string) => unknown;
        })
      | null;
    if (!iframeWin) return;

    try {
      if (!showMetroInPreview) {
        if (iframeWin.__agyMetroTheme) {
          iframeWin.__agyMetroTheme.destroy();
        }
        return;
      }
      const config = {
        owner: 'studio-preview',
        paletteId: themeState.assembled.palette.id,
        css: themeState.assembled.css,
        backdropDataUri: themeState.assembled.backdropDataUri,
        backdropOpacity: themeState.assembled.backdropOpacity,
        canvasBg: themeState.assembled.palette.colors.canvasBg,
        chatMode: themeState.assembled.chatMode,
        mode: themeState.assembled.palette.mode,
      };
      iframeWin.eval(`(${installSource})(${JSON.stringify(config)})`);
    } catch {
      // Ignore transient eval errors while iframe reloads
    }
  }, [iframeLoaded, themeState, installSource, showMetroInPreview]);

  const queuePatch = (patch: Partial<ThemeSettings>) => {
    pendingPatchRef.current = {
      ...pendingPatchRef.current,
      ...patch,
      ...(patch.customColors
        ? {
            customColors: {
              ...(pendingPatchRef.current.customColors || {}),
              ...patch.customColors,
            },
          }
        : {}),
    };
    if (patchTimerRef.current) {
      window.clearTimeout(patchTimerRef.current);
    }
    patchTimerRef.current = window.setTimeout(() => {
      const next = pendingPatchRef.current;
      pendingPatchRef.current = {};
      void onPatchSettings(next);
    }, 80);
  };

  if (!themeState) {
    return (
      <div className="p-8 text-sm text-[var(--text-muted)]">
        正在初始化 Antigravity 磁贴皮肤工坊...
      </div>
    );
  }

  const { settings, status, canUndo, palettes, modules, assembled, noHostDiscovery } = themeState;
  const activeColors = assembled.palette.colors;
  const modernCount = palettes.filter((p) => p.category === 'modern').length;
  const artCount = palettes.filter((p) => p.category !== 'modern').length;
  const lightCount = palettes.filter((p) => p.mode === 'light').length;
  const darkCount = palettes.filter((p) => p.mode !== 'light').length;
  const visiblePalettes =
    paletteFilter === 'all'
      ? palettes
      : paletteFilter === 'modern'
        ? palettes.filter((p) => p.category === 'modern')
        : paletteFilter === 'art'
          ? palettes.filter((p) => p.category !== 'modern')
          : palettes.filter((p) =>
              paletteFilter === 'light' ? p.mode === 'light' : p.mode !== 'light',
            );
  const disabledSet = new Set(settings.disabledModules || []);

  const toggleMockDialog = () => {
    const dialog = iframeRef.current?.contentDocument?.getElementById('mock-dialog');
    if (dialog) dialog.classList.toggle('is-open');
  };

  let alertMessage = '';
  let alertTone: 'info' | 'warn' = 'info';
  if (noHostDiscovery) {
    alertMessage =
      '当前处于纯预览模式（未探测本机 Antigravity 调试端口）。预览区完全可用，正式换肤请关闭纯预览开关启动。';
    alertTone = 'info';
  } else if (status.foreignOwner) {
    alertMessage =
      '检测到上次非正常关闭残留的旧皮肤节点，点击上方「清理残留并开启」即可立刻接管换新。';
    alertTone = 'warn';
  } else if (settings.enabled && !status.connected) {
    alertMessage =
      '换肤开关已开启，但尚未连上 Antigravity 调试端口。请确认宿主带有 --remote-debugging-port 启动参数，或在左下角手动指定端口。';
    alertTone = 'warn';
  } else if (settings.enabled && !status.applied) {
    alertMessage = status.message || '已连接调试端口，正在定位 Antigravity 主窗口…';
    alertTone = 'warn';
  } else if (status.coexistingDreamSkin) {
    alertMessage =
      '检测到 Antigravity 中正在运行星语 Dream Skin：为避免两层背景叠加冲突，建议关闭其中一套。';
    alertTone = 'info';
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Top Power & Status Deck */}
      <div className="px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--panel-bg)] shrink-0 space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[22px] font-light tracking-tight text-[var(--text-primary)]">
                Antigravity 磁贴皮肤工坊
              </h1>
              <span
                className={`text-[11px] px-2 py-0.5 font-medium ${
                  status.applied
                    ? 'bg-[var(--accent-ok)] text-white'
                    : status.foreignOwner
                      ? 'bg-[var(--accent-warn)] text-white'
                      : status.connected
                        ? 'bg-[var(--vivid-theme)] text-white'
                        : 'bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {status.message}
              </span>
              <span className="text-[11px] px-2 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {assembled.palette.name} ({assembled.palette.mode === 'light' ? '浅色' : '深色'})
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              本机 localhost CDP 只读注入可逆样式层 · 绝不修改 Antigravity 安装目录与 app.asar
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-2 px-2.5 py-1.5 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] text-xs cursor-pointer">
              <span>同步控制台色调</span>
              <ToggleSwitch
                checked={syncConsolePalette}
                onChange={onToggleSyncConsolePalette}
                title="切换宿主皮肤配色时同步调整控制中心配色"
              />
            </label>

            <button
              type="button"
              disabled={!canUndo}
              onClick={() => void onUndo()}
              className="px-3 py-1.5 text-xs metro-btn flex items-center gap-1.5 disabled:opacity-45"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>撤回</span>
            </button>

            <button
              type="button"
              onClick={() => void onReset()}
              className="px-3 py-1.5 text-xs metro-btn flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重置默认</span>
            </button>

            {status.foreignOwner ? (
              <button
                type="button"
                onClick={() => void onTakeover()}
                className="px-4 py-1.5 text-xs font-medium metro-btn-primary flex items-center gap-1.5"
              >
                <Power className="w-3.5 h-3.5" />
                <span>清理残留并开启</span>
              </button>
            ) : settings.enabled ? (
              <button
                type="button"
                onClick={() => void onToggleEnabled(false)}
                className="px-4 py-1.5 text-xs font-medium metro-btn-danger flex items-center gap-1.5"
              >
                <Power className="w-3.5 h-3.5" />
                <span>一键恢复原样</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onToggleEnabled(true)}
                className="px-4 py-1.5 text-xs font-medium metro-btn-primary flex items-center gap-1.5"
              >
                <Power className="w-3.5 h-3.5" />
                <span>一键开启皮肤</span>
              </button>
            )}
          </div>
        </div>

        {alertMessage && (
          <div
            className={`px-3 py-2 text-xs border-l-4 ${
              alertTone === 'warn'
                ? 'border-l-[var(--accent-warn)] bg-[var(--tile-backups)] text-[var(--text-primary)]'
                : 'border-l-[var(--vivid-theme)] bg-[var(--tile-theme)] text-[var(--text-primary)]'
            }`}
          >
            {alertMessage}
          </div>
        )}
      </div>

      {/* Main Split Workspace: Left Control Deck + Right WYSIWYG Preview */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-[440px_1fr]">
        {/* Left Control Deck */}
        <div className="border-r border-[var(--border-subtle)] bg-[var(--panel-subtle)] overflow-y-auto p-5 space-y-6">
          {/* 1. Theme Palettes (Modern Win10/8.1 & Archived Art) */}
          <section className="metro-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Palette className="w-4 h-4 text-[var(--vivid-theme)]" />
                <span>1. 主题色盘库</span>
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                {palettes.length} 套预设
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: `全部 (${palettes.length})` },
                  { id: 'modern', label: `现代风格 (${modernCount})` },
                  { id: 'art', label: `艺术典藏 (${artCount})` },
                  { id: 'dark', label: `深色系 (${darkCount})` },
                  { id: 'light', label: `浅色系 (${lightCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaletteFilter(opt.id)}
                  className={`py-1.5 text-[11px] border transition-colors ${
                    paletteFilter === opt.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white font-medium'
                      : 'border-[var(--border-subtle)] bg-[var(--panel-bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visiblePalettes.map((pal) => {
                const isSelected = pal.id === settings.paletteId;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => void onPatchSettings(buildPalettePresetPatch(pal.id))}
                    className={`p-2.5 text-left border transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--tile-theme)] shadow-[inset_0_0_0_1px_var(--accent-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--panel-bg)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="grid grid-cols-5 gap-[2px] h-2 mb-2">
                      {(['tile1', 'tile2', 'tile3', 'tile4', 'tile5'] as const).map((k) => (
                        <span key={k} style={{ backgroundColor: pal.colors[k] }} />
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {pal.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[9px] px-1 py-0.5 bg-[var(--tile-chip-bg)] text-[var(--text-secondary)]">
                          {pal.category === 'modern' ? '现代' : '艺术'}
                        </span>
                        <span className="text-[10px] px-1 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)]">
                          {pal.mode === 'light' ? '浅' : '深'}
                        </span>
                      </div>
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                      {pal.subtitle || pal.mode}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Live Color Customizer */}
          <section className="metro-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">2. 实时色块微调</h2>
              <span className="text-[11px] text-[var(--text-muted)]">拖动即生效</span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {COLOR_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="p-2 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex flex-col gap-1.5 cursor-pointer"
                >
                  <span className="text-[11px] text-[var(--text-secondary)] truncate">
                    {field.label}
                  </span>
                  <input
                    type="color"
                    value={toHexColor(activeColors[field.key])}
                    onChange={(e) =>
                      queuePatch({
                        customColors: {
                          ...(settings.customColors || {}),
                          [field.key]: e.target.value,
                        },
                      })
                    }
                    className="w-full h-6 border-0 bg-transparent cursor-pointer p-0"
                  />
                </label>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newPaletteName}
                onChange={(e) => setNewPaletteName(e.target.value)}
                placeholder="输入新配色名称（如：克莱因之夜）"
                className="flex-1 px-2.5 py-1.5 text-xs metro-input"
              />
              <button
                type="button"
                disabled={!newPaletteName.trim()}
                onClick={() => {
                  const name = newPaletteName.trim();
                  if (!name) return;
                  const id = `custom-${Date.now().toString(36)}`;
                  void onSaveCustomPalette({
                    id,
                    name,
                    subtitle: '工坊自定义保存',
                    mode: assembled.palette.mode,
                    colors: activeColors,
                  });
                  setNewPaletteName('');
                }}
                className="px-3 py-1.5 text-xs metro-btn-primary flex items-center gap-1 disabled:opacity-45 shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>另存配色</span>
              </button>
            </div>
          </section>

          {/* 3. Geometry & Backdrop */}
          <section className="metro-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">3. 磁贴几何与底纹</h2>
              <span className="text-[11px] text-[var(--text-muted)]">Win8.1 锐角 ↔ Win10 精密几何 · 未来微网格</span>
            </div>

            <div className="space-y-2.5 text-xs">
              {(
                [
                  { key: 'tileRadius', label: '磁贴圆角', min: 0, max: 6, unit: 'px' },
                  { key: 'tileGap', label: '磁贴间距', min: 2, max: 10, unit: 'px' },
                  { key: 'tileStripeWidth', label: '艺术色条宽度', min: 0, max: 8, unit: 'px' },
                  { key: 'backdropOpacity', label: '背景底纹浓度', min: 0, max: 45, unit: '%' },
                ] as const
              ).map((s) => (
                <div key={s.key} className="grid grid-cols-[88px_1fr_42px] items-center gap-2">
                  <span className="text-[var(--text-secondary)]">{s.label}</span>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={settings[s.key]}
                    onChange={(e) => queuePatch({ [s.key]: Number(e.target.value) })}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span className="text-right font-mono text-[11px] text-[var(--text-muted)]">
                    {settings[s.key]}
                    {s.unit}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {CHAT_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onPatchSettings({ chatMode: opt.id })}
                  className={`py-1.5 text-xs border transition-colors ${
                    settings.chatMode === opt.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white font-medium'
                      : 'border-[var(--border-subtle)] bg-[var(--panel-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {BACKDROP_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onPatchSettings({ backdropPattern: opt.id })}
                  className={`py-1.5 text-xs border transition-colors ${
                    settings.backdropPattern === opt.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white font-medium'
                      : 'border-[var(--border-subtle)] bg-[var(--panel-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* 4. Modular CSS Layers */}
          <section className="metro-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">4. CSS 模块热开关</h2>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">themes/styles/</span>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {modules.map((mod) => (
                <div key={mod.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {mod.title}{' '}
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        ({mod.filename})
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {mod.description}
                    </div>
                  </div>
                  {mod.locked ? (
                    <span className="text-[10px] px-2 py-0.5 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] text-[var(--text-muted)] flex items-center gap-1 shrink-0">
                      <Lock className="w-3 h-3" />
                      <span>锁定</span>
                    </span>
                  ) : (
                    <ToggleSwitch
                      checked={mod.enabled}
                      onChange={() => {
                        const next = new Set(disabledSet);
                        if (mod.enabled) next.add(mod.id);
                        else next.delete(mod.id);
                        void onPatchSettings({ disabledModules: [...next] });
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 5. Connection & Safety */}
          <section className="metro-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">5. 热插拔端口设置</h2>
              <span className="text-[11px] text-[var(--text-muted)]">零磁盘侵入</span>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={65535}
                value={portInput}
                onChange={(e) => setPortInput(e.target.value)}
                placeholder="调试端口（留空自动读取 DevToolsActivePort）"
                className="flex-1 px-2.5 py-1.5 text-xs metro-input"
              />
              <button
                type="button"
                onClick={() => {
                  const raw = portInput.trim();
                  const val = raw === '' ? null : Number(raw);
                  void onPatchSettings({ hostPort: val });
                }}
                className="px-3 py-1.5 text-xs metro-btn flex items-center gap-1 shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>保存端口</span>
              </button>
            </div>
            <ol className="text-[11px] text-[var(--text-secondary)] space-y-1 list-decimal pl-4 leading-relaxed">
              <li>通过本机 localhost CDP 注入可逆样式节点，绝不改动 Antigravity 安装目录。</li>
              <li>若未检测到端口，可为 Antigravity 启动快捷方式添加 `--remote-debugging-port=9222`。</li>
              <li>代码编辑器、终端与预格式化代码块受 `90-protections.css` 锁定保护。</li>
            </ol>
          </section>
        </div>

        {/* Right WYSIWYG Preview Stage */}
        <div className="flex flex-col min-h-0 bg-[var(--canvas-bg)]">
          <div className="px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--panel-bg)] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">所见即所得实时仿真</span>
              <span className="px-2 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {assembled.palette.name}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowMetroInPreview((v) => !v)}
                className={`px-3 py-1 text-xs border flex items-center gap-1.5 transition-colors ${
                  showMetroInPreview
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                    : 'border-[var(--border-strong)] bg-[var(--panel-bg)] text-[var(--text-primary)]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>{showMetroInPreview ? '对比：显示磁贴效果' : '对比：显示原版界面'}</span>
              </button>
              <button
                type="button"
                onClick={toggleMockDialog}
                className="px-3 py-1 text-xs metro-btn flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>预览设置弹窗</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 p-4">
            <iframe
              ref={iframeRef}
              title="Antigravity 界面实时预览"
              srcDoc={mockDocHtml}
              onLoad={() => setIframeLoaded(true)}
              className="w-full h-full border border-[var(--border-strong)] bg-[#1e2028]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
