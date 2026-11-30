import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import yaml from 'js-yaml';
import type {
  McpServerConfig,
  PluginItem,
  PluginRuleRef,
  PluginSkillRef,
} from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import { createBackup } from './backups.js';
import {
  AppError,
  assertSafeSubpath,
  atomicWriteFile,
  copyDirSafe,
  exists,
  moveDirSafe,
  readJsonSafe,
  sanitizeSegment,
  stripBom,
} from './safety.js';

interface PluginManifest {
  name?: string;
  displayName?: string;
  version?: string;
  description?: string;
  author?: string | { name?: string; url?: string };
  repository?: string | { type?: string; url?: string };
  homepage?: string;
  keywords?: string[];
  disabled?: boolean;
}

interface RawConfigJson {
  plugins?: Record<string, { enabled?: boolean; installedFrom?: Record<string, unknown>; [key: string]: unknown }>;
  [key: string]: unknown;
}

export function parseSkillFrontmatter(markdown: string, fallbackName: string): {
  name: string;
  description: string;
  body: string;
} {
  const clean = stripBom(markdown);
  const match = clean.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { name: fallbackName, description: '', body: clean };
  }

  const rawYaml = match[1];
  const body = match[2] ?? '';

  try {
    const parsed = yaml.load(rawYaml) as Record<string, unknown> | null;
    if (parsed && typeof parsed === 'object') {
      const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : fallbackName;
      const description =
        typeof parsed.description === 'string' ? parsed.description.trim() : '';
      return { name, description, body };
    }
  } catch {
    // Fallback for frontmatter with unescaped colons or quotes
  }

  let name = fallbackName;
  let description = '';
  const lines = rawYaml.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nameMatch = line.match(/^name:\s*(.+)$/);
    if (nameMatch) {
      name = nameMatch[1].trim().replace(/^['"]|['"]$/g, '') || fallbackName;
    }
    const descMatch = line.match(/^description:\s*(.*)$/);
    if (descMatch) {
      const first = descMatch[1].trim();
      if (first === '>' || first === '>-' || first === '|' || first === '|-') {
        const block: string[] = [];
        for (let j = i + 1; j < lines.length; j++) {
          if (/^[ \t]+/.test(lines[j])) {
            block.push(lines[j].trim());
            i = j;
          } else {
            break;
          }
        }
        description = block.join(' ').trim();
      } else {
        description = first.replace(/^['"]|['"]$/g, '');
      }
    }
  }

  return { name, description, body };
}

async function scanPluginSkills(pluginDir: string): Promise<PluginSkillRef[]> {
  const skillsDir = path.join(pluginDir, 'skills');
  if (!(await exists(skillsDir))) return [];

  const refs: PluginSkillRef[] = [];
  const rootSkillMd = path.join(skillsDir, 'SKILL.md');
  if (await exists(rootSkillMd)) {
    const raw = await fsp.readFile(rootSkillMd, 'utf8').catch(() => '');
    const parsed = parseSkillFrontmatter(raw, path.basename(pluginDir));
    refs.push({
      dirName: '.',
      name: parsed.name,
      description: parsed.description,
      path: rootSkillMd,
    });
  }

  const entries = await fsp.readdir(skillsDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillMd = path.join(skillsDir, entry.name, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const raw = await fsp.readFile(skillMd, 'utf8').catch(() => '');
    const parsed = parseSkillFrontmatter(raw, entry.name);
    refs.push({
      dirName: entry.name,
      name: parsed.name,
      description: parsed.description,
      path: skillMd,
    });
  }

  return refs;
}

async function scanPluginRules(pluginDir: string): Promise<PluginRuleRef[]> {
  const refs: PluginRuleRef[] = [];
  const rulesDir = path.join(pluginDir, 'rules');
  if (await exists(rulesDir)) {
    const entries = await fsp.readdir(rulesDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
      const full = path.join(rulesDir, entry.name);
      const st = await fsp.stat(full).catch(() => null);
      refs.push({
        fileName: entry.name,
        relativePath: path.join('rules', entry.name),
        sizeBytes: st?.size ?? 0,
      });
    }
  }
  for (const rootFile of ['AGENTS.md', 'GEMINI.md']) {
    const full = path.join(pluginDir, rootFile);
    if (await exists(full)) {
      const st = await fsp.stat(full).catch(() => null);
      refs.push({
        fileName: rootFile,
        relativePath: rootFile,
        sizeBytes: st?.size ?? 0,
      });
    }
  }
  return refs;
}

async function readPluginDir(
  dirPath: string,
  dirName: string,
  isBuiltin: boolean,
  configPlugins: RawConfigJson['plugins'],
): Promise<PluginItem | null> {
  const manifestPath = path.join(dirPath, 'plugin.json');
  const altManifest1 = path.join(dirPath, '.antigravity-plugin', 'plugin.json');
  const altManifest2 = path.join(dirPath, '.claude-plugin', 'plugin.json');

  let activeManifestPath: string | null = null;
  for (const candidate of [manifestPath, altManifest1, altManifest2]) {
    if (await exists(candidate)) {
      activeManifestPath = candidate;
      break;
    }
  }
  if (!activeManifestPath) return null;

  const manifest = await readJsonSafe<PluginManifest>(activeManifestPath, {});
  const cfgEntry = configPlugins?.[dirName];
  const enabled =
    typeof cfgEntry?.enabled === 'boolean'
      ? cfgEntry.enabled
      : !Boolean(manifest.disabled);

  const mcpCfg = await readJsonSafe<{ mcpServers?: Record<string, McpServerConfig> }>(
    path.join(dirPath, 'mcp_config.json'),
    {},
  );
  const mcpServers = mcpCfg.mcpServers ? Object.keys(mcpCfg.mcpServers) : [];
  const skills = await scanPluginSkills(dirPath);
  const rules = await scanPluginRules(dirPath);
  const hasHooks = await exists(path.join(dirPath, 'hooks.json'));

  return {
    dirName,
    name: manifest.name || dirName,
    displayName: manifest.displayName,
    version: manifest.version,
    description: manifest.description,
    author: manifest.author,
    repository: manifest.repository,
    homepage: manifest.homepage,
    keywords: Array.isArray(manifest.keywords) ? manifest.keywords : undefined,
    enabled,
    isBuiltin,
    installedFrom: cfgEntry?.installedFrom,
    path: dirPath,
    skills,
    mcpServers,
    rules,
    hasHooks,
  };
}

export async function listPlugins(scope: ResolvedScope): Promise<PluginItem[]> {
  const configPath = path.join(scope.configDir, 'config.json');
  const config = await readJsonSafe<RawConfigJson>(configPath, {});
  const configPlugins = config.plugins ?? {};

  const items: PluginItem[] = [];
  const userPluginsRoot = path.join(scope.configDir, 'plugins');
  if (await exists(userPluginsRoot)) {
    const entries = await fsp.readdir(userPluginsRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const item = await readPluginDir(
        path.join(userPluginsRoot, entry.name),
        entry.name,
        false,
        configPlugins,
      );
      if (item) items.push(item);
    }
  }

  if (scope.builtinPluginsDir && (await exists(scope.builtinPluginsDir))) {
    const entries = await fsp.readdir(scope.builtinPluginsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (items.some((p) => p.dirName === entry.name)) continue;
      const item = await readPluginDir(
        path.join(scope.builtinPluginsDir, entry.name),
        entry.name,
        true,
        configPlugins,
      );
      if (item) items.push(item);
    }
  }

  return items.sort((a, b) => Number(a.isBuiltin) - Number(b.isBuiltin) || a.name.localeCompare(b.name));
}

const execFileAsync = promisify(execFile);

let cachedAgyCli: { available: boolean; path?: string } | null = null;

export async function findAgyCli(): Promise<{ available: boolean; path?: string }> {
  if (cachedAgyCli) return cachedAgyCli;
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const { stdout } = await execFileAsync(locator, ['agy'], {
      windowsHide: true,
      timeout: 3000,
    });
    const first = stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    cachedAgyCli = first ? { available: true, path: first } : { available: false };
  } catch {
    cachedAgyCli = { available: false };
  }
  return cachedAgyCli;
}

export async function togglePlugin(
  scope: ResolvedScope,
  dirName: string,
  enabled: boolean,
  options?: { skipBackup?: boolean },
): Promise<PluginItem[]> {
  const safeName = sanitizeSegment(dirName, '插件目录名');
  const plugins = await listPlugins(scope);
  const target = plugins.find((p) => p.dirName === safeName);
  if (!target) {
    throw new AppError(`未找到插件：${safeName}`, 404);
  }

  if (!options?.skipBackup) {
    await createBackup(scope, `${enabled ? '启用' : '停用'}插件 ${safeName}`);
  }

  if (scope.type === 'global' && !target.isBuiltin) {
    const cli = await findAgyCli();
    if (cli.available) {
      try {
        await execFileAsync(
          cli.path || 'agy',
          ['plugin', enabled ? 'enable' : 'disable', safeName],
          {
            windowsHide: true,
            timeout: 5000,
          },
        );
        const refreshed = await listPlugins(scope);
        const updated = refreshed.find((p) => p.dirName === safeName);
        if (updated && updated.enabled === enabled) {
          return refreshed;
        }
      } catch {
        // Fallback to direct atomic config.json write when agy CLI fails
      }
    }
  }

  const configPath = path.join(scope.configDir, 'config.json');
  const config = await readJsonSafe<RawConfigJson>(configPath, {});
  const nextPlugins = { ...(config.plugins ?? {}) };
  const prevEntry = nextPlugins[safeName] ?? {};
  nextPlugins[safeName] = {
    ...prevEntry,
    enabled,
  };
  const nextConfig: RawConfigJson = {
    ...config,
    plugins: nextPlugins,
  };
  await atomicWriteFile(configPath, JSON.stringify(nextConfig, null, 2) + '\n');

  return listPlugins(scope);
}

export async function deletePlugin(scope: ResolvedScope, dirName: string): Promise<void> {
  const safeName = sanitizeSegment(dirName, '插件目录名');
  const plugins = await listPlugins(scope);
  const target = plugins.find((p) => p.dirName === safeName);
  if (!target) {
    throw new AppError(`未找到插件：${safeName}`, 404);
  }
  if (target.isBuiltin) {
    throw new AppError('内置插件属于系统核心组件，不可卸载，仅支持停用。', 400);
  }

  await createBackup(scope, `卸载插件 ${safeName}`);

  const userPluginsRoot = path.join(scope.configDir, 'plugins');
  const targetDir = assertSafeSubpath(userPluginsRoot, path.join(userPluginsRoot, safeName));
  await fsp.rm(targetDir, { recursive: true, force: true });

  const configPath = path.join(scope.configDir, 'config.json');
  if (await exists(configPath)) {
    const config = await readJsonSafe<RawConfigJson>(configPath, {});
    if (config.plugins && safeName in config.plugins) {
      const nextPlugins = { ...config.plugins };
      delete nextPlugins[safeName];
      await atomicWriteFile(
        configPath,
        JSON.stringify({ ...config, plugins: nextPlugins }, null, 2) + '\n',
      );
    }
  }
}

export interface PackPluginPayload {
  dirName: string;
  displayName?: string;
  description?: string;
  skillDirs?: string[];
  mcpNames?: string[];
  ruleFiles?: string[];
  moveItems?: boolean;
}

export async function packPlugin(scope: ResolvedScope, payload: PackPluginPayload): Promise<PluginItem> {
  const safeDir = sanitizeSegment(payload.dirName, '插件目录名');
  const pluginsRoot = path.join(scope.configDir, 'plugins');
  const pluginDir = assertSafeSubpath(pluginsRoot, path.join(pluginsRoot, safeDir));

  if (await exists(pluginDir)) {
    throw new AppError(`插件目录 ${safeDir} 已存在，请换一个名称。`, 409);
  }

  await createBackup(scope, `打包创建插件 ${safeDir}`);
  await fsp.mkdir(pluginDir, { recursive: true });

  const manifest: PluginManifest = {
    name: safeDir,
    displayName: payload.displayName?.trim() || safeDir,
    version: '1.0.0',
    description: payload.description?.trim() || '由 Antigravity Hub 打包生成的自定义插件。',
  };
  await atomicWriteFile(path.join(pluginDir, 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n');

  // 1. Pack selected standalone skills
  if (payload.skillDirs && payload.skillDirs.length > 0) {
    const skillsRoot = path.join(scope.configDir, 'skills');
    const vaultSkillsRoot = path.join(scope.vaultDir, 'disabled-skills');
    const dstSkillsRoot = path.join(pluginDir, 'skills');
    await fsp.mkdir(dstSkillsRoot, { recursive: true });

    for (const s of payload.skillDirs) {
      const safeSkill = sanitizeSegment(s, '技能名');
      let src = path.join(skillsRoot, safeSkill);
      if (!(await exists(src))) {
        src = path.join(vaultSkillsRoot, safeSkill);
      }
      if (!(await exists(src))) continue;
      const dst = assertSafeSubpath(dstSkillsRoot, path.join(dstSkillsRoot, safeSkill));
      if (payload.moveItems) {
        await moveDirSafe(src, dst);
      } else {
        await copyDirSafe(src, dst);
      }
    }
  }

  // 2. Pack selected MCP servers
  if (payload.mcpNames && payload.mcpNames.length > 0) {
    const activeMcpPath = path.join(scope.configDir, 'mcp_config.json');
    const vaultMcpPath = path.join(scope.vaultDir, 'disabled-mcp.json');
    const activeMcp = await readJsonSafe<{ mcpServers?: Record<string, McpServerConfig> }>(
      activeMcpPath,
      { mcpServers: {} },
    );
    const vaultMcp = await readJsonSafe<{
      mcpServers?: Record<string, { config: McpServerConfig; disabledAt: string }>;
    }>(vaultMcpPath, { mcpServers: {} });

    const bundledServers: Record<string, McpServerConfig> = {};
    let touchedActive = false;
    let touchedVault = false;

    for (const name of payload.mcpNames) {
      if (activeMcp.mcpServers && activeMcp.mcpServers[name]) {
        bundledServers[name] = activeMcp.mcpServers[name];
        if (payload.moveItems) {
          delete activeMcp.mcpServers[name];
          touchedActive = true;
        }
      } else if (vaultMcp.mcpServers && vaultMcp.mcpServers[name]) {
        bundledServers[name] = vaultMcp.mcpServers[name].config;
        if (payload.moveItems) {
          delete vaultMcp.mcpServers[name];
          touchedVault = true;
        }
      }
    }

    if (Object.keys(bundledServers).length > 0) {
      await atomicWriteFile(
        path.join(pluginDir, 'mcp_config.json'),
        JSON.stringify({ mcpServers: bundledServers }, null, 2) + '\n',
      );
    }
    if (touchedActive) {
      await atomicWriteFile(activeMcpPath, JSON.stringify(activeMcp, null, 2) + '\n');
    }
    if (touchedVault) {
      await atomicWriteFile(vaultMcpPath, JSON.stringify(vaultMcp, null, 2) + '\n');
    }
  }

  // 3. Pack selected rules
  if (payload.ruleFiles && payload.ruleFiles.length > 0) {
    const dstRulesDir = path.join(pluginDir, 'rules');
    await fsp.mkdir(dstRulesDir, { recursive: true });
    for (const rel of payload.ruleFiles) {
      const cleanRel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
      const src = assertSafeSubpath(scope.configDir, path.join(scope.configDir, cleanRel));
      if (!(await exists(src))) continue;
      const dst = assertSafeSubpath(dstRulesDir, path.join(dstRulesDir, path.basename(src)));
      const content = await fsp.readFile(src, 'utf8');
      await atomicWriteFile(dst, content);
      if (payload.moveItems) {
        await fsp.rm(src, { force: true });
      }
    }
  }

  const all = await listPlugins(scope);
  const created = all.find((p) => p.dirName === safeDir);
  if (!created) {
    throw new AppError('插件创建完成但读取失败，请检查 plugin.json 格式。', 500);
  }
  return created;
}
