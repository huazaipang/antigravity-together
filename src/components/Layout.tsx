/**
 * @module src/components/Layout
 * Persistent Win10 Start Rail navigation shell + prominent Top Master Switch Bar
 * putting all module switches (Antigravity Metro Skin, Star Companion Pet, Minimize
 * to Tray, Safe Exit & Restore) front-and-center inside the desktop software UI.
 */

import { useEffect, useState, type ReactNode } from 'react';
import {
  LayoutGrid,
  Palette,
  Cat,
  Layers,
  Blocks,
  Sparkles,
  Plug,
  ScrollText,
  Download,
  History,
  FolderGit2,
  ChevronDown,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Power,
  Minus,
} from 'lucide-react';
import type { OverviewData, PetState, ScopeInfo, ThemeState } from '../../shared/types';
import { ART_PALETTES, type ArtPaletteId } from '../theme/palettes';
import type { NavTab } from './CommandPalette';
import { ToggleSwitch } from './ToggleSwitch';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  scopes: ScopeInfo[];
  activeScopeId: string;
  onChangeScope: (id: string) => void;
  onAddWorkspace: (projectPath: string, label?: string) => Promise<void>;
  onRemoveWorkspace: (id: string) => Promise<void>;
  overview: OverviewData | null;
  suitesCount?: { active: number; total: number };
  themeState: ThemeState | null;
  petState: PetState | null;
  onQuickToggleTheme: (enabled: boolean) => void;
  onQuickTogglePet: (running: boolean) => void;
  onShutdownSuite: () => void;
  onOpenSearch: () => void;
  palette: ArtPaletteId;
  onChangePalette: (palette: ArtPaletteId) => void;
  children: ReactNode;
}

const TAB_ACCENT: Record<NavTab, string> = {
  overview: 'var(--accent-primary)',
  theme: 'var(--vivid-theme)',
  pet: 'var(--vivid-pet)',
  suites: 'var(--vivid-backups)',
  plugins: 'var(--vivid-plugins)',
  skills: 'var(--vivid-skills)',
  mcp: 'var(--vivid-mcp)',
  rules: 'var(--vivid-rules)',
  import: 'var(--vivid-import)',
  backups: 'var(--vivid-backups)',
};

