import { execFile, spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  McpProbeResult,
  McpProbeTool,
  McpServerConfig,
  McpServerItem,
} from '../../shared/types.js';
import type { ResolvedScope } from './scopes.js';
import { listPlugins } from './plugins.js';
import { createBackup } from './backups.js';
import {
  AppError,
  atomicWriteFile,
  exists,
  readJsonSafe,
  sanitizeSegment,
} from './safety.js';

const execFileAsync = promisify(execFile);

interface ActiveMcpFile {
  mcpServers?: Record<string, McpServerConfig>;
  [key: string]: unknown;
}

interface VaultMcpFile {
  mcpServers?: Record<string, { config: McpServerConfig; disabledAt: string }>;
}

function getActiveMcpPath(scope: ResolvedScope): string {
  return path.join(scope.configDir, 'mcp_config.json');
}

function getVaultMcpPath(scope: ResolvedScope): string {
  return path.join(scope.vaultDir, 'disabled-mcp.json');
}

function getVaultPluginMcpPath(scope: ResolvedScope, pluginDir: string): string {
  return path.join(scope.vaultDir, 'disabled-plugin-mcp', `${pluginDir}.json`);
}

function detectTransport(cfg: McpServerConfig): 'stdio' | 'http' {
  if (cfg.url || cfg.serverUrl) return 'http';
  return 'stdio';
}

function buildServerItem(
  name: string,
  cfg: McpServerConfig,
  opts: {
    enabled: boolean;
    source: 'global' | 'plugin';
    pluginDir?: string;
    disabledAt?: string;
  },
): McpServerItem {
  const transport = detectTransport(cfg);
  return {
    name,
    transport,
    enabled: opts.enabled,
    source: opts.source,
    pluginDir: opts.pluginDir,
    command: typeof cfg.command === 'string' ? cfg.command : undefined,
    args: Array.isArray(cfg.args) ? cfg.args.map(String) : undefined,
    env:
      cfg.env && typeof cfg.env === 'object'
        ? Object.fromEntries(Object.entries(cfg.env).map(([k, v]) => [k, String(v)]))
        : undefined,
    url: typeof cfg.url === 'string' ? cfg.url : typeof cfg.serverUrl === 'string' ? cfg.serverUrl : undefined,
    headers:
      cfg.headers && typeof cfg.headers === 'object'
        ? Object.fromEntries(Object.entries(cfg.headers).map(([k, v]) => [k, String(v)]))
        : undefined,
    rawConfig: cfg,
    disabledAt: opts.disabledAt,
  };
}

export function validateMcpConfig(cfg: McpServerConfig): void {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    throw new AppError('MCP 服务配置必须是一个合法 JSON 对象。');
  }
  const hasUrl = typeof cfg.url === 'string' && cfg.url.trim().length > 0;
  const hasServerUrl = typeof cfg.serverUrl === 'string' && cfg.serverUrl.trim().length > 0;
  const hasCmd = typeof cfg.command === 'string' && cfg.command.trim().length > 0;

  if (!hasUrl && !hasServerUrl && !hasCmd) {
    throw new AppError('MCP 配置必须包含 command（本地命令）或 url（远程地址）。');
  }
  if ((hasUrl || hasServerUrl) && !hasCmd) {
    const rawUrl = (cfg.url || cfg.serverUrl || '').trim();
    try {
      const parsed = new URL(rawUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new AppError('远程 MCP URL 必须使用 http:// 或 https:// 协议。');
      }
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw new AppError(`远程 MCP URL 格式无效：${rawUrl}`);
    }
  }
}

