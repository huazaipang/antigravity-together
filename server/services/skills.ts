import fsp from 'node:fs/promises';
import path from 'node:path';
import type { SkillDetail, SkillItem } from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import { listPlugins, parseSkillFrontmatter } from './plugins.js';
import { createBackup } from './backups.js';
import {
  AppError,
  assertSafeSubpath,
  atomicWriteFile,
  exists,
  getDirSize,
  moveDirSafe,
  sanitizeSegment,
} from './safety.js';

function getActiveSkillsRoot(scope: ResolvedScope): string {
  return path.join(scope.configDir, 'skills');
}

function getVaultSkillsRoot(scope: ResolvedScope): string {
  return path.join(scope.vaultDir, 'disabled-skills');
}

function getVaultPluginSkillsRoot(scope: ResolvedScope, pluginDir: string): string {
  return path.join(scope.vaultDir, 'disabled-plugin-skills', pluginDir);
}

async function readStandaloneSkill(
  skillDir: string,
  dirName: string,
  enabled: boolean,
): Promise<SkillItem | null> {
  const skillMdPath = path.join(skillDir, 'SKILL.md');
  if (!(await exists(skillMdPath))) return null;

  const [raw, st, sizeBytes, hasScripts, hasReferences, hasExamples] = await Promise.all([
    fsp.readFile(skillMdPath, 'utf8').catch(() => ''),
    fsp.stat(skillMdPath).catch(() => null),
    getDirSize(skillDir),
    exists(path.join(skillDir, 'scripts')),
    exists(path.join(skillDir, 'references')),
    exists(path.join(skillDir, 'examples')),
  ]);

  const parsed = parseSkillFrontmatter(raw, dirName);
  return {
    dirName,
    name: parsed.name,
    description: parsed.description,
    enabled,
    source: 'standalone',
    path: skillDir,
    hasScripts,
    hasReferences,
    hasExamples,
    sizeBytes,
    updatedAt: st ? st.mtime.toISOString() : new Date().toISOString(),
  };
}

export async function listSkills(scope: ResolvedScope): Promise<SkillItem[]> {
  const items: SkillItem[] = [];
  const activeRoot = getActiveSkillsRoot(scope);
  const vaultRoot = getVaultSkillsRoot(scope);

  if (await exists(activeRoot)) {
    const entries = await fsp.readdir(activeRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const item = await readStandaloneSkill(path.join(activeRoot, entry.name), entry.name, true);
      if (item) items.push(item);
    }
  }

  if (await exists(vaultRoot)) {
    const entries = await fsp.readdir(vaultRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (items.some((s) => s.dirName === entry.name)) continue;
      const item = await readStandaloneSkill(path.join(vaultRoot, entry.name), entry.name, false);
      if (item) items.push(item);
    }
  }

  const plugins = await listPlugins(scope);
  for (const plugin of plugins) {
    for (const ps of plugin.skills) {
      const skillFolder = path.dirname(ps.path);
      const st = await fsp.stat(ps.path).catch(() => null);
      items.push({
        dirName: ps.dirName === '.' ? plugin.dirName : ps.dirName,
        name: ps.name,
        description: ps.description,
        enabled: plugin.enabled,
        source: 'plugin',
        pluginDir: plugin.dirName,
        path: skillFolder,
        hasScripts: await exists(path.join(skillFolder, 'scripts')),
        hasReferences: await exists(path.join(skillFolder, 'references')),
        hasExamples: await exists(path.join(skillFolder, 'examples')),
        sizeBytes: st?.size ?? 0,
        updatedAt: st ? st.mtime.toISOString() : new Date().toISOString(),
      });
    }

    if (!plugin.isBuiltin) {
      const vaultedPluginRoot = getVaultPluginSkillsRoot(scope, plugin.dirName);
      if (await exists(vaultedPluginRoot)) {
        const entries = await fsp.readdir(vaultedPluginRoot, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          if (
            items.some(
              (s) =>
                s.source === 'plugin' &&
                s.pluginDir === plugin.dirName &&
                s.dirName === entry.name,
            )
          ) {
            continue;
          }
          const skillFolder = path.join(vaultedPluginRoot, entry.name);
          const skillMdPath = path.join(skillFolder, 'SKILL.md');
          if (!(await exists(skillMdPath))) continue;
          const [raw, st, sizeBytes, hasScripts, hasReferences, hasExamples] = await Promise.all([
            fsp.readFile(skillMdPath, 'utf8').catch(() => ''),
            fsp.stat(skillMdPath).catch(() => null),
            getDirSize(skillFolder),
            exists(path.join(skillFolder, 'scripts')),
            exists(path.join(skillFolder, 'references')),
            exists(path.join(skillFolder, 'examples')),
          ]);
          const parsed = parseSkillFrontmatter(raw, entry.name);
          items.push({
            dirName: entry.name,
            name: parsed.name,
            description: parsed.description,
            enabled: false,
            source: 'plugin',
            pluginDir: plugin.dirName,
            path: skillFolder,
            hasScripts,
            hasReferences,
            hasExamples,
            sizeBytes,
            updatedAt: st ? st.mtime.toISOString() : new Date().toISOString(),
          });
        }
      }
    }
  }

  return items.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'standalone' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

async function listSkillFiles(rootDir: string, prefix = ''): Promise<SkillDetail['files']> {
  const result: SkillDetail['files'] = [];
  const entries = await fsp.readdir(rootDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      result.push({ relativePath: rel, sizeBytes: 0, isDirectory: true });
      const nested = await listSkillFiles(full, rel);
      result.push(...nested);
    } else if (entry.isFile()) {
      const st = await fsp.stat(full).catch(() => null);
      result.push({ relativePath: rel, sizeBytes: st?.size ?? 0, isDirectory: false });
    }
  }
  return result;
}

