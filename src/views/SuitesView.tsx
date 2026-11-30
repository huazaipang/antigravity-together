import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Cpu,
  FolderArchive,
  HelpCircle,
  Info,
  Layers,
  PackagePlus,
  Search,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { SuiteItem, SuiteMemberItem } from '../../shared/types';
import { Drawer } from '../components/Drawer';
import { MetroTile, type TileMotif } from '../components/MetroTile';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { getVividAccent } from '../theme/palettes';

interface SuitesViewProps {
  suites: SuiteItem[];
  hotPlugGuide: { agyAvailable: boolean; agyPath?: string };
  onToggleSuite: (suiteId: string, enabled: boolean) => Promise<void>;
  onConsolidateSuite: (suiteId: string) => Promise<void>;
  onToggleMember: (member: SuiteMemberItem, enabled: boolean) => Promise<void>;
  onJumpToPlugin: (dirName: string) => void;
}

const CATEGORY_MOTIF: Record<SuiteItem['category'], TileMotif> = {
  office: 'grid',
  reverse: 'diagonal',
  automation: 'arc',
  design: 'rings',
  creative3d: 'arc',
  dev: 'grid',
  communication: 'rings',
  other: 'none',
};

const MEMBER_KIND_LABEL: Record<SuiteMemberItem['kind'], string> = {
  plugin: '插件',
  skill: '技能',
  mcp: 'MCP',
  rule: '规则',
};

const MEMBER_KIND_BG: Record<SuiteMemberItem['kind'], string> = {
  plugin: 'var(--vivid-plugins)',
  skill: 'var(--vivid-skills)',
  mcp: 'var(--vivid-mcp)',
  rule: 'var(--vivid-rules)',
};

