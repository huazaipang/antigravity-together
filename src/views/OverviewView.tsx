/**
 * @module src/views/OverviewView
 * Unified Win10 Start Screen Live Tile Mosaic combining all three pillars:
 * Top Dual Flagship Hero Row (Star Companion + Metro Theme Studio), followed by
 * Hub Capability Tiles (Suites, Plugins, Skills, MCP, Rules & Hooks, Import, Backups)
 * and Recent Backups + Safety Guide.
 */

import {
  Blocks,
  Cat,
  Download,
  FolderOpen,
  History,
  Layers,
  Palette,
  Plug,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  McpServerItem,
  OverviewData,
  PetState,
  PluginItem,
  SkillItem,
  SuiteItem,
  ThemeState,
} from '../../shared/types';
import type { NavTab } from '../components/CommandPalette';
import { MetroTile } from '../components/MetroTile';

interface OverviewViewProps {
  overview: OverviewData | null;
  suites: SuiteItem[];
  plugins: PluginItem[];
  skills: SkillItem[];
  mcps: McpServerItem[];
  themeState: ThemeState | null;
  petState: PetState | null;
  loading: boolean;
  onNavigate: (tab: NavTab) => void;
  onQuickBackup: () => Promise<void>;
  onRefresh: () => void;
  onToggleTheme: (enabled: boolean) => void;
  onSelectThemePalette: (paletteId: string) => void;
  onTogglePetOverlay: (running: boolean) => void;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const PET_STATE_LABELS: Record<string, string> = {
  idle: '待命陪伴中',
  thinking: '模型思考中',
  warning: '额度低预警',
  error: '步骤报错',
  offline: '等待日志',
  pressed: '交互中',
  dragged: '移动中',
  release: '回弹',
  petting: '摸头互动',
  success: '步骤完成',
};

export function OverviewView({
  overview,
  suites,
  plugins,
  skills,
  mcps,
  themeState,
  petState,
  loading,
  onNavigate,
  onQuickBackup,
  onRefresh,
  onToggleTheme,
  onSelectThemePalette,
  onTogglePetOverlay,
}: OverviewViewProps) {
  if (loading && !overview) {
    return (
      <div className="p-8 text-sm text-[var(--text-muted)]">
        正在读取本地 Antigravity 配置与中枢状态...
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="p-8 text-sm text-[var(--text-secondary)]">
        无法加载总览数据，请确认本地后端已启动。
      </div>
    );
  }

  const { counts, rulesBudget, scope, recentBackups } = overview;

  const activeSkillsSpotlight = skills.filter((s) => s.enabled).slice(0, 3);
  const activeMcpsSpotlight = mcps.filter((m) => m.enabled).slice(0, 4);
  const activePluginsSpotlight = plugins.filter((p) => p.enabled).slice(0, 3);

  // Star Companion live hero metrics
  const petRunning = Boolean(petState?.overlay.running);
  const petSettings = petState?.settings;
  const fiveHour = petSettings?.manualQuota
    ? petSettings.manualPercent
    : petState?.quotaWindows.fiveHour ?? null;
  const weekly = petSettings?.manualQuota
    ? petSettings.manualWeeklyPercent
    : petState?.quotaWindows.weekly ?? null;
  const todayTokens = petState?.ledger.todayTokens.total;

  // Metro Theme Studio live hero metrics
  const themeEnabled = Boolean(themeState?.settings.enabled);
  const themeApplied = Boolean(themeState?.status.applied);
  const activePalette = themeState?.assembled.palette;
  const quickPalettes = (themeState?.palettes || []).slice(0, 4);

  const pluginsFaces = [
    <div key="p-stat" className="h-full flex flex-col justify-between">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[48px] font-light leading-none tabular-nums">
            {counts.pluginsEnabled}
          </div>
          <div className="mt-2.5 text-xs text-[var(--tile-fg-soft)] tabular-nums">
            / {counts.pluginsTotal} 已启用 · 含 {counts.pluginsBuiltin} 内置
          </div>
        </div>
        <Blocks className="w-6 h-6 text-[var(--tile-fg-soft)]" />
      </div>
      <div className="text-[14px] font-medium tracking-wide">插件包管理</div>
    </div>,
    ...(activePluginsSpotlight.length > 0
      ? [
          <div key="p-list" className="h-full flex flex-col justify-between">
            <div className="space-y-2 pr-2">
              {activePluginsSpotlight.map((p) => (
                <div key={p.dirName} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium">{p.displayName || p.name}</span>
                  <span className="text-[11px] text-[var(--tile-fg-soft)] shrink-0 tabular-nums">
                    {p.skills.length} 技能 · {p.mcpServers.length} MCP
                  </span>
                </div>
              ))}
            </div>
            <div className="text-[14px] font-medium tracking-wide">插件包 · 运行中</div>
          </div>,
        ]
      : []),
  ];

  const skillsFaces = [
    <div key="s-stat" className="h-full flex flex-col justify-between">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[48px] font-light leading-none tabular-nums">
            {counts.skillsTotal}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--tile-fg-soft)] tabular-nums">
            <span>{counts.skillsActive} 散装启用</span>
            <span>{counts.skillsPlugin} 来自插件</span>
            <span>{counts.skillsVaulted} 保险箱暂存</span>
          </div>
        </div>
        <Sparkles className="w-6 h-6 text-[var(--tile-fg-soft)] shrink-0" />
      </div>
      <div className="text-[14px] font-medium tracking-wide">技能库 (Skills)</div>
    </div>,
    ...(activeSkillsSpotlight.length > 0
      ? [
          <div key="s-live" className="h-full flex flex-col justify-between">
            <div className="space-y-2 pr-4">
              {activeSkillsSpotlight.map((s) => (
                <div key={`${s.source}:${s.pluginDir || ''}:${s.dirName}`} className="text-xs">
                  <div className="font-medium truncate">{s.name}</div>
                  <div className="text-[11px] text-[var(--tile-fg-soft)] truncate">
                    {s.description || s.dirName}
                  </div>
                </div>
              ))}
            </div>
            <div className="text-[14px] font-medium tracking-wide">技能库 · 实时激活清单</div>
          </div>,
        ]
      : []),
  ];

  const mcpFaces = [
    <div key="m-stat" className="h-full flex flex-col justify-between">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[48px] font-light leading-none tabular-nums">
            {counts.mcpTotal}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--tile-fg-soft)] tabular-nums">
            <span>{counts.mcpActive} 全局运行中</span>
            <span>{counts.mcpPlugin} 来自插件</span>
            <span>{counts.mcpVaulted} 暂存保险箱</span>
          </div>
        </div>
        <Plug className="w-6 h-6 text-[var(--tile-fg-soft)] shrink-0" />
      </div>
      <div className="text-[14px] font-medium tracking-wide">MCP 服务与一键探活</div>
    </div>,
    ...(activeMcpsSpotlight.length > 0
      ? [
          <div key="m-live" className="h-full flex flex-col justify-between">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pr-4">
              {activeMcpsSpotlight.map((m) => (
                <div
                  key={`${m.source}:${m.pluginDir || ''}:${m.name}`}
                  className="flex items-center justify-between gap-2 text-xs border-b border-[var(--tile-divider)] pb-1"
                >
                  <span className="truncate font-medium">{m.name}</span>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 bg-[var(--tile-chip-bg)] shrink-0">
                    {m.transport}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-[14px] font-medium tracking-wide">MCP 服务 · 在线节点</div>
          </div>,
        ]
      : []),
  ];

  return (
    <div className="flex-1 overflow-y-auto px-8 py-7">
      <div className="max-w-6xl mx-auto space-y-7">
        {/* Metro Header */}
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[32px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
              开始 · Antigravity Together 总览
            </h1>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)] flex items-center gap-2 flex-wrap">
              <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0" />
              <span>当前作用域目录</span>
              <code className="font-mono text-[11px] px-2 py-0.5 bg-[var(--panel-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-none">
                {scope.configDir}
              </code>
            </p>
          </div>
        </div>

        {/* Group 1: Dual Companion & Theme Hero Tiles */}
        <section className="space-y-3">
          <div className="text-xs font-medium tracking-wider text-[var(--text-secondary)]">
            桌面体验双核 · 桌宠与磁贴皮肤
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-6 gap-3">
            {/* Star Companion Live Tile (3 cols) */}
            <MetroTile
              bg="var(--tile-pet)"
              accentLeft="var(--vivid-pet)"
              motif="arc"
              onClick={() => onNavigate('pet')}
              ariaLabel="进入星语桌宠挂件控制台"
              className="lg:col-span-3 p-5 min-h-[208px]"
            >
              <div className="flex items-stretch gap-4 h-full">
                <div className="w-28 shrink-0 flex flex-col items-center justify-between bg-[var(--tile-chip-alt-bg)] border border-[var(--tile-divider)] p-2">
                  <img
                    src="/pet-assets/character-packs/gemini-star-v1/frames/idle.png"
                    alt="星语桌宠"
                    className="w-24 h-24 object-contain together-pet-breath select-none"
                    draggable={false}
                  />
                  <span className="text-[10px] px-1.5 py-0.5 bg-[var(--tile-chip-bg)] font-medium truncate max-w-full">
                    {PET_STATE_LABELS[petState?.state || 'offline'] || petState?.state}
                  </span>
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[15px] font-semibold truncate">
                        <Cat className="w-4 h-4 shrink-0" />
                        <span>星语桌宠挂件</span>
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 font-medium shrink-0 ${
                          petRunning
                            ? 'bg-[var(--vivid-pet)] text-white'
                            : 'bg-[var(--tile-chip-bg)]'
                        }`}
                      >
                        {petRunning ? '桌面悬浮中' : '挂件未启动'}
                      </span>
                    </div>

                    <div className="mt-3 space-y-2 text-xs">
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[var(--tile-fg-soft)]">Gemini 5h 额度</span>
                          <span className="font-mono font-semibold">
                            {typeof fiveHour === 'number' ? `${Math.round(fiveHour)}%` : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[var(--tile-bar-track)] overflow-hidden">
                          <div
                            className="h-full transition-all"
                            style={{
                              width: `${typeof fiveHour === 'number' ? fiveHour : 0}%`,
                              backgroundColor: 'var(--vivid-pet)',
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[var(--tile-fg-soft)] pt-0.5">
                        <span>
                          周额度：
                          <strong className="font-mono text-[var(--tile-fg)] ml-1">
                            {typeof weekly === 'number' ? `${Math.round(weekly)}%` : '—'}
                          </strong>
                        </span>
                        <span className="tabular-nums">
                          今日用量：
                          <strong className="font-mono text-[var(--tile-fg)] ml-1">
                            {typeof todayTokens === 'number'
                              ? todayTokens.toLocaleString()
                              : '—'}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePetOverlay(!petRunning);
                      }}
                      className="px-3 py-1.5 text-xs font-medium border border-[var(--tile-btn-border)] bg-[var(--tile-btn-bg)] hover:bg-[var(--tile-btn-hover)] transition-colors"
                    >
                      {petRunning ? '收起桌面挂件' : '唤出桌面挂件'}
                    </button>
                    <span className="text-[11px] text-[var(--tile-fg-soft)]">
                      点击进入桌宠台 →
                    </span>
                  </div>
                </div>
              </div>
            </MetroTile>

            {/* Metro Theme Studio Live Tile (3 cols) */}
            <MetroTile
              bg="var(--tile-theme)"
              accentLeft="var(--vivid-theme)"
              motif="grid"
              onClick={() => onNavigate('theme')}
              ariaLabel="进入磁贴皮肤工坊"
              className="lg:col-span-3 p-5 min-h-[208px]"
            >
              <div className="h-full flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[15px] font-semibold truncate">
                      <Palette className="w-4 h-4 shrink-0" />
                      <span>Antigravity 磁贴皮肤工坊</span>
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 font-medium shrink-0 ${
                        themeApplied
                          ? 'bg-[var(--accent-ok)] text-white'
                          : themeEnabled
                            ? 'bg-[var(--vivid-theme)] text-white'
                            : 'bg-[var(--tile-chip-bg)]'
                      }`}
                    >
                      {themeApplied ? '已热注入宿主' : themeEnabled ? '等待宿主' : '原生未换肤'}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {activePalette ? activePalette.name : 'Win10 未来暗黑'}
                      </div>
                      <div className="text-[11px] text-[var(--tile-fg-soft)] truncate mt-0.5">
                        {themeState?.status.message || '准备连接本机 Antigravity CDP 端口'}
                      </div>
                    </div>
                    {activePalette && (
                      <div className="flex gap-1 shrink-0 p-1 bg-[var(--tile-chip-alt-bg)] border border-[var(--tile-divider)]">
                        {['tile1', 'tile2', 'tile3', 'tile4', 'tile5'].map((k) => (
                          <span
                            key={k}
                            className="w-3.5 h-5 block"
                            style={{ backgroundColor: activePalette.colors[k] }}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quick palette selector row */}
                  {quickPalettes.length > 0 && (
                    <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                      {quickPalettes.map((pal) => {
                        const isCur = pal.id === themeState?.settings.paletteId;
                        return (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectThemePalette(pal.id);
                            }}
                            className={`px-2 py-1 text-[11px] border flex items-center gap-1.5 transition-colors ${
                              isCur
                                ? 'border-[var(--tile-fg)] bg-[var(--tile-chip-alt-bg)] font-semibold'
                                : 'border-[var(--tile-divider)] bg-[var(--tile-chip-bg)] hover:bg-[var(--tile-btn-hover)]'
                            }`}
                          >
                            <span
                              className="w-2 h-2 inline-block"
                              style={{ backgroundColor: pal.colors.tile1 }}
                            />
                            <span className="truncate max-w-[92px]">{pal.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTheme(!themeEnabled);
                    }}
                    className="px-3 py-1.5 text-xs font-medium border border-[var(--tile-btn-border)] bg-[var(--tile-btn-bg)] hover:bg-[var(--tile-btn-hover)] transition-colors"
                  >
                    {themeEnabled ? '一键恢复原样' : '一键开启皮肤'}
                  </button>
                  <span className="text-[11px] text-[var(--tile-fg-soft)]">
                    点击打开皮肤工坊 →
                  </span>
                </div>
              </div>
            </MetroTile>
          </div>
        </section>

        {/* Group 2: Start Screen Hub Capability Mosaic */}
        <section className="space-y-3">
          <div className="text-xs font-medium tracking-wider text-[var(--text-secondary)]">
            核心能力磁贴
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 auto-rows-[110px] gap-3">
            {/* Featured Capability Suites Hot-Plug Tile: 6x1 */}
            <MetroTile
              bg="var(--tile-plugins-3)"
              accentLeft="var(--vivid-plugins)"
              motif="grid"
              onClick={() => onNavigate('suites')}
              ariaLabel="进入能力套件与热插拔"
              className="col-span-2 sm:col-span-4 lg:col-span-6 row-span-1 p-5"
            >
              <div className="flex items-center justify-between gap-4 h-full">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Layers className="w-6 h-6 text-[var(--vivid-plugins)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[16px] font-semibold truncate">
                      能力套件馆 · 一键热插拔（{suites.filter((s) => s.status !== 'inactive').length} /{' '}
                      {suites.length} 套已开启）
                    </div>
                    <div className="text-[13px] text-[var(--tile-fg-soft)] truncate mt-1">
                      用大白话归纳 Office/PPT、REA 逆向、UI 审美、桌面操控等关联能力，看懂再开关
                    </div>
                  </div>
                </div>
                <div className="hidden lg:flex items-center gap-2 shrink-0 text-xs">
                  {suites.slice(0, 3).map((s) => (
                    <span
                      key={s.id}
                      className="px-2.5 py-1 bg-[var(--tile-chip-bg)] truncate max-w-[140px]"
                    >
                      {s.title}
                    </span>
                  ))}
                </div>
              </div>
            </MetroTile>

            {/* Plugins: 2x2 */}
            <MetroTile
              bg="var(--tile-plugins)"
              accentLeft="var(--vivid-plugins)"
              motif="grid"
              liveFaces={pluginsFaces}
              onClick={() => onNavigate('plugins')}
              ariaLabel="进入插件包管理"
              className="col-span-2 row-span-2 p-5"
            />

            {/* Skills: 4x2 Live Tile */}
            <MetroTile
              bg="var(--tile-skills)"
              accentLeft="var(--vivid-skills)"
              motif="arc"
              liveFaces={skillsFaces}
              onClick={() => onNavigate('skills')}
              ariaLabel="进入技能库"
              className="col-span-2 sm:col-span-4 lg:col-span-4 row-span-2 p-5"
            />

            {/* MCP: 4x2 Live Tile */}
            <MetroTile
              bg="var(--tile-mcp)"
              accentLeft="var(--vivid-mcp)"
              motif="diagonal"
              liveFaces={mcpFaces}
              onClick={() => onNavigate('mcp')}
              ariaLabel="进入 MCP 服务管理"
              className="col-span-2 sm:col-span-4 lg:col-span-4 row-span-2 p-5"
            />

            {/* Rules & Hooks: 2x2 */}
            <MetroTile
              bg="var(--tile-rules)"
              accentLeft="var(--vivid-rules)"
              motif="rings"
              onClick={() => onNavigate('rules')}
              ariaLabel="进入规则与钩子"
              className="col-span-2 row-span-2 p-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[44px] font-light leading-none tabular-nums">
                    {rulesBudget.budgetPercent}%
                  </div>
                  <div className="mt-2.5 text-xs text-[var(--tile-fg-soft)] tabular-nums">
                    ~{rulesBudget.totalEstimatedTokens.toLocaleString()} / 20,000 tokens
                  </div>
                </div>
                <ScrollText className="w-6 h-6 text-[var(--tile-fg-soft)]" />
              </div>

              <div className="space-y-2.5">
                <div
                  style={{ backgroundColor: 'var(--tile-bar-track)' }}
                  className="h-1.5 w-full rounded-none overflow-hidden"
                >
                  <div
                    className="h-full rounded-none"
                    style={{
                      width: `${Math.min(100, rulesBudget.budgetPercent)}%`,
                      backgroundColor:
                        rulesBudget.budgetPercent >= 85
                          ? 'var(--accent-warn)'
                          : 'var(--tile-bar-fill)',
                    }}
                  />
                </div>
                <div className="text-[14px] font-medium tracking-wide">
                  规则与钩子 ({counts.rulesCount} 规则 · {counts.hooksCount} 钩子)
                </div>
              </div>
            </MetroTile>

            {/* Import Center: 2x1 Wide Tile */}
            <MetroTile
              bg="var(--tile-import)"
              accentLeft="var(--vivid-import)"
              onClick={() => onNavigate('import')}
              ariaLabel="进入导入中心"
              className="col-span-2 row-span-1 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--tile-fg-soft)] truncate">
                  Claude · Codex · Cursor · GitHub
                </span>
                <Download className="w-4 h-4 text-[var(--tile-fg-soft)] shrink-0" />
              </div>
              <div className="text-[14px] font-medium tracking-wide">导入中心</div>
            </MetroTile>

            {/* Backups: 2x1 Wide Tile */}
            <MetroTile
              bg="var(--tile-backups)"
              accentLeft="var(--vivid-backups)"
              onClick={() => onNavigate('backups')}
              ariaLabel="进入时光机备份"
              className="col-span-2 row-span-1 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl font-light leading-none tabular-nums">
                  {counts.backupsCount}
                </span>
                <History className="w-4 h-4 text-[var(--tile-fg-soft)] shrink-0" />
              </div>
              <div className="flex items-center justify-between gap-2 text-[14px] font-medium tracking-wide">
                <span>时光机备份</span>
                {recentBackups[0] && (
                  <span className="text-[11px] font-normal text-[var(--tile-fg-soft)] tabular-nums">
                    {formatTime(recentBackups[0].createdAt)}
                  </span>
                )}
              </div>
            </MetroTile>

            {/* Instant Snapshot: 1x1 Square Action Tile */}
            <MetroTile
              bg="var(--tile-wine)"
              accentLeft="var(--vivid-wine)"
              onClick={() => void onQuickBackup()}
              ariaLabel="立即创建快照"
              className="col-span-1 row-span-1 p-3.5"
            >
              <div className="flex justify-center pt-2">
                <ShieldCheck className="w-6 h-6 text-[var(--vivid-wine)]" />
              </div>
              <div className="text-xs font-medium leading-tight">立即快照</div>
            </MetroTile>

            {/* Refresh Scan: 1x1 Muted Square Action Tile */}
            <MetroTile
              muted
              onClick={onRefresh}
              ariaLabel="刷新扫描"
              className="col-span-1 row-span-1 p-3.5"
            >
              <div className="flex justify-center pt-2">
                <RefreshCw className="w-5 h-5 opacity-80" />
              </div>
              <div className="text-xs font-medium leading-tight">刷新扫描</div>
            </MetroTile>
          </div>
        </section>

        {/* Group 3: Recent Backups + Safety Guide */}
        <section className="space-y-3">
          <div className="text-xs font-medium tracking-wider text-[var(--text-secondary)]">
            最近动态与安全守则
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <div
              style={{ borderTop: '3px solid var(--vivid-backups)' }}
              className="lg:col-span-3 metro-panel p-5"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <History className="w-4 h-4 text-[var(--vivid-backups)]" />
                  <span>最近时光机备份</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('backups')}
                  className="text-xs text-[var(--vivid-backups)] hover:underline"
                >
                  查看全部
                </button>
              </div>

              {recentBackups.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                  还没有备份记录。你进行的每次修改都会自动先创建一份快照。
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {recentBackups.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {b.reason}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                          {formatTime(b.createdAt)} · 包含 {b.files.length} 项配置
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('backups')}
                        className="text-xs px-3 py-1.5 metro-btn shrink-0"
                      >
                        去恢复
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{ borderTop: '3px solid var(--vivid-skills)' }}
              className="lg:col-span-2 metro-panel p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">防踩坑运行守则</h3>
              <ul className="space-y-3 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span
                    style={{ backgroundColor: 'var(--vivid-theme)' }}
                    className="w-2 h-2 mt-2 shrink-0"
                  />
                  <span>
                    <strong className="text-[var(--text-primary)] font-medium">换肤零磁盘侵入：</strong>
                    磁贴皮肤通过本机 CDP 注入可逆样式层，绝不修改 Antigravity 安装目录或{' '}
                    <code className="font-mono text-xs">app.asar</code>，关闭即恢复原样。
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span
                    style={{ backgroundColor: 'var(--vivid-skills)' }}
                    className="w-2 h-2 mt-2 shrink-0"
                  />
                  <span>
                    <strong className="text-[var(--text-primary)] font-medium">开关即暂存：</strong>
                    关闭某个散装技能或 MCP 时，配置不会被删除，而是安全移入{' '}
                    <code className="font-mono text-xs">.plugin-manager/</code> 保险箱。
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span
                    style={{ backgroundColor: 'var(--vivid-pet)' }}
                    className="w-2 h-2 mt-2 shrink-0"
                  />
                  <span>
                    <strong className="text-[var(--text-primary)] font-medium">桌宠只读安全：</strong>
                    星语桌宠仅读取本地只读日志与宿主公开额度模型字段，不传输任何对话内容或凭据。
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