export async function getSkillDetail(
  scope: ResolvedScope,
  dirName: string,
  source: 'standalone' | 'plugin' = 'standalone',
  pluginDir?: string,
): Promise<SkillDetail> {
  const skills = await listSkills(scope);
  const found = skills.find((s) => {
    if (source === 'plugin') {
      return s.source === 'plugin' && s.dirName === dirName && (!pluginDir || s.pluginDir === pluginDir);
    }
    return s.source === 'standalone' && s.dirName === dirName;
  });

  if (!found) {
    throw new AppError(`未找到技能：${dirName}`, 404);
  }

  const skillMdPath = path.join(found.path, 'SKILL.md');
  const content = await fsp.readFile(skillMdPath, 'utf8');
  const files = await listSkillFiles(found.path);

  return {
    ...found,
    content,
    files,
  };
}

export async function saveSkillContent(
  scope: ResolvedScope,
  dirName: string,
  content: string,
): Promise<SkillDetail> {
  const safeName = sanitizeSegment(dirName, '技能目录名');
  const activeDir = assertSafeSubpath(getActiveSkillsRoot(scope), path.join(getActiveSkillsRoot(scope), safeName));
  const vaultDir = assertSafeSubpath(getVaultSkillsRoot(scope), path.join(getVaultSkillsRoot(scope), safeName));

  let targetDir: string | null = null;
  if (await exists(path.join(activeDir, 'SKILL.md'))) targetDir = activeDir;
  else if (await exists(path.join(vaultDir, 'SKILL.md'))) targetDir = vaultDir;

  if (!targetDir) {
    throw new AppError(`未找到可编辑的散装技能：${safeName}`, 404);
  }

  await createBackup(scope, `编辑技能 ${safeName}`);
  await atomicWriteFile(path.join(targetDir, 'SKILL.md'), content);
  return getSkillDetail(scope, safeName, 'standalone');
}

export async function createSkill(
  scope: ResolvedScope,
  payload: { dirName: string; name?: string; description: string; body?: string },
): Promise<SkillDetail> {
  const safeDir = sanitizeSegment(payload.dirName, '技能目录名');
  const activeRoot = getActiveSkillsRoot(scope);
  const vaultRoot = getVaultSkillsRoot(scope);
  const activeDir = assertSafeSubpath(activeRoot, path.join(activeRoot, safeDir));
  const vaultDir = assertSafeSubpath(vaultRoot, path.join(vaultRoot, safeDir));

  if ((await exists(activeDir)) || (await exists(vaultDir))) {
    throw new AppError(`技能 ${safeDir} 已存在。`, 409);
  }

  const displayName = payload.name?.trim() || safeDir;
  const description = payload.description?.trim() || `当用户需要使用 ${displayName} 相关能力时触发此技能。`;
  const body =
    payload.body?.trim() ||
    `# ${displayName}\n\n## 执行步骤\n\n1. 根据用户需求检查上下文与前置条件。\n2. 按约定流程完成操作并输出结果。\n`;

  const markdown = `---\nname: ${displayName}\ndescription: ${JSON.stringify(description)}\n---\n\n${body}\n`;

  await createBackup(scope, `新建技能 ${safeDir}`);
  await fsp.mkdir(activeDir, { recursive: true });
  await atomicWriteFile(path.join(activeDir, 'SKILL.md'), markdown);

  return getSkillDetail(scope, safeDir, 'standalone');
}

