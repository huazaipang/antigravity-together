import fsp from 'node:fs/promises';
import path from 'node:path';
import type { BackupSnapshot } from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import {
  AppError,
  assertSafeSubpath,
  atomicWriteFile,
  copyDirSafe,
  exists,
  getDirSize,
  readJsonSafe,
  sanitizeSegment,
  sanitizeSlug,
} from './safety.js';

const MAX_BACKUPS = 30;

interface BackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  files: string[];
}

function formatStamp(date: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-` +
    `${pad(date.getMilliseconds(), 3)}`
  );
}

const BACKUP_TARGETS = [
  'config.json',
  'mcp_config.json',
  'hooks.json',
  'GEMINI.md',
  'AGENTS.md',
  'rules',
  '.plugin-manager/disabled-mcp.json',
  '.plugin-manager/disabled-plugin-mcp',
];

function getBackupsRoot(scope: ResolvedScope): string {
  return path.join(scope.vaultDir, 'backups');
}

export async function createBackup(scope: ResolvedScope, reason: string): Promise<BackupSnapshot> {
  const now = new Date();
  const slug = sanitizeSlug(reason).slice(0, 32) || 'snapshot';
  const id = `${formatStamp(now)}-${slug}`;
  const backupsRoot = getBackupsRoot(scope);
  const snapDir = assertSafeSubpath(backupsRoot, path.join(backupsRoot, id));
  const filesDir = path.join(snapDir, 'files');

  await fsp.mkdir(filesDir, { recursive: true });
  const captured: string[] = [];

  for (const rel of BACKUP_TARGETS) {
    const src = path.join(scope.configDir, rel);
    if (!(await exists(src))) continue;
    const dst = path.join(filesDir, rel);
    const st = await fsp.stat(src);
    if (st.isDirectory()) {
      await copyDirSafe(src, dst);
    } else {
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.copyFile(src, dst);
    }
    captured.push(rel);
  }

  const pluginsDir = path.join(scope.configDir, 'plugins');
  if (await exists(pluginsDir)) {
    const entries = await fsp.readdir(pluginsDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const rel = `plugins/${entry.name}/mcp_config.json`;
      const src = path.join(scope.configDir, 'plugins', entry.name, 'mcp_config.json');
      if (!(await exists(src))) continue;
      const dst = path.join(filesDir, 'plugins', entry.name, 'mcp_config.json');
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      await fsp.copyFile(src, dst);
      captured.push(rel);
    }
  }

  const meta: BackupMeta = {
    id,
    createdAt: now.toISOString(),
    reason: reason.trim() || '自动配置快照',
    files: captured,
  };
  await atomicWriteFile(path.join(snapDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

  await pruneOldBackups(backupsRoot);

  return {
    ...meta,
    sizeBytes: await getDirSize(snapDir),
  };
}

async function pruneOldBackups(backupsRoot: string): Promise<void> {
  if (!(await exists(backupsRoot))) return;
  const entries = await fsp.readdir(backupsRoot, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();

  if (dirs.length <= MAX_BACKUPS) return;
  for (const old of dirs.slice(MAX_BACKUPS)) {
    const target = assertSafeSubpath(backupsRoot, path.join(backupsRoot, old));
    await fsp.rm(target, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function listBackups(scope: ResolvedScope): Promise<BackupSnapshot[]> {
  const backupsRoot = getBackupsRoot(scope);
  if (!(await exists(backupsRoot))) return [];

  const entries = await fsp.readdir(backupsRoot, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();

  const items: BackupSnapshot[] = [];
  for (const dirName of dirs) {
    const snapDir = path.join(backupsRoot, dirName);
    const metaPath = path.join(snapDir, 'meta.json');
    const meta = await readJsonSafe<BackupMeta | null>(metaPath, null);
    if (!meta) continue;
    items.push({
      ...meta,
      sizeBytes: await getDirSize(snapDir),
    });
  }
  return items;
}

export async function restoreBackup(scope: ResolvedScope, backupId: string): Promise<BackupSnapshot> {
  const safeId = sanitizeSegment(backupId, '快照 ID');
  const backupsRoot = getBackupsRoot(scope);
  const snapDir = assertSafeSubpath(backupsRoot, path.join(backupsRoot, safeId));
  const metaPath = path.join(snapDir, 'meta.json');
  const meta = await readJsonSafe<BackupMeta | null>(metaPath, null);
  if (!meta) {
    throw new AppError('未找到指定的备份快照。', 404);
  }

  // Protect current state before overwriting
  await createBackup(scope, `恢复快照前自动保护 (${safeId})`);

  const filesDir = path.join(snapDir, 'files');
  const restoreSet = new Set<string>([...BACKUP_TARGETS, ...meta.files]);
  for (const rel of restoreSet) {
    const snapTarget = assertSafeSubpath(filesDir, path.join(filesDir, rel));
    const liveTarget = assertSafeSubpath(scope.configDir, path.join(scope.configDir, rel));

    if (await exists(snapTarget)) {
      const st = await fsp.stat(snapTarget);
      if (st.isDirectory()) {
        await fsp.rm(liveTarget, { recursive: true, force: true }).catch(() => undefined);
        await copyDirSafe(snapTarget, liveTarget);
      } else {
        const content = await fsp.readFile(snapTarget, 'utf8');
        await atomicWriteFile(liveTarget, content);
      }
    } else if (await exists(liveTarget)) {
      // File did not exist at snapshot time
      await fsp.rm(liveTarget, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    ...meta,
    sizeBytes: await getDirSize(snapDir),
  };
}
