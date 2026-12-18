/**
 * @module shared/types
 * Shared TypeScript domain contracts between the Express backend (`server/`) and
 * React frontend (`src/`). Covers all three pillars of Antigravity Together:
 * 1. Antigravity Hub (scopes, suites, plugins, skills, MCP, rules, hooks, backups)
 * 2. Metro Theme Studio (palettes, CSS layers, CDP host status, live settings)
 * 3. Star Companion Widget (telemetry, quota, ledger, audio presets, overlay runtime)
 */

// ============================================================================
// Pillar 1: Antigravity Hub (Plugins, Suites, Skills, MCP, Rules, Backups)
// ============================================================================

export interface ScopeInfo {
  id: string;
  label: string;
  type: 'global' | 'workspace';
  rootPath: string;
  configDir: string;
  exists: boolean;
}

export interface PluginSkillRef {
  dirName: string;
  name: string;
  description: string;
  path: string;
}

export interface PluginRuleRef {
  fileName: string;
  relativePath: string;
  sizeBytes: number;
}

export interface PluginItem {
  dirName: string;
  name: string;
  displayName?: string;
  version?: string;
  description?: string;
  author?: string | { name?: string; url?: string };
  repository?: string | { type?: string; url?: string };
  homepage?: string;
  keywords?: string[];
  enabled: boolean;
  isBuiltin: boolean;
  installedFrom?: Record<string, unknown>;
  path: string;
  skills: PluginSkillRef[];
  mcpServers: string[];
  rules: PluginRuleRef[];
  hasHooks: boolean;
}

export interface SkillItem {
  dirName: string;
  name: string;
  description: string;
  enabled: boolean;
  source: 'standalone' | 'plugin';
  pluginDir?: string;
  path: string;
  hasScripts: boolean;
  hasReferences: boolean;
  hasExamples: boolean;
  sizeBytes: number;
  updatedAt: string;
}

export interface SkillDetail extends SkillItem {
  content: string;
  files: Array<{
    relativePath: string;
    sizeBytes: number;
    isDirectory: boolean;
  }>;
}

export interface McpServerConfig {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  serverUrl?: string;
  headers?: Record<string, string>;
  [key: string]: unknown;
}

export interface McpServerItem {
  name: string;
  transport: 'stdio' | 'http';
  enabled: boolean;
  source: 'global' | 'plugin';
  pluginDir?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  rawConfig: McpServerConfig;
  disabledAt?: string;
}

export interface McpProbeTool {
  name: string;
  description?: string;
}

export interface McpProbeResult {
  ok: boolean;
  transport: 'stdio' | 'http';
  commandFound?: boolean;
  resolvedPath?: string;
  latencyMs: number;
  serverInfo?: { name?: string; version?: string };
  tools: McpProbeTool[];
  warning?: string;
  error?: string;
}

export interface RuleItem {
  id: string;
  fileName: string;
  relativePath: string;
  source: 'root' | 'rules-dir' | 'plugin';
  pluginDir?: string;
  editable: boolean;
  sizeBytes: number;
  estimatedTokens: number;
  overFileLimit: boolean;
  isBuiltinPlugin?: boolean;
  content?: string;
}

export interface RulesSummary {
  items: RuleItem[];
  totalBytes: number;
  totalEstimatedTokens: number;
  tokenBudget: number;
  fileByteLimit: number;
  budgetPercent: number;
}

export interface HookItem {
  name: string;
  enabled: boolean;
  events: string[];
  source: 'root' | 'plugin';
  pluginDir?: string;
  editable: boolean;
  config: Record<string, unknown>;
}

export interface HooksResponse {
  items: HookItem[];
  rawJson: string;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  files: string[];
  sizeBytes: number;
}

export type CrossToolSource = 'claude' | 'codex' | 'cursor' | 'agents';

export interface CrossToolSkillItem {
  id: string;
  kind: 'skill';
  sourceTool: CrossToolSource;
  sourceLabel: string;
  dirName: string;
  name: string;
  description: string;
  sourcePath: string;
  alreadyExists: boolean;
}