export async function toggleSkill(
  scope: ResolvedScope,
  dirName: string,
  enabled: boolean,
  options?: { skipBackup?: boolean },
): Promise<SkillItem[]> {
  const safeName = sanitizeSegment(dirName, '技能目录名');
  const activeRoot = getActiveSkillsRoot(scope);
  const vaultRoot = getVaultSkillsRoot(scope);
  const activeDir = assertSafeSubpath(activeRoot, path.join(activeRoot, safeName));
  const vaultDir = assertSafeSubpath(vaultRoot, path.join(vaultRoot, safeName));

  if (enabled) {
    if (await exists(activeDir)) {
      return listSkills(scope);
    }
    if (!(await exists(vaultDir))) {
      throw new AppError(`在保险箱中未找到技能：${safeName}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `启用技能 ${safeName}`);
    }
    await moveDirSafe(vaultDir, activeDir);
  } else {
    if (await exists(vaultDir)) {
      return listSkills(scope);
    }
    if (!(await exists(activeDir))) {
      throw new AppError(`未找到启用的散装技能：${safeName}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `暂存停用技能 ${safeName}`);
    }
    await moveDirSafe(activeDir, vaultDir);
  }

  return listSkills(scope);
}

export async function togglePluginSkill(
  scope: ResolvedScope,
  pluginDir: string,
  skillDirName: string,
  enabled: boolean,
  options?: { skipBackup?: boolean },
): Promise<SkillItem[]> {
  const safePlugin = sanitizeSegment(pluginDir, '插件目录名');
  const safeSkill = sanitizeSegment(skillDirName, '技能目录名');
  const plugins = await listPlugins(scope);
  const plugin = plugins.find((p) => p.dirName === safePlugin);
  if (!plugin) {
    throw new AppError(`未找到插件：${safePlugin}`, 404);
  }
  if (plugin.isBuiltin) {
    throw new AppError('内置插件内部技能不支持单独拆出，请直接开关内置插件。', 400);
  }

  const pluginSkillsRoot = path.join(plugin.path, 'skills');
  const vaultRoot = getVaultPluginSkillsRoot(scope, safePlugin);
  const activeDir = assertSafeSubpath(pluginSkillsRoot, path.join(pluginSkillsRoot, safeSkill));
  const vaultDir = assertSafeSubpath(vaultRoot, path.join(vaultRoot, safeSkill));

  if (enabled) {
    if (await exists(activeDir)) {
      return listSkills(scope);
    }
    if (!(await exists(vaultDir))) {
      throw new AppError(`在插件保险箱中未找到技能：${safePlugin}/${safeSkill}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `启用插件技能 ${safePlugin}/${safeSkill}`);
    }
    await fsp.mkdir(pluginSkillsRoot, { recursive: true });
    await moveDirSafe(vaultDir, activeDir);
  } else {
    if (await exists(vaultDir)) {
      return listSkills(scope);
    }
    if (!(await exists(activeDir))) {
      throw new AppError(`在插件中未找到启用的技能：${safePlugin}/${safeSkill}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `停用暂存插件技能 ${safePlugin}/${safeSkill}`);
    }
    await moveDirSafe(activeDir, vaultDir);
  }

  return listSkills(scope);
}

export async function deleteSkill(scope: ResolvedScope, dirName: string): Promise<void> {
  const safeName = sanitizeSegment(dirName, '技能目录名');
  const activeDir = assertSafeSubpath(getActiveSkillsRoot(scope), path.join(getActiveSkillsRoot(scope), safeName));
  const vaultDir = assertSafeSubpath(getVaultSkillsRoot(scope), path.join(getVaultSkillsRoot(scope), safeName));

  const inActive = await exists(activeDir);
  const inVault = await exists(vaultDir);
  if (!inActive && !inVault) {
    throw new AppError(`未找到散装技能：${safeName}`, 404);
  }

  await createBackup(scope, `删除技能 ${safeName}`);
  if (inActive) await fsp.rm(activeDir, { recursive: true, force: true });
  if (inVault) await fsp.rm(vaultDir, { recursive: true, force: true });
}
