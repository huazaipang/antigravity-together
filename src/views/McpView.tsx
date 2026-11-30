import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Code2,
  Eye,
  EyeOff,
  FolderArchive,
  Plus,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { McpProbeResult, McpServerConfig, McpServerItem } from '../../shared/types';
import { api } from '../api/client';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { Drawer } from '../components/Drawer';
import { MetroTile } from '../components/MetroTile';
import { getVividAccent, pickTileTone } from '../theme/palettes';

interface McpViewProps {
  scopeId: string;
  mcps: McpServerItem[];
  rawActiveJson: string;
  selectedKey?: string;
  onClearSelectedKey?: () => void;
  onToggleMcp: (name: string, enabled: boolean) => Promise<void>;
  onUpsertMcp: (name: string, config: McpServerConfig, originalName?: string) => Promise<void>;
  onDeleteMcp: (name: string) => Promise<void>;
  onSaveRawMcp: (rawJson: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const MCP_TONES = [
  'var(--tile-mcp)',
  'var(--tile-mcp-2)',
  'var(--tile-mcp-3)',
] as const;

function getMcpKey(m: Pick<McpServerItem, 'source' | 'pluginDir' | 'name'>): string {
  return `${m.source}:${m.pluginDir || ''}:${m.name}`;
}

export function McpView({
  scopeId,
  mcps,
  rawActiveJson,
  selectedKey,
  onClearSelectedKey,
  onToggleMcp,
  onUpsertMcp,
  onDeleteMcp,
  onSaveRawMcp,
  onNotify,
}: McpViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'vaulted' | 'plugin'>('all');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [probeMap, setProbeMap] = useState<Record<string, McpProbeResult>>({});
  const [probingKey, setProbingKey] = useState<string | null>(null);
  const [batchProbing, setBatchProbing] = useState(false);

  const [mode, setMode] = useState<'form' | 'json'>('form');
  const [formName, setFormName] = useState('');
  const [formTransport, setFormTransport] = useState<'stdio' | 'http'>('stdio');
  const [formCommand, setFormCommand] = useState('');
  const [formArgs, setFormArgs] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formEnvRows, setFormEnvRows] = useState<Array<{ key: string; value: string }>>([]);
  const [showSecrets, setShowSecrets] = useState(false);
  const [itemRawJson, setItemRawJson] = useState('');
  const [saving, setSaving] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTransport, setNewTransport] = useState<'stdio' | 'http'>('stdio');
  const [newCommand, setNewCommand] = useState('');
  const [newArgs, setNewArgs] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [adding, setAdding] = useState(false);

  const [rawModalOpen, setRawModalOpen] = useState(false);
  const [rawDraft, setRawDraft] = useState('');
  const [savingRaw, setSavingRaw] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<McpServerItem | null>(null);

  useEffect(() => {
    if (selectedKey) {
      setActiveKey(selectedKey);
      onClearSelectedKey?.();
    }
  }, [selectedKey, onClearSelectedKey]);

  const selected = useMemo(
    () => mcps.find((m) => getMcpKey(m) === activeKey) || null,
    [mcps, activeKey],
  );

