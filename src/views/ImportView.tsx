import { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileArchive,
  Github,
  RefreshCw,
  Square,
  Upload,
} from 'lucide-react';
import type {
  CrossToolScanResult,
  CrossToolSource,
  ImportPreviewItem,
} from '../../shared/types';
import { api } from '../api/client';

interface ImportViewProps {
  scopeId: string;
  onAfterImport: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

type ConflictPolicy = 'skip' | 'overwrite' | 'rename';

export function ImportView({ scopeId, onAfterImport, onNotify }: ImportViewProps) {
  const [tab, setTab] = useState<'cross' | 'github' | 'zip'>('cross');
  const [conflictPolicy, setConflictPolicy] = useState<ConflictPolicy>('skip');

  const [scan, setScan] = useState<CrossToolScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<'all' | CrossToolSource>('all');
  const [selSkills, setSelSkills] = useState<string[]>([]);
  const [selMcps, setSelMcps] = useState<string[]>([]);
  const [selPlugins, setSelPlugins] = useState<string[]>([]);
  const [importingCross, setImportingCross] = useState(false);

  const [ghUrl, setGhUrl] = useState('');
  const [ghParsing, setGhParsing] = useState(false);
  const [ghItems, setGhItems] = useState<ImportPreviewItem[]>([]);
  const [ghSel, setGhSel] = useState<string[]>([]);
  const [ghInstalling, setGhInstalling] = useState(false);

  const [zipName, setZipName] = useState('');
  const [zipBase64, setZipBase64] = useState('');
  const [zipItems, setZipItems] = useState<ImportPreviewItem[]>([]);
  const [zipSel, setZipSel] = useState<string[]>([]);
  const [zipBusy, setZipBusy] = useState(false);

  const runScan = async () => {
    setScanning(true);
    try {
      const res = await api.scanCrossTool(scopeId);
      setScan(res);
      setSelSkills([]);
      setSelMcps([]);
      setSelPlugins([]);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void runScan();
  }, [scopeId]);

  const filteredSkills = useMemo(
    () =>
      (scan?.skills || []).filter(
        (s) => sourceFilter === 'all' || s.sourceTool === sourceFilter,
      ),
    [scan, sourceFilter],
  );
  const filteredMcps = useMemo(
    () =>
      (scan?.mcpServers || []).filter(
        (m) => sourceFilter === 'all' || m.sourceTool === sourceFilter,
      ),
    [scan, sourceFilter],
  );
  const filteredPlugins = useMemo(
    () =>
      (scan?.plugins || []).filter(
        (p) => sourceFilter === 'all' || p.sourceTool === sourceFilter,
      ),
    [scan, sourceFilter],
  );

  const toggleId = (arr: string[], id: string, setFn: (next: string[]) => void) => {
    setFn(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  };

  const selectAllNew = () => {
    setSelSkills(filteredSkills.filter((s) => !s.alreadyExists).map((s) => s.id));
    setSelMcps(filteredMcps.filter((m) => !m.alreadyExists).map((m) => m.id));
    setSelPlugins(filteredPlugins.filter((p) => !p.alreadyExists).map((p) => p.id));
  };

  const handleCrossImport = async () => {
    setImportingCross(true);
    try {
      const res = await api.applyCrossToolImport(scopeId, {
        skillIds: selSkills,
        mcpIds: selMcps,
        pluginIds: selPlugins,
        conflictPolicy,
      });
      onNotify(
        'success',
        `导入完成：${res.importedSkills} 个技能、${res.importedMcps} 个 MCP、${res.importedPlugins} 个插件${
          res.skipped > 0 ? `（跳过 ${res.skipped} 个同名项）` : ''
        }`,
      );
      await onAfterImport();
      await runScan();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setImportingCross(false);
    }
  };

  const handlePreviewGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ghUrl.trim()) return;
    setGhParsing(true);
    try {
      const res = await api.previewGithub(scopeId, ghUrl.trim());
      setGhItems(res.items);
      setGhSel(res.items.filter((i) => !i.alreadyExists).map((i) => i.id));
      if (res.items.length === 0) {
        onNotify('info', '该仓库中未发现标准 plugin.json 或 SKILL.md');
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setGhParsing(false);
    }
  };

  const handleInstallGithub = async () => {
    setGhInstalling(true);
    try {
      const res = await api.installGithub(scopeId, {
        url: ghUrl.trim(),
        itemIds: ghSel,
        conflictPolicy,
      });
      onNotify(
        'success',
        `已成功安装 ${res.installed} 项${res.skipped > 0 ? `，跳过 ${res.skipped} 项` : ''}`,
      );
      await onAfterImport();
      const refreshed = await api.previewGithub(scopeId, ghUrl.trim());
      setGhItems(refreshed.items);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setGhInstalling(false);
    }
  };

  const handleZipFile = async (file: File) => {
    setZipBusy(true);
    setZipName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buffer);
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const b64 = btoa(binary);
      setZipBase64(b64);
      const res = await api.previewZip(scopeId, b64, file.name);
      setZipItems(res.items);
      setZipSel(res.items.filter((i) => !i.alreadyExists).map((i) => i.id));
      if (res.items.length === 0) {
        onNotify('info', '压缩包内未发现 SKILL.md 或 plugin.json');
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setZipBusy(false);
    }
  };