export function SuitesView({
  suites,
  hotPlugGuide,
  onToggleSuite,
  onConsolidateSuite,
  onToggleMember,
  onJumpToPlugin,
}: SuitesViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive' | 'on-demand' | 'consolidate'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [togglingSuiteId, setTogglingSuiteId] = useState<string | null>(null);
  const [togglingMemberKey, setTogglingMemberKey] = useState<string | null>(null);
  const [confirmConsolidate, setConfirmConsolidate] = useState<SuiteItem | null>(null);
  const [consolidating, setConsolidating] = useState(false);

  const selected = useMemo(
    () => suites.find((s) => s.id === selectedId) || null,
    [suites, selectedId],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return suites.filter((s) => {
      if (filter === 'active' && s.status === 'inactive') return false;
      if (filter === 'inactive' && s.status !== 'inactive') return false;
      if (filter === 'on-demand' && s.recommendation === 'keep-on') return false;
      if (filter === 'consolidate' && !s.canConsolidate) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.tagline.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.members.some(
          (m) =>
            m.id.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            m.friendlyLabel.toLowerCase().includes(q) ||
            m.friendlyDesc.toLowerCase().includes(q),
        )
      );
    });
  }, [suites, query, filter]);

  const handleToggleSuite = async (suite: SuiteItem, next: boolean) => {
    setTogglingSuiteId(suite.id);
    try {
      await onToggleSuite(suite.id, next);
    } finally {
      setTogglingSuiteId(null);
    }
  };

  const handleToggleMember = async (member: SuiteMemberItem, next: boolean) => {
    const key = `${member.kind}:${member.source}:${member.pluginDir || ''}:${member.id}`;
    setTogglingMemberKey(key);
    try {
      await onToggleMember(member, next);
    } finally {
      setTogglingMemberKey(null);
    }
  };

  const activeSuitesCount = suites.filter((s) => s.status !== 'inactive').length;

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Metro Header */}
        <div className="px-8 pt-6 pb-5 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
              能力套件 · 一键热插拔
            </h1>
            <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
              按用途归纳本机全部技能、MCP 与插件包，看懂再拨开关，停用只进保险箱绝不删文件
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="px-3 py-1.5 metro-btn text-xs flex items-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>{showGuide ? '收起说明' : '热插拔说明'}</span>
            </button>
            <div
              className="px-3 py-1.5 border border-[var(--border-subtle)] bg-[var(--panel-elevated)] text-xs flex items-center gap-1.5"
              title={hotPlugGuide.agyPath || '使用本地配置文件原子热同步'}
            >
              <Zap
                className={`w-3.5 h-3.5 ${
                  hotPlugGuide.agyAvailable ? 'text-[var(--accent-ok)]' : 'text-[var(--accent-gold)]'
                }`}
              />
              <span className="text-[var(--text-primary)] font-medium">
                {hotPlugGuide.agyAvailable ? 'agy 热插拔就绪' : '配置文件热同步'}
              </span>
            </div>
          </div>
        </div>

        {/* Collapsible Hot-Plug Guide */}
        {showGuide && (
          <div className="px-8 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--panel-bg)] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="flex items-start gap-2.5 text-[var(--text-secondary)] leading-relaxed">
              <span
                style={{ backgroundColor: 'var(--vivid-skills)' }}
                className="w-2.5 h-2.5 mt-1 shrink-0"
              />
              <span>
                <strong className="text-[var(--text-primary)] font-medium">插件与技能：</strong>
                拨动开关后下一轮对话立即生效，无需重启应用。
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-[var(--text-secondary)] leading-relaxed">
              <span
                style={{ backgroundColor: 'var(--vivid-mcp)' }}
                className="w-2.5 h-2.5 mt-1 shrink-0"
              />
              <span>
                <strong className="text-[var(--text-primary)] font-medium">含 MCP 工具：</strong>
                随时无损移入保险箱，新开一个对话窗口刷新工具清单。
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-[var(--text-secondary)] leading-relaxed">
              <span
                style={{ backgroundColor: 'var(--vivid-backups)' }}
                className="w-2.5 h-2.5 mt-1 shrink-0"
              />
              <span>
                <strong className="text-[var(--text-primary)] font-medium">零风险反悔：</strong>
                每次整组插拔前自动创建 1 份时光机快照，原参数绝不丢失。
              </span>
            </div>
          </div>
        )}

        {/* Metro Pivot Filters + Search */}
        <div className="px-8 py-3 border-b border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-6 flex-wrap">
            {(
              [
                ['all', `全部 (${suites.length})`],
                ['active', `已启用 (${activeSuitesCount})`],
                ['inactive', '已拔出休眠'],
                ['on-demand', '重型按需'],
                ['consolidate', '散装可整理'],
              ] as const
            ).map(([k, label]) => {
              const active = filter === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  style={active ? { borderBottomColor: 'var(--accent-primary)' } : undefined}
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

          <div className="relative min-w-[230px] max-w-sm flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜套件或内部工具，如 officecli / rea / 滴答..."
              className="w-full pl-8 pr-3 py-1.5 text-xs metro-input"
            />
          </div>
        </div>

        {/* Breathable Metro Tile Grid */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-[var(--text-muted)]">
              没有找到符合条件的能力套件，试试清空搜索词或切换筛选标签
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((suite) => {
                const isSelected = selected?.id === suite.id;
                const isInactive = suite.status === 'inactive';
                const vividAccent = getVividAccent(suite.colorToken);

                return (
                  <MetroTile
                    key={suite.id}
                    bg={suite.colorToken}
                    muted={isInactive}
                    accentLeft={isInactive ? 'var(--border-strong)' : vividAccent}
                    selected={isSelected}
                    motif={!isInactive ? CATEGORY_MOTIF[suite.category] : 'none'}
                    onClick={() => setSelectedId(suite.id)}
                    className="min-h-[158px] p-5"
                  >
                    {/* Row 1: Title + Single Tag + Toggle */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="text-[17px] font-semibold tracking-tight leading-snug truncate">
                          {suite.title}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[11px] px-2 py-0.5 font-medium ${
                              isInactive
                                ? 'bg-[var(--panel-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                                : 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                            }`}
                          >
                            {suite.recommendationLabel}
                          </span>
                          {suite.status === 'partial' && (
                            <span
                              style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                              className="text-[11px] px-2 py-0.5 font-medium tabular-nums"
                            >
                              已开 {suite.enabledCount}/{suite.totalCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 pt-0.5">
                        <ToggleSwitch
                          checked={suite.status !== 'inactive'}
                          onColoredTile={!isInactive}
                          disabled={suite.toggleableCount === 0}
                          loading={togglingSuiteId === suite.id}
                          onChange={(next) => void handleToggleSuite(suite, next)}
                          title={
                            suite.status !== 'inactive'
                              ? '一键拔出（安全暂存进保险箱）'
                              : '一键插回启用'
                          }
                        />
                      </div>
                    </div>

                    {/* Row 2: One Clean Plain-Chinese Sentence */}
                    <p
                      className={`mt-3 text-[13.5px] leading-relaxed line-clamp-2 ${
                        isInactive
                          ? 'text-[var(--text-secondary)]'
                          : 'text-[var(--tile-fg-soft)]'
                      }`}
                    >
                      {suite.tagline}
                    </p>

                    {/* Row 3: Minimal Footer */}
                    <div
                      className={`mt-4 pt-2.5 border-t flex items-center justify-between gap-2 text-xs ${
                        isInactive
                          ? 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          : 'border-[var(--tile-divider)] text-[var(--tile-fg-soft)]'
                      }`}
                    >
                      <span className="tabular-nums">
                        {suite.totalCount} 项能力 · {suite.packagingLabel}
                      </span>
                      <span className="font-medium shrink-0">查看明细 &rarr;</span>
                    </div>
                  </MetroTile>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Suite Detail & Member Inspector Flyout */}
      <Drawer
        open={Boolean(selected)}
        title={selected?.title || ''}
        subtitle={selected?.tagline}
        widthClass="w-[500px]"
        accentColor={selected ? getVividAccent(selected.colorToken) : 'var(--accent-primary)'}
        badge={
          selected ? (
            <span
              style={
                selected.status === 'active'
                  ? { backgroundColor: 'var(--accent-ok)', color: '#FFFFFF' }
                  : selected.status === 'partial'
                  ? { backgroundColor: 'var(--accent-warn)', color: '#FFFFFF' }
                  : undefined
              }
              className={`text-[11px] px-2 py-0.5 rounded-none font-medium ${
                selected.status === 'inactive'
                  ? 'bg-[var(--panel-subtle)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
                  : ''
              }`}
            >
              {selected.status === 'active'
                ? `全部启用 (${selected.enabledCount}/${selected.totalCount})`
                : selected.status === 'partial'
                ? `部分启用 (${selected.enabledCount}/${selected.totalCount})`
                : '已拔出休眠'}
            </span>
          ) : null
        }
        onClose={() => setSelectedId(null)}
        footer={
          selected ? (
            <>
              <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-ok)] shrink-0" />
                <span>开关自动备份 · 零文件删除</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-[var(--text-primary)]">
                <span>{selected.status !== 'inactive' ? '整组已插入' : '整组已拔出'}</span>
                <ToggleSwitch
                  checked={selected.status !== 'inactive'}
                  disabled={selected.toggleableCount === 0}
                  loading={togglingSuiteId === selected.id}
                  onChange={(next) => void handleToggleSuite(selected, next)}
                />
              </div>
            </>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-5 text-[13px]">
            {/* Plain-Chinese Explanation */}
            <div
              style={{ borderLeft: `4px solid ${getVividAccent(selected.colorToken)}` }}
              className="p-4 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] space-y-3 leading-relaxed"
            >
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)] mb-1">
                  它是干什么的？
                </div>
                <p className="text-[var(--text-secondary)]">{selected.summary}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)] mb-1">
                  什么时候打开 / 建议怎么用？
                </div>
                <p className="text-[var(--text-secondary)]">{selected.whenToUse}</p>
              </div>
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                <Zap className="w-3.5 h-3.5 text-[var(--accent-gold)] shrink-0 mt-0.5" />
                <span>{selected.hotPlugEffect}</span>
              </div>
            </div>

            {/* CLI / Local Engine Dependencies */}
            {selected.cliDeps.length > 0 && (
              <div className="p-3.5 border border-[var(--border-subtle)] bg-[var(--panel-elevated)] space-y-2">
                <div className="text-xs font-medium text-[var(--text-muted)] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>依赖的本地程序 / 引擎</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.cliDeps.map((dep) => (
                    <span
                      key={dep}
                      className="px-2 py-1 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)]"
                    >
                      {dep}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* One-Click Consolidate Banner */}
            {selected.canConsolidate && selected.consolidateSuggestion && (
              <div
                style={{ borderTop: '3px solid var(--vivid-plugins)' }}
                className="p-4 border border-[var(--border-strong)] bg-[var(--panel-elevated)] space-y-3"
              >
                <div>
                  <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[var(--vivid-plugins)]" />
                    <span>可以把散装项收编成 1 个标准插件包</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    目前里面有 {selected.consolidateSuggestion.skillDirs.length} 个散装技能和{' '}
                    {selected.consolidateSuggestion.mcpNames.length} 个独立 MCP
                    ，可整合成标准插件{' '}
                    <code className="font-mono text-[var(--text-primary)]">
                      {selected.consolidateSuggestion.suggestedDirName}
                    </code>
                    ，方便整包管理。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmConsolidate(selected)}
                  style={{ backgroundColor: 'var(--vivid-plugins)', color: '#FFFFFF' }}
                  className="w-full py-2 px-3 text-xs font-medium hover:brightness-110 flex items-center justify-center gap-1.5 rounded-none"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>一键收编为「{selected.consolidateSuggestion.suggestedDisplayName}」</span>
                </button>
              </div>
            )}

            {/* Shared Multi-Purpose Plugin Notice (only for non-individually-toggleable shared plugins) */}
            {selected.hasSharedPluginMembers && (
              <div
                style={{ borderLeft: '3px solid var(--accent-warn)' }}
                className="p-3.5 border border-[var(--border-subtle)] bg-[var(--panel-elevated)] space-y-2"
              >
                <div className="flex items-start gap-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                  <Info className="w-4 h-4 text-[var(--accent-warn)] shrink-0 mt-0.5" />
                  <span>
                    本套件中有内置共享组件，如需整体管理可查看{' '}
                    <strong className="text-[var(--text-primary)] font-mono">
                      {selected.sharedPluginDirs.join(', ')}
                    </strong>
                    。
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.sharedPluginDirs.map((pdir) => (
                    <button
                      key={pdir}
                      type="button"
                      onClick={() => onJumpToPlugin(pdir)}
                      className="px-2.5 py-1 metro-btn text-xs flex items-center gap-1"
                    >
                      <span>查看 {pdir}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Member List */}
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)] mb-2.5">
                包含的全部零件 ({selected.members.length})
              </div>
              <div className="space-y-2">
                {selected.members.map((m) => {
                  const mKey = `${m.kind}:${m.source}:${m.pluginDir || ''}:${m.id}`;
                  return (
                    <div
                      key={mKey}
                      className="p-3.5 border border-[var(--border-subtle)] bg-[var(--panel-elevated)] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            style={{
                              backgroundColor: MEMBER_KIND_BG[m.kind],
                              color: '#FFFFFF',
                            }}
                            className="text-[10px] px-1.5 py-0.5 font-medium shrink-0"
                          >
                            {MEMBER_KIND_LABEL[m.kind]}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {m.friendlyLabel}
                          </span>
                          {!m.enabled && (
                            <span
                              style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                              className="text-[10px] px-1.5 py-0.5 font-medium inline-flex items-center gap-1"
                            >
                              <FolderArchive className="w-2.5 h-2.5" />
                              保险箱
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                          {m.friendlyDesc}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[11px] text-[var(--text-muted)] font-mono">
                          <span>标识: {m.id}</span>
                          {m.sharedPluginWarning && (
                            <span className="font-sans text-[var(--text-muted)]">
                              · {m.sharedPluginWarning}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 pt-0.5">
                        {m.canToggleIndividually ? (
                          <ToggleSwitch
                            checked={m.enabled}
                            loading={togglingMemberKey === mKey}
                            onChange={(next) => void handleToggleMember(m, next)}
                            title={m.enabled ? '停用并暂存进保险箱' : '从保险箱恢复启用'}
                          />
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">随所属插件</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Consolidate Confirm Modal */}
      {confirmConsolidate && confirmConsolidate.consolidateSuggestion && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmConsolidate(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md metro-modal p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-light text-[var(--text-primary)]">
              确认收编为独立标准插件？
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              即将把 <strong className="text-[var(--text-primary)]">{confirmConsolidate.title}</strong>{' '}
              中的 {confirmConsolidate.consolidateSuggestion.skillDirs.length} 个散装技能和{' '}
              {confirmConsolidate.consolidateSuggestion.mcpNames.length} 个 MCP 服务整理进插件目录{' '}
              <code className="font-mono text-[var(--text-primary)]">
                plugins/{confirmConsolidate.consolidateSuggestion.suggestedDirName}/
              </code>
              。操作前会自动保存时光机快照，之后就能整包一键启停。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmConsolidate(null)}
                className="px-3.5 py-1.5 text-xs metro-btn"
              >
                取消
              </button>
              <button
                type="button"
                disabled={consolidating}
                onClick={async () => {
                  const target = confirmConsolidate;
                  setConsolidating(true);
                  try {
                    await onConsolidateSuite(target.id);
                    setConfirmConsolidate(null);
                  } finally {
                    setConsolidating(false);
                  }
                }}
                className="px-4 py-1.5 text-xs metro-btn-primary font-medium disabled:opacity-50"
              >
                {consolidating ? '整理打包中...' : '确认收编'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
