import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { parse as parseToml } from 'smol-toml';
import type {
  CrossToolMcpItem,
  CrossToolPluginItem,
  CrossToolScanResult,
  CrossToolSkillItem,
  CrossToolSource,
  ImportPreviewItem,
  McpServerConfig,
} from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import { listPlugins, parseSkillFrontmatter } from './plugins.js';
import { listSkills } from './skills.js';
import { listMcpServers, validateMcpConfig } from './mcp.js';
import { createBackup } from './backups.js';
import {
  AppError,
  assertSafeSubpath,
  atomicWriteFile,
  copyDirSafe,
  exists,
  readJsonSafe,
  sanitizeSegment,
} from './safety.js';

const execFileAsync = promisify(execFile);

export type ConflictPolicy = 'skip' | 'overwrite' | 'rename';

async function scanSkillsFolder(
  skillsRoot: string,
  sourceTool: CrossToolSource,
  sourceLabel: string,
  existingNames: Set<string>,
): Promise<CrossToolSkillItem[]> {
  if (!(await exists(skillsRoot))) return [];
  const items: CrossToolSkillItem[] = [];
  const entries = await fsp.readdir(skillsRoot, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillDir = path.join(skillsRoot, entry.name);
    const skillMd = path.join(skillDir, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const raw = await fsp.readFile(skillMd, 'utf8').catch(() => '');
    const parsed = parseSkillFrontmatter(raw, entry.name);
    items.push({
      id: `${sourceTool}:skill:${entry.name}`,
      kind: 'skill',
      sourceTool,
      sourceLabel,
      dirName: entry.name,
      name: parsed.name,
      description: parsed.description,
      sourcePath: skillDir,
      alreadyExists: existingNames.has(entry.name),
    });
  }
  return items;
}

function normalizeMcpMap(
  rawMap: Record<string, unknown> | undefined,
  sourceTool: CrossToolSource,
  sourceLabel: string,
  sourcePath: string,
  existingMcps: Set<string>,
): CrossToolMcpItem[] {
  if (!rawMap || typeof rawMap !== 'object') return [];
  const list: CrossToolMcpItem[] = [];
  for (const [name, value] of Object.entries(rawMap)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const cfg = value as McpServerConfig;
    if (!cfg.command && !cfg.url && !cfg.serverUrl) continue;
    const cleanCfg: McpServerConfig = {};
    if (cfg.command) cleanCfg.command = String(cfg.command);
    if (Array.isArray(cfg.args)) cleanCfg.args = cfg.args.map(String);
    if (cfg.env && typeof cfg.env === 'object') {
      cleanCfg.env = Object.fromEntries(Object.entries(cfg.env).map(([k, v]) => [k, String(v)]));
    }
    if (cfg.url) cleanCfg.url = String(cfg.url);
    else if (cfg.serverUrl) cleanCfg.url = String(cfg.serverUrl);
    if (cfg.headers && typeof cfg.headers === 'object') {
      cleanCfg.headers = Object.fromEntries(
        Object.entries(cfg.headers).map(([k, v]) => [k, String(v)]),
      );
    }

    list.push({
      id: `${sourceTool}:mcp:${name}`,
      kind: 'mcp',
      sourceTool,
      sourceLabel,
      name,
      transport: cleanCfg.url ? 'http' : 'stdio',
      config: cleanCfg,
      sourcePath,
      alreadyExists: existingMcps.has(name),
    });
  }
  return list;
}

export async function scanCrossTool(scope: ResolvedScope): Promise<CrossToolScanResult> {
  const home = os.homedir();
  const [existingSkills, existingMcpsRes, existingPlugins] = await Promise.all([
    listSkills(scope),
    listMcpServers(scope),
    listPlugins(scope),
  ]);

  const existingSkillSet = new Set(
    existingSkills.filter((s) => s.source === 'standalone').map((s) => s.dirName),
  );
  const existingMcpSet = new Set(
    existingMcpsRes.items.filter((m) => m.source === 'global').map((m) => m.name),
  );
  const existingPluginSet = new Set(existingPlugins.map((p) => p.dirName));

  const skills: CrossToolSkillItem[] = [];
  const mcpServers: CrossToolMcpItem[] = [];
  const plugins: CrossToolPluginItem[] = [];
  const scannedPaths: CrossToolScanResult['scannedPaths'] = [];

  // 1. Claude Code
  const claudeSkillsDir = path.join(home, '.claude', 'skills');
  const claudeJsonPath = path.join(home, '.claude.json');
  const claudeSettingsPath = path.join(home, '.claude', 'settings.json');
  scannedPaths.push({
    tool: 'claude',
    label: 'Claude Code Skills',
    path: claudeSkillsDir,
    exists: await exists(claudeSkillsDir),
  });
  skills.push(...(await scanSkillsFolder(claudeSkillsDir, 'claude', 'Claude Code', existingSkillSet)));

  if (await exists(claudeJsonPath)) {
    const data = await readJsonSafe<{ mcpServers?: Record<string, unknown> }>(claudeJsonPath, {});
    mcpServers.push(
      ...normalizeMcpMap(data.mcpServers, 'claude', 'Claude Code', claudeJsonPath, existingMcpSet),
    );
  }
  if (await exists(claudeSettingsPath)) {
    const data = await readJsonSafe<{ mcpServers?: Record<string, unknown> }>(claudeSettingsPath, {});
    const fromSettings = normalizeMcpMap(
      data.mcpServers,
      'claude',
      'Claude Code',
      claudeSettingsPath,
      existingMcpSet,
    );
    for (const item of fromSettings) {
      if (!mcpServers.some((m) => m.sourceTool === 'claude' && m.name === item.name)) {
        mcpServers.push(item);
      }
    }
  }

  // 2. Codex
  const codexSkillsDir = path.join(home, '.codex', 'skills');
  const codexTomlPath = path.join(home, '.codex', 'config.toml');
  scannedPaths.push({
    tool: 'codex',
    label: 'Codex CLI',
    path: path.join(home, '.codex'),
    exists: await exists(path.join(home, '.codex')),
  });
  skills.push(...(await scanSkillsFolder(codexSkillsDir, 'codex', 'Codex', existingSkillSet)));

  if (await exists(codexTomlPath)) {
    try {
      const rawToml = await fsp.readFile(codexTomlPath, 'utf8');
      const parsed = parseToml(rawToml) as Record<string, unknown>;
      const mcpTable = (parsed.mcp_servers || parsed.mcpServers) as
        | Record<string, unknown>
        | undefined;
      mcpServers.push(
        ...normalizeMcpMap(mcpTable, 'codex', 'Codex', codexTomlPath, existingMcpSet),
      );
    } catch {
      // Ignore malformed user TOML safely
    }
  }

  // 3. Cursor
  const cursorSkillsDir = path.join(home, '.cursor', 'skills');
  const cursorMcpPath = path.join(home, '.cursor', 'mcp.json');
  scannedPaths.push({
    tool: 'cursor',
    label: 'Cursor',
    path: path.join(home, '.cursor'),
    exists: await exists(path.join(home, '.cursor')),
  });
  skills.push(...(await scanSkillsFolder(cursorSkillsDir, 'cursor', 'Cursor', existingSkillSet)));

  if (await exists(cursorMcpPath)) {
    const data = await readJsonSafe<{ mcpServers?: Record<string, unknown> }>(cursorMcpPath, {});
    mcpServers.push(
      ...normalizeMcpMap(data.mcpServers, 'cursor', 'Cursor', cursorMcpPath, existingMcpSet),
    );
  }

  // 4. Shared ~/.agents
  const agentsRoot = path.join(home, '.agents');
  if (scope.configDir.toLowerCase() !== agentsRoot.toLowerCase()) {
    const agentsSkillsDir = path.join(agentsRoot, 'skills');
    const agentsMcpPath = path.join(agentsRoot, 'mcp_config.json');
    const agentsPluginsDir = path.join(agentsRoot, 'plugins');
    scannedPaths.push({
      tool: 'agents',
      label: '通用 .agents 目录',
      path: agentsRoot,
      exists: await exists(agentsRoot),
    });
    skills.push(
      ...(await scanSkillsFolder(agentsSkillsDir, 'agents', '~/.agents', existingSkillSet)),
    );
    if (await exists(agentsMcpPath)) {
      const data = await readJsonSafe<{ mcpServers?: Record<string, unknown> }>(agentsMcpPath, {});
      mcpServers.push(
        ...normalizeMcpMap(data.mcpServers, 'agents', '~/.agents', agentsMcpPath, existingMcpSet),
      );
    }
    if (await exists(agentsPluginsDir)) {
      const entries = await fsp.readdir(agentsPluginsDir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const pDir = path.join(agentsPluginsDir, entry.name);
        const manifest = await readJsonSafe<{ name?: string; description?: string } | null>(
          path.join(pDir, 'plugin.json'),
          null,
        );
        if (!manifest) continue;
        plugins.push({
          id: `agents:plugin:${entry.name}`,
          kind: 'plugin',
          sourceTool: 'agents',
          sourceLabel: '~/.agents',
          dirName: entry.name,
          name: manifest.name || entry.name,
          description: manifest.description || '',
          sourcePath: pDir,
          alreadyExists: existingPluginSet.has(entry.name),
        });
      }
    }
  }

  return { skills, mcpServers, plugins, scannedPaths };
}

async function resolveTargetDirName(
  parentDir: string,
  desiredName: string,
  policy: ConflictPolicy,
): Promise<{ dirName: string; skipped: boolean }> {
  const safe = sanitizeSegment(desiredName, '目录名');
  const candidate = assertSafeSubpath(parentDir, path.join(parentDir, safe));
  if (!(await exists(candidate))) {
    return { dirName: safe, skipped: false };
  }
  if (policy === 'skip') {
    return { dirName: safe, skipped: true };
  }
  if (policy === 'overwrite') {
    await fsp.rm(candidate, { recursive: true, force: true });
    return { dirName: safe, skipped: false };
  }
  let idx = 2;
  while (await exists(path.join(parentDir, `${safe}-${idx}`))) {
    idx++;
  }
  return { dirName: `${safe}-${idx}`, skipped: false };
}

export async function applyCrossToolImport(
  scope: ResolvedScope,
  payload: {
    skillIds?: string[];
    mcpIds?: string[];
    pluginIds?: string[];
    conflictPolicy?: ConflictPolicy;
  },
): Promise<{ importedSkills: number; importedMcps: number; importedPlugins: number; skipped: number }> {
  const policy: ConflictPolicy = payload.conflictPolicy || 'skip';
  const scan = await scanCrossTool(scope);

  const selectedSkills = scan.skills.filter((s) => payload.skillIds?.includes(s.id));
  const selectedMcps = scan.mcpServers.filter((m) => payload.mcpIds?.includes(m.id));
  const selectedPlugins = scan.plugins.filter((p) => payload.pluginIds?.includes(p.id));

  if (selectedSkills.length === 0 && selectedMcps.length === 0 && selectedPlugins.length === 0) {
    throw new AppError('请至少选择一项要导入的技能、MCP 或插件。');
  }

  await createBackup(scope, '跨工具批量导入');

  let importedSkills = 0;
  let importedMcps = 0;
  let importedPlugins = 0;
  let skipped = 0;

  const skillsRoot = path.join(scope.configDir, 'skills');
  await fsp.mkdir(skillsRoot, { recursive: true });
  for (const item of selectedSkills) {
    const resolved = await resolveTargetDirName(skillsRoot, item.dirName, policy);
    if (resolved.skipped) {
      skipped++;
      continue;
    }
    const dst = assertSafeSubpath(skillsRoot, path.join(skillsRoot, resolved.dirName));
    await copyDirSafe(item.sourcePath, dst);
    importedSkills++;
  }

  const pluginsRoot = path.join(scope.configDir, 'plugins');
  await fsp.mkdir(pluginsRoot, { recursive: true });
  for (const item of selectedPlugins) {
    const resolved = await resolveTargetDirName(pluginsRoot, item.dirName, policy);
    if (resolved.skipped) {
      skipped++;
      continue;
    }
    const dst = assertSafeSubpath(pluginsRoot, path.join(pluginsRoot, resolved.dirName));
    await copyDirSafe(item.sourcePath, dst);
    importedPlugins++;
  }

  if (selectedMcps.length > 0) {
    const mcpPath = path.join(scope.configDir, 'mcp_config.json');
    const mcpFile = await readJsonSafe<{ mcpServers?: Record<string, McpServerConfig>; [k: string]: unknown }>(
      mcpPath,
      { mcpServers: {} },
    );
    const map = { ...(mcpFile.mcpServers ?? {}) };
    for (const item of selectedMcps) {
      validateMcpConfig(item.config);
      let targetName = item.name;
      if (targetName in map) {
        if (policy === 'skip') {
          skipped++;
          continue;
        }
        if (policy === 'rename') {
          let idx = 2;
          while (`${targetName}-${idx}` in map) idx++;
          targetName = `${targetName}-${idx}`;
        }
      }
      map[targetName] = item.config;
      importedMcps++;
    }
    await atomicWriteFile(mcpPath, JSON.stringify({ ...mcpFile, mcpServers: map }, null, 2) + '\n');
  }

  return { importedSkills, importedMcps, importedPlugins, skipped };
}

async function discoverCandidates(
  rootDir: string,
  existingPlugins: Set<string>,
  existingSkills: Set<string>,
): Promise<Array<ImportPreviewItem & { absPath: string }>> {
  const results: Array<ImportPreviewItem & { absPath: string }> = [];

  async function walk(current: string, depth: number): Promise<void> {
    if (depth > 4) return;
    const baseName = path.basename(current);
    if (baseName === '.git' || baseName === 'node_modules') return;

    const hasPluginJson =
      (await exists(path.join(current, 'plugin.json'))) ||
      (await exists(path.join(current, '.antigravity-plugin', 'plugin.json')));

    if (hasPluginJson) {
      const rel = path.relative(rootDir, current).replace(/\\/g, '/') || '.';
      const dirName = sanitizeSegment(
        rel === '.' ? path.basename(rootDir) : path.basename(current),
        '插件目录名',
      );
      const manifest = await readJsonSafe<{ name?: string; description?: string }>(
        path.join(current, 'plugin.json'),
        {},
      );
      results.push({
        id: `plugin:${rel}`,
        kind: 'plugin',
        dirName,
        name: manifest.name || dirName,
        description: manifest.description || '',
        relativePath: rel,
        alreadyExists: existingPlugins.has(dirName),
        absPath: current,
      });
      return;
    }

    const skillMd = path.join(current, 'SKILL.md');
    if (await exists(skillMd)) {
      const rel = path.relative(rootDir, current).replace(/\\/g, '/') || '.';
      const dirName = sanitizeSegment(
        rel === '.' ? path.basename(rootDir) : path.basename(current),
        '技能目录名',
      );
      const raw = await fsp.readFile(skillMd, 'utf8').catch(() => '');
      const parsed = parseSkillFrontmatter(raw, dirName);
      results.push({
        id: `skill:${rel}`,
        kind: 'skill',
        dirName,
        name: parsed.name,
        description: parsed.description,
        relativePath: rel,
        alreadyExists: existingSkills.has(dirName),
        absPath: current,
      });
      return;
    }

    const entries = await fsp.readdir(current, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      await walk(path.join(current, entry.name), depth + 1);
    }
  }

  await walk(rootDir, 0);
  return results;
}

function parseGithubInput(rawUrl: string): { cloneUrl: string; branch?: string; subpath?: string; repoName: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new AppError('请输入 GitHub 仓库地址。');
  }

  // Shorthand: owner/repo
  if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    const [, repo] = trimmed.split('/');
    return {
      cloneUrl: `https://github.com/${trimmed}.git`,
      repoName: repo,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError('GitHub 地址格式无效，请输入完整 URL 或 owner/repo。');
  }

  if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
    throw new AppError('目前仅支持从 github.com 仓库拉取安装。');
  }

  const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length < 2) {
    throw new AppError('无法识别仓库路径，请确认包含用户名与仓库名。');
  }
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  let branch: string | undefined;
  let subpath: string | undefined;
  if (parts[2] === 'tree' && parts.length >= 4) {
    branch = parts[3];
    if (parts.length > 4) {
      subpath = parts.slice(4).join('/');
    }
  }

  return {
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
    branch,
    subpath,
    repoName: repo,
  };
}