  const handleInstallZip = async () => {
    if (!zipBase64) return;
    setZipBusy(true);
    try {
      const res = await api.installZip(scopeId, {
        base64: zipBase64,
        itemIds: zipSel,
        conflictPolicy,
        fileName: zipName,
      });
      onNotify(
        'success',
        `ZIP 安装完成：新增 ${res.installed} 项${res.skipped > 0 ? `，跳过 ${res.skipped} 项` : ''}`,
      );
      await onAfterImport();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setZipBusy(false);
    }
  };

  const totalSelectedCross = selSkills.length + selMcps.length + selPlugins.length;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Metro Header */}
      <div className="px-8 pt-6 pb-5 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
            导入中心
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
            一键迁入本地 Claude Code / Codex / Cursor 配置，或从 GitHub 与 ZIP 压缩包安装
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span>同名冲突处理</span>
          <select
            value={conflictPolicy}
            onChange={(e) => setConflictPolicy(e.target.value as ConflictPolicy)}
            className="px-2.5 py-1.5 metro-input text-xs"
          >
            <option value="skip">跳过同名项</option>
            <option value="rename">自动重命名保留两份</option>
            <option value="overwrite">覆盖已有配置</option>
          </select>
        </label>
      </div>

      {/* Metro Pivot Tabs */}
      <div className="px-8 py-3 border-b border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center gap-6 flex-wrap">
        <button
          type="button"
          onClick={() => setTab('cross')}
          style={tab === 'cross' ? { borderBottomColor: 'var(--vivid-import)' } : undefined}
          className={`py-1.5 text-[14px] border-b-2 transition-colors flex items-center gap-1.5 rounded-none ${
            tab === 'cross'
              ? 'font-medium text-[var(--text-primary)]'
              : 'border-b-transparent font-light text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>从其他 AI 工具导入</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('github')}
          style={tab === 'github' ? { borderBottomColor: 'var(--vivid-import)' } : undefined}
          className={`py-1.5 text-[14px] border-b-2 transition-colors flex items-center gap-1.5 rounded-none ${
            tab === 'github'
              ? 'font-medium text-[var(--text-primary)]'
              : 'border-b-transparent font-light text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Github className="w-3.5 h-3.5" />
          <span>从 GitHub 仓库安装</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('zip')}
          style={tab === 'zip' ? { borderBottomColor: 'var(--vivid-import)' } : undefined}
          className={`py-1.5 text-[14px] border-b-2 transition-colors flex items-center gap-1.5 rounded-none ${
            tab === 'zip'
              ? 'font-medium text-[var(--text-primary)]'
              : 'border-b-transparent font-light text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FileArchive className="w-3.5 h-3.5" />
          <span>从本地 ZIP 安装</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        {tab === 'cross' && (
          <div className="max-w-5xl space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ['all', '全部来源'],
                    ['claude', 'Claude Code'],
                    ['codex', 'Codex CLI'],
                    ['cursor', 'Cursor'],
                    ['agents', '~/.agents'],
                  ] as const
                ).map(([k, label]) => {
                  const active = sourceFilter === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setSourceFilter(k)}
                      style={
                        active
                          ? { backgroundColor: 'var(--vivid-import)', color: '#FFFFFF' }
                          : undefined
                      }
                      className={`px-3 py-1.5 text-xs rounded-none transition-colors ${
                        active ? 'font-medium' : 'metro-btn'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={selectAllNew}
                  className="px-3 py-1.5 metro-btn text-xs flex items-center gap-1"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>全选未安装项</span>
                </button>
                <button
                  type="button"
                  onClick={() => void runScan()}
                  disabled={scanning}
                  className="px-3 py-1.5 metro-btn text-xs flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                  <span>重新扫描</span>
                </button>
                <button
                  type="button"
                  disabled={totalSelectedCross === 0 || importingCross}
                  onClick={() => void handleCrossImport()}
                  style={{ backgroundColor: 'var(--vivid-import)', color: '#FFFFFF' }}
                  className="px-4 py-1.5 text-xs font-medium hover:brightness-110 disabled:opacity-45 rounded-none"
                >
                  {importingCross ? '导入中...' : `确认导入 (${totalSelectedCross})`}
                </button>
              </div>
            </div>

            {/* MCP Section */}
            <div
              style={{ borderTop: '3px solid var(--vivid-mcp)' }}
              className="metro-panel overflow-hidden"
            >
              <div className="px-4 py-3 bg-[var(--panel-subtle)] border-b border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)]">
                发现的 MCP 服务 ({filteredMcps.length})
              </div>
              {filteredMcps.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-muted)]">
                  未扫描到可导入的 MCP 服务
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredMcps.map((m) => {
                    const checked = selMcps.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--panel-subtle)] cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleId(selMcps, m.id, setSelMcps)}
                            className="accent-[var(--vivid-mcp)]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-[var(--text-primary)]">
                                {m.name}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                                {m.sourceLabel}
                              </span>
                              <span
                                style={{ backgroundColor: 'var(--vivid-mcp)', color: '#FFFFFF' }}
                                className="text-[10px] px-1.5 py-0.5 font-mono uppercase"
                              >
                                {m.transport}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                              {m.config.command
                                ? `${m.config.command} ${(m.config.args || []).join(' ')}`
                                : m.config.url}
                            </div>
                          </div>
                        </div>
                        {m.alreadyExists && (
                          <span
                            style={{ backgroundColor: 'var(--accent-ok)', color: '#FFFFFF' }}
                            className="text-[11px] px-2 py-0.5 font-medium shrink-0"
                          >
                            已存在同名
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Skills Section */}
            <div
              style={{ borderTop: '3px solid var(--vivid-skills)' }}
              className="metro-panel overflow-hidden"
            >
              <div className="px-4 py-3 bg-[var(--panel-subtle)] border-b border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)]">
                发现的技能 ({filteredSkills.length})
              </div>
              {filteredSkills.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-muted)]">未扫描到可导入的技能</div>
              ) : (
                <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {filteredSkills.map((s) => {
                    const checked = selSkills.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--panel-subtle)] cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleId(selSkills, s.id, setSelSkills)}
                            className="accent-[var(--vivid-skills)]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[var(--text-primary)]">
                                {s.name}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                                {s.sourceLabel}
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                              {s.description || s.dirName}
                            </div>
                          </div>
                        </div>
                        {s.alreadyExists && (
                          <span
                            style={{ backgroundColor: 'var(--accent-ok)', color: '#FFFFFF' }}
                            className="text-[11px] px-2 py-0.5 font-medium shrink-0"
                          >
                            已存在同名
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Plugins Section */}
            {filteredPlugins.length > 0 && (
              <div
                style={{ borderTop: '3px solid var(--vivid-plugins)' }}
                className="metro-panel overflow-hidden"
              >
                <div className="px-4 py-3 bg-[var(--panel-subtle)] border-b border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)]">
                  发现的插件包 ({filteredPlugins.length})
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredPlugins.map((p) => (
                    <label
                      key={p.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--panel-subtle)] cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={selPlugins.includes(p.id)}
                          onChange={() => toggleId(selPlugins, p.id, setSelPlugins)}
                          className="accent-[var(--vivid-plugins)]"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)]">{p.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {p.description || p.dirName}
                          </div>
                        </div>
                      </div>
                      {p.alreadyExists && (
                        <span
                          style={{ backgroundColor: 'var(--accent-ok)', color: '#FFFFFF' }}
                          className="text-[11px] px-2 py-0.5 font-medium"
                        >
                          已存在
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'github' && (
          <div className="max-w-3xl space-y-4">
            <form onSubmit={handlePreviewGithub} className="flex gap-2">
              <input
                value={ghUrl}
                onChange={(e) => setGhUrl(e.target.value)}
                placeholder="输入 GitHub 仓库地址或 owner/repo，例如：vercel-labs/agent-skills"
                className="flex-1 px-3.5 py-2 text-xs metro-input"
              />
              <button
                type="submit"
                disabled={ghParsing}
                style={{ backgroundColor: 'var(--vivid-import)', color: '#FFFFFF' }}
                className="px-4 py-2 text-xs font-medium hover:brightness-110 disabled:opacity-50 rounded-none"
              >
                {ghParsing ? '拉取解析中...' : '解析仓库'}
              </button>
            </form>

            {ghItems.length > 0 && (
              <div
                style={{ borderTop: '3px solid var(--vivid-import)' }}
                className="metro-panel overflow-hidden"
              >
                <div className="px-4 py-3 bg-[var(--panel-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    识别到 {ghItems.length} 个可安装项（已选 {ghSel.length}）
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setGhSel(
                          ghSel.length === ghItems.length ? [] : ghItems.map((i) => i.id),
                        )
                      }
                      className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1"
                    >
                      {ghSel.length === ghItems.length ? (
                        <CheckSquare className="w-3.5 h-3.5" />
                      ) : (
                        <Square className="w-3.5 h-3.5" />
                      )}
                      <span>全选</span>
                    </button>
                    <button
                      type="button"
                      disabled={ghSel.length === 0 || ghInstalling}
                      onClick={() => void handleInstallGithub()}
                      className="px-3.5 py-1.5 metro-btn-primary text-xs font-medium disabled:opacity-50"
                    >
                      {ghInstalling ? '安装中...' : '安装选中项'}
                    </button>
                  </div>
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {ghItems.map((item) => (
                    <label
                      key={item.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--panel-subtle)] cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={ghSel.includes(item.id)}
                          onChange={() => toggleId(ghSel, item.id, setGhSel)}
                          className="accent-[var(--vivid-import)]"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-[var(--text-primary)]">
                              {item.name}
                            </span>
                            <span
                              style={{
                                backgroundColor:
                                  item.kind === 'plugin'
                                    ? 'var(--vivid-plugins)'
                                    : 'var(--vivid-skills)',
                                color: '#FFFFFF',
                              }}
                              className="text-[10px] px-1.5 py-0.5"
                            >
                              {item.kind === 'plugin' ? '插件' : '技能'}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--text-muted)]">
                              {item.relativePath}
                            </span>
                          </div>
                          {item.description && (
                            <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>
                      {item.alreadyExists && (
                        <span
                          style={{ backgroundColor: 'var(--accent-ok)', color: '#FFFFFF' }}
                          className="text-[11px] px-2 py-0.5 font-medium shrink-0"
                        >
                          已安装
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'zip' && (
          <div className="max-w-3xl space-y-4">
            <label className="block border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--vivid-import)] bg-[var(--panel-bg)] p-9 text-center cursor-pointer transition-colors rounded-none">
              <Upload className="w-6 h-6 text-[var(--vivid-import)] mx-auto" />
              <div className="mt-2.5 text-xs font-medium text-[var(--text-primary)]">
                {zipName ? `已选择：${zipName}` : '点击选择本地 .zip 插件或技能压缩包'}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                自动识别压缩包内含的 SKILL.md 与 plugin.json，安装前自动备份
              </div>
              <input
                type="file"
                accept=".zip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleZipFile(file);
                }}
              />
            </label>

            {zipItems.length > 0 && (
              <div
                style={{ borderTop: '3px solid var(--vivid-import)' }}
                className="metro-panel overflow-hidden"
              >
                <div className="px-4 py-3 bg-[var(--panel-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    识别到 {zipItems.length} 个可安装项（已选 {zipSel.length}）
                  </span>
                  <button
                    type="button"
                    disabled={zipSel.length === 0 || zipBusy}
                    onClick={() => void handleInstallZip()}
                    className="px-3.5 py-1.5 metro-btn-primary text-xs font-medium disabled:opacity-50"
                  >
                    {zipBusy ? '处理中...' : '安装选中项'}
                  </button>
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {zipItems.map((item) => (
                    <label
                      key={item.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--panel-subtle)] cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={zipSel.includes(item.id)}
                          onChange={() => toggleId(zipSel, item.id, setZipSel)}
                          className="accent-[var(--vivid-import)]"
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-[var(--text-primary)]">
                              {item.name}
                            </span>
                            <span
                              style={{
                                backgroundColor:
                                  item.kind === 'plugin'
                                    ? 'var(--vivid-plugins)'
                                    : 'var(--vivid-skills)',
                                color: '#FFFFFF',
                              }}
                              className="text-[10px] px-1.5 py-0.5"
                            >
                              {item.kind === 'plugin' ? '插件' : '技能'}
                            </span>
                          </div>
                          {item.description && (
                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>
                      {item.alreadyExists && (
                        <span
                          style={{ backgroundColor: 'var(--accent-ok)', color: '#FFFFFF' }}
                          className="text-[11px] px-2 py-0.5 font-medium"
                        >
                          已安装
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
