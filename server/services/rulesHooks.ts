import fsp from 'node:fs/promises';
import path from 'node:path';
import type { HookItem, HooksResponse, RuleItem, RulesSummary } from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import { listPlugins } from './plugins.js';
import { createBackup } from './backups.js';
import {
  AppError,
  assertSafeSubpath,
  atomicWriteFile,
  exists,
  readJsonSafe,
  sanitizeSegment,
} from './safety.js';

const TOKEN_BUDGET = 20_000;
const FILE_BYTE_LIMIT = 24_000;

export function estimateTokens(text: string): number {
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjk++;
    } else {
      other++;
    }
  }
  return Math.ceil(cjk / 1.8 + other / 4);
}

export async function listRules(scope: ResolvedScope): Promise<RulesSummary> {
  const items: RuleItem[] = [];

  for (const rootName of ['GEMINI.md', 'AGENTS.md']) {
    const full = path.join(scope.configDir, rootName);
    if (await exists(full)) {
      const content = await fsp.readFile(full, 'utf8');
      const sizeBytes = Buffer.byteLength(content, 'utf8');
      items.push({
        id: `root:${rootName}`,
        fileName: rootName,
        relativePath: rootName,
        source: 'root',
        editable: true,
        sizeBytes,
        estimatedTokens: estimateTokens(content),
        overFileLimit: sizeBytes > FILE_BYTE_LIMIT,
        content,
      });
    }
  }

  const rulesDir = path.join(scope.configDir, 'rules');
  if (await exists(rulesDir)) {
    const entries = await fsp.readdir(rulesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
      const full = path.join(rulesDir, entry.name);
      const content = await fsp.readFile(full, 'utf8');
      const sizeBytes = Buffer.byteLength(content, 'utf8');
      items.push({
        id: `rules:${entry.name}`,
        fileName: entry.name,
        relativePath: `rules/${entry.name}`,
        source: 'rules-dir',
        editable: true,
        sizeBytes,
        estimatedTokens: estimateTokens(content),
        overFileLimit: sizeBytes > FILE_BYTE_LIMIT,
        content,
      });
    }
  }

  const plugins = await listPlugins(scope);
  for (const plugin of plugins) {
    if (!plugin.enabled) continue;
    for (const pr of plugin.rules) {
      const full = path.join(plugin.path, pr.relativePath);
      const content = await fsp.readFile(full, 'utf8').catch(() => '');
      const sizeBytes = Buffer.byteLength(content, 'utf8');
      items.push({
        id: `plugin:${plugin.dirName}:${pr.relativePath}`,
        fileName: pr.fileName,
        relativePath: pr.relativePath.replace(/\\/g, '/'),
        source: 'plugin',
        pluginDir: plugin.dirName,
        editable: false,
        isBuiltinPlugin: plugin.isBuiltin,
        sizeBytes,
        estimatedTokens: estimateTokens(content),
        overFileLimit: sizeBytes > FILE_BYTE_LIMIT,
        content,
      });
    }
  }

  const budgetItems = items.filter((item) => !item.isBuiltinPlugin);
  const totalBytes = budgetItems.reduce((acc, r) => acc + r.sizeBytes, 0);
  const totalEstimatedTokens = budgetItems.reduce((acc, r) => acc + r.estimatedTokens, 0);

  return {
    items,
    totalBytes,
    totalEstimatedTokens,
    tokenBudget: TOKEN_BUDGET,
    fileByteLimit: FILE_BYTE_LIMIT,
    budgetPercent: Math.min(100, Math.round((totalEstimatedTokens / TOKEN_BUDGET) * 100)),
  };
}

function resolveEditableRulePath(scope: ResolvedScope, relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized === 'GEMINI.md' || normalized === 'AGENTS.md') {
    return assertSafeSubpath(scope.configDir, path.join(scope.configDir, normalized));
  }
  if (normalized.startsWith('rules/')) {
    const fileName = sanitizeSegment(normalized.slice('rules/'.length), '规则文件名');
    if (!fileName.toLowerCase().endsWith('.md')) {
      throw new AppError('规则文件必须以 .md 结尾。');
    }
    return assertSafeSubpath(path.join(scope.configDir, 'rules'), path.join(scope.configDir, 'rules', fileName));
  }
  throw new AppError('仅支持编辑根目录 GEMINI.md / AGENTS.md 或 rules/*.md 文件。');
}

export async function saveRule(
  scope: ResolvedScope,
  relativePath: string,
  content: string,
): Promise<RulesSummary> {
  const targetPath = resolveEditableRulePath(scope, relativePath);
  await createBackup(scope, `编辑规则 ${path.basename(targetPath)}`);
  await atomicWriteFile(targetPath, content);
  return listRules(scope);
}

export async function createRule(
  scope: ResolvedScope,
  fileNameRaw: string,
  content: string,
): Promise<RulesSummary> {
  let fileName = sanitizeSegment(fileNameRaw, '规则文件名');
  if (!fileName.toLowerCase().endsWith('.md')) {
    fileName += '.md';
  }
  const rulesDir = path.join(scope.configDir, 'rules');
  const targetPath = assertSafeSubpath(rulesDir, path.join(rulesDir, fileName));
  if (await exists(targetPath)) {
    throw new AppError(`规则文件 ${fileName} 已存在。`, 409);
  }
  await createBackup(scope, `新建规则 ${fileName}`);
  await atomicWriteFile(targetPath, content);
  return listRules(scope);
}