async function cloneGithubToTemp(rawUrl: string): Promise<{
  tmpDir: string;
  scanRoot: string;
  repoName: string;
}> {
  const parsed = parseGithubInput(rawUrl);
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ag-hub-git-'));
  try {
    const args = ['clone', '--depth', '1'];
    if (parsed.branch) {
      args.push('--branch', parsed.branch);
    }
    args.push(parsed.cloneUrl, tmpDir);

    await execFileAsync('git', args, {
      windowsHide: true,
      timeout: 45_000,
    });

    const scanRoot = parsed.subpath
      ? assertSafeSubpath(tmpDir, path.join(tmpDir, parsed.subpath))
      : tmpDir;
    if (!(await exists(scanRoot))) {
      throw new AppError(`仓库中不存在指定子目录：${parsed.subpath}`);
    }

    return { tmpDir, scanRoot, repoName: parsed.repoName };
  } catch (err) {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    if (err instanceof AppError) throw err;
    throw new AppError(`Git 拉取失败：${(err as Error).message}`);
  }
}

export async function previewGithubRepo(
  scope: ResolvedScope,
  rawUrl: string,
): Promise<{ items: ImportPreviewItem[] }> {
  const [plugins, skills] = await Promise.all([listPlugins(scope), listSkills(scope)]);
  const existingPlugins = new Set(plugins.map((p) => p.dirName));
  const existingSkills = new Set(skills.filter((s) => s.source === 'standalone').map((s) => s.dirName));

  const { tmpDir, scanRoot, repoName } = await cloneGithubToTemp(rawUrl);
  try {
    const discovered = await discoverCandidates(scanRoot, existingPlugins, existingSkills);
    const items = discovered.map(({ absPath: _abs, ...rest }) => ({
      ...rest,
      dirName: rest.relativePath === '.' ? sanitizeSegment(repoName, '目录名') : rest.dirName,
    }));
    return { items };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function installFromGithub(
  scope: ResolvedScope,
  payload: { url: string; itemIds: string[]; conflictPolicy?: ConflictPolicy },
): Promise<{ installed: number; skipped: number }> {
  if (!payload.itemIds || payload.itemIds.length === 0) {
    throw new AppError('请至少选择一个要安装的技能或插件。');
  }
  const policy: ConflictPolicy = payload.conflictPolicy || 'skip';
  const [plugins, skills] = await Promise.all([listPlugins(scope), listSkills(scope)]);
  const existingPlugins = new Set(plugins.map((p) => p.dirName));
  const existingSkills = new Set(skills.filter((s) => s.source === 'standalone').map((s) => s.dirName));

  const { tmpDir, scanRoot, repoName } = await cloneGithubToTemp(payload.url);
  try {
    const discovered = await discoverCandidates(scanRoot, existingPlugins, existingSkills);
    const chosen = discovered.filter((d) => payload.itemIds.includes(d.id));
    if (chosen.length === 0) {
      throw new AppError('未匹配到选中的安装项，请重新解析仓库。');
    }

    await createBackup(scope, `从 GitHub 安装 (${repoName})`);

    let installed = 0;
    let skipped = 0;
    for (const item of chosen) {
      const targetRoot = path.join(scope.configDir, item.kind === 'plugin' ? 'plugins' : 'skills');
      await fsp.mkdir(targetRoot, { recursive: true });
      const desired = item.relativePath === '.' ? repoName : item.dirName;
      const resolved = await resolveTargetDirName(targetRoot, desired, policy);
      if (resolved.skipped) {
        skipped++;
        continue;
      }
      const dst = assertSafeSubpath(targetRoot, path.join(targetRoot, resolved.dirName));
      await copyDirSafe(item.absPath, dst);
      // Remove .git directory if copied from repo root
      await fsp.rm(path.join(dst, '.git'), { recursive: true, force: true }).catch(() => undefined);
      installed++;
    }
    return { installed, skipped };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function extractZipSafely(buffer: Buffer, destDir: string): void {
  const zip = new AdmZip(buffer);
  for (const entry of zip.getEntries()) {
    const normalized = entry.entryName.replace(/\\/g, '/');
    if (
      normalized.startsWith('/') ||
      /^[a-zA-Z]:/.test(normalized) ||
      normalized.split('/').includes('..')
    ) {
      throw new AppError(`ZIP 包内存在不安全路径：${entry.entryName}`);
    }
    const targetPath = assertSafeSubpath(destDir, path.join(destDir, normalized));
    if (entry.isDirectory) {
      continue;
    }
    const dir = path.dirname(targetPath);
    zip.extractEntryTo(entry, dir, false, true);
  }
}

export async function previewZipBuffer(
  scope: ResolvedScope,
  buffer: Buffer,
  fileName?: string,
): Promise<{ items: ImportPreviewItem[] }> {
  const [plugins, skills] = await Promise.all([listPlugins(scope), listSkills(scope)]);
  const existingPlugins = new Set(plugins.map((p) => p.dirName));
  const existingSkills = new Set(skills.filter((s) => s.source === 'standalone').map((s) => s.dirName));

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ag-hub-zip-'));
  try {
    extractZipSafely(buffer, tmpDir);
    const stem = fileName ? path.basename(fileName, path.extname(fileName)) : 'imported-zip';
    const discovered = await discoverCandidates(tmpDir, existingPlugins, existingSkills);
    const items = discovered.map(({ absPath: _abs, ...rest }) => ({
      ...rest,
      dirName: rest.relativePath === '.' ? sanitizeSegment(stem, '目录名') : rest.dirName,
    }));
    return { items };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function installFromZipBuffer(
  scope: ResolvedScope,
  buffer: Buffer,
  itemIds: string[],
  conflictPolicy: ConflictPolicy = 'skip',
  fileName?: string,
): Promise<{ installed: number; skipped: number }> {
  if (!itemIds || itemIds.length === 0) {
    throw new AppError('请至少选择一个要安装的项。');
  }
  const [plugins, skills] = await Promise.all([listPlugins(scope), listSkills(scope)]);
  const existingPlugins = new Set(plugins.map((p) => p.dirName));
  const existingSkills = new Set(skills.filter((s) => s.source === 'standalone').map((s) => s.dirName));

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ag-hub-zip-'));
  try {
    extractZipSafely(buffer, tmpDir);
    const stem = fileName ? path.basename(fileName, path.extname(fileName)) : 'imported-zip';
    const discovered = await discoverCandidates(tmpDir, existingPlugins, existingSkills);
    const chosen = discovered.filter((d) => itemIds.includes(d.id));
    if (chosen.length === 0) {
      throw new AppError('未找到选中的安装内容，请重新解析 ZIP 包。');
    }

    await createBackup(scope, `从 ZIP 安装 (${stem})`);

    let installed = 0;
    let skipped = 0;
    for (const item of chosen) {
      const targetRoot = path.join(scope.configDir, item.kind === 'plugin' ? 'plugins' : 'skills');
      await fsp.mkdir(targetRoot, { recursive: true });
      const desired = item.relativePath === '.' ? stem : item.dirName;
      const resolved = await resolveTargetDirName(targetRoot, desired, conflictPolicy);
      if (resolved.skipped) {
        skipped++;
        continue;
      }
      const dst = assertSafeSubpath(targetRoot, path.join(targetRoot, resolved.dirName));
      await copyDirSafe(item.absPath, dst);
      installed++;
    }
    return { installed, skipped };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
