import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ScopeInfo } from '../../shared/types.js';
import { AppError, atomicWriteFile, exists, isDirectorySync, readJsonSafe } from './safety.js';

export const GLOBAL_CONFIG_DIR = path.join(os.homedir(), '.gemini', 'config');
export const BUILTIN_PLUGINS_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'builtin', 'plugins');
export const MANAGER_DIR_NAME = '.plugin-manager';
export const MANAGER_STATE_PATH = path.join(GLOBAL_CONFIG_DIR, MANAGER_DIR_NAME, 'manager-state.json');

export interface SavedWorkspace {
  id: string;
  label: string;
  projectPath: string;
  addedAt: string;
}

export interface ManagerState {
  workspaces: SavedWorkspace[];
}

export interface ResolvedScope extends ScopeInfo {
  vaultDir: string;
  builtinPluginsDir: string | null;
}

async function readManagerState(): Promise<ManagerState> {
  const data = await readJsonSafe<ManagerState>(MANAGER_STATE_PATH, { workspaces: [] });
  if (!Array.isArray(data.workspaces)) {
    return { workspaces: [] };
  }
  return data;
}

async function writeManagerState(state: ManagerState): Promise<void> {
  await atomicWriteFile(MANAGER_STATE_PATH, JSON.stringify(state, null, 2) + '\n');
}

export async function listScopes(): Promise<ScopeInfo[]> {
  const state = await readManagerState();
  const scopes: ScopeInfo[] = [
    {
      id: 'global',
      label: '全局配置 (~/.gemini/config)',
      type: 'global',
      rootPath: os.homedir(),
      configDir: GLOBAL_CONFIG_DIR,
      exists: await exists(GLOBAL_CONFIG_DIR),
    },
  ];

  for (const ws of state.workspaces) {
    const agentsDir = path.join(ws.projectPath, '.agents');
    scopes.push({
      id: ws.id,
      label: ws.label,
      type: 'workspace',
      rootPath: ws.projectPath,
      configDir: agentsDir,
      exists: await exists(ws.projectPath),
    });
  }

  return scopes;
}

export async function resolveScope(scopeId?: string): Promise<ResolvedScope> {
  if (!scopeId || scopeId === 'global') {
    return {
      id: 'global',
      label: '全局配置 (~/.gemini/config)',
      type: 'global',
      rootPath: os.homedir(),
      configDir: GLOBAL_CONFIG_DIR,
      exists: await exists(GLOBAL_CONFIG_DIR),
      vaultDir: path.join(GLOBAL_CONFIG_DIR, MANAGER_DIR_NAME),
      builtinPluginsDir: (await exists(BUILTIN_PLUGINS_DIR)) ? BUILTIN_PLUGINS_DIR : null,
    };
  }

  const state = await readManagerState();
  const ws = state.workspaces.find((item) => item.id === scopeId);
  if (!ws) {
    throw new AppError(`未找到工作区配置 (${scopeId})。`, 404);
  }
  const configDir = path.join(ws.projectPath, '.agents');
  return {
    id: ws.id,
    label: ws.label,
    type: 'workspace',
    rootPath: ws.projectPath,
    configDir,
    exists: await exists(ws.projectPath),
    vaultDir: path.join(configDir, MANAGER_DIR_NAME),
    builtinPluginsDir: null,
  };
}

export async function addWorkspace(projectPathRaw: string, customLabel?: string): Promise<ScopeInfo> {
  const trimmed = (projectPathRaw ?? '').trim();
  if (!trimmed) {
    throw new AppError('请输入项目根目录路径。');
  }
  const resolved = path.resolve(trimmed);
  if (!(await exists(resolved)) || !isDirectorySync(resolved)) {
    throw new AppError(`目录不存在或无法访问：${resolved}`);
  }

  const state = await readManagerState();
  const existing = state.workspaces.find(
    (item) => item.projectPath.toLowerCase() === resolved.toLowerCase(),
  );
  if (existing) {
    if (customLabel?.trim()) {
      existing.label = customLabel.trim();
      await writeManagerState(state);
    }
    return {
      id: existing.id,
      label: existing.label,
      type: 'workspace',
      rootPath: existing.projectPath,
      configDir: path.join(existing.projectPath, '.agents'),
      exists: true,
    };
  }

  const folderName = path.basename(resolved) || resolved;
  const label = customLabel?.trim() || `${folderName} (.agents)`;
  const id = `ws-${crypto.createHash('sha1').update(resolved.toLowerCase()).digest('hex').slice(0, 10)}`;

  const agentsDir = path.join(resolved, '.agents');
  await fsp.mkdir(agentsDir, { recursive: true });

  const entry: SavedWorkspace = {
    id,
    label,
    projectPath: resolved,
    addedAt: new Date().toISOString(),
  };
  state.workspaces.push(entry);
  await writeManagerState(state);

  return {
    id: entry.id,
    label: entry.label,
    type: 'workspace',
    rootPath: entry.projectPath,
    configDir: agentsDir,
    exists: true,
  };
}

export async function removeWorkspace(scopeId: string): Promise<void> {
  if (scopeId === 'global') {
    throw new AppError('不能移除全局配置作用域。');
  }
  const state = await readManagerState();
  const next = state.workspaces.filter((item) => item.id !== scopeId);
  if (next.length === state.workspaces.length) {
    throw new AppError('未找到要移除的工作区。', 404);
  }
  state.workspaces = next;
  await writeManagerState(state);
}