export interface CrossToolMcpItem {
  id: string;
  kind: 'mcp';
  sourceTool: CrossToolSource;
  sourceLabel: string;
  name: string;
  transport: 'stdio' | 'http';
  config: McpServerConfig;
  sourcePath: string;
  alreadyExists: boolean;
}

export interface CrossToolPluginItem {
  id: string;
  kind: 'plugin';
  sourceTool: CrossToolSource;
  sourceLabel: string;
  dirName: string;
  name: string;
  description: string;
  sourcePath: string;
  alreadyExists: boolean;
}

export interface CrossToolScanResult {
  skills: CrossToolSkillItem[];
  mcpServers: CrossToolMcpItem[];
  plugins: CrossToolPluginItem[];
  scannedPaths: Array<{ tool: CrossToolSource; label: string; path: string; exists: boolean }>;
}

export interface ImportPreviewItem {
  id: string;
  kind: 'plugin' | 'skill';
  dirName: string;
  name: string;
  description: string;
  relativePath: string;
  alreadyExists: boolean;
}

export interface OverviewData {
  scope: ScopeInfo;
  counts: {
    pluginsTotal: number;
    pluginsEnabled: number;
    pluginsBuiltin: number;
    skillsTotal: number;
    skillsActive: number;
    skillsVaulted: number;
    skillsPlugin: number;
    mcpTotal: number;
    mcpActive: number;
    mcpVaulted: number;
    mcpPlugin: number;
    rulesCount: number;
    hooksCount: number;
    backupsCount: number;
  };
  rulesBudget: {
    totalEstimatedTokens: number;
    tokenBudget: number;
    budgetPercent: number;
  };
  recentBackups: BackupSnapshot[];
}

export type SuiteCategory =
  | 'office'
  | 'reverse'
  | 'automation'
  | 'design'
  | 'creative3d'
  | 'dev'
  | 'communication'
  | 'other';

export type SuiteRecommendation = 'keep-on' | 'on-demand' | 'optional' | 'redundant';

export type SuitePackagingStatus =
  | 'native-plugin'
  | 'mixed'
  | 'loose-bundle'
  | 'single-mcp'
  | 'builtin-plugin';

export interface SuiteMemberItem {
  kind: 'plugin' | 'skill' | 'mcp' | 'rule';
  id: string;
  name: string;
  friendlyLabel: string;
  friendlyDesc: string;
  source: 'standalone' | 'global' | 'plugin' | 'builtin';
  pluginDir?: string;
  enabled: boolean;
  canToggleIndividually: boolean;
  sharedPluginWarning?: string;
}

export interface SuiteConsolidateSuggestion {
  suggestedDirName: string;
  suggestedDisplayName: string;
  description: string;
  skillDirs: string[];
  mcpNames: string[];
  ruleFiles: string[];
}

export interface SuiteItem {
  id: string;
  title: string;
  tagline: string;
  summary: string;
  whenToUse: string;
  recommendation: SuiteRecommendation;
  recommendationLabel: string;
  category: SuiteCategory;
  colorToken: string;
  cliDeps: string[];
  hotPlugEffect: string;
  packagingStatus: SuitePackagingStatus;
  packagingLabel: string;
  status: 'active' | 'partial' | 'inactive';
  enabledCount: number;
  totalCount: number;
  toggleableCount: number;
  hasSharedPluginMembers: boolean;
  sharedPluginDirs: string[];
  canConsolidate: boolean;
  consolidateSuggestion?: SuiteConsolidateSuggestion;
  members: SuiteMemberItem[];
}

export interface SuitesResponse {
  items: SuiteItem[];
  hotPlugGuide: {
    agyAvailable: boolean;
    agyPath?: string;
  };
}

// ============================================================================
// Pillar 2: Metro Theme Studio (Reversible CDP Host Skinning)
// ============================================================================

export type ThemeBackdropPattern =
  | 'fluent-grid'
  | 'win8-horizon'
  | 'future-prism'
  | 'christmas-festive'
  | 'bauhaus-blocks'
  | 'mondrian-grid'
  | 'metro-mosaic'
  | 'none';

export type ThemeChatMode = 'tiled' | 'clean';

export interface ThemePalette {
  id: string;
  name: string;
  subtitle: string;
  mode: 'light' | 'dark';
  category?: 'modern' | 'art';
  author: string;
  colors: Record<string, string>;
}