export async function deleteRule(scope: ResolvedScope, relativePath: string): Promise<RulesSummary> {
  const targetPath = resolveEditableRulePath(scope, relativePath);
  if (!(await exists(targetPath))) {
    throw new AppError('未找到指定的规则文件。', 404);
  }
  await createBackup(scope, `删除规则 ${path.basename(targetPath)}`);
  await fsp.rm(targetPath, { force: true });
  return listRules(scope);
}

const HOOK_EVENTS = [
  'SessionStart',
  'PreToolUse',
  'PostToolUse',
  'PreInvocation',
  'PostInvocation',
  'Stop',
];

function parseHooksMap(
  raw: Record<string, Record<string, unknown>>,
  source: 'root' | 'plugin',
  editable: boolean,
  pluginDir?: string,
): HookItem[] {
  const list: HookItem[] = [];
  for (const [name, cfg] of Object.entries(raw)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const events = HOOK_EVENTS.filter((ev) => Array.isArray(cfg[ev]) && (cfg[ev] as unknown[]).length > 0);
    list.push({
      name,
      enabled: cfg.enabled !== false,
      events,
      source,
      pluginDir,
      editable,
      config: cfg,
    });
  }
  return list;
}

export async function listHooks(scope: ResolvedScope): Promise<HooksResponse> {
  const hooksPath = path.join(scope.configDir, 'hooks.json');
  const rootMap = await readJsonSafe<Record<string, Record<string, unknown>>>(hooksPath, {});
  const items = parseHooksMap(rootMap, 'root', true);

  const plugins = await listPlugins(scope);
  for (const plugin of plugins) {
    if (!plugin.hasHooks) continue;
    const pluginHooks = await readJsonSafe<Record<string, Record<string, unknown>>>(
      path.join(plugin.path, 'hooks.json'),
      {},
    );
    items.push(...parseHooksMap(pluginHooks, 'plugin', false, plugin.dirName));
  }

  let rawJson = JSON.stringify({}, null, 2);
  if (await exists(hooksPath)) {
    rawJson = await fsp.readFile(hooksPath, 'utf8');
  }

  return { items, rawJson };
}

export async function toggleHook(
  scope: ResolvedScope,
  name: string,
  enabled: boolean,
): Promise<HooksResponse> {
  const hooksPath = path.join(scope.configDir, 'hooks.json');
  const rootMap = await readJsonSafe<Record<string, Record<string, unknown>>>(hooksPath, {});
  if (!rootMap[name]) {
    throw new AppError(`未找到可编辑的全局钩子：${name}`, 404);
  }
  await createBackup(scope, `${enabled ? '启用' : '停用'}钩子 ${name}`);
  rootMap[name] = {
    ...rootMap[name],
    enabled,
  };
  await atomicWriteFile(hooksPath, JSON.stringify(rootMap, null, 2) + '\n');
  return listHooks(scope);
}

export async function upsertHook(
  scope: ResolvedScope,
  name: string,
  config: Record<string, unknown>,
): Promise<HooksResponse> {
  const cleanName = sanitizeSegment(name, '钩子名称');
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new AppError('钩子配置必须是一个 JSON 对象。');
  }
  const hooksPath = path.join(scope.configDir, 'hooks.json');
  const rootMap = await readJsonSafe<Record<string, Record<string, unknown>>>(hooksPath, {});
  await createBackup(scope, `保存钩子 ${cleanName}`);
  rootMap[cleanName] = config;
  await atomicWriteFile(hooksPath, JSON.stringify(rootMap, null, 2) + '\n');
  return listHooks(scope);
}

export async function deleteHook(scope: ResolvedScope, name: string): Promise<HooksResponse> {
  const hooksPath = path.join(scope.configDir, 'hooks.json');
  const rootMap = await readJsonSafe<Record<string, Record<string, unknown>>>(hooksPath, {});
  if (!(name in rootMap)) {
    throw new AppError(`未找到钩子：${name}`, 404);
  }
  await createBackup(scope, `删除钩子 ${name}`);
  delete rootMap[name];
  await atomicWriteFile(hooksPath, JSON.stringify(rootMap, null, 2) + '\n');
  return listHooks(scope);
}

export async function saveRawHooksJson(scope: ResolvedScope, rawJson: string): Promise<HooksResponse> {
  let parsed: Record<string, Record<string, unknown>>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, Record<string, unknown>>;
  } catch (err) {
    throw new AppError(`hooks.json 解析失败：${(err as Error).message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AppError('hooks.json 顶层必须是一个 JSON 对象。');
  }
  const hooksPath = path.join(scope.configDir, 'hooks.json');
  await createBackup(scope, '保存原始 hooks.json');
  await atomicWriteFile(hooksPath, JSON.stringify(parsed, null, 2) + '\n');
  return listHooks(scope);
}
