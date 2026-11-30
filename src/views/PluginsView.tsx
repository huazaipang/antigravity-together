import { useEffect, useMemo, useState } from 'react';
import {
  PackagePlus,
  Search,
  Trash2,
  Sparkles,
  Plug,
  ScrollText,
  Webhook,
  Lock,
} from 'lucide-react';
import type { McpServerItem, PluginItem, RuleItem, SkillItem } from '../../shared/types';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { Drawer } from '../components/Drawer';
import { MetroTile } from '../components/MetroTile';
import { getVividAccent, pickTileTone } from '../theme/palettes';

interface PluginsViewProps {
  plugins: PluginItem[];
  skills: SkillItem[];
  mcps: McpServerItem[];
  rules: RuleItem[];
  selectedKey?: string;
  onClearSelectedKey?: () => void;
  onTogglePlugin: (dirName: string, enabled: boolean) => Promise<void>;
  onDeletePlugin: (dirName: string) => Promise<void>;
  onPackPlugin: (payload: {
    dirName: string;
    displayName?: string;
    description?: string;
    skillDirs: string[];
    mcpNames: string[];
    ruleFiles: string[];
    moveItems: boolean;
  }) => Promise<void>;
}

const PLUGIN_TONES = [
  'var(--tile-plugins)',
  'var(--tile-plugins-2)',
  'var(--tile-plugins-3)',
] as const;