  useEffect(() => {
    if (!selected) return;
    setMode('form');
    setShowSecrets(false);
    setFormName(selected.name);
    setFormTransport(selected.transport);
    setFormCommand(selected.command || '');
    setFormArgs((selected.args || []).join(' '));
    setFormUrl(selected.url || '');
    const envSource = selected.transport === 'http' ? selected.headers : selected.env;
    setFormEnvRows(
      Object.entries(envSource || {}).map(([key, value]) => ({ key, value })),
    );
    setItemRawJson(JSON.stringify(selected.rawConfig, null, 2));
  }, [selected?.name, selected?.source, selected?.pluginDir, selected?.enabled]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mcps.filter((m) => {
      if (filter === 'active' && (m.source !== 'global' || !m.enabled)) return false;
      if (filter === 'vaulted' && (m.source !== 'global' || m.enabled)) return false;
      if (filter === 'plugin' && m.source !== 'plugin') return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.command || '').toLowerCase().includes(q) ||
        (m.url || '').toLowerCase().includes(q) ||
        (m.pluginDir || '').toLowerCase().includes(q)
      );
    });
  }, [mcps, query, filter]);

  const handleToggle = async (item: McpServerItem, next: boolean) => {
    const key = getMcpKey(item);
    setTogglingKey(key);
    try {
      await onToggleMcp(item.name, next);
    } finally {
      setTogglingKey(null);
    }
  };

  const handleProbeOne = async (item: McpServerItem) => {
    const key = getMcpKey(item);
    setProbingKey(key);
    try {
      const { result } = await api.probeMcpServer(scopeId, item.name, item.source, item.pluginDir);
      setProbeMap((prev) => ({ ...prev, [key]: result }));
      if (result.ok) {
        onNotify(
          'success',
          `${item.name} 连接正常 (${result.latencyMs}ms${
            result.tools.length > 0 ? `，发现 ${result.tools.length} 个工具` : ''
          })`,
        );
      } else {
        onNotify('error', `${item.name} 体检异常：${result.error || '未知错误'}`);
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setProbingKey(null);
    }
  };

  const handleBatchProbe = async () => {
    const targets = mcps.filter((m) => m.enabled);
    if (targets.length === 0) {
      onNotify('info', '当前没有已启用的 MCP 服务需要体检');
      return;
    }
    setBatchProbing(true);
    let okCount = 0;
    try {
      for (const item of targets) {
        const key = getMcpKey(item);
        setProbingKey(key);
        try {
          const { result } = await api.probeMcpServer(
            scopeId,
            item.name,
            item.source,
            item.pluginDir,
          );
          setProbeMap((prev) => ({ ...prev, [key]: result }));
          if (result.ok) okCount++;
        } catch {
          // ignore individual failure in batch
        }
      }
      onNotify('info', `批量体检完成：${okCount} / ${targets.length} 个服务可用`);
    } finally {
      setProbingKey(null);
      setBatchProbing(false);
    }
  };

  const handleSaveSelected = async () => {
    if (!selected || selected.source !== 'global') return;
    setSaving(true);
    try {
      let nextCfg: McpServerConfig;
      let nextName = selected.name;

      if (mode === 'json') {
        nextCfg = JSON.parse(itemRawJson) as McpServerConfig;
      } else {
        nextName = formName.trim();
        const kvObj: Record<string, string> = {};
        for (const row of formEnvRows) {
          if (row.key.trim()) kvObj[row.key.trim()] = row.value;
        }
        if (formTransport === 'stdio') {
          const argsArr = formArgs
            .trim()
            .split(/\s+/)
            .filter(Boolean);
          nextCfg = {
            command: formCommand.trim(),
            args: argsArr,
          };
          if (Object.keys(kvObj).length > 0) nextCfg.env = kvObj;
        } else {
          nextCfg = {
            url: formUrl.trim(),
          };
          if (Object.keys(kvObj).length > 0) nextCfg.headers = kvObj;
        }
      }

      await onUpsertMcp(nextName, nextCfg, selected.name);
      setActiveKey(`global::${nextName}`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const cfg: McpServerConfig =
        newTransport === 'stdio'
          ? {
              command: newCommand.trim(),
              args: newArgs.trim().split(/\s+/).filter(Boolean),
            }
          : { url: newUrl.trim() };
      await onUpsertMcp(newName.trim(), cfg);
      setAddOpen(false);
      setNewName('');
      setNewCommand('');
      setNewArgs('');
      setNewUrl('');
    } finally {
      setAdding(false);
    }
  };

  const activeCount = mcps.filter((m) => m.source === 'global' && m.enabled).length;
  const vaultedCount = mcps.filter((m) => m.source === 'global' && !m.enabled).length;
  const selectedProbe = selected ? probeMap[getMcpKey(selected)] : undefined;

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Metro Header */}
        <div className="px-8 pt-6 pb-5 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
              MCP 服务
            </h1>
            <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
              可视化管理本地命令与远程 MCP 工具服务，关闭时自动无损暂存保险箱
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setRawDraft(rawActiveJson);
                setRawModalOpen(true);
              }}
              className="px-3 py-2 metro-btn text-xs font-medium flex items-center gap-1.5"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>查看原始 JSON</span>
            </button>
            <button
              type="button"
              disabled={batchProbing}
              onClick={() => void handleBatchProbe()}
              className="px-3 py-2 metro-btn text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
            >
              <Activity className="w-3.5 h-3.5 text-[var(--vivid-mcp)]" />
              <span>{batchProbing ? '正在体检...' : '一键全部体检'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              style={{ backgroundColor: 'var(--vivid-mcp)', color: '#FFFFFF' }}
              className="px-4 py-2 text-xs font-medium hover:brightness-110 transition-all flex items-center gap-1.5 rounded-none"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加 MCP</span>
            </button>
          </div>
        </div>

        {/* Metro Pivot Filters + Search */}
        <div className="px-8 py-3 border-b border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-6">
            {(
              [
                ['all', `全部 (${mcps.length})`],
                ['active', `已启用 (${activeCount})`],
                ['vaulted', `保险箱暂存 (${vaultedCount})`],
                ['plugin', '来自插件'],
              ] as const
            ).map(([k, label]) => {
              const active = filter === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  style={active ? { borderBottomColor: 'var(--vivid-mcp)' } : undefined}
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

          <div className="relative min-w-[220px] max-w-xs flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索 MCP 名称或命令..."
              className="w-full pl-8 pr-3 py-1.5 text-xs metro-input"
            />
          </div>
        </div>

        {/* Wide Service Tile Grid */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-[var(--text-muted)]">
              暂无匹配的 MCP 服务
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filtered.map((m) => {
                const key = getMcpKey(m);
                const isSelected = activeKey === key;
                const probe = probeMap[key];
                const isProbing = probingKey === key;
                const isMuted = !m.enabled;
                const bg =
                  m.source === 'plugin'
                    ? 'var(--tile-mcp-plugin)'
                    : pickTileTone(m.name, MCP_TONES);
                const vividAccent = getVividAccent(bg);

                return (
                  <MetroTile
                    key={key}
                    bg={bg}
                    muted={isMuted}
                    accentLeft={isMuted ? 'var(--accent-warn)' : vividAccent}
                    selected={isSelected}
                    motif={!isMuted ? 'diagonal' : 'none'}
                    onClick={() => setActiveKey(key)}
                    className="min-h-[150px] p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[16px] font-semibold truncate">{m.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 font-mono uppercase ${
                              isMuted
                                ? 'bg-[var(--panel-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                                : 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                            }`}
                          >
                            {m.transport}
                          </span>
                          {m.source === 'plugin' && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 ${
                                isMuted
                                  ? 'bg-[var(--panel-bg)] text-[var(--text-muted)]'
                                  : 'bg-[var(--tile-chip-alt-bg)] text-[var(--tile-fg)]'
                              }`}
                            >
                              插件 · {m.pluginDir}
                            </span>
                          )}
                          {!m.enabled && (
                            <span
                              style={{ backgroundColor: 'var(--vivid-backups)', color: '#FFFFFF' }}
                              className="text-[10px] px-1.5 py-0.5 font-medium flex items-center gap-1"
                            >
                              <FolderArchive className="w-3 h-3" />
                              已暂存保险箱
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleProbeOne(m);
                          }}
                          style={
                            !isMuted
                              ? {
                                  borderColor: 'var(--tile-btn-border)',
                                  backgroundColor: 'var(--tile-btn-bg)',
                                  color: 'var(--tile-fg)',
                                }
                              : undefined
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium transition-colors rounded-none ${
                            isMuted ? 'metro-btn' : 'border hover:brightness-105'
                          }`}
                        >
                          体检
                        </button>
                        {m.source === 'global' ? (
                          <ToggleSwitch
                            checked={m.enabled}
                            onColoredTile={m.enabled}
                            loading={togglingKey === key}
                            onChange={(next) => void handleToggle(m, next)}
                            title={m.enabled ? '停用并暂存进保险箱' : '恢复启用'}
                          />
                        ) : (
                          <span
                            className={`text-[11px] ${
                              isMuted ? 'text-[var(--text-muted)]' : 'text-[var(--tile-fg-soft)]'
                            }`}
                          >
                            随插件
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className={`mt-3 px-3 py-2 text-xs font-mono truncate ${
                        isMuted
                          ? 'bg-[var(--input-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          : 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                      }`}
                    >
                      {m.transport === 'stdio'
                        ? `${m.command || ''} ${(m.args || []).join(' ')}`
                        : m.url || ''}
                    </div>

                    <div className="mt-3 min-h-[18px] flex items-center justify-between text-xs">
                      {isProbing ? (
                        <span className="text-[var(--tile-fg-soft)]">正在握手检测...</span>
                      ) : probe ? (
                        <span
                          className={`flex items-center gap-1.5 font-medium ${
                            probe.ok ? 'text-[var(--accent-ok)]' : 'text-[var(--accent-danger)]'
                          }`}
                        >
                          {probe.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5" />
                          )}
                          {probe.ok
                            ? `握手正常 · ${probe.latencyMs}ms${
                                probe.tools.length > 0 ? ` · 发现 ${probe.tools.length} 工具` : ''
                              }`
                            : `连接异常：${probe.error || '请点击查看详情'}`}
                        </span>
                      ) : (
                        <span
                          className={
                            isMuted ? 'text-[var(--text-muted)]' : 'text-[var(--tile-fg-soft)]'
                          }
                        >
                          点击磁贴查看配置或环境变量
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
        title={selected?.name || ''}
        subtitle={
          selected?.source === 'plugin'
            ? `来自插件：${selected.pluginDir}`
            : selected?.enabled
            ? '全局配置 (运行中)'
            : '已安全暂存在保险箱'
        }
        accentColor="var(--vivid-mcp)"
        badge={
          selected ? (
            <span
              style={{
                backgroundColor: selected.enabled ? 'var(--accent-ok)' : 'var(--accent-warn)',
                color: '#FFFFFF',
              }}
              className="text-[11px] px-2 py-0.5 rounded-none font-medium"
            >
              {selected.enabled ? '已启用' : '已暂存'}
            </span>
          ) : null
        }
        onClose={() => setActiveKey(null)}
        footer={
          selected ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={probingKey === getMcpKey(selected)}
                  onClick={() => void handleProbeOne(selected)}
                  className="px-3 py-1.5 text-xs metro-btn font-medium"
                >
                  测试连通性
                </button>
                {selected.source === 'global' && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(selected)}
                    className="p-1.5 border border-[var(--accent-danger)] text-[var(--accent-danger)] hover:bg-[var(--accent-danger)] hover:text-white transition-colors rounded-none"
                    title="删除服务"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {selected.source === 'global' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSelected()}
                  className="px-4 py-1.5 text-xs font-medium metro-btn-primary disabled:opacity-50"
                >
                  {saving ? '保存中...' : '保存修改'}
                </button>
              )}
            </>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-5 border-b border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setMode('form')}
                style={mode === 'form' ? { borderBottomColor: 'var(--vivid-mcp)' } : undefined}
                className={`pb-2 text-xs border-b-2 transition-colors ${
                  mode === 'form'
                    ? 'font-semibold text-[var(--text-primary)]'
                    : 'border-b-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                友好表单
              </button>
              <button
                type="button"
                onClick={() => setMode('json')}
                style={mode === 'json' ? { borderBottomColor: 'var(--vivid-mcp)' } : undefined}
                className={`pb-2 text-xs border-b-2 transition-colors ${
                  mode === 'json'
                    ? 'font-semibold text-[var(--text-primary)]'
                    : 'border-b-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                原始 JSON
              </button>
            </div>

            {mode === 'form' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    服务名称
                  </label>
                  <input
                    disabled={selected.source !== 'global'}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full px-3 py-1.5 metro-input"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    连接方式
                  </label>
                  <select
                    disabled={selected.source !== 'global'}
                    value={formTransport}
                    onChange={(e) => setFormTransport(e.target.value as 'stdio' | 'http')}
                    className="w-full px-3 py-1.5 metro-input"
                  >
                    <option value="stdio">本地命令行 (Stdio)</option>
                    <option value="http">远程服务 (Streamable HTTP)</option>
                  </select>
                </div>

                {formTransport === 'stdio' ? (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                        启动命令 (Command)
                      </label>
                      <input
                        disabled={selected.source !== 'global'}
                        value={formCommand}
                        onChange={(e) => setFormCommand(e.target.value)}
                        className="w-full px-3 py-1.5 metro-input font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                        启动参数 (空格分隔)
                      </label>
                      <input
                        disabled={selected.source !== 'global'}
                        value={formArgs}
                        onChange={(e) => setFormArgs(e.target.value)}
                        className="w-full px-3 py-1.5 metro-input font-mono"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      远程地址 (URL)
                    </label>
                    <input
                      disabled={selected.source !== 'global'}
                      value={formUrl}
                      onChange={(e) => setFormUrl(e.target.value)}
                      className="w-full px-3 py-1.5 metro-input font-mono"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      {formTransport === 'stdio' ? '环境变量 (env)' : '请求头 (headers)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowSecrets((v) => !v)}
                        className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1"
                      >
                        {showSecrets ? (
                          <EyeOff className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        <span>{showSecrets ? '隐藏' : '明文'}</span>
                      </button>
                      {selected.source === 'global' && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormEnvRows((rows) => [...rows, { key: '', value: '' }])
                          }
                          className="text-[11px] text-[var(--accent-primary)] hover:underline"
                        >
                          + 添加一项
                        </button>
                      )}
                    </div>
                  </div>
                  {formEnvRows.length === 0 ? (
                    <div className="p-2.5 border border-dashed border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                      无额外配置项
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {formEnvRows.map((row, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            disabled={selected.source !== 'global'}
                            value={row.key}
                            onChange={(e) => {
                              const next = [...formEnvRows];
                              next[idx] = { ...row, key: e.target.value };
                              setFormEnvRows(next);
                            }}
                            placeholder="KEY"
                            className="w-2/5 px-2 py-1 metro-input font-mono text-[11px]"
                          />
                          <input
                            type={showSecrets ? 'text' : 'password'}
                            disabled={selected.source !== 'global'}
                            value={row.value}
                            onChange={(e) => {
                              const next = [...formEnvRows];
                              next[idx] = { ...row, value: e.target.value };
                              setFormEnvRows(next);
                            }}
                            placeholder="VALUE"
                            className="flex-1 px-2 py-1 metro-input font-mono text-[11px]"
                          />
                          {selected.source === 'global' && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormEnvRows(formEnvRows.filter((_, i) => i !== idx))
                              }
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-danger)]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <textarea
                readOnly={selected.source !== 'global'}
                value={itemRawJson}
                onChange={(e) => setItemRawJson(e.target.value)}
                rows={12}
                className="w-full p-3 metro-input font-mono text-[11px]"
              />
            )}

            {selectedProbe && (
              <div
                style={{
                  borderLeftWidth: '3px',
                  borderLeftColor: selectedProbe.ok
                    ? 'var(--accent-ok)'
                    : 'var(--accent-danger)',
                }}
                className="p-3 border border-[var(--border-subtle)] bg-[var(--panel-subtle)] space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--text-primary)]">
                    {selectedProbe.ok ? '握手体检通过' : '体检发现问题'}
                  </span>
                  <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {selectedProbe.latencyMs}ms
                  </span>
                </div>
                {selectedProbe.resolvedPath && (
                  <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
                    可执行路径：{selectedProbe.resolvedPath}
                  </div>
                )}
                {selectedProbe.error && (
                  <div className="text-[11px] text-[var(--accent-danger)] leading-relaxed">
                    {selectedProbe.error}
                  </div>
                )}
                {selectedProbe.warning && (
                  <div className="text-[11px] text-[var(--accent-warn)]">
                    {selectedProbe.warning}
                  </div>
                )}
                {selectedProbe.tools.length > 0 && (
                  <div>
                    <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5 flex items-center gap-1">
                      <Wrench className="w-3 h-3" />
                      <span>暴露工具清单 ({selectedProbe.tools.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {selectedProbe.tools.map((t) => (
                        <span
                          key={t.name}
                          title={t.description || t.name}
                          className="px-2 py-0.5 bg-[var(--panel-elevated)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--text-primary)]"
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Add MCP Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleAddSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md metro-modal p-5 shadow-2xl space-y-4 text-xs"
          >
            <div>
              <h3 className="text-lg font-light text-[var(--text-primary)]">添加 MCP 服务</h3>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                支持本地 Stdio 命令行工具或远程 Streamable HTTP 服务。
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-medium text-[var(--text-primary)] mb-1">
                  服务名称 *
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例如：playwright"
                  className="w-full px-3 py-1.5 metro-input"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--text-primary)] mb-1">
                  连接方式
                </label>
                <select
                  value={newTransport}
                  onChange={(e) => setNewTransport(e.target.value as 'stdio' | 'http')}
                  className="w-full px-3 py-1.5 metro-input"
                >
                  <option value="stdio">本地命令 (Stdio)</option>
                  <option value="http">远程 URL (Streamable HTTP)</option>
                </select>
              </div>
              {newTransport === 'stdio' ? (
                <>
                  <div>
                    <label className="block font-medium text-[var(--text-primary)] mb-1">
                      启动命令 *
                    </label>
                    <input
                      required
                      value={newCommand}
                      onChange={(e) => setNewCommand(e.target.value)}
                      placeholder="例如：npx 或 uvx"
                      className="w-full px-3 py-1.5 metro-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[var(--text-primary)] mb-1">
                      参数 (空格分隔)
                    </label>
                    <input
                      value={newArgs}
                      onChange={(e) => setNewArgs(e.target.value)}
                      placeholder="例如：-y @playwright/mcp@latest"
                      className="w-full px-3 py-1.5 metro-input font-mono"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-medium text-[var(--text-primary)] mb-1">
                    端点 URL *
                  </label>
                  <input
                    required
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder="https://example.com/mcp"
                    className="w-full px-3 py-1.5 metro-input font-mono"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3.5 py-1.5 metro-btn"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={adding}
                className="px-4 py-1.5 metro-btn-primary font-medium"
              >
                {adding ? '保存中...' : '确认添加'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Raw Global mcp_config.json Modal */}
      {rawModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setRawModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl metro-modal p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-light text-[var(--text-primary)]">
                原始 mcp_config.json
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                保存前自动校验并创建快照
              </span>
            </div>
            <textarea
              rows={18}
              value={rawDraft}
              onChange={(e) => setRawDraft(e.target.value)}
              className="w-full p-3 metro-input font-mono text-xs leading-relaxed"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRawModalOpen(false)}
                className="px-3.5 py-1.5 text-xs metro-btn"
              >
                关闭
              </button>
              <button
                type="button"
                disabled={savingRaw}
                onClick={async () => {
                  setSavingRaw(true);
                  try {
                    await onSaveRawMcp(rawDraft);
                    setRawModalOpen(false);
                  } finally {
                    setSavingRaw(false);
                  }
                }}
                className="px-4 py-1.5 text-xs metro-btn-primary font-medium disabled:opacity-50"
              >
                {savingRaw ? '校验保存中...' : '保存配置'}
              </button>
            </div>
          </div>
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
            <h3 className="text-lg font-light text-[var(--text-primary)]">确认删除 MCP 服务？</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              即将删除{' '}
              <strong className="text-[var(--text-primary)]">{confirmDelete.name}</strong>
              。若只是暂时不用，建议关掉右侧开关即可保留原配置。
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
                  void onDeleteMcp(target.name);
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
