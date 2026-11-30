import { useEffect, useMemo, useState } from 'react';
import {
  FileCode2,
  FolderArchive,
  LayoutGrid,
  List,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SkillDetail, SkillItem } from '../../shared/types';
import { api } from '../api/client';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { Drawer } from '../components/Drawer';
import { MetroTile } from '../components/MetroTile';
import { getVividAccent, pickTileTone } from '../theme/palettes';

interface SkillsViewProps {
  scopeId: string;
  skills: SkillItem[];
  selectedKey?: string;
  onClearSelectedKey?: () => void;
  onToggleSkill: (dirName: string, enabled: boolean) => Promise<void>;
  onCreateSkill: (payload: {
    dirName: string;
    name?: string;
    description: string;
    body?: string;
  }) => Promise<void>;
  onSaveSkill: (dirName: string, content: string) => Promise<void>;
  onDeleteSkill: (dirName: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const SKILL_TONES = [
  'var(--tile-skills)',
  'var(--tile-skills-2)',
  'var(--tile-skills-3)',
] as const;

function getSkillKey(s: Pick<SkillItem, 'source' | 'pluginDir' | 'dirName'>): string {
  return `${s.source}:${s.pluginDir || ''}:${s.dirName}`;
}

export function SkillsView({
  scopeId,
  skills,
  selectedKey,
  onClearSelectedKey,
  onToggleSkill,
  onCreateSkill,
  onSaveSkill,
  onDeleteSkill,
  onNotify,
}: SkillsViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'vaulted' | 'plugin'>('all');
  const [viewMode, setViewMode] = useState<'tiles' | 'list'>('tiles');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'preview' | 'edit'>('preview');
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newDir, setNewDir] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newBody, setNewBody] = useState('');
  const [creating, setCreating] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<SkillItem | null>(null);

  useEffect(() => {
    if (selectedKey) {
      setActiveKey(selectedKey);
      onClearSelectedKey?.();
    }
  }, [selectedKey, onClearSelectedKey]);

  const selectedItem = useMemo(
    () => skills.find((s) => getSkillKey(s) === activeKey) || null,
    [skills, activeKey],
  );

