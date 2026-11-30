/**
 * @module server/index
 * Unified Express 5 + HTTP/SSE backend for Antigravity Together.
 * Serves:
 * - Pillar 1 (Antigravity Hub): `/api/scopes`, `/api/overview`, `/api/suites`, `/api/plugins`, `/api/skills`, `/api/mcp`, `/api/rules`, `/api/hooks`, `/api/import`, `/api/backups`
 * - Pillar 2 (Metro Theme Studio): `/api/theme/*`
 * - Pillar 3 (Star Companion Pet): `/api/pet/*` and static `/pet-assets/*`
 * - Control Center SPA: built `dist/` static assets
 *
 * Isolation env vars (used by automated tests and preview mode):
 * - `TOGETHER_PORT` / `PORT` (default `4320`, `0` for ephemeral)
 * - `TOGETHER_NO_HOST_DISCOVERY=1` (disable CDP host probing)
 * - `TOGETHER_THEME_STATE_DIR` (override `.local-state`)
 * - `TOGETHER_PET_DATA_DIR` (override `~/.antigravity-cat-widget`)
 * - `TOGETHER_SKIP_AUTOLAUNCH_PET=1` (prevent spawning Electron on boot)
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { OverviewData } from '../shared/types.js';
import { buildMetroIconBuffer } from '../scripts/build-icon.mjs';
import { AppError } from './services/safety.js';
import { addWorkspace, listScopes, removeWorkspace, resolveScope } from './services/scopes.js';
import { createBackup, listBackups, restoreBackup } from './services/backups.js';
import { deletePlugin, listPlugins, packPlugin, togglePlugin } from './services/plugins.js';
import { consolidateSuite, listSuites, toggleSuite } from './services/suites.js';
import {
  createSkill,
  deleteSkill,
  getSkillDetail,
  listSkills,
  saveSkillContent,
  togglePluginSkill,
  toggleSkill,
} from './services/skills.js';
import {
  deleteMcpServer,
  listMcpServers,
  probeMcpServer,
  saveRawMcpConfig,
  toggleMcpServer,
  togglePluginMcpServer,
  upsertMcpServer,
} from './services/mcp.js';
import {
  createRule,
  deleteHook,
  deleteRule,
  listHooks,
  listRules,
  saveRawHooksJson,
  saveRule,
  toggleHook,
  upsertHook,
} from './services/rulesHooks.js';
import {
  applyCrossToolImport,
  installFromGithub,
  installFromZipBuffer,
  previewGithubRepo,
  previewZipBuffer,
  scanCrossTool,
} from './services/importer.js';
import { ThemeService } from './services/themeService.js';
import { PetService } from './services/petService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PET_ASSETS_DIR = path.join(ROOT_DIR, 'pet-runtime', 'assets');
const ICON_PATH = path.join(ROOT_DIR, 'assets', 'together.ico');

const PORT = Number(process.env.TOGETHER_PORT ?? process.env.PORT ?? 4320);
const HOST = '127.0.0.1';
const NO_HOST_DISCOVERY =
  process.env.TOGETHER_NO_HOST_DISCOVERY === '1' ||
  process.argv.includes('--no-host-discovery');

function getScopeId(req: Request): string | undefined {
  const q = req.query.scope;
  if (typeof q === 'string' && q.trim()) return q.trim();
  const b = (req.body as { scope?: string } | undefined)?.scope;
  if (typeof b === 'string' && b.trim()) return b.trim();
  return undefined;
}

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

async function main(): Promise<void> {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '30mb' }));

  const httpServer = http.createServer(app);
  const boundPort = await new Promise<number>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(Number.isFinite(PORT) ? PORT : 4320, HOST, () => {
      const addr = httpServer.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 4320);
    });
  });

  const petService = new PetService({
    rootDir: ROOT_DIR,
    port: boundPort,
    noHostDiscovery: NO_HOST_DISCOVERY,
    dataDir: process.env.TOGETHER_PET_DATA_DIR,
  });

  const themeService = new ThemeService({
    rootDir: ROOT_DIR,
    port: boundPort,
    noHostDiscovery: NO_HOST_DISCOVERY,
    stateDir: process.env.TOGETHER_THEME_STATE_DIR,
    onThemeChanged: (notice) => {
      if (notice.action === 'toggle' || notice.action === 'takeover') {
        petService.notifyCrossModule({
          title: notice.enabled ? '磁贴皮肤已开启' : '磁贴皮肤已关闭',
          body: notice.enabled
            ? `已为 Antigravity 换上「${notice.paletteName}」`
            : 'Antigravity 已恢复原生外观',
          detail: notice.mode === 'light' ? '浅色画廊配色' : '深色暗岩配色',
          expression: notice.enabled ? 'proud' : null,
        });
      } else if (notice.action === 'palette' && notice.enabled) {
        petService.notifyCrossModule({
          title: '配色已热更新',
          body: `已切换至「${notice.paletteName}」`,
          detail: notice.mode === 'light' ? '浅色系' : '深色系',
          expression: 'proud',
        });
      }
    },
  });

  let shuttingDown = false;
  async function shutdown(exitProcess = true): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await themeService.stop();
    } catch {
      // Ignore CDP restore errors on exit
    }
    try {
      await petService.stop();
    } catch {
      // Ignore pet stop errors on exit
    }
    await new Promise<void>((resolve) => {
      const forceTimer = setTimeout(() => {
        httpServer.closeAllConnections?.();
        resolve();
      }, 300);
      forceTimer.unref?.();
      httpServer.closeIdleConnections?.();
      httpServer.close(() => {
        clearTimeout(forceTimer);
        resolve();
      });
    });
    if (exitProcess) {
      process.exit(0);
    }
  }

  // --------------------------------------------------------------------------
  // System & Static Asset Routes
  // --------------------------------------------------------------------------

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'antigravity-together',
      version: '1.0.0',
      port: boundPort,
      pid: process.pid,
      noHostDiscovery: NO_HOST_DISCOVERY,
    });
  });

  app.get('/api/favicon.ico', (_req, res) => {
    const buf = fs.existsSync(ICON_PATH) ? fs.readFileSync(ICON_PATH) : buildMetroIconBuffer();
    res.writeHead(200, {
      'Content-Type': 'image/x-icon',
      'Cache-Control': 'no-store',
    });
    res.end(buf);
  });

  app.post('/api/shutdown', (_req, res) => {
    res.json({ ok: true });
    setTimeout(() => {
      void shutdown(true);
    }, 60);
  });

  if (fs.existsSync(PET_ASSETS_DIR)) {
    app.use('/pet-assets', express.static(PET_ASSETS_DIR));
  }

  // --------------------------------------------------------------------------
  // Pillar 1: Antigravity Hub Routes
  // --------------------------------------------------------------------------

  app.get(
    '/api/scopes',
    wrap(async (_req, res) => {
      res.json({ scopes: await listScopes() });
    }),
  );

  app.post(
    '/api/scopes',
    wrap(async (req, res) => {
      const { projectPath, label } = req.body as { projectPath: string; label?: string };
      const scope = await addWorkspace(projectPath, label);
      res.json({ scope, scopes: await listScopes() });
    }),
  );

  app.delete(
    '/api/scopes/:id',
    wrap(async (req, res) => {
      await removeWorkspace(String(req.params.id));
      res.json({ scopes: await listScopes() });
    }),
  );

  app.get(
    '/api/overview',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const [plugins, skills, mcpRes, rulesSummary, hooksRes, backups] = await Promise.all([
        listPlugins(scope),
        listSkills(scope),
        listMcpServers(scope),
        listRules(scope),
        listHooks(scope),
        listBackups(scope),
      ]);

      const data: OverviewData = {
        scope,
        counts: {
          pluginsTotal: plugins.length,
          pluginsEnabled: plugins.filter((p) => p.enabled).length,
          pluginsBuiltin: plugins.filter((p) => p.isBuiltin).length,
          skillsTotal: skills.length,
          skillsActive: skills.filter((s) => s.source === 'standalone' && s.enabled).length,
          skillsVaulted: skills.filter((s) => s.source === 'standalone' && !s.enabled).length,
          skillsPlugin: skills.filter((s) => s.source === 'plugin').length,
          mcpTotal: mcpRes.items.length,
          mcpActive: mcpRes.items.filter((m) => m.source === 'global' && m.enabled).length,
          mcpVaulted: mcpRes.items.filter((m) => m.source === 'global' && !m.enabled).length,
          mcpPlugin: mcpRes.items.filter((m) => m.source === 'plugin').length,
          rulesCount: rulesSummary.items.length,
          hooksCount: hooksRes.items.length,
          backupsCount: backups.length,
        },
        rulesBudget: {
          totalEstimatedTokens: rulesSummary.totalEstimatedTokens,
          tokenBudget: rulesSummary.tokenBudget,
          budgetPercent: rulesSummary.budgetPercent,
        },
        recentBackups: backups.slice(0, 5),
      };
      res.json(data);
    }),
  );

  app.get(
    '/api/suites',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await listSuites(scope));
    }),
  );

  app.post(
    '/api/suites/:id/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      const suiteId = String(req.params.id);
      const result = await toggleSuite(scope, suiteId, Boolean(enabled));
      petService.notifyCrossModule({
        title: enabled ? '能力套件已热装入' : '能力套件已暂存保险箱',
        body: `套件「${suiteId}」${enabled ? '已启用' : '已收起'}`,
        detail: `影响 ${result.changedCount} 项配置`,
        expression: enabled ? 'proud' : null,
      });
      res.json(result);
    }),
  );

  app.post(
    '/api/suites/:id/consolidate',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const result = await consolidateSuite(scope, String(req.params.id));
      petService.notifyCrossModule({
        title: '插件收编完成',
        body: `已打包为独立插件「${result.created.displayName || result.created.name}」`,
        expression: 'proud',
      });
      res.json(result);
    }),
  );

  app.get(
    '/api/plugins',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json({ items: await listPlugins(scope) });
    }),
  );

  app.post(
    '/api/plugins/:dirName/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      const dirName = String(req.params.dirName);
      const items = await togglePlugin(scope, dirName, Boolean(enabled));
      petService.notifyCrossModule({
        title: enabled ? '插件已启用' : '插件已停用',
        body: `${dirName} ${enabled ? '已就绪' : '已安全停用'}`,
        expression: enabled ? 'proud' : null,
      });
      res.json({ items });
    }),
  );

  app.delete(
    '/api/plugins/:dirName',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      await deletePlugin(scope, String(req.params.dirName));
      res.json({ items: await listPlugins(scope) });
    }),
  );

  app.post(
    '/api/plugins/pack',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const created = await packPlugin(scope, req.body);
      res.json({ created, items: await listPlugins(scope) });
    }),
  );

  app.post(
    '/api/plugins/:pluginDir/skills/:dirName/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      const items = await togglePluginSkill(
        scope,
        String(req.params.pluginDir),
        String(req.params.dirName),
        Boolean(enabled),
      );
      res.json({ items });
    }),
  );

  app.post(
    '/api/plugins/:pluginDir/mcp/:name/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      await togglePluginMcpServer(
        scope,
        String(req.params.pluginDir),
        String(req.params.name),
        Boolean(enabled),
      );
      res.json(await listMcpServers(scope));
    }),
  );

  app.get(
    '/api/skills',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json({ items: await listSkills(scope) });
    }),
  );

  app.get(
    '/api/skills/:dirName',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const source = req.query.source === 'plugin' ? 'plugin' : 'standalone';
      const pluginDir = typeof req.query.pluginDir === 'string' ? req.query.pluginDir : undefined;
      const detail = await getSkillDetail(scope, String(req.params.dirName), source, pluginDir);
      res.json({ detail });
    }),
  );

  app.post(
    '/api/skills',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const detail = await createSkill(scope, req.body);
      res.json({ detail, items: await listSkills(scope) });
    }),
  );

  app.put(
    '/api/skills/:dirName',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { content } = req.body as { content: string };
      const detail = await saveSkillContent(scope, String(req.params.dirName), content);
      res.json({ detail, items: await listSkills(scope) });
    }),
  );

  app.post(
    '/api/skills/:dirName/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      const items = await toggleSkill(scope, String(req.params.dirName), Boolean(enabled));
      res.json({ items });
    }),
  );

  app.delete(
    '/api/skills/:dirName',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      await deleteSkill(scope, String(req.params.dirName));
      res.json({ items: await listSkills(scope) });
    }),
  );

  app.get(
    '/api/mcp',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await listMcpServers(scope));
    }),
  );

  app.post(
    '/api/mcp',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { name, config, originalName } = req.body;
      const items = await upsertMcpServer(scope, name, config, originalName);
      const refreshed = await listMcpServers(scope);
      res.json({ items, rawActiveJson: refreshed.rawActiveJson });
    }),
  );

  app.put(
    '/api/mcp/raw',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { rawJson } = req.body as { rawJson: string };
      await saveRawMcpConfig(scope, rawJson);
      res.json(await listMcpServers(scope));
    }),
  );

  app.post(
    '/api/mcp/:name/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      await toggleMcpServer(scope, String(req.params.name), Boolean(enabled));
      res.json(await listMcpServers(scope));
    }),
  );

  app.delete(
    '/api/mcp/:name',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      await deleteMcpServer(scope, String(req.params.name));
      res.json(await listMcpServers(scope));
    }),
  );

  app.post(
    '/api/mcp/:name/probe',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { source, pluginDir } = (req.body ?? {}) as {
        source?: 'global' | 'plugin';
        pluginDir?: string;
      };
      const result = await probeMcpServer(scope, String(req.params.name), source, pluginDir);
      res.json({ result });
    }),
  );

  app.get(
    '/api/rules',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await listRules(scope));
    }),
  );

  app.put(
    '/api/rules',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { relativePath, content } = req.body as { relativePath: string; content: string };
      res.json(await saveRule(scope, relativePath, content));
    }),
  );

  app.post(
    '/api/rules',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { fileName, content } = req.body as { fileName: string; content: string };
      res.json(await createRule(scope, fileName, content));
    }),
  );

  app.delete(
    '/api/rules',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const relativePath = String(req.query.relativePath || '');
      res.json(await deleteRule(scope, relativePath));
    }),
  );

  app.get(
    '/api/hooks',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await listHooks(scope));
    }),
  );

  app.post(
    '/api/hooks',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { name, config } = req.body as { name: string; config: Record<string, unknown> };
      res.json(await upsertHook(scope, name, config));
    }),
  );

  app.post(
    '/api/hooks/:name/toggle',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { enabled } = req.body as { enabled: boolean };
      res.json(await toggleHook(scope, String(req.params.name), Boolean(enabled)));
    }),
  );

  app.put(
    '/api/hooks/raw',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { rawJson } = req.body as { rawJson: string };
      res.json(await saveRawHooksJson(scope, rawJson));
    }),
  );

  app.delete(
    '/api/hooks/:name',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await deleteHook(scope, String(req.params.name)));
    }),
  );

  app.get(
    '/api/import/cross-tool/scan',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await scanCrossTool(scope));
    }),
  );

  app.post(
    '/api/import/cross-tool/apply',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await applyCrossToolImport(scope, req.body));
    }),
  );

  app.post(
    '/api/import/github/preview',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { url } = req.body as { url: string };
      res.json(await previewGithubRepo(scope, url));
    }),
  );

  app.post(
    '/api/import/github/install',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json(await installFromGithub(scope, req.body));
    }),
  );

  app.post(
    '/api/import/zip/preview',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { base64, fileName } = req.body as { base64: string; fileName?: string };
      if (!base64) throw new AppError('未收到 ZIP 文件内容。');
      const clean = base64.replace(/^data:[^;]+;base64,/, '');
      res.json(await previewZipBuffer(scope, Buffer.from(clean, 'base64'), fileName));
    }),
  );

  app.post(
    '/api/import/zip/install',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { base64, itemIds, conflictPolicy, fileName } = req.body as {
        base64: string;
        itemIds: string[];
        conflictPolicy?: 'skip' | 'overwrite' | 'rename';
        fileName?: string;
      };
      if (!base64) throw new AppError('未收到 ZIP 文件内容。');
      const clean = base64.replace(/^data:[^;]+;base64,/, '');
      res.json(
        await installFromZipBuffer(
          scope,
          Buffer.from(clean, 'base64'),
          itemIds,
          conflictPolicy,
          fileName,
        ),
      );
    }),
  );

  app.get(
    '/api/backups',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      res.json({ items: await listBackups(scope) });
    }),
  );

  app.post(
    '/api/backups',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const { reason } = (req.body ?? {}) as { reason?: string };
      const snapshot = await createBackup(scope, reason || '手动创建备份快照');
      petService.notifyCrossModule({
        title: '时光机快照已保存',
        body: snapshot.reason,
        detail: `包含 ${snapshot.files.length} 项配置`,
        expression: 'proud',
      });
      res.json({ snapshot, items: await listBackups(scope) });
    }),
  );

  app.post(
    '/api/backups/:id/restore',
    wrap(async (req, res) => {
      const scope = await resolveScope(getScopeId(req));
      const snapshot = await restoreBackup(scope, String(req.params.id));
      petService.notifyCrossModule({
        title: '时光机回滚完成',
        body: `已恢复至快照「${snapshot.reason}」`,
        expression: 'proud',
      });
      res.json({ snapshot, items: await listBackups(scope) });
    }),
  );

  // --------------------------------------------------------------------------
  // Pillar 2: Metro Theme Studio Routes
  // --------------------------------------------------------------------------

  app.get('/api/theme/state', (_req, res) => {
    res.json(themeService.getState());
  });

  app.get('/api/theme/css', (_req, res) => {
    const state = themeService.getState();
    res.writeHead(200, {
      'Content-Type': 'text/css; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(state.assembled.css);
  });

  app.get('/api/theme/events', (req, res) => {
    themeService.subscribeSse(req, res);
  });

  app.get(
    '/api/theme/host-payload.json',
    wrap(async (_req, res) => {
      const installSource = await themeService.getHostPayloadSource();
      res.json({ installSource });
    }),
  );

  app.patch(
    '/api/theme/settings',
    wrap(async (req, res) => {
      const patch = (req.body ?? {}) as Record<string, unknown>;
      res.json(await themeService.updateSettings(patch));
    }),
  );

  app.post(
    '/api/theme/toggle',
    wrap(async (req, res) => {
      const { enabled } = (req.body ?? {}) as { enabled?: boolean };
      const targetEnabled =
        typeof enabled === 'boolean' ? enabled : !themeService.getState().settings.enabled;
      res.json(await themeService.toggle(targetEnabled));
    }),
  );

  app.post(
    '/api/theme/takeover',
    wrap(async (_req, res) => {
      res.json(await themeService.takeover());
    }),
  );

  app.post(
    '/api/theme/reset',
    wrap(async (_req, res) => {
      res.json(await themeService.reset());
    }),
  );

  app.post(
    '/api/theme/undo',
    wrap(async (_req, res) => {
      res.json(await themeService.undo());
    }),
  );

  app.post(
    '/api/theme/palettes',
    wrap(async (req, res) => {
      const body = (req.body ?? {}) as {
        id: string;
        name?: string;
        subtitle?: string;
        mode?: 'light' | 'dark';
        colors?: Record<string, string>;
      };
      const state = await themeService.saveCustomPalette(body);
      res.status(201).json(state);
    }),
  );

  // --------------------------------------------------------------------------
  // Pillar 3: Star Companion Widget Routes
  // --------------------------------------------------------------------------

  app.get('/api/pet/state', (_req, res) => {
    res.json(petService.getState());
  });

  app.get('/api/pet/events', (req, res) => {
    petService.subscribeSse(req, res);
  });

  app.patch('/api/pet/settings', (req, res) => {
    const patch = (req.body ?? {}) as Record<string, unknown>;
    res.json(petService.updateSettings(patch));
  });

  app.post(
    '/api/pet/launch',
    wrap(async (_req, res) => {
      res.json(await petService.launchOverlay());
    }),
  );

  app.post(
    '/api/pet/stop',
    wrap(async (_req, res) => {
      res.json(await petService.stopOverlay());
    }),
  );

  app.post('/api/pet/command', (req, res) => {
    const { command, payload } = (req.body ?? {}) as { command?: string; payload?: unknown };
    if (!command) throw new AppError('缺少命令名称。');
    res.json(petService.sendCommand(command, payload));
  });

  app.post('/api/pet/pointer', (req, res) => {
    const { action } = (req.body ?? {}) as { action?: string };
    if (!action) throw new AppError('缺少交互动作。');
    res.json(petService.handlePointer(action));
  });

  app.post('/api/pet/notify', (req, res) => {
    const body = (req.body ?? {}) as {
      title?: string;
      body?: string;
      detail?: string;
      meta?: string;
      durationMs?: number;
      expression?: 'proud' | 'crying' | null;
    };
    const notification = petService.notifyCrossModule({
      title: body.title || 'Antigravity Together',
      body: body.body || '收到一条同步通知',
      detail: body.detail,
      meta: body.meta,
      durationMs: body.durationMs,
      expression: body.expression,
    });
    res.json({ ok: true, notification });
  });

  app.post('/api/pet/overlay-telemetry', (req, res) => {
    const patch = (req.body ?? {}) as Record<string, unknown>;
    res.json(petService.reportOverlayTelemetry(patch));
  });

  app.get('/api/pet/audio/:type', (req, res) => {
    const type = req.params.type === 'release' ? 'release' : 'press';
    const force = req.query.audition === '1';
    const asset = petService.getAudioAsset(type, force);
    res.json({ asset });
  });

  // --------------------------------------------------------------------------
  // Error Handler & Built Frontend SPA Serving
  // --------------------------------------------------------------------------

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : '服务器内部处理失败。';
    res.status(500).json({ error: message });
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get(/^\/(?!api\/|pet-assets\/).*/, (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  // Start background monitors & telemetry
  petService.start();
  themeService.start();

  if (
    petService.getState().settings.autoLaunchPet &&
    process.env.TOGETHER_SKIP_AUTOLAUNCH_PET !== '1'
  ) {
    void petService.launchOverlay().catch(() => {});
  }

  console.log(`Antigravity Together server running at http://${HOST}:${boundPort}`);

  process.on('SIGINT', () => void shutdown(true));
  process.on('SIGTERM', () => void shutdown(true));
  process.on('SIGBREAK', () => void shutdown(true));
}

main().catch((err) => {
  console.error('Antigravity Together failed to start:', err);
  process.exit(1);
});
