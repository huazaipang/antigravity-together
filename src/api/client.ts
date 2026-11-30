/**
 * @module src/api/client
 * Unified typed REST API client covering all three Antigravity Together domains:
 * Antigravity Hub, Metro Theme Studio, Star Companion Widget, and System Lifecycle.
 */

import type {
  BackupSnapshot,
  CrossToolScanResult,
  HooksResponse,
  ImportPreviewItem,
  McpProbeResult,
  McpServerConfig,
  McpServerItem,
  OverviewData,
  PetNotification,
  PetSettings,
  PetState,
  PluginItem,
  RulesSummary,
  ScopeInfo,
  SkillDetail,
  SkillItem,
  SuiteItem,
  SuitesResponse,
  ThemeSettings,
  ThemeState,
} from '../../shared/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) throw new Error(text);
    }
  }
  if (!res.ok) {
    const errMsg =
      (data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `请求失败 (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

function withScope(url: string, scopeId: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}scope=${encodeURIComponent(scopeId)}`;
}

export const api = {
  // System
  shutdownSuite: () => request<{ ok: boolean }>('/api/shutdown', { method: 'POST' }),

  // Scopes
  getScopes: () => request<{ scopes: ScopeInfo[] }>('/api/scopes'),
  addWorkspace: (projectPath: string, label?: string) =>
    request<{ scope: ScopeInfo; scopes: ScopeInfo[] }>('/api/scopes', {
      method: 'POST',
      body: JSON.stringify({ projectPath, label }),
    }),
  removeWorkspace: (id: string) =>
    request<{ scopes: ScopeInfo[] }>(`/api/scopes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Overview
  getOverview: (scopeId: string) =>
    request<OverviewData>(withScope('/api/overview', scopeId)),

  // Suites (Capability Bundles & Hot-Plug)
  getSuites: (scopeId: string) =>
    request<SuitesResponse>(withScope('/api/suites', scopeId)),
  toggleSuite: (scopeId: string, suiteId: string, enabled: boolean) =>
    request<{ items: SuiteItem[]; changedCount: number; skippedSharedPlugins: string[] }>(
      withScope(`/api/suites/${encodeURIComponent(suiteId)}/toggle`, scopeId),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),
  consolidateSuite: (scopeId: string, suiteId: string) =>
    request<{ created: PluginItem; items: SuiteItem[] }>(
      withScope(`/api/suites/${encodeURIComponent(suiteId)}/consolidate`, scopeId),
      { method: 'POST', body: JSON.stringify({}) },
    ),

  // Plugins
  getPlugins: (scopeId: string) =>
    request<{ items: PluginItem[] }>(withScope('/api/plugins', scopeId)),
  togglePlugin: (scopeId: string, dirName: string, enabled: boolean) =>
    request<{ items: PluginItem[] }>(
      withScope(`/api/plugins/${encodeURIComponent(dirName)}/toggle`, scopeId),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),
  deletePlugin: (scopeId: string, dirName: string) =>
    request<{ items: PluginItem[] }>(
      withScope(`/api/plugins/${encodeURIComponent(dirName)}`, scopeId),
      { method: 'DELETE' },
    ),
  packPlugin: (
    scopeId: string,
    payload: {
      dirName: string;
      displayName?: string;
      description?: string;
      skillDirs: string[];
      mcpNames: string[];
      ruleFiles: string[];
      moveItems: boolean;
    },
  ) =>
    request<{ created: PluginItem; items: PluginItem[] }>(
      withScope('/api/plugins/pack', scopeId),
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  // Skills
  getSkills: (scopeId: string) =>
    request<{ items: SkillItem[] }>(withScope('/api/skills', scopeId)),
  getSkillDetail: (
    scopeId: string,
    dirName: string,
    source: 'standalone' | 'plugin',
    pluginDir?: string,
  ) => {
    const params = new URLSearchParams({ scope: scopeId, source });
    if (pluginDir) params.set('pluginDir', pluginDir);
    return request<{ detail: SkillDetail }>(
      `/api/skills/${encodeURIComponent(dirName)}?${params.toString()}`,
    );
  },
  createSkill: (
    scopeId: string,
    payload: { dirName: string; name?: string; description: string; body?: string },
  ) =>
    request<{ detail: SkillDetail; items: SkillItem[] }>(
      withScope('/api/skills', scopeId),
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  saveSkill: (scopeId: string, dirName: string, content: string) =>
    request<{ detail: SkillDetail; items: SkillItem[] }>(
      withScope(`/api/skills/${encodeURIComponent(dirName)}`, scopeId),
      { method: 'PUT', body: JSON.stringify({ content }) },
    ),
  toggleSkill: (scopeId: string, dirName: string, enabled: boolean) =>
    request<{ items: SkillItem[] }>(
      withScope(`/api/skills/${encodeURIComponent(dirName)}/toggle`, scopeId),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),
  deleteSkill: (scopeId: string, dirName: string) =>
    request<{ items: SkillItem[] }>(
      withScope(`/api/skills/${encodeURIComponent(dirName)}`, scopeId),
      { method: 'DELETE' },
    ),
  togglePluginSkill: (scopeId: string, pluginDir: string, dirName: string, enabled: boolean) =>
    request<{ items: SkillItem[] }>(
      withScope(
        `/api/plugins/${encodeURIComponent(pluginDir)}/skills/${encodeURIComponent(dirName)}/toggle`,
        scopeId,
      ),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),

  // MCP
  getMcpServers: (scopeId: string) =>
    request<{ items: McpServerItem[]; rawActiveJson: string }>(
      withScope('/api/mcp', scopeId),
    ),
  upsertMcpServer: (
    scopeId: string,
    name: string,
    config: McpServerConfig,
    originalName?: string,
  ) =>
    request<{ items: McpServerItem[]; rawActiveJson: string }>(
      withScope('/api/mcp', scopeId),
      { method: 'POST', body: JSON.stringify({ name, config, originalName }) },
    ),
  saveRawMcpConfig: (scopeId: string, rawJson: string) =>
    request<{ items: McpServerItem[]; rawActiveJson: string }>(
      withScope('/api/mcp/raw', scopeId),
      { method: 'PUT', body: JSON.stringify({ rawJson }) },
    ),
  toggleMcpServer: (scopeId: string, name: string, enabled: boolean) =>
    request<{ items: McpServerItem[]; rawActiveJson: string }>(
      withScope(`/api/mcp/${encodeURIComponent(name)}/toggle`, scopeId),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),
  togglePluginMcpServer: (scopeId: string, pluginDir: string, name: string, enabled: boolean) =>
    request<{ items: McpServerItem[]; rawActiveJson: string }>(
      withScope(
        `/api/plugins/${encodeURIComponent(pluginDir)}/mcp/${encodeURIComponent(name)}/toggle`,
        scopeId,
      ),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),
  deleteMcpServer: (scopeId: string, name: string) =>
    request<{ items: McpServerItem[]; rawActiveJson: string }>(
      withScope(`/api/mcp/${encodeURIComponent(name)}`, scopeId),
      { method: 'DELETE' },
    ),
  probeMcpServer: (
    scopeId: string,
    name: string,
    source?: 'global' | 'plugin',
    pluginDir?: string,
  ) =>
    request<{ result: McpProbeResult }>(
      withScope(`/api/mcp/${encodeURIComponent(name)}/probe`, scopeId),
      { method: 'POST', body: JSON.stringify({ source, pluginDir }) },
    ),

  // Rules & Hooks
  getRules: (scopeId: string) =>
    request<RulesSummary>(withScope('/api/rules', scopeId)),
  saveRule: (scopeId: string, relativePath: string, content: string) =>
    request<RulesSummary>(withScope('/api/rules', scopeId), {
      method: 'PUT',
      body: JSON.stringify({ relativePath, content }),
    }),
  createRule: (scopeId: string, fileName: string, content: string) =>
    request<RulesSummary>(withScope('/api/rules', scopeId), {
      method: 'POST',
      body: JSON.stringify({ fileName, content }),
    }),
  deleteRule: (scopeId: string, relativePath: string) =>
    request<RulesSummary>(
      withScope(`/api/rules?relativePath=${encodeURIComponent(relativePath)}`, scopeId),
      { method: 'DELETE' },
    ),

  getHooks: (scopeId: string) =>
    request<HooksResponse>(withScope('/api/hooks', scopeId)),
  upsertHook: (scopeId: string, name: string, config: Record<string, unknown>) =>
    request<HooksResponse>(withScope('/api/hooks', scopeId), {
      method: 'POST',
      body: JSON.stringify({ name, config }),
    }),
  toggleHook: (scopeId: string, name: string, enabled: boolean) =>
    request<HooksResponse>(
      withScope(`/api/hooks/${encodeURIComponent(name)}/toggle`, scopeId),
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),
  saveRawHooks: (scopeId: string, rawJson: string) =>
    request<HooksResponse>(withScope('/api/hooks/raw', scopeId), {
      method: 'PUT',
      body: JSON.stringify({ rawJson }),
    }),
  deleteHook: (scopeId: string, name: string) =>
    request<HooksResponse>(
      withScope(`/api/hooks/${encodeURIComponent(name)}`, scopeId),
      { method: 'DELETE' },
    ),

  // Importer
  scanCrossTool: (scopeId: string) =>
    request<CrossToolScanResult>(withScope('/api/import/cross-tool/scan', scopeId)),
  applyCrossToolImport: (
    scopeId: string,
    payload: {
      skillIds: string[];
      mcpIds: string[];
      pluginIds: string[];
      conflictPolicy: 'skip' | 'overwrite' | 'rename';
    },
  ) =>
    request<{ importedSkills: number; importedMcps: number; importedPlugins: number; skipped: number }>(
      withScope('/api/import/cross-tool/apply', scopeId),
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  previewGithub: (scopeId: string, url: string) =>
    request<{ items: ImportPreviewItem[] }>(
      withScope('/api/import/github/preview', scopeId),
      { method: 'POST', body: JSON.stringify({ url }) },
    ),
  installGithub: (
    scopeId: string,
    payload: { url: string; itemIds: string[]; conflictPolicy: 'skip' | 'overwrite' | 'rename' },
  ) =>
    request<{ installed: number; skipped: number }>(
      withScope('/api/import/github/install', scopeId),
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  previewZip: (scopeId: string, base64: string, fileName?: string) =>
    request<{ items: ImportPreviewItem[] }>(
      withScope('/api/import/zip/preview', scopeId),
      { method: 'POST', body: JSON.stringify({ base64, fileName }) },
    ),
  installZip: (
    scopeId: string,
    payload: {
      base64: string;
      itemIds: string[];
      conflictPolicy: 'skip' | 'overwrite' | 'rename';
      fileName?: string;
    },
  ) =>
    request<{ installed: number; skipped: number }>(
      withScope('/api/import/zip/install', scopeId),
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  // Backups
  getBackups: (scopeId: string) =>
    request<{ items: BackupSnapshot[] }>(withScope('/api/backups', scopeId)),
  createBackup: (scopeId: string, reason?: string) =>
    request<{ snapshot: BackupSnapshot; items: BackupSnapshot[] }>(
      withScope('/api/backups', scopeId),
      { method: 'POST', body: JSON.stringify({ reason }) },
    ),
  restoreBackup: (scopeId: string, id: string) =>
    request<{ snapshot: BackupSnapshot; items: BackupSnapshot[] }>(
      withScope(`/api/backups/${encodeURIComponent(id)}/restore`, scopeId),
      { method: 'POST', body: JSON.stringify({}) },
    ),

  // Pillar 2: Metro Theme Studio
  getThemeState: () => request<ThemeState>('/api/theme/state'),
  getThemeHostPayload: () => request<{ installSource: string }>('/api/theme/host-payload.json'),
  patchThemeSettings: (patch: Partial<ThemeSettings>) =>
    request<ThemeState>('/api/theme/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  toggleTheme: (enabled: boolean) =>
    request<ThemeState>('/api/theme/toggle', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),
  takeoverTheme: () =>
    request<ThemeState>('/api/theme/takeover', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  resetTheme: () =>
    request<ThemeState>('/api/theme/reset', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  undoTheme: () =>
    request<ThemeState>('/api/theme/undo', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  saveCustomPalette: (payload: {
    id: string;
    name: string;
    subtitle?: string;
    mode?: 'light' | 'dark';
    colors: Record<string, string>;
  }) =>
    request<ThemeState>('/api/theme/palettes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Pillar 3: Star Companion Widget
  getPetState: () => request<PetState>('/api/pet/state'),
  patchPetSettings: (patch: Partial<PetSettings>) =>
    request<PetState>('/api/pet/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  launchPet: () =>
    request<PetState>('/api/pet/launch', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  stopPet: () =>
    request<PetState>('/api/pet/stop', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  sendPetCommand: (command: string, payload?: unknown) =>
    request<PetState>('/api/pet/command', {
      method: 'POST',
      body: JSON.stringify({ command, payload }),
    }),
  sendPetPointer: (action: 'press' | 'release' | 'pet') =>
    request<PetState>('/api/pet/pointer', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  notifyPet: (payload: {
    title: string;
    body: string;
    detail?: string;
    expression?: 'proud' | 'crying' | null;
  }) =>
    request<{ ok: boolean; notification: PetNotification | null }>('/api/pet/notify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPetAudio: (type: 'press' | 'release', audition = false) =>
    request<{ asset: { url: string; effectiveVolume: number; gain: number } | null }>(
      `/api/pet/audio/${type}${audition ? '?audition=1' : ''}`,
    ),
};