export async function listMcpServers(scope: ResolvedScope): Promise<{
  items: McpServerItem[];
  rawActiveJson: string;
}> {
  const activePath = getActiveMcpPath(scope);
  const vaultPath = getVaultMcpPath(scope);

  const activeFile = await readJsonSafe<ActiveMcpFile>(activePath, { mcpServers: {} });
  const vaultFile = await readJsonSafe<VaultMcpFile>(vaultPath, { mcpServers: {} });

  const items: McpServerItem[] = [];
  for (const [name, cfg] of Object.entries(activeFile.mcpServers ?? {})) {
    items.push(buildServerItem(name, cfg, { enabled: true, source: 'global' }));
  }
  for (const [name, entry] of Object.entries(vaultFile.mcpServers ?? {})) {
    if (activeFile.mcpServers && name in activeFile.mcpServers) continue;
    items.push(
      buildServerItem(name, entry.config, {
        enabled: false,
        source: 'global',
        disabledAt: entry.disabledAt,
      }),
    );
  }

  const plugins = await listPlugins(scope);
  for (const plugin of plugins) {
    const pluginMcpPath = path.join(plugin.path, 'mcp_config.json');
    const pluginMcp = (await exists(pluginMcpPath))
      ? await readJsonSafe<ActiveMcpFile>(pluginMcpPath, { mcpServers: {} })
      : { mcpServers: {} };

    for (const [name, cfg] of Object.entries(pluginMcp.mcpServers ?? {})) {
      items.push(
        buildServerItem(name, cfg, {
          enabled: plugin.enabled,
          source: 'plugin',
          pluginDir: plugin.dirName,
        }),
      );
    }

    if (!plugin.isBuiltin) {
      const vaultPluginMcpPath = getVaultPluginMcpPath(scope, plugin.dirName);
      if (await exists(vaultPluginMcpPath)) {
        const vaultPluginMcp = await readJsonSafe<VaultMcpFile>(vaultPluginMcpPath, {
          mcpServers: {},
        });
        for (const [name, entry] of Object.entries(vaultPluginMcp.mcpServers ?? {})) {
          if (pluginMcp.mcpServers && name in pluginMcp.mcpServers) continue;
          items.push(
            buildServerItem(name, entry.config, {
              enabled: false,
              source: 'plugin',
              pluginDir: plugin.dirName,
              disabledAt: entry.disabledAt,
            }),
          );
        }
      }
    }
  }

  let rawActiveJson = JSON.stringify({ mcpServers: {} }, null, 2);
  if (await exists(activePath)) {
    rawActiveJson = await fsp.readFile(activePath, 'utf8');
  }

  items.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'global' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return { items, rawActiveJson };
}

export async function upsertMcpServer(
  scope: ResolvedScope,
  name: string,
  config: McpServerConfig,
  originalName?: string,
): Promise<McpServerItem[]> {
  const cleanName = sanitizeSegment(name, 'MCP 服务名称');
  validateMcpConfig(config);

  const activePath = getActiveMcpPath(scope);
  const vaultPath = getVaultMcpPath(scope);
  const activeFile = await readJsonSafe<ActiveMcpFile>(activePath, { mcpServers: {} });
  const vaultFile = await readJsonSafe<VaultMcpFile>(vaultPath, { mcpServers: {} });

  const activeMap = { ...(activeFile.mcpServers ?? {}) };
  const vaultMap = { ...(vaultFile.mcpServers ?? {}) };

  const targetOldName = originalName?.trim();
  let wasInVault = false;
  if (targetOldName && targetOldName in vaultMap && !(targetOldName in activeMap)) {
    wasInVault = true;
  } else if (!targetOldName && cleanName in vaultMap && !(cleanName in activeMap)) {
    wasInVault = true;
  }

  await createBackup(scope, `保存 MCP 服务 ${cleanName}`);

  if (targetOldName && targetOldName !== cleanName) {
    delete activeMap[targetOldName];
    delete vaultMap[targetOldName];
  }

  if (wasInVault) {
    vaultMap[cleanName] = {
      config,
      disabledAt: vaultMap[cleanName]?.disabledAt || new Date().toISOString(),
    };
    await atomicWriteFile(vaultPath, JSON.stringify({ mcpServers: vaultMap }, null, 2) + '\n');
    if (targetOldName && targetOldName !== cleanName) {
      await atomicWriteFile(
        activePath,
        JSON.stringify({ ...activeFile, mcpServers: activeMap }, null, 2) + '\n',
      );
    }
  } else {
    activeMap[cleanName] = config;
    await atomicWriteFile(
      activePath,
      JSON.stringify({ ...activeFile, mcpServers: activeMap }, null, 2) + '\n',
    );
    if (targetOldName && targetOldName !== cleanName) {
      await atomicWriteFile(vaultPath, JSON.stringify({ mcpServers: vaultMap }, null, 2) + '\n');
    }
  }

  return (await listMcpServers(scope)).items;
}