export function PluginsView({
  plugins,
  skills,
  mcps,
  rules,
  selectedKey,
  onClearSelectedKey,
  onTogglePlugin,
  onDeletePlugin,
  onPackPlugin,
}: PluginsViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'enabled' | 'disabled' | 'builtin'>('all');
  const [selectedDir, setSelectedDir] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PluginItem | null>(null);

  const [packOpen, setPackOpen] = useState(false);
  const [packDirName, setPackDirName] = useState('');
  const [packDisplayName, setPackDisplayName] = useState('');
  const [packDesc, setPackDesc] = useState('');
  const [packSkills, setPackSkills] = useState<string[]>([]);
  const [packMcps, setPackMcps] = useState<string[]>([]);
  const [packRules, setPackRules] = useState<string[]>([]);
  const [packMove, setPackMove] = useState(false);
  const [packBusy, setPackBusy] = useState(false);

  useEffect(() => {
    if (selectedKey) {
      setSelectedDir(selectedKey);
      onClearSelectedKey?.();
    }
  }, [selectedKey, onClearSelectedKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plugins.filter((p) => {
      if (filter === 'enabled' && !p.enabled) return false;
      if (filter === 'disabled' && p.enabled) return false;
      if (filter === 'builtin' && !p.isBuiltin) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.displayName || '').toLowerCase().includes(q) ||
        p.dirName.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [plugins, query, filter]);

  const selected = useMemo(
    () => plugins.find((p) => p.dirName === selectedDir) || null,
    [plugins, selectedDir],
  );

  const standaloneSkills = useMemo(
    () => skills.filter((s) => s.source === 'standalone'),
    [skills],
  );
  const globalMcps = useMemo(() => mcps.filter((m) => m.source === 'global'), [mcps]);
  const editableRules = useMemo(() => rules.filter((r) => r.editable), [rules]);

  const handleToggle = async (plugin: PluginItem, next: boolean) => {
    setToggling(plugin.dirName);
    try {
      await onTogglePlugin(plugin.dirName, next);
    } finally {
      setToggling(null);
    }
  };

  const handlePackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packDirName.trim()) return;
    setPackBusy(true);
    try {
      await onPackPlugin({
        dirName: packDirName.trim(),
        displayName: packDisplayName.trim() || undefined,
        description: packDesc.trim() || undefined,
        skillDirs: packSkills,
        mcpNames: packMcps,
        ruleFiles: packRules,
        moveItems: packMove,
      });
      setPackOpen(false);
      setPackDirName('');
      setPackDisplayName('');
      setPackDesc('');
      setPackSkills([]);
      setPackMcps([]);
      setPackRules([]);
      setPackMove(false);
    } finally {
      setPackBusy(false);
    }
  };

  const toggleArr = (arr: string[], val: string, setFn: (next: string[]) => void) => {
    setFn(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Metro Header */}
        <div className="px-8 pt-6 pb-5 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
              插件包管理
            </h1>
            <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
              一个插件包可将相关技能、MCP 服务、规则与钩子整合为单一可开关单元
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPackOpen(true)}
            style={{ backgroundColor: 'var(--vivid-plugins)', color: '#FFFFFF' }}
            className="px-4 py-2 text-xs font-medium hover:brightness-110 transition-all flex items-center gap-1.5 shrink-0 rounded-none"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            <span>散装打包成插件</span>
          </button>
        </div>

        {/* Metro Pivot Filters + Search */}
        <div className="px-8 py-3 border-b border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-6">
            {(
              [
                ['all', `全部 (${plugins.length})`],
                ['enabled', '已启用'],
                ['disabled', '已停用'],
                ['builtin', '系统内置'],
              ] as const
            ).map(([k, label]) => {
              const active = filter === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  style={active ? { borderBottomColor: 'var(--vivid-plugins)' } : undefined}
                  className={`py-1.5 text-[14px] border-b-2 transition-colors rounded-none ${
                    active
                      ? 'font-medium text-[var(--text-primary)]'
                      : 'border-b-transparent font-light text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[220px] max-w-sm flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索插件名称或描述..."
              className="w-full pl-8 pr-3 py-1.5 text-xs metro-input"
            />
          </div>
        </div>

        {/* Wide Metro Tile Grid */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-[var(--text-muted)]">
              没有符合条件的插件包
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filtered.map((p) => {
                const isSelected = selected?.dirName === p.dirName;
                const bg = p.isBuiltin
                  ? 'var(--tile-builtin)'
                  : pickTileTone(p.dirName, PLUGIN_TONES);
                const vividAccent = getVividAccent(bg);

                return (
                  <MetroTile
                    key={p.dirName}
                    bg={bg}
                    muted={!p.enabled}
                    accentLeft={!p.enabled ? 'var(--accent-warn)' : vividAccent}
                    selected={isSelected}
                    motif={p.enabled ? (p.isBuiltin ? 'rings' : 'grid') : 'none'}
                    onClick={() => setSelectedDir(p.dirName)}
                    className="min-h-[156px] p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[16px] font-semibold leading-snug truncate">
                            {p.displayName || p.name}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                          {p.version && (
                            <span
                              className={`text-[11px] px-1.5 py-0.5 font-mono ${
                                p.enabled
                                  ? 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                                  : 'bg-[var(--panel-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                              }`}
                            >
                              v{p.version}
                            </span>
                          )}
                          {p.isBuiltin && (
                            <span
                              className={`text-[11px] px-1.5 py-0.5 flex items-center gap-1 ${
                                p.enabled
                                  ? 'bg-[var(--tile-chip-alt-bg)] text-[var(--tile-fg)]'
                                  : 'bg-[var(--panel-bg)] text-[var(--text-secondary)]'
                              }`}
                            >
                              <Lock className="w-2.5 h-2.5" />
                              系统内置
                            </span>
                          )}
                          {!p.enabled && (
                            <span
                              style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                              className="text-[11px] px-1.5 py-0.5 font-medium"
                            >
                              已停用
                            </span>
                          )}
                        </div>
                      </div>

                      <ToggleSwitch
                        checked={p.enabled}
                        onColoredTile={p.enabled}
                        loading={toggling === p.dirName}
                        onChange={(next) => void handleToggle(p, next)}
                        title={p.enabled ? '点击停用插件' : '点击启用插件'}
                      />
                    </div>

                    <p
                      className={`mt-3 text-[13px] line-clamp-2 leading-relaxed ${
                        p.enabled ? 'text-[var(--tile-fg-soft)]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {p.description || p.dirName}
                    </p>

                    <div
                      className={`mt-3.5 pt-2.5 border-t flex items-center gap-3 text-xs tabular-nums ${
                        p.enabled
                          ? 'border-[var(--tile-divider)] text-[var(--tile-fg-soft)]'
                          : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        {p.skills.length} 技能
                      </span>
                      <span className="flex items-center gap-1">
                        <Plug className="w-3.5 h-3.5" />
                        {p.mcpServers.length} MCP
                      </span>
                      <span className="flex items-center gap-1">
                        <ScrollText className="w-3.5 h-3.5" />
                        {p.rules.length} 规则
                      </span>
                      {p.hasHooks && (
                        <span className="flex items-center gap-1 ml-auto">
                          <Webhook className="w-3.5 h-3.5" />
                          Hooks
                        </span>
                      )}
                    </div>
                  </MetroTile>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Inspector Flyout */}
      <Drawer
        open={Boolean(selected)}
        title={selected?.displayName || selected?.name || ''}
        subtitle={selected?.path}
        accentColor="var(--vivid-plugins)"
        badge={
          selected ? (
            <span
              style={{
                backgroundColor: selected.enabled ? 'var(--accent-ok)' : 'var(--accent-warn)',
                color: '#FFFFFF',
              }}
              className="text-[11px] px-2 py-0.5 rounded-none font-medium"
            >
              {selected.enabled ? '已启用' : '已停用'}
            </span>
          ) : null
        }
        onClose={() => setSelectedDir(null)}
        footer={
          selected ? (
            <>
              <div className="flex items-center gap-2">
                {!selected.isBuiltin ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(selected)}
                    className="px-3 py-1.5 text-xs font-medium border border-[var(--accent-danger)] text-[var(--accent-danger)] hover:bg-[var(--accent-danger)] hover:text-white transition-colors flex items-center gap-1.5 rounded-none"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>卸载插件</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)]">内置插件不可卸载</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>{selected.enabled ? '启用中' : '已停用'}</span>
                <ToggleSwitch
                  checked={selected.enabled}
                  loading={toggling === selected.dirName}
                  onChange={(next) => void handleToggle(selected, next)}
                />
              </div>
            </>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-5 text-[13px]">
            {selected.description && (
              <div className="p-3.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] leading-relaxed">
                {selected.description}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[var(--text-muted)]">目录标识</div>
              <code className="block font-mono text-xs px-2.5 py-2 bg-[var(--input-bg)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                {selected.dirName}
              </code>
            </div>

            <div>
              <div className="text-xs font-medium text-[var(--text-muted)] mb-2">
                包含技能 ({selected.skills.length})
              </div>
              {selected.skills.length === 0 ? (
                <div className="text-[var(--text-muted)]">无技能</div>
              ) : (
                <div className="space-y-2">
                  {selected.skills.map((s) => (
                    <div
                      key={`${s.dirName}-${s.name}`}
                      className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-elevated)]"
                    >
                      <div className="font-medium text-[var(--text-primary)]">{s.name}</div>
                      {s.description && (
                        <div className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                          {s.description}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-medium text-[var(--text-muted)] mb-2">
                包含 MCP 服务 ({selected.mcpServers.length})
              </div>
              {selected.mcpServers.length === 0 ? (
                <div className="text-[var(--text-muted)]">无 MCP 服务</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selected.mcpServers.map((m) => (
                    <span
                      key={m}
                      className="px-2.5 py-1 border border-[var(--border-subtle)] bg-[var(--panel-elevated)] font-mono text-xs text-[var(--text-primary)]"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-medium text-[var(--text-muted)] mb-2">
                包含规则 ({selected.rules.length})
              </div>
              {selected.rules.length === 0 ? (
                <div className="text-[var(--text-muted)]">无规则文件</div>
              ) : (
                <div className="space-y-1.5">
                  {selected.rules.map((r) => (
                    <div
                      key={r.relativePath}
                      className="px-3 py-2 border border-[var(--border-subtle)] bg-[var(--panel-elevated)] flex items-center justify-between"
                    >
                      <span className="font-mono text-xs text-[var(--text-primary)]">
                        {r.relativePath}
                      </span>
                      <span className="text-xs text-[var(--text-muted)] tabular-nums">
                        {(r.sizeBytes / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Pack Plugin Modal */}
      {packOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setPackOpen(false)}
        >
          <form
            onSubmit={handlePackSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[85vh] flex flex-col metro-modal shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
              <h3 className="text-lg font-light text-[var(--text-primary)]">
                散装能力打包成标准插件
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                把散落的技能、MCP 与规则组合到一个插件目录，方便整组开关与分享。
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[var(--text-primary)] mb-1">
                    插件目录名 (英文短横线) *
                  </label>
                  <input
                    required
                    value={packDirName}
                    onChange={(e) => setPackDirName(e.target.value)}
                    placeholder="例如：my-design-kit"
                    className="w-full px-3 py-1.5 metro-input"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-primary)] mb-1">
                    展示名称
                  </label>
                  <input
                    value={packDisplayName}
                    onChange={(e) => setPackDisplayName(e.target.value)}
                    placeholder="例如：我的设计工作流套件"
                    className="w-full px-3 py-1.5 metro-input"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[var(--text-primary)] mb-1">
                  插件说明
                </label>
                <input
                  value={packDesc}
                  onChange={(e) => setPackDesc(e.target.value)}
                  placeholder="简要说明这套插件包解决什么问题"
                  className="w-full px-3 py-1.5 metro-input"
                />
              </div>

              <div>
                <div className="font-medium text-[var(--text-primary)] mb-1.5">
                  选择散装技能（已选 {packSkills.length}）
                </div>
                <div className="max-h-36 overflow-y-auto border border-[var(--border-subtle)] bg-[var(--input-bg)] divide-y divide-[var(--border-subtle)]">
                  {standaloneSkills.length === 0 ? (
                    <div className="p-3 text-[var(--text-muted)]">当前没有散装技能</div>
                  ) : (
                    standaloneSkills.map((s) => (
                      <label
                        key={s.dirName}
                        className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-[var(--panel-subtle)] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={packSkills.includes(s.dirName)}
                          onChange={() => toggleArr(packSkills, s.dirName, setPackSkills)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {s.name}
                        </span>
                        {!s.enabled && (
                          <span className="text-[10px] text-[var(--accent-warn)]">(保险箱)</span>
                        )}
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="font-medium text-[var(--text-primary)] mb-1.5">
                  选择全局 MCP（已选 {packMcps.length}）
                </div>
                <div className="max-h-28 overflow-y-auto border border-[var(--border-subtle)] bg-[var(--input-bg)] divide-y divide-[var(--border-subtle)]">
                  {globalMcps.length === 0 ? (
                    <div className="p-3 text-[var(--text-muted)]">当前没有全局 MCP</div>
                  ) : (
                    globalMcps.map((m) => (
                      <label
                        key={m.name}
                        className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-[var(--panel-subtle)] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={packMcps.includes(m.name)}
                          onChange={() => toggleArr(packMcps, m.name, setPackMcps)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span className="font-mono text-[var(--text-primary)]">{m.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="font-medium text-[var(--text-primary)] mb-1.5">
                  选择规则文件（已选 {packRules.length}）
                </div>
                <div className="max-h-28 overflow-y-auto border border-[var(--border-subtle)] bg-[var(--input-bg)] divide-y divide-[var(--border-subtle)]">
                  {editableRules.length === 0 ? (
                    <div className="p-3 text-[var(--text-muted)]">当前没有可打包的规则文件</div>
                  ) : (
                    editableRules.map((r) => (
                      <label
                        key={r.relativePath}
                        className="flex items-center gap-2.5 px-3 py-1.5 hover:bg-[var(--panel-subtle)] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={packRules.includes(r.relativePath)}
                          onChange={() => toggleArr(packRules, r.relativePath, setPackRules)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span className="font-mono text-[var(--text-primary)]">
                          {r.relativePath}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={packMove}
                  onChange={(e) => setPackMove(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  <strong className="text-[var(--text-primary)]">
                    打包后移出原散装位置（推荐去重）
                  </strong>
                  <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
                    勾选后将把原散装项迁移进插件包内；不勾选则保留副本（默认保留原文件更稳妥）。
                  </span>
                </span>
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPackOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium metro-btn"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={packBusy}
                className="px-4 py-1.5 text-xs font-medium metro-btn-primary disabled:opacity-50"
              >
                {packBusy ? '打包生成中...' : '生成插件包'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Plugin Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm metro-modal p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-light text-[var(--text-primary)]">确认卸载插件？</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              即将卸载插件{' '}
              <strong className="text-[var(--text-primary)]">{confirmDelete.name}</strong>{' '}
              并清理其目录。操作前会自动备份快照；如果只是想暂时不用，建议直接关闭开关即可。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3 py-1.5 text-xs metro-btn"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  setSelectedDir(null);
                  void onDeletePlugin(target.dirName);
                }}
                className="px-3 py-1.5 text-xs metro-btn-danger"
              >
                确认卸载
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
