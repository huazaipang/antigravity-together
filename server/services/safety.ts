import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const WINDOWS_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function normalizePathForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function assertSafeSubpath(baseDir: string, targetPath: string): string {
  const resolvedBase = normalizePathForCompare(baseDir);
  const resolvedTarget = normalizePathForCompare(targetPath);
  const withSep = resolvedBase.endsWith(path.sep) ? resolvedBase : resolvedBase + path.sep;
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(withSep)) {
    throw new AppError('检测到越界路径访问，操作已被安全拦截。', 403);
  }
  return path.resolve(targetPath);
}

export function sanitizeSegment(rawName: string, label = '名称'): string {
  const trimmed = (rawName ?? '').trim();
  if (!trimmed) {
    throw new AppError(`${label}不能为空。`);
  }
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    throw new AppError(`${label}包含非法路径字符。`);
  }
  if (/[<>:"|?*]/.test(trimmed)) {
    throw new AppError(`${label}不能包含 < > : " | ? * 等特殊字符。`);
  }
  const stem = trimmed.split('.')[0].toUpperCase();
  if (WINDOWS_RESERVED.has(stem)) {
    throw new AppError(`${label}不能使用系统保留名称。`);
  }
  return trimmed;
}

export function sanitizeSlug(rawName: string): string {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned) {
    return `item-${Date.now()}`;
  }
  return sanitizeSegment(cleaned, '目录名');
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export async function exists(targetPath: string): Promise<boolean> {
  try {
    await fsp.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fsp.readFile(filePath, 'utf8');
    return JSON.parse(stripBom(raw)) as T;
  } catch {
    return fallback;
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fsp.mkdir(dir, { recursive: true });
  const tmpPath = path.join(dir, `.tmp-${process.pid}-${crypto.randomUUID()}`);
  await fsp.writeFile(tmpPath, content, 'utf8');

  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fsp.rename(tmpPath, filePath);
      return;
    } catch (err: unknown) {
      lastError = err;
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
        await sleep(40 * (attempt + 1));
        continue;
      }
      break;
    }
  }

  try {
    await fsp.copyFile(tmpPath, filePath);
  } finally {
    await fsp.rm(tmpPath, { force: true }).catch(() => undefined);
  }
  if (lastError && !(await exists(filePath))) {
    throw lastError;
  }
}

export async function moveDirSafe(src: string, dst: string): Promise<void> {
  await fsp.mkdir(path.dirname(dst), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await fsp.rename(src, dst);
      return;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EXDEV' || code === 'EPERM' || code === 'EBUSY') {
        if (attempt < 2 && code !== 'EXDEV') {
          await sleep(50 * (attempt + 1));
          continue;
        }
        await fsp.cp(src, dst, { recursive: true, force: true });
        await fsp.rm(src, { recursive: true, force: true });
        return;
      }
      throw err;
    }
  }
}

export async function copyDirSafe(src: string, dst: string): Promise<void> {
  await fsp.mkdir(path.dirname(dst), { recursive: true });
  await fsp.cp(src, dst, { recursive: true, force: true });
}

export async function getDirSize(dirPath: string): Promise<number> {
  let total = 0;
  if (!(await exists(dirPath))) return 0;
  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await getDirSize(full);
    } else if (entry.isFile()) {
      const st = await fsp.stat(full).catch(() => null);
      if (st) total += st.size;
    }
  }
  return total;
}

export function isDirectorySync(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