export async function toggleMcpServer(
  scope: ResolvedScope,
  name: string,
  enabled: boolean,
  options?: { skipBackup?: boolean },
): Promise<McpServerItem[]> {
  const activePath = getActiveMcpPath(scope);
  const vaultPath = getVaultMcpPath(scope);
  const activeFile = await readJsonSafe<ActiveMcpFile>(activePath, { mcpServers: {} });
  const vaultFile = await readJsonSafe<VaultMcpFile>(vaultPath, { mcpServers: {} });

  const activeMap = { ...(activeFile.mcpServers ?? {}) };
  const vaultMap = { ...(vaultFile.mcpServers ?? {}) };

  if (enabled) {
    if (name in activeMap) {
      return (await listMcpServers(scope)).items;
    }
    const entry = vaultMap[name];
    if (!entry) {
      throw new AppError(`在暂存保险箱中未找到 MCP 服务：${name}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `启用 MCP 服务 ${name}`);
    }
    activeMap[name] = entry.config;
    delete vaultMap[name];
  } else {
    if (name in vaultMap && !(name in activeMap)) {
      return (await listMcpServers(scope)).items;
    }
    const cfg = activeMap[name];
    if (!cfg) {
      throw new AppError(`未找到可停用的全局 MCP 服务：${name}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `停用并暂存 MCP 服务 ${name}`);
    }
    vaultMap[name] = {
      config: cfg,
      disabledAt: new Date().toISOString(),
    };
    delete activeMap[name];
  }

  await atomicWriteFile(
    activePath,
    JSON.stringify({ ...activeFile, mcpServers: activeMap }, null, 2) + '\n',
  );
  await atomicWriteFile(vaultPath, JSON.stringify({ mcpServers: vaultMap }, null, 2) + '\n');

  return (await listMcpServers(scope)).items;
}

