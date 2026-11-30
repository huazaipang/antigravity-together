import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  Plus,
  Save,
  ScrollText,
  Trash2,
  Webhook,
} from 'lucide-react';
import type { HookItem, HooksResponse, RulesSummary } from '../../shared/types';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { Drawer } from '../components/Drawer';
import { MetroTile } from '../components/MetroTile';

interface RulesHooksViewProps {
  rulesSummary: RulesSummary | null;
  hooksData: HooksResponse | null;
  selectedKey?: string;
  onClearSelectedKey?: () => void;
  onSaveRule: (relativePath: string, content: string) => Promise<void>;
  onCreateRule: (fileName: string, content: string) => Promise<void>;
  onDeleteRule: (relativePath: string) => Promise<void>;
  onToggleHook: (name: string, enabled: boolean) => Promise<void>;
  onSaveRawHooks: (rawJson: string) => Promise<void>;
  onDeleteHook: (name: string) => Promise<void>;
}

export function RulesHooksView({
  rulesSummary,
  hooksData,
  selectedKey,
  onClearSelectedKey,
  onSaveRule,
  onCreateRule,
  onDeleteRule,
  onToggleHook,
  onSaveRawHooks,
  onDeleteHook,
}: RulesHooksViewProps) {
  const [subTab, setSubTab] = useState<'rules' | 'hooks'>('rules');
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [ruleDraft, setRuleDraft] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  const [createRuleOpen, setCreateRuleOpen] = useState(false);
  const [newRuleFile, setNewRuleFile] = useState('');
  const [newRuleContent, setNewRuleContent] = useState('');
  const [creatingRule, setCreatingRule] = useState(false);

  const [selectedHook, setSelectedHook] = useState<HookItem | null>(null);
  const [rawHooksOpen, setRawHooksOpen] = useState(false);
  const [rawHooksDraft, setRawHooksDraft] = useState('');
  const [savingHooks, setSavingHooks] = useState(false);

  useEffect(() => {
    if (selectedKey) {
      setSubTab('rules');
      setSelectedRuleId(selectedKey);
      onClearSelectedKey?.();
    }
  }, [selectedKey, onClearSelectedKey]);

  const rules = rulesSummary?.items || [];
  const selectedRule = useMemo(
    () => rules.find((r) => r.id === selectedRuleId) || rules[0] || null,
    [rules, selectedRuleId],
  );

  useEffect(() => {
    if (selectedRule) {
      setRuleDraft(selectedRule.content || '');
    }
  }, [selectedRule?.id, selectedRule?.content]);

  const handleSaveRule = async () => {
    if (!selectedRule || !selectedRule.editable) return;
    setSavingRule(true);
    try {
      await onSaveRule(selectedRule.relativePath, ruleDraft);
    } finally {
      setSavingRule(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleFile.trim()) return;
    setCreatingRule(true);
    try {
      await onCreateRule(
        newRuleFile.trim(),
        newRuleContent.trim() || `# ${newRuleFile.trim()}\n\n在此编写行为规范或项目约束。\n`,
      );
      setCreateRuleOpen(false);
      setNewRuleFile('');
      setNewRuleContent('');
    } finally {
      setCreatingRule(false);
    }
  };

  const hooks = hooksData?.items || [];

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Metro Header + Pivot Tabs */}
      <div className="px-8 pt-6 pb-4 border-b border-[var(--border-subtle)] flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-light tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
            规则与生命周期钩子
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
            管理 GEMINI.md / rules/*.md 规范并监测 20,000 Token 预算，控制 hooks.json 自动化脚本
          </p>
        </div>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setSubTab('rules')}
            style={subTab === 'rules' ? { borderBottomColor: 'var(--vivid-rules)' } : undefined}
            className={`pb-1.5 text-[15px] border-b-2 transition-colors flex items-center gap-1.5 rounded-none ${
              subTab === 'rules'
                ? 'font-medium text-[var(--text-primary)]'
                : 'border-b-transparent font-light text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ScrollText className="w-4 h-4" />
            <span>规则 ({rules.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('hooks')}
            style={subTab === 'hooks' ? { borderBottomColor: 'var(--vivid-rules)' } : undefined}
            className={`pb-1.5 text-[15px] border-b-2 transition-colors flex items-center gap-1.5 rounded-none ${
              subTab === 'hooks'
                ? 'font-medium text-[var(--text-primary)]'
                : 'border-b-transparent font-light text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Webhook className="w-4 h-4" />
            <span>钩子 ({hooks.length})</span>
          </button>
        </div>
      </div>

      {subTab === 'rules' ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Rules Column */}
          <div className="w-80 shrink-0 border-r border-[var(--border-subtle)] flex flex-col bg-[var(--panel-subtle)]">
            {rulesSummary && (
              <div className="p-3.5 border-b border-[var(--border-subtle)]">
                <MetroTile
                  bg="var(--tile-rules)"
                  accentLeft="var(--vivid-rules)"
                  motif="rings"
                  className="p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">上下文预算</span>
                    <span className="tabular-nums text-[var(--tile-fg-soft)]">
                      ~{rulesSummary.totalEstimatedTokens.toLocaleString()} / 20,000
                    </span>
                  </div>
                  <div
                    style={{ backgroundColor: 'var(--tile-bar-track)' }}
                    className="h-1.5 rounded-none overflow-hidden"
                  >
                    <div
                      className="h-full rounded-none"
                      style={{
                        width: `${Math.min(100, rulesSummary.budgetPercent)}%`,
                        backgroundColor:
                          rulesSummary.budgetPercent >= 85
                            ? 'var(--accent-warn)'
                            : 'var(--tile-bar-fill)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--tile-fg-soft)]">
                    <span>单文件建议 &le; 24 KB</span>
                    <button
                      type="button"
                      onClick={() => setCreateRuleOpen(true)}
                      style={{ backgroundColor: 'var(--vivid-rules)', color: '#FFFFFF' }}
                      className="px-2 py-0.5 font-medium flex items-center gap-1 hover:brightness-110 transition-all"
                    >
                      <Plus className="w-3 h-3" />
                      <span>新建规则</span>
                    </button>
                  </div>
                </MetroTile>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
              {rules.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  暂无规则文件
                </div>
              ) : (
                rules.map((r) => {
                  const active = selectedRule?.id === r.id;
                  return (
                    <MetroTile
                      key={r.id}
                      bg="var(--tile-rules)"
                      muted={!active}
                      accentLeft="var(--vivid-rules)"
                      selected={active}
                      onClick={() => setSelectedRuleId(r.id)}
                      className="p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold truncate">{r.fileName}</span>
                        {r.overFileLimit && (
                          <span
                            title="超过 24KB 限制，超出部分会被截断"
                            className="shrink-0"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-[var(--accent-warn)]" />
                          </span>
                        )}
                      </div>
                      <div
                        className={`mt-1 flex items-center justify-between text-[11px] ${
                          active ? 'text-[var(--tile-fg-soft)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        <span className="truncate">
                          {r.source === 'plugin' ? `插件 · ${r.pluginDir}` : r.relativePath}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {(r.sizeBytes / 1024).toFixed(1)} KB
                        </span>
                      </div>
                    </MetroTile>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Rule Editor */}
          <div className="flex-1 flex flex-col min-w-0 bg-[var(--panel-bg)]">
            {selectedRule ? (
              <>
                <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-light text-[var(--text-primary)]">
                        {selectedRule.fileName}
                      </span>
                      {!selectedRule.editable && (
                        <span className="text-[11px] px-1.5 py-0.5 bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          来自插件（只读）
                        </span>
                      )}
                      {selectedRule.overFileLimit && (
                        <span
                          style={{ backgroundColor: 'var(--accent-warn)', color: '#FFFFFF' }}
                          className="text-[11px] px-1.5 py-0.5 font-medium"
                        >
                          已超过 24 KB 体积上限
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono tabular-nums">
                      {selectedRule.relativePath} · ~{selectedRule.estimatedTokens} tokens
                    </div>
                  </div>

                  {selectedRule.editable && (
                    <div className="flex items-center gap-2 shrink-0">
                      {selectedRule.source === 'rules-dir' && (
                        <button
                          type="button"
                          onClick={() => void onDeleteRule(selectedRule.relativePath)}
                          className="p-1.5 border border-[var(--accent-danger)] text-[var(--accent-danger)] hover:bg-[var(--accent-danger)] hover:text-white transition-colors rounded-none"
                          title="删除规则文件"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingRule}
                        onClick={() => void handleSaveRule()}
                        style={{ backgroundColor: 'var(--vivid-rules)', color: '#FFFFFF' }}
                        className="px-3.5 py-1.5 text-xs font-medium hover:brightness-110 flex items-center gap-1.5 disabled:opacity-50 rounded-none"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingRule ? '保存中...' : '保存修改'}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex-1 p-5 overflow-hidden">
                  <textarea
                    readOnly={!selectedRule.editable}
                    value={ruleDraft}
                    onChange={(e) => setRuleDraft(e.target.value)}
                    className="w-full h-full p-4 metro-input font-mono text-xs leading-relaxed resize-none"
                  />
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
                请在左侧选择一个规则文件查看或编辑
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto px-8 py-6">
            <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
              <div className="text-[13px] text-[var(--text-secondary)]">
                钩子会在 Agent 会话启动、工具调用前后自动运行指定脚本。
              </div>
              <button
                type="button"
                onClick={() => {
                  setRawHooksDraft(hooksData?.rawJson || '{}');
                  setRawHooksOpen(true);
                }}
                className="px-3 py-1.5 metro-btn text-xs font-medium flex items-center gap-1.5"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>编辑 hooks.json</span>
              </button>
            </div>

            {hooks.length === 0 ? (
              <div className="py-16 text-center border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">
                当前作用域还没有配置生命周期钩子，可点击右上角「编辑 hooks.json」添加。
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {hooks.map((h) => {
                  const active = h.enabled;
                  return (
                    <MetroTile
                      key={`${h.source}:${h.pluginDir || ''}:${h.name}`}
                      bg="var(--tile-rules)"
                      muted={!active}
                      accentLeft={active ? 'var(--vivid-rules)' : 'var(--accent-warn)'}
                      motif={active ? 'rings' : 'none'}
                      selected={selectedHook?.name === h.name && selectedHook?.source === h.source}
                      onClick={() => setSelectedHook(h)}
                      className="min-h-[132px] p-5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold truncate">{h.name}</div>
                          {h.source === 'plugin' && (
                            <span
                              className={`mt-1 inline-block text-[10px] px-1.5 py-0.5 ${
                                active
                                  ? 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                                  : 'bg-[var(--panel-subtle)] text-[var(--text-secondary)]'
                              }`}
                            >
                              来自插件 {h.pluginDir}
                            </span>
                          )}
                        </div>
                        {h.editable ? (
                          <ToggleSwitch
                            checked={h.enabled}
                            onColoredTile={h.enabled}
                            onChange={(next) => void onToggleHook(h.name, next)}
                          />
                        ) : (
                          <span
                            className={`text-[11px] ${
                              active ? 'text-[var(--tile-fg-soft)]' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            随插件
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {h.events.map((ev) => (
                          <span
                            key={ev}
                            className={`text-[11px] px-2 py-0.5 font-mono ${
                              active
                                ? 'bg-[var(--tile-chip-bg)] text-[var(--tile-fg)]'
                                : 'bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {ev}
                          </span>
                        ))}
                      </div>
                    </MetroTile>
                  );
                })}
              </div>
            )}
          </div>

          <Drawer
            open={Boolean(selectedHook)}
            title={selectedHook?.name || ''}
            subtitle={
              selectedHook?.source === 'plugin'
                ? `来自插件 ${selectedHook.pluginDir}`
                : '全局 hooks.json'
            }
            accentColor="var(--vivid-rules)"
            onClose={() => setSelectedHook(null)}
            footer={
              selectedHook?.editable ? (
                <button
                  type="button"
                  onClick={() => {
                    const name = selectedHook.name;
                    setSelectedHook(null);
                    void onDeleteHook(name);
                  }}
                  className="px-3 py-1.5 text-xs border border-[var(--accent-danger)] text-[var(--accent-danger)] hover:bg-[var(--accent-danger)] hover:text-white transition-colors rounded-none"
                >
                  删除钩子
                </button>
              ) : undefined
            }
          >
            {selectedHook && (
              <pre className="p-3 border border-[var(--border-subtle)] bg-[var(--input-bg)] font-mono text-[11px] text-[var(--text-primary)] whitespace-pre-wrap">
                {JSON.stringify(selectedHook.config, null, 2)}
              </pre>
            )}
          </Drawer>
        </div>
      )}

      {/* Create Rule Modal */}
      {createRuleOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setCreateRuleOpen(false)}
        >
          <form
            onSubmit={handleCreateRule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg metro-modal p-5 shadow-2xl space-y-4 text-xs"
          >
            <h3 className="text-lg font-light text-[var(--text-primary)]">
              新建规则文件 (rules/*.md)
            </h3>
            <div>
              <label className="block font-medium text-[var(--text-primary)] mb-1">
                文件名 *
              </label>
              <input
                required
                value={newRuleFile}
                onChange={(e) => setNewRuleFile(e.target.value)}
                placeholder="例如：typescript-style.md"
                className="w-full px-3 py-1.5 metro-input"
              />
            </div>
            <div>
              <label className="block font-medium text-[var(--text-primary)] mb-1">
                规则正文
              </label>
              <textarea
                rows={7}
                value={newRuleContent}
                onChange={(e) => setNewRuleContent(e.target.value)}
                placeholder="输入给 Agent 的开发规范或注意事项..."
                className="w-full p-3 metro-input font-mono"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateRuleOpen(false)}
                className="px-3.5 py-1.5 metro-btn"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={creatingRule}
                className="px-4 py-1.5 metro-btn-primary font-medium"
              >
                {creatingRule ? '创建中...' : '创建规则'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Raw hooks.json Modal */}
      {rawHooksOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setRawHooksOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl metro-modal p-5 shadow-2xl space-y-3"
          >
            <h3 className="text-lg font-light text-[var(--text-primary)]">编辑原始 hooks.json</h3>
            <textarea
              rows={16}
              value={rawHooksDraft}
              onChange={(e) => setRawHooksDraft(e.target.value)}
              className="w-full p-3 metro-input font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRawHooksOpen(false)}
                className="px-3.5 py-1.5 text-xs metro-btn"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingHooks}
                onClick={async () => {
                  setSavingHooks(true);
                  try {
                    await onSaveRawHooks(rawHooksDraft);
                    setRawHooksOpen(false);
                  } finally {
                    setSavingHooks(false);
                  }
                }}
                className="px-4 py-1.5 text-xs metro-btn-primary font-medium"
              >
                {savingHooks ? '保存中...' : '保存 hooks.json'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