  useEffect(() => {
    if (!selectedItem) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDrawerTab('preview');
    api
      .getSkillDetail(scopeId, selectedItem.dirName, selectedItem.source, selectedItem.pluginDir)
      .then((res) => {
        if (cancelled) return;
        setDetail(res.detail);
        setDraftContent(res.detail.content);
      })
      .catch((err) => {
        if (!cancelled) onNotify('error', (err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scopeId, selectedItem?.dirName, selectedItem?.source, selectedItem?.pluginDir]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((s) => {
      if (filter === 'active' && (s.source !== 'standalone' || !s.enabled)) return false;
      if (filter === 'vaulted' && (s.source !== 'standalone' || s.enabled)) return false;
      if (filter === 'plugin' && s.source !== 'plugin') return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.dirName.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.pluginDir || '').toLowerCase().includes(q)
      );
    });
  }, [skills, query, filter]);

  const handleToggle = async (item: SkillItem, next: boolean) => {
    const key = getSkillKey(item);
    setTogglingKey(key);
    try {
      await onToggleSkill(item.dirName, next);
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedItem) return;
    setSaving(true);
    try {
      await onSaveSkill(selectedItem.dirName, draftContent);
      const refreshed = await api.getSkillDetail(scopeId, selectedItem.dirName, 'standalone');
      setDetail(refreshed.detail);
      setDrawerTab('preview');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDir.trim()) return;
    setCreating(true);
    try {
      await onCreateSkill({
        dirName: newDir.trim(),
        name: newName.trim() || undefined,
        description: newDesc.trim(),
        body: newBody.trim() || undefined,
      });
      setCreateOpen(false);
      setNewDir('');
      setNewName('');
      setNewDesc('');
      setNewBody('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Metro Header */}
        <div className="px-8 pt-6 pb-5 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
              技能库 (Skills)
            </h1>
            <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
              关闭散装技能时会自动移入保险箱暂存，不丢失任何脚本和文档
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            style={{ backgroundColor: 'var(--vivid-skills)', color: '#FFFFFF' }}
            className="px-4 py-2 text-xs font-medium hover:brightness-110 transition-all flex items-center gap-1.5 shrink-0 rounded-none"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建技能</span>
          </button>
        </div>

        {/* Metro Pivot Filters + Search + Layout Toggle */}
        <div className="px-8 py-3 border-b border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-6">
            {(
              [
                ['all', `全部 (${skills.length})`],
                ['active', '散装启用'],
                ['vaulted', '保险箱暂存'],
                ['plugin', '来自插件'],
              ] as const
            ).map(([k, label]) => {
              const active = filter === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  style={active ? { borderBottomColor: 'var(--vivid-skills)' } : undefined}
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

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative min-w-[200px] max-w-xs flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索技能名称或触发说明..."
                className="w-full pl-8 pr-3 py-1.5 text-xs metro-input"
              />
            </div>
            <div className="inline-flex border border-[var(--border-subtle)] bg-[var(--panel-bg)]">
              <button
                type="button"
                onClick={() => setViewMode('tiles')}
                title="磁贴墙视图"
                style={
                  viewMode === 'tiles'
                    ? { backgroundColor: 'var(--vivid-skills)', color: '#FFFFFF' }
                    : undefined
                }
                className={`p-1.5 transition-colors ${
                  viewMode === 'tiles'
                    ? ''
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="紧凑列表视图"
                style={
                  viewMode === 'list'
                    ? { backgroundColor: 'var(--vivid-skills)', color: '#FFFFFF' }
                    : undefined
                }
                className={`p-1.5 transition-colors ${
                  viewMode === 'list'
                    ? ''
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Skills Tile Wall or Compact List */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-[var(--text-muted)]">
              没有匹配的技能卡片
            </div>
          ) : viewMode === 'tiles' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {filtered.map((s) => {
                const key = getSkillKey(s);
                const isSelected = activeKey === key;
                const isMuted = !s.enabled;
                const bg =
                  s.source === 'plugin'
                    ? 'var(--tile-skill-plugin)'
                    : pickTileTone(s.dirName, SKILL_TONES);
                const vividAccent = getVividAccent(bg);

                return (
                  <MetroTile
                    key={key}
                    bg={bg}
                    muted={isMuted}
                    accentLeft={isMuted ? 'var(--accent-warn)' : vividAccent}
                    selected={isSelected}
                    motif={!isMuted && s.source === 'standalone' ? 'arc' : 'none'}
                    onClick={() => setActiveKey(key)}
                    className="min-h-[142px] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span className="text-[15px] font-semibold truncate">{s.name}</span>
                      </div>
                      {s.source === 'standalone' ? (
                        <ToggleSwitch
                          checked={s.enabled}
                          onColoredTile={s.enabled}
                          loading={togglingKey === key}
                          onChange={(next) => void handleToggle(s, next)}
                          title={s.enabled ? '停用并暂存进保险箱' : '从保险箱恢复启用'}
                        />
                      ) : (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 shrink-0 ${
                            isMuted
                              ? 'bg-[var(--panel-subtle)] text-[var(--text-muted)]'
                              : 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                          }`}
                        >
                          插件
                        </span>
                      )}
                    </div>

                    <p
                      className={`mt-2.5 text-[13px] line-clamp-2 leading-relaxed ${
                        isMuted ? 'text-[var(--text-secondary)]' : 'text-[var(--tile-fg-soft)]'
                      }`}
                    >
                      {s.description || '暂无触发说明'}
                    </p>

                    <div
                      className={`mt-3 flex items-center gap-1.5 flex-wrap text-[11px] ${
                        isMuted ? 'text-[var(--text-muted)]' : 'text-[var(--tile-fg-soft)]'
                      }`}
                    >
                      {s.source === 'plugin' ? (
                        <span className="px-1.5 py-0.5 bg-[var(--tile-chip-bg)] truncate max-w-[140px]">
                          {s.pluginDir}
                        </span>
                      ) : s.enabled ? (
                        <span className="px-1.5 py-0.5 bg-[var(--tile-chip-bg)]">散装启用</span>
                      ) : (
                        <span
                          style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                          className="px-1.5 py-0.5 font-medium flex items-center gap-1"
                        >
                          <FolderArchive className="w-2.5 h-2.5" />
                          保险箱
                        </span>
                      )}
                      {s.hasScripts && (
                        <span
                          className={`px-1.5 py-0.5 ${
                            isMuted ? 'bg-[var(--panel-subtle)]' : 'bg-[var(--tile-chip-bg)]'
                          }`}
                        >
                          脚本
                        </span>
                      )}
                      {s.hasReferences && (
                        <span
                          className={`px-1.5 py-0.5 ${
                            isMuted ? 'bg-[var(--panel-subtle)]' : 'bg-[var(--tile-chip-bg)]'
                          }`}
                        >
                          文档
                        </span>
                      )}
                    </div>
                  </MetroTile>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((s) => {
                const key = getSkillKey(s);
                const isSelected = activeKey === key;
                const stripeColor =
                  s.source === 'plugin'
                    ? 'var(--vivid-plugins)'
                    : s.enabled
                    ? 'var(--vivid-skills)'
                    : 'var(--accent-warn)';

                return (
                  <MetroTile
                    key={key}
                    muted
                    accentLeft={stripeColor}
                    selected={isSelected}
                    onClick={() => setActiveKey(key)}
                    className="px-4 py-3.5"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-[var(--text-primary)]">
                            {s.name}
                          </span>
                          {s.source === 'plugin' ? (
                            <span
                              style={{ backgroundColor: 'var(--vivid-plugins)', color: '#FFFFFF' }}
                              className="text-[11px] px-1.5 py-0.5"
                            >
                              插件 · {s.pluginDir}
                            </span>
                          ) : s.enabled ? (
                            <span
                              style={{ backgroundColor: 'var(--vivid-skills)', color: '#FFFFFF' }}
                              className="text-[11px] px-1.5 py-0.5"
                            >
                              散装启用
                            </span>
                          ) : (
                            <span
                              style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                              className="text-[11px] px-1.5 py-0.5 font-medium flex items-center gap-1"
                            >
                              <FolderArchive className="w-3 h-3" />
                              已暂存保险箱
                            </span>
                          )}
                          {s.hasScripts && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              含脚本
                            </span>
                          )}
                          {s.hasReferences && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              含参考文档
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-1">
                          {s.description || '暂无触发说明'}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {s.source === 'standalone' ? (
                          <ToggleSwitch
                            checked={s.enabled}
                            loading={togglingKey === key}
                            onChange={(next) => void handleToggle(s, next)}
                            title={s.enabled ? '停用并暂存进保险箱' : '从保险箱恢复启用'}
                          />
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">随插件控制</span>
                        )}
                      </div>
                    </div>
                  </MetroTile>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Skill Inspector Flyout */}
      <Drawer
        open={Boolean(selectedItem)}
        title={selectedItem?.name || ''}
        subtitle={selectedItem?.path}
        widthClass="w-[460px]"
        accentColor="var(--vivid-skills)"
        badge={
          selectedItem ? (
            <span
              style={{
                backgroundColor: selectedItem.enabled ? 'var(--accent-ok)' : 'var(--accent-warn)',
                color: '#FFFFFF',
              }}
              className="text-[11px] px-2 py-0.5 rounded-none font-medium"
            >
              {selectedItem.enabled ? '已激活' : '已暂存'}
            </span>
          ) : null
        }
        onClose={() => setActiveKey(null)}
        footer={
          selectedItem ? (
            <>
              <div className="flex items-center gap-2">
                {selectedItem.source === 'standalone' ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(selectedItem)}
                    className="px-3 py-1.5 text-xs border border-[var(--accent-danger)] text-[var(--accent-danger)] hover:bg-[var(--accent-danger)] hover:text-white transition-colors flex items-center gap-1 rounded-none"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>删除</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    来自插件 {selectedItem.pluginDir}（只读）
                  </span>
                )}
              </div>
              {selectedItem.source === 'standalone' && drawerTab === 'edit' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveEdit()}
                  className="px-3.5 py-1.5 text-xs font-medium metro-btn-primary flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? '保存中...' : '保存 SKILL.md'}</span>
                </button>
              )}
            </>
          ) : null
        }
      >
        {detailLoading ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            正在读取技能详情...
          </div>
        ) : detail ? (
          <div className="space-y-4">
            {selectedItem?.source === 'standalone' && (
              <div className="flex items-center gap-5 border-b border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setDrawerTab('preview')}
                  style={
                    drawerTab === 'preview' ? { borderBottomColor: 'var(--vivid-skills)' } : undefined
                  }
                  className={`pb-2 text-xs border-b-2 transition-colors ${
                    drawerTab === 'preview'
                      ? 'font-semibold text-[var(--text-primary)]'
                      : 'border-b-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  阅读预览
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('edit')}
                  style={
                    drawerTab === 'edit' ? { borderBottomColor: 'var(--vivid-skills)' } : undefined
                  }
                  className={`pb-2 text-xs border-b-2 transition-colors ${
                    drawerTab === 'edit'
                      ? 'font-semibold text-[var(--text-primary)]'
                      : 'border-b-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  编辑源码
                </button>
              </div>
            )}

            {drawerTab === 'preview' ? (
              <>
                <div className="p-3.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  <div className="text-xs font-medium text-[var(--text-muted)] mb-1">
                    触发描述
                  </div>
                  {detail.description || '无描述'}
                </div>

                {detail.files.length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">
                      目录内文件 ({detail.files.filter((f) => !f.isDirectory).length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detail.files
                        .filter((f) => !f.isDirectory)
                        .slice(0, 12)
                        .map((f) => (
                          <span
                            key={f.relativePath}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--panel-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]"
                          >
                            <FileCode2 className="w-3 h-3" />
                            {f.relativePath}
                          </span>
                        ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">
                    SKILL.md 内容
                  </div>
                  <pre className="p-3.5 border border-[var(--border-subtle)] bg-[var(--input-bg)] text-xs font-mono text-[var(--text-primary)] whitespace-pre-wrap break-words leading-relaxed">
                    {detail.content}
                  </pre>
                </div>
              </>
            ) : (
              <div>
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  rows={22}
                  className="w-full p-3 metro-input font-mono text-xs leading-relaxed"
                />
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Create Skill Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg metro-modal p-5 shadow-2xl space-y-4 text-xs"
          >
            <div>
              <h3 className="text-lg font-light text-[var(--text-primary)]">新建自定义技能</h3>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                自动生成符合 Antigravity 规范的 <code className="font-mono">SKILL.md</code> 模板。
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[var(--text-primary)] mb-1">
                  目录标识 *
                </label>
                <input
                  required
                  value={newDir}
                  onChange={(e) => setNewDir(e.target.value)}
                  placeholder="例如：api-doc-helper"
                  className="w-full px-3 py-1.5 metro-input"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--text-primary)] mb-1">
                  技能名称
                </label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="默认同目录标识"
                  className="w-full px-3 py-1.5 metro-input"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-[var(--text-primary)] mb-1">
                何时触发 (Description) *
              </label>
              <input
                required
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="例如：当用户需要生成或检查 REST API 接口文档时使用此技能。"
                className="w-full px-3 py-1.5 metro-input"
              />
            </div>
            <div>
              <label className="block font-medium text-[var(--text-primary)] mb-1">
                正文指令（可选）
              </label>
              <textarea
                rows={5}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                placeholder="填写分步操作指南..."
                className="w-full px-3 py-2 metro-input font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3.5 py-1.5 metro-btn"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-1.5 metro-btn-primary font-medium disabled:opacity-50"
              >
                {creating ? '创建中...' : '立即创建'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm metro-modal p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-light text-[var(--text-primary)]">确认删除技能？</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              将永久移除散装技能{' '}
              <strong className="text-[var(--text-primary)]">{confirmDelete.name}</strong>
              。若只是想暂时禁用，关闭开关即可移入保险箱。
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
                  setActiveKey(null);
                  void onDeleteSkill(target.dirName);
                }}
                className="px-3 py-1.5 text-xs metro-btn-danger"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