export async function togglePluginMcpServer(
  scope: ResolvedScope,
  pluginDir: string,
  name: string,
  enabled: boolean,
  options?: { skipBackup?: boolean },
): Promise<McpServerItem[]> {
  const safePlugin = sanitizeSegment(pluginDir, '插件目录名');
  const plugins = await listPlugins(scope);
  const plugin = plugins.find((p) => p.dirName === safePlugin);
  if (!plugin) {
    throw new AppError(`未找到插件：${safePlugin}`, 404);
  }
  if (plugin.isBuiltin) {
    throw new AppError('内置插件内部 MCP 服务不支持单独拆出，请直接开关内置插件。', 400);
  }

  const activePath = path.join(plugin.path, 'mcp_config.json');
  const vaultPath = getVaultPluginMcpPath(scope, safePlugin);
  const activeFile = await readJsonSafe<ActiveMcpFile>(activePath, { mcpServers: {} });
  const vaultFile = await readJsonSafe<VaultMcpFile>(vaultPath, { mcpServers: {} });

  const activeMap = { ...(activeFile.mcpServers ?? {}) };
  const vaultMap = { ...(vaultFile.mcpServers ?? {}) };

  if (enabled) {
    if (name in activeMap) {
      return (await listMcpServers(scope)).items;
    }
    const entry = vaultMap[name];
    if (!entry) {
      throw new AppError(`在插件保险箱中未找到 MCP 服务：${safePlugin}/${name}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `启用插件 MCP ${safePlugin}/${name}`);
    }
    activeMap[name] = entry.config;
    delete vaultMap[name];
  } else {
    if (name in vaultMap && !(name in activeMap)) {
      return (await listMcpServers(scope)).items;
    }
    const cfg = activeMap[name];
    if (!cfg) {
      throw new AppError(`在插件中未找到启用的 MCP 服务：${safePlugin}/${name}`, 404);
    }
    if (!options?.skipBackup) {
      await createBackup(scope, `停用暂存插件 MCP ${safePlugin}/${name}`);
    }
    vaultMap[name] = {
      config: cfg,
      disabledAt: new Date().toISOString(),
    };
    delete activeMap[name];
  }

  await atomicWriteFile(
    activePath,
    JSON.stringify({ ...activeFile, mcpServers: activeMap }, null, 2) + '\n',
  );
  await atomicWriteFile(vaultPath, JSON.stringify({ mcpServers: vaultMap }, null, 2) + '\n');

  return (await listMcpServers(scope)).items;
}

export async function deleteMcpServer(scope: ResolvedScope, name: string): Promise<void> {
  const activePath = getActiveMcpPath(scope);
  const vaultPath = getVaultMcpPath(scope);
  const activeFile = await readJsonSafe<ActiveMcpFile>(activePath, { mcpServers: {} });
  const vaultFile = await readJsonSafe<VaultMcpFile>(vaultPath, { mcpServers: {} });

  const activeMap = { ...(activeFile.mcpServers ?? {}) };
  const vaultMap = { ...(vaultFile.mcpServers ?? {}) };

  if (!(name in activeMap) && !(name in vaultMap)) {
    throw new AppError(`未找到 MCP 服务：${name}`, 404);
  }

  await createBackup(scope, `删除 MCP 服务 ${name}`);
  delete activeMap[name];
  delete vaultMap[name];

  await atomicWriteFile(
    activePath,
    JSON.stringify({ ...activeFile, mcpServers: activeMap }, null, 2) + '\n',
  );
  await atomicWriteFile(vaultPath, JSON.stringify({ mcpServers: vaultMap }, null, 2) + '\n');
}

export async function saveRawMcpConfig(scope: ResolvedScope, rawJson: string): Promise<void> {
  let parsed: ActiveMcpFile;
  try {
    parsed = JSON.parse(rawJson) as ActiveMcpFile;
  } catch (err) {
    throw new AppError(`JSON 格式解析失败：${(err as Error).message}`);
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.mcpServers || typeof parsed.mcpServers !== 'object') {
    throw new AppError('原始配置中必须包含顶层 "mcpServers" 对象。');
  }
  for (const [key, cfg] of Object.entries(parsed.mcpServers)) {
    if (!key.trim()) throw new AppError('MCP 服务名称不能为空。');
    validateMcpConfig(cfg);
  }

  await createBackup(scope, '保存原始 mcp_config.json');
  await atomicWriteFile(getActiveMcpPath(scope), JSON.stringify(parsed, null, 2) + '\n');
}

async function resolveCommandExecutable(command: string): Promise<{ found: boolean; resolvedPath?: string }> {
  const looksLikePath = command.includes('/') || command.includes('\\') || /^[a-zA-Z]:/.test(command);
  if (looksLikePath) {
    const ok = await exists(command);
    return { found: ok, resolvedPath: ok ? command : undefined };
  }

  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const { stdout } = await execFileAsync(locator, [command], {
      windowsHide: true,
      timeout: 3000,
    });
    const firstLine = stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return { found: Boolean(firstLine), resolvedPath: firstLine };
  } catch {
    return { found: false };
  }
}

async function killProcessTree(pid: number | undefined): Promise<void> {
  if (!pid) return;
  if (process.platform === 'win32') {
    await execFileAsync('taskkill', ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
      timeout: 3000,
    }).catch(() => undefined);
  } else {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // ignore
      }
    }
  }
}

async function probeHttpMcp(item: McpServerItem): Promise<McpProbeResult> {
  const targetUrl = item.url || '';
  const start = Date.now();
  try {
    const initPayload = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'antigravity-hub', version: '1.0.0' },
      },
    };
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(item.headers ?? {}),
      },
      body: JSON.stringify(initPayload),
      signal: AbortSignal.timeout(6000),
    });
    const latencyMs = Date.now() - start;
    const text = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        transport: 'http',
        latencyMs,
        tools: [],
        error: `HTTP ${res.status} ${res.statusText}${text ? `：${text.slice(0, 160)}` : ''}`,
      };
    }

    let serverInfo: McpProbeResult['serverInfo'];
    try {
      const jsonText = text.startsWith('data:')
        ? text
            .split(/\r?\n/)
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .find(Boolean) ?? ''
        : text;
      const parsed = JSON.parse(jsonText) as { result?: { serverInfo?: { name?: string; version?: string } } };
      serverInfo = parsed?.result?.serverInfo;
    } catch {
      // Server returned HTTP 200 without standard JSON-RPC body
    }

    return {
      ok: true,
      transport: 'http',
      latencyMs,
      serverInfo,
      tools: [],
    };
  } catch (err) {
    return {
      ok: false,
      transport: 'http',
      latencyMs: Date.now() - start,
      tools: [],
      error: (err as Error).message || '远程服务连接超时或不可达。',
    };
  }
}

async function probeStdioMcp(item: McpServerItem): Promise<McpProbeResult> {
  const start = Date.now();
  const cmd = item.command?.trim() || '';
  if (!cmd) {
    return {
      ok: false,
      transport: 'stdio',
      commandFound: false,
      latencyMs: 0,
      tools: [],
      error: '缺少启动命令 (command)。',
    };
  }

  const resolved = await resolveCommandExecutable(cmd);
  if (!resolved.found) {
    return {
      ok: false,
      transport: 'stdio',
      commandFound: false,
      latencyMs: Date.now() - start,
      tools: [],
      error: `未在系统 PATH 或路径中找到可执行程序：${cmd}`,
    };
  }

  const resolvedPath = resolved.resolvedPath || cmd;
  const needShell =
    process.platform === 'win32' && /\.(cmd|bat|ps1)$/i.test(resolvedPath);

  return new Promise<McpProbeResult>((resolve) => {
    let settled = false;
    let stderrBuf = '';
    let stdoutBuf = '';
    let serverInfo: McpProbeResult['serverInfo'];
    let tools: McpProbeTool[] = [];
    let sentToolsList = false;

    const child = spawn(needShell ? cmd : resolvedPath, item.args ?? [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: needShell,
      env: { ...process.env, ...(item.env ?? {}) },
    });

    const finish = async (result: McpProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      await killProcessTree(child.pid);
      resolve(result);
    };

    const timer = setTimeout(() => {
      void finish({
        ok: Boolean(serverInfo),
        transport: 'stdio',
        commandFound: true,
        resolvedPath,
        latencyMs: Date.now() - start,
        serverInfo,
        tools,
        warning: serverInfo ? '已完成初始化握手，但拉取工具列表超时。' : undefined,
        error: serverInfo
          ? undefined
          : `命令可启动，但在 6 秒内未收到 MCP initialize 响应${stderrBuf ? `（stderr：${stderrBuf.trim().slice(0, 180)}）` : ''}。`,
      });
    }, 6000);

    child.on('error', (err) => {
      void finish({
        ok: false,
        transport: 'stdio',
        commandFound: true,
        resolvedPath,
        latencyMs: Date.now() - start,
        tools: [],
        error: `进程启动失败：${err.message}`,
      });
    });

    child.on('exit', (code) => {
      if (settled) return;
      void finish({
        ok: Boolean(serverInfo),
        transport: 'stdio',
        commandFound: true,
        resolvedPath,
        latencyMs: Date.now() - start,
        serverInfo,
        tools,
        error: serverInfo
          ? undefined
          : `进程提前退出（退出码 ${code ?? 'unknown'}）${stderrBuf ? `：${stderrBuf.trim().slice(0, 200)}` : ''}`,
      });
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderrBuf.length < 1024) {
        stderrBuf += chunk.toString('utf8');
      }
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const msg = JSON.parse(trimmed) as {
            id?: number;
            result?: {
              serverInfo?: { name?: string; version?: string };
              tools?: Array<{ name: string; description?: string }>;
            };
            error?: { message?: string };
          };

          if (msg.id === 1) {
            if (msg.error) {
              void finish({
                ok: false,
                transport: 'stdio',
                commandFound: true,
                resolvedPath,
                latencyMs: Date.now() - start,
                tools: [],
                error: msg.error.message || 'MCP initialize 返回错误。',
              });
              return;
            }
            serverInfo = msg.result?.serverInfo;
            if (!sentToolsList) {
              sentToolsList = true;
              const initializedNote = JSON.stringify({
                jsonrpc: '2.0',
                method: 'notifications/initialized',
              });
              const toolsReq = JSON.stringify({
                jsonrpc: '2.0',
                id: 2,
                method: 'tools/list',
                params: {},
              });
              child.stdin?.write(`${initializedNote}\n${toolsReq}\n`);
            }
          } else if (msg.id === 2) {
            tools = Array.isArray(msg.result?.tools)
              ? msg.result.tools.map((t) => ({ name: t.name, description: t.description }))
              : [];
            void finish({
              ok: true,
              transport: 'stdio',
              commandFound: true,
              resolvedPath,
              latencyMs: Date.now() - start,
              serverInfo,
              tools,
            });
            return;
          }
        } catch {
          // Ignore non-JSON stdout banner lines
        }
      }
    });

    const initReq = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'antigravity-hub', version: '1.0.0' },
      },
    });
    child.stdin?.write(`${initReq}\n`);
  });
}

export async function probeMcpServer(
  scope: ResolvedScope,
  name: string,
  source?: 'global' | 'plugin',
  pluginDir?: string,
): Promise<McpProbeResult> {
  const { items } = await listMcpServers(scope);
  const found = items.find((item) => {
    if (item.name !== name) return false;
    if (source && item.source !== source) return false;
    if (pluginDir && item.pluginDir !== pluginDir) return false;
    return true;
  });

  if (!found) {
    throw new AppError(`未找到 MCP 服务：${name}`, 404);
  }

  if (found.transport === 'http') {
    return probeHttpMcp(found);
  }
  return probeStdioMcp(found);
}