export function Layout({
  activeTab,
  onSelectTab,
  scopes,
  activeScopeId,
  onChangeScope,
  onAddWorkspace,
  onRemoveWorkspace,
  overview,
  suitesCount,
  themeState,
  petState,
  onQuickToggleTheme,
  onQuickTogglePet,
  onShutdownSuite,
  onOpenSearch,
  palette,
  onChangePalette,
  children,
}: LayoutProps) {
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
  const [addingWs, setAddingWs] = useState(false);
  const [wsPath, setWsPath] = useState('');
  const [wsLabel, setWsLabel] = useState('');
  const [wsBusy, setWsBusy] = useState(false);
  const [paletteGroup, setPaletteGroup] = useState<'modern' | 'art'>(
    () => ART_PALETTES.find((p) => p.id === palette)?.group || 'modern',
  );

  useEffect(() => {
    const grp = ART_PALETTES.find((p) => p.id === palette)?.group;
    if (grp) setPaletteGroup(grp);
  }, [palette]);

  const currentScope = scopes.find((s) => s.id === activeScopeId) || scopes[0];
  const isDesktopApp = Boolean(
    typeof window !== 'undefined' && window.togetherDesktop?.isDesktopApp,
  );

  const themeEnabled = Boolean(themeState?.settings.enabled);
  const themeApplied = Boolean(themeState?.status.applied);
  const themeConnected = Boolean(themeState?.status.connected);
  const petRunning = Boolean(petState?.overlay.running);
  const petElectronAvailable = petState?.overlay.electronAvailable !== false;

  const experienceNav: Array<{
    id: NavTab;
    label: string;
    badge?: string;
    badgeLive?: boolean;
    icon: ReactNode;
  }> = [
    { id: 'overview', label: '开始总览', icon: <LayoutGrid className="w-4 h-4" /> },
    {
      id: 'theme',
      label: '磁贴皮肤工坊',
      badge: themeApplied ? '生效中' : themeEnabled ? '等待宿主' : '待命',
      badgeLive: themeApplied || themeEnabled,
      icon: <Palette className="w-4 h-4" />,
    },
    {
      id: 'pet',
      label: '星语桌宠挂件',
      badge: petRunning ? '陪伴中' : '未开启',
      badgeLive: petRunning,
      icon: <Cat className="w-4 h-4" />,
    },
  ];

  const capabilityNav: Array<{ id: NavTab; label: string; count?: number | string; icon: ReactNode }> = [
    {
      id: 'suites',
      label: '能力套件 · 热插拔',
      count: suitesCount ? `${suitesCount.active}/${suitesCount.total}` : undefined,
      icon: <Layers className="w-4 h-4" />,
    },
    {
      id: 'plugins',
      label: '插件包',
      count: overview?.counts.pluginsTotal,
      icon: <Blocks className="w-4 h-4" />,
    },
    {
      id: 'skills',
      label: '技能库',
      count: overview?.counts.skillsTotal,
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: 'mcp',
      label: 'MCP 服务',
      count: overview?.counts.mcpTotal,
      icon: <Plug className="w-4 h-4" />,
    },
    {
      id: 'rules',
      label: '规则与钩子',
      count:
        overview !== null
          ? overview.counts.rulesCount + overview.counts.hooksCount
          : undefined,
      icon: <ScrollText className="w-4 h-4" />,
    },
  ];

  const utilityNav: Array<{ id: NavTab; label: string; count?: number; icon: ReactNode }> = [
    { id: 'import', label: '导入中心', icon: <Download className="w-4 h-4" /> },
    {
      id: 'backups',
      label: '时光机备份',
      count: overview?.counts.backupsCount,
      icon: <History className="w-4 h-4" />,
    },
  ];

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsPath.trim()) return;
    setWsBusy(true);
    try {
      await onAddWorkspace(wsPath.trim(), wsLabel.trim() || undefined);
      setWsPath('');
      setWsLabel('');
      setAddingWs(false);
      setScopeMenuOpen(false);
    } finally {
      setWsBusy(false);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--canvas-bg)] text-[var(--text-primary)]">
      {/* Win10 Start Rail */}
      <aside className="w-[248px] shrink-0 bg-[var(--rail-bg)] border-r border-[var(--rail-border)] text-[var(--rail-fg)] flex flex-col select-none">
        {/* Brand with 4-tile Metro Emblem */}
        <div className="px-4 pt-4 pb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid grid-cols-2 gap-[2px] w-7 h-7 shrink-0" aria-hidden="true">
              <span style={{ backgroundColor: 'var(--vivid-plugins)' }} />
              <span style={{ backgroundColor: 'var(--vivid-skills)' }} />
              <span style={{ backgroundColor: 'var(--vivid-mcp)' }} />
              <span style={{ backgroundColor: 'var(--vivid-backups)' }} />
            </div>
            <div>
              <div className="text-[14px] font-semibold tracking-tight leading-tight text-[var(--rail-fg)]">
                Antigravity Together
              </div>
              <div className="text-[11px] text-[var(--rail-muted)] leading-tight mt-0.5">
                皮肤 · 桌宠 · 能力中枢
              </div>
            </div>
          </div>
        </div>

        {/* Scope Switcher */}
        <div className="px-3 pb-2 relative">
          <button
            type="button"
            onClick={() => setScopeMenuOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-none bg-[var(--rail-surface)] border border-[var(--rail-border)] hover:border-[var(--border-strong)] text-left transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FolderGit2 className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0" />
              <span className="text-xs font-medium text-[var(--rail-fg)] truncate">
                {currentScope ? currentScope.label : '全局配置'}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--rail-muted)] shrink-0" />
          </button>

          {scopeMenuOpen && (
            <div className="absolute left-3 right-3 top-11 z-30 rounded-none border border-[var(--border-strong)] bg-[var(--panel-elevated)] shadow-xl py-1">
              <div className="px-2.5 py-1 text-[11px] text-[var(--text-muted)]">切换配置作用域</div>
              {scopes.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 text-xs hover:bg-[var(--panel-subtle)] ${
                    s.id === activeScopeId
                      ? 'text-[var(--text-primary)] font-semibold border-l-2 border-l-[var(--accent-primary)] bg-[var(--panel-subtle)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onChangeScope(s.id);
                      setScopeMenuOpen(false);
                    }}
                    className="flex-1 text-left truncate"
                    title={s.configDir}
                  >
                    {s.label}
                  </button>
                  {s.type === 'workspace' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onRemoveWorkspace(s.id);
                      }}
                      className="p-0.5 text-[var(--text-muted)] hover:text-[var(--accent-danger)]"
                      title="移除工作区绑定"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              <div className="border-t border-[var(--border-subtle)] mt-1 pt-1 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setAddingWs(true);
                    setScopeMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-1.5 px-1.5 py-1.5 text-xs text-[var(--accent-primary)] hover:bg-[var(--panel-subtle)] rounded-none"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>绑定项目工作区 (.agents)</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Search Trigger */}
        <div className="px-3 pb-2.5">
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-none border border-[var(--rail-border)] bg-[var(--rail-surface)] hover:border-[var(--border-strong)] text-xs text-[var(--rail-muted)] transition-colors"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              <span>全局速搜...</span>
            </span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded-none border border-[var(--rail-border)] bg-[var(--rail-bg)] text-[var(--rail-fg)]">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-0 space-y-0.5 overflow-y-auto">
          <div className="px-4 pt-1 pb-1 text-[10px] font-semibold tracking-wider text-[var(--rail-muted)]">
            总览与桌面体验
          </div>
          {experienceNav.map((item) => {
            const active = activeTab === item.id;
            const accent = TAB_ACCENT[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                style={active ? { borderLeftColor: accent } : undefined}
                className={`w-full flex items-center justify-between px-4 py-2 rounded-none text-[13px] border-l-[3px] transition-colors ${
                  active
                    ? 'bg-[var(--rail-hover)] text-[var(--rail-fg)] font-semibold'
                    : 'border-l-transparent text-[var(--rail-muted)] hover:bg-[var(--rail-hover)]/60 hover:text-[var(--rail-fg)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span style={active ? { color: accent } : undefined}>{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    style={
                      item.badgeLive
                        ? { backgroundColor: accent, color: '#FFFFFF' }
                        : undefined
                    }
                    className={`text-[10px] px-1.5 py-0.5 rounded-none ${
                      item.badgeLive
                        ? 'font-medium'
                        : 'bg-[var(--rail-surface)] border border-[var(--rail-border)] text-[var(--rail-muted)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="my-2 mx-4 border-t border-[var(--rail-border)]" />
          <div className="px-4 pb-1 text-[10px] font-semibold tracking-wider text-[var(--rail-muted)]">
            能力配置
          </div>
          {capabilityNav.map((item) => {
            const active = activeTab === item.id;
            const accent = TAB_ACCENT[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                style={active ? { borderLeftColor: accent } : undefined}
                className={`w-full flex items-center justify-between px-4 py-2 rounded-none text-[13px] border-l-[3px] transition-colors ${
                  active
                    ? 'bg-[var(--rail-hover)] text-[var(--rail-fg)] font-semibold'
                    : 'border-l-transparent text-[var(--rail-muted)] hover:bg-[var(--rail-hover)]/60 hover:text-[var(--rail-fg)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span style={active ? { color: accent } : undefined}>{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    style={active ? { backgroundColor: accent, color: '#FFFFFF' } : undefined}
                    className={`tabular-nums text-[11px] px-1.5 py-0.5 rounded-none ${
                      active
                        ? 'font-medium'
                        : 'bg-[var(--rail-surface)] border border-[var(--rail-border)] text-[var(--rail-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="my-2 mx-4 border-t border-[var(--rail-border)]" />
          <div className="px-4 pb-1 text-[10px] font-semibold tracking-wider text-[var(--rail-muted)]">
            迁移与保护
          </div>
          {utilityNav.map((item) => {
            const active = activeTab === item.id;
            const accent = TAB_ACCENT[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                style={active ? { borderLeftColor: accent } : undefined}
                className={`w-full flex items-center justify-between px-4 py-2 rounded-none text-[13px] border-l-[3px] transition-colors ${
                  active
                    ? 'bg-[var(--rail-hover)] text-[var(--rail-fg)] font-semibold'
                    : 'border-l-transparent text-[var(--rail-muted)] hover:bg-[var(--rail-hover)]/60 hover:text-[var(--rail-fg)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span style={active ? { color: accent } : undefined}>{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    style={active ? { backgroundColor: accent, color: '#FFFFFF' } : undefined}
                    className={`tabular-nums text-[11px] px-1.5 py-0.5 rounded-none ${
                      active
                        ? 'font-medium'
                        : 'bg-[var(--rail-surface)] border border-[var(--rail-border)] text-[var(--rail-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Curated Theme Switcher: Modern Win10/8.1 vs Archived Art */}
        <div className="px-3 py-2.5 border-t border-[var(--rail-border)] space-y-2">
          <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--rail-muted)]">
            <span className="flex items-center gap-1.5">
              <Palette className="w-3 h-3 text-[var(--accent-primary)]" />
              <span>控制台主题</span>
            </span>
            <div className="flex border border-[var(--rail-border)] bg-[var(--rail-surface)]">
              <button
                type="button"
                onClick={() => setPaletteGroup('modern')}
                className={`px-1.5 py-0.5 text-[10px] transition-colors ${
                  paletteGroup === 'modern'
                    ? 'bg-[var(--accent-primary)] text-white font-medium'
                    : 'text-[var(--rail-muted)] hover:text-[var(--rail-fg)]'
                }`}
              >
                Win10 现代
              </button>
              <button
                type="button"
                onClick={() => setPaletteGroup('art')}
                className={`px-1.5 py-0.5 text-[10px] transition-colors ${
                  paletteGroup === 'art'
                    ? 'bg-[var(--accent-primary)] text-white font-medium'
                    : 'text-[var(--rail-muted)] hover:text-[var(--rail-fg)]'
                }`}
              >
                艺术典藏
              </button>
            </div>
          </div>
          <div className={paletteGroup === 'modern' ? 'grid grid-cols-1 gap-1.5' : 'grid grid-cols-2 gap-1.5'}>
            {ART_PALETTES.filter((item) => item.group === paletteGroup).map((item) => {
              const isSelected = palette === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangePalette(item.id)}
                  title={`${item.label}：${item.subtitle}`}
                  className={`p-1.5 rounded-none border text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-primary)] bg-[var(--rail-hover)] text-[var(--rail-fg)]'
                      : 'border-[var(--rail-border)] bg-[var(--rail-surface)] text-[var(--rail-muted)] hover:border-[var(--border-strong)] hover:text-[var(--rail-fg)]'
                  }`}
                >
                  <div className="grid grid-cols-4 gap-[2px] h-1.5 mb-1">
                    {item.swatches.map((hex) => (
                      <span key={hex} style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  <div className="text-[11px] leading-none font-medium truncate">
                    {item.shortLabel}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Safety Indicator */}
        <div className="px-3 py-2.5 border-t border-[var(--rail-border)] flex items-center gap-2 text-[11px] text-[var(--rail-muted)]">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-ok)] shrink-0" />
          <span className="truncate">零磁盘侵入 · 自动快照保护</span>
        </div>
      </aside>

      {/* Main Content Area with Persistent Top Master Switch Bar */}
      <main className="flex-1 min-w-0 metro-canvas flex flex-col overflow-hidden">
        <header className="h-12 shrink-0 px-5 border-b border-[var(--border-subtle)] bg-[var(--panel-bg)] flex items-center justify-between gap-3 select-none">
          {/* Left: Host Connection & Active Palette Indicator */}
          <div className="flex items-center gap-2.5 min-w-0 text-xs">
            <span
              className={`w-2 h-2 shrink-0 ${
                themeApplied
                  ? 'bg-[var(--accent-ok)]'
                  : themeConnected
                    ? 'bg-[var(--vivid-theme)]'
                    : 'bg-[var(--text-muted)]'
              }`}
            />
            <span className="font-medium text-[var(--text-primary)] truncate">
              {themeState?.noHostDiscovery
                ? '预览隔离模式'
                : themeConnected
                  ? `Antigravity 已连接${themeState?.status.port ? ` :${themeState.status.port}` : ''}`
                  : '等待 Antigravity 调试端口'}
            </span>
            {themeState?.assembled.palette && (
              <button
                type="button"
                onClick={() => onSelectTab('theme')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                title="点击进入磁贴皮肤工坊"
              >
                <span
                  className="w-2 h-2 inline-block"
                  style={{ backgroundColor: themeState.assembled.palette.colors.tile1 }}
                />
                <span className="truncate max-w-[120px]">
                  {themeState.assembled.palette.name}
                </span>
              </button>
            )}
          </div>

          {/* Right: Master Module Switches Always Accessible */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className="flex items-center gap-2 px-2.5 py-1 border border-[var(--border-subtle)] bg-[var(--panel-subtle)]"
              title="一键开启或关闭 Antigravity 磁贴皮肤（关闭立即恢复原样）"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--vivid-theme)]" />
              <span className="text-xs font-medium text-[var(--text-primary)]">磁贴皮肤</span>
              <ToggleSwitch
                checked={themeEnabled}
                onChange={(next) => onQuickToggleTheme(next)}
                title="切换 Antigravity 磁贴皮肤"
              />
            </div>

            <div
              className="flex items-center gap-2 px-2.5 py-1 border border-[var(--border-subtle)] bg-[var(--panel-subtle)]"
              title="一键唤出或收起透明星语桌宠挂件"
            >
              <Cat className="w-3.5 h-3.5 text-[var(--vivid-pet)]" />
              <span className="text-xs font-medium text-[var(--text-primary)]">星语桌宠</span>
              <ToggleSwitch
                checked={petRunning}
                disabled={!petElectronAvailable}
                onChange={(next) => onQuickTogglePet(next)}
                title="唤出或收起星语桌宠挂件"
              />
            </div>

            {isDesktopApp && (
              <button
                type="button"
                onClick={() => window.togetherDesktop?.hideToTray()}
                className="px-2.5 py-1.5 text-xs metro-btn flex items-center gap-1"
                title="隐藏主窗口到系统托盘，皮肤和桌宠继续在后台运行"
              >
                <Minus className="w-3.5 h-3.5" />
                <span className="hidden md:inline">最小化到托盘</span>
              </button>
            )}

            <button
              type="button"
              onClick={onShutdownSuite}
              className="px-2.5 py-1.5 text-xs border border-[var(--border-strong)] bg-[var(--panel-bg)] hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)] flex items-center gap-1 transition-colors"
              title="恢复 Antigravity 原样、收起桌宠并完全退出软件"
            >
              <Power className="w-3.5 h-3.5" />
              <span>退出并恢复</span>
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
      </main>

      {/* Add Workspace Modal */}
      {addingWs && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setAddingWs(false)}
        >
          <form
            onSubmit={handleCreateWorkspace}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md metro-modal p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-light text-[var(--text-primary)]">绑定项目工作区</h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                输入任意本地项目文件夹路径，即可单独管理该项目下的{' '}
                <code className="font-mono">.agents/</code> 配置。
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  项目根目录路径 *
                </label>
                <input
                  required
                  value={wsPath}
                  onChange={(e) => setWsPath(e.target.value)}
                  placeholder="例如：F:\project\my-app"
                  className="w-full px-3 py-2 text-sm metro-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                  显示别名（可选）
                </label>
                <input
                  value={wsLabel}
                  onChange={(e) => setWsLabel(e.target.value)}
                  placeholder="例如：我的前端项目"
                  className="w-full px-3 py-2 text-sm metro-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddingWs(false)}
                className="px-3.5 py-1.5 text-xs font-medium metro-btn"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={wsBusy}
                className="px-4 py-1.5 text-xs font-medium metro-btn-primary disabled:opacity-50"
              >
                {wsBusy ? '绑定中...' : '确认绑定'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
