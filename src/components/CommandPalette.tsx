/**
 * @module src/components/CommandPalette
 * Global `Ctrl+K` quick-search modal spanning Hub items (plugins, skills, MCP, rules),
 * Metro Theme Studio palettes, and instant cross-module actions.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Blocks,
  Sparkles,
  Plug,
  ScrollText,
  Palette,
  Cat,
  X,
} from 'lucide-react';
import type {
  McpServerItem,
  PluginItem,
  RuleItem,
  SkillItem,
  ThemePalette,
} from '../../shared/types';

export type NavTab =
  | 'overview'
  | 'theme'
  | 'pet'
  | 'suites'
  | 'plugins'
  | 'skills'
  | 'mcp'
  | 'rules'
  | 'import'
  | 'backups';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  plugins: PluginItem[];
  skills: SkillItem[];
  mcps: McpServerItem[];
  rules: RuleItem[];
  palettes: ThemePalette[];
  onNavigate: (tab: NavTab, selectKey?: string) => void;
  onSelectThemePalette: (paletteId: string) => void;
}

const ICON_BG: Record<'plugin' | 'skill' | 'mcp' | 'rule' | 'palette' | 'pet', string> = {
  plugin: 'var(--vivid-plugins)',
  skill: 'var(--vivid-skills)',
  mcp: 'var(--vivid-mcp)',
  rule: 'var(--vivid-rules)',
  palette: 'var(--vivid-theme)',
  pet: 'var(--vivid-pet)',
};

export function CommandPalette({
  open,
  onClose,
  plugins,
  skills,
  mcps,
  rules,
  palettes,
  onNavigate,
  onSelectThemePalette,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      id: string;
      tab: NavTab;
      selectKey?: string;
      paletteId?: string;
      kindLabel: string;
      title: string;
      subtitle: string;
      enabled?: boolean;
      icon: 'plugin' | 'skill' | 'mcp' | 'rule' | 'palette' | 'pet';
    }> = [];

    if (!q || '桌宠 猫娘 pet 额度 悬浮'.includes(q)) {
      list.push({
        id: 'quick:pet',
        tab: 'pet',
        kindLabel: '快捷入口',
        title: '星语桌宠挂件控制台',
        subtitle: '唤出桌面挂件 · 查看 5h/周额度 · 音效与气泡配置',
        icon: 'pet',
      });
    }

    if (!q || '皮肤 主题 磁贴 theme metro'.includes(q)) {
      list.push({
        id: 'quick:theme',
        tab: 'theme',
        kindLabel: '快捷入口',
        title: 'Antigravity 磁贴皮肤工坊',
        subtitle: '热插拔皮肤开关 · 7 套艺术色盘 · 实时仿真预览',
        icon: 'palette',
      });
    }

    for (const pal of palettes) {
      if (
        !q ||
        pal.name.toLowerCase().includes(q) ||
        pal.subtitle.toLowerCase().includes(q) ||
        pal.id.toLowerCase().includes(q)
      ) {
        list.push({
          id: `palette:${pal.id}`,
          tab: 'theme',
          paletteId: pal.id,
          kindLabel: pal.mode === 'light' ? '皮肤配色 · 浅色' : '皮肤配色 · 深色',
          title: pal.name,
          subtitle: pal.subtitle || pal.id,
          icon: 'palette',
        });
      }
    }

    for (const p of plugins) {
      if (
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      ) {
        list.push({
          id: `plugin:${p.dirName}`,
          tab: 'plugins',
          selectKey: p.dirName,
          kindLabel: '插件包',
          title: p.displayName || p.name,
          subtitle: p.description || p.dirName,
          enabled: p.enabled,
          icon: 'plugin',
        });
      }
    }

    for (const s of skills) {
      if (
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      ) {
        list.push({
          id: `skill:${s.source}:${s.pluginDir || ''}:${s.dirName}`,
          tab: 'skills',
          selectKey: `${s.source}:${s.pluginDir || ''}:${s.dirName}`,
          kindLabel: s.source === 'plugin' ? `技能 · ${s.pluginDir}` : '技能',
          title: s.name,
          subtitle: s.description || s.dirName,
          enabled: s.enabled,
          icon: 'skill',
        });
      }
    }

    for (const m of mcps) {
      if (
        !q ||
        m.name.toLowerCase().includes(q) ||
        (m.command || m.url || '').toLowerCase().includes(q)
      ) {
        list.push({
          id: `mcp:${m.source}:${m.pluginDir || ''}:${m.name}`,
          tab: 'mcp',
          selectKey: `${m.source}:${m.pluginDir || ''}:${m.name}`,
          kindLabel: m.transport === 'http' ? 'MCP · HTTP' : 'MCP · Stdio',
          title: m.name,
          subtitle: m.command ? `${m.command} ${(m.args || []).join(' ')}` : m.url || '',
          enabled: m.enabled,
          icon: 'mcp',
        });
      }
    }

    for (const r of rules) {
      if (
        !q ||
        r.fileName.toLowerCase().includes(q) ||
        r.relativePath.toLowerCase().includes(q)
      ) {
        list.push({
          id: r.id,
          tab: 'rules',
          selectKey: r.id,
          kindLabel: '规则',
          title: r.fileName,
          subtitle: r.relativePath,
          icon: 'rule',
        });
      }
    }

    return list.slice(0, 24);
  }, [query, plugins, skills, mcps, rules, palettes]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl metro-modal shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--panel-elevated)]">
          <Search className="w-4 h-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="全局速搜：皮肤配色、星语桌宠、插件、技能、MCP 或规则..."
            className="flex-1 text-sm bg-transparent outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded-none"
            aria-label="关闭搜索"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              没有匹配的结果，试试换个关键词
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.paletteId) {
                    onSelectThemePalette(item.paletteId);
                  }
                  onNavigate(item.tab, item.selectKey);
                  onClose();
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-[var(--panel-elevated)] flex items-center gap-3 transition-colors rounded-none"
              >
                <span
                  style={{ backgroundColor: ICON_BG[item.icon], color: '#FFFFFF' }}
                  className="w-7 h-7 rounded-none flex items-center justify-center shrink-0"
                >
                  {item.icon === 'plugin' && <Blocks className="w-3.5 h-3.5" />}
                  {item.icon === 'skill' && <Sparkles className="w-3.5 h-3.5" />}
                  {item.icon === 'mcp' && <Plug className="w-3.5 h-3.5" />}
                  {item.icon === 'rule' && <ScrollText className="w-3.5 h-3.5" />}
                  {item.icon === 'palette' && <Palette className="w-3.5 h-3.5" />}
                  {item.icon === 'pet' && <Cat className="w-3.5 h-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded-none bg-[var(--panel-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {item.kindLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] truncate">{item.subtitle}</p>
                </div>
                {item.enabled !== undefined && (
                  <span
                    className={`w-2 h-2 rounded-none shrink-0 ${
                      item.enabled ? 'bg-[var(--accent-ok)]' : 'bg-[var(--accent-warn)]'
                    }`}
                  />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