export interface ThemeModuleItem {
  id: string;
  filename: string;
  title: string;
  description: string;
  locked: boolean;
  enabled: boolean;
}

export interface ThemeSettings {
  enabled: boolean;
  paletteId: string;
  customColors: Record<string, string>;
  tileRadius: number;
  tileGap: number;
  chatMode: ThemeChatMode;
  backdropPattern: ThemeBackdropPattern;
  backdropOpacity: number;
  tileStripeWidth: number;
  hostPort: number | null;
  disabledModules: string[];
}

export interface ThemeHostStatus {
  connected: boolean;
  applied: boolean;
  foreignOwner: boolean;
  coexistingDreamSkin: boolean;
  port: number | null;
  message: string;
}

export interface ThemeState {
  settings: ThemeSettings;
  canUndo: boolean;
  status: ThemeHostStatus;
  noHostDiscovery: boolean;
  palettes: ThemePalette[];
  modules: ThemeModuleItem[];
  assembled: {
    hash: string;
    css: string;
    chatMode: ThemeChatMode;
    backdropPattern: ThemeBackdropPattern;
    backdropOpacity: number;
    backdropDataUri: string;
    palette: ThemePalette;
  };
}

// ============================================================================
// Pillar 3: Star Companion Widget (Floating Desktop Pet & Telemetry)
// ============================================================================

export type PetBubblePage = 'quota' | 'today' | 'latest' | 'talk';
export type PetDockSide = '' | 'left' | 'right';
export type PetExpression = 'proud' | 'crying';

export interface PetSettings {
  x: number | null;
  y: number | null;
  scale: number;
  alwaysOnTop: boolean;
  reducedMotion: boolean;
  sound: boolean;
  volume: number;
  soundSet: string;
  bubbleOn: boolean;
  turnCostOn: boolean;
  turnCostDurationMs: number;
  clickThrough: boolean;
  snap: boolean;
  hostWindowOnly: boolean;
  hostOffsetX: number;
  hostOffsetY: number;
  hostDock: PetDockSide;
  easterEggs: boolean;
  characterPack: string;
  currency: string;
  bubblePage: PetBubblePage;
  manualQuota: boolean;
  manualPercent: number | null;
  manualWeeklyPercent: number | null;
  crossModuleNotify: boolean;
  autoLaunchPet: boolean;
}

export interface PetQuotaWindows {
  fiveHour: number | null;
  weekly: number | null;
  fetchedAt: number | null;
  online: boolean;
  cached?: boolean;
  stale?: boolean;
  observedAt?: number | null;
  status?: string;
}

export interface PetLedgerStep {
  id: string;
  sessionId: string;
  stepIndex: number;
  timestamp: string;
  date?: string;
  tokens: {
    input: number | null;
    cache: number | null;
    output: number | null;
    total: number | null;
  };
}

export interface PetLedgerSnapshot {
  date: string;
  todayTokens: {
    prompt: number | null;
    cache: number | null;
    output: number | null;
    total: number | null;
  };
  todaySteps: number;
  latest: PetLedgerStep | null;
  partial: boolean;
}

export interface PetAudioPreset {
  id: string;
  label: string;
  gain: number;
}

export interface PetOverlayRuntime {
  running: boolean;
  pid: number | null;
  electronAvailable: boolean;
  foreground: string;
  nativeAttached: boolean;
  withinHost: boolean;
  facing: 'left' | 'right';
  dockSide: PetDockSide;
  lastError?: string | null;
}

export interface PetNotification {
  id: string;
  title: string;
  body: string;
  detail?: string;
  meta?: string;
  durationMs?: number;
  expression?: PetExpression | null;
  createdAt: string;
}

export interface PetState {
  state: string;
  persistentState: string;
  settings: PetSettings;
  quotaWindows: PetQuotaWindows;
  ledger: PetLedgerSnapshot;
  source: {
    online: boolean;
    source: string;
    coverage?: string;
    files: number;
    lastUpdated?: string | null;
  };
  presets: PetAudioPreset[];
  dialogue: Record<string, string[]>;
  overlay: PetOverlayRuntime;
  lastNotification: PetNotification | null;
}
