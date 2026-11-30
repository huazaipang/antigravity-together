/**
 * @module server/services/themeService
 * Unified TypeScript service wrapping the zero-disk-mutation Metro Atelier core
 * (`server/theme-core/*`). Manages theme settings with undo history, modular CSS
 * assembly, file-watcher hot-reloading, SSE state broadcasting, and reversible
 * localhost CDP injection into the running Antigravity host window.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Request, Response } from 'express';
import type { ThemePalette, ThemeState } from '../../shared/types.js';
import { ThemeFileWatcher } from '../theme-core/file-watcher.mjs';
import { saveCustomPalette } from '../theme-core/palette-registry.mjs';
import { SettingsStore } from '../theme-core/settings-store.mjs';
import { assembleTheme } from '../theme-core/style-assembler.mjs';
import { HostController } from '../theme-core/host-controller.mjs';

export interface ThemeChangeNotice {
  action: 'toggle' | 'palette' | 'takeover' | 'reset' | 'undo';
  enabled: boolean;
  paletteName: string;
  mode: 'light' | 'dark';
}

export interface ThemeServiceOptions {
  rootDir: string;
  port: number;
  noHostDiscovery?: boolean;
  stateDir?: string;
  onThemeChanged?: (notice: ThemeChangeNotice) => void;
}

export class ThemeService {
  private readonly rootDir: string;
  private readonly port: number;
  private readonly noHostDiscovery: boolean;
  private readonly palettesDir: string;
  private readonly stylesDir: string;
  private readonly hostDir: string;
  private readonly payloadFile: string;
  private readonly settingsStore: InstanceType<typeof SettingsStore>;
  private readonly hostController: InstanceType<typeof HostController>;
  private readonly watcher: InstanceType<typeof ThemeFileWatcher>;
  private readonly sseClients = new Set<Response>();
  private readonly onThemeChanged?: (notice: ThemeChangeNotice) => void;
  private lastPayloadMtime = 0;

  constructor(options: ThemeServiceOptions) {
    this.rootDir = options.rootDir;
    this.port = options.port;
    this.noHostDiscovery = Boolean(options.noHostDiscovery);
    this.onThemeChanged = options.onThemeChanged;

    const stateDir = options.stateDir
      ? path.resolve(options.stateDir)
      : path.join(this.rootDir, '.local-state');

    const defaultsPath = path.join(this.rootDir, 'config', 'theme-defaults.json');
    const settingsFilePath = path.join(stateDir, 'theme-settings.json');

    this.palettesDir = path.join(this.rootDir, 'themes', 'palettes');
    this.stylesDir = path.join(this.rootDir, 'themes', 'styles');
    this.hostDir = path.join(this.rootDir, 'server', 'theme-core');
    this.payloadFile = path.join(this.hostDir, 'host-payload.mjs');
    this.lastPayloadMtime = this.getPayloadMtime();

    this.settingsStore = new SettingsStore({
      filePath: settingsFilePath,
      defaultsPath,
    });

    this.hostController = new HostController({
      noHostDiscovery: this.noHostDiscovery,
      getExcludePorts: () => [this.port, 5173],
      assemble: (settings: object) =>
        assembleTheme({
          palettesDir: this.palettesDir,
          stylesDir: this.stylesDir,
          settings: settings as Record<string, unknown>,
        }),
      loadInstallFn: async (version: number) => {
        const mod = (await import(`${pathToFileURL(this.payloadFile).href}?v=${version}`)) as {
          installMetroTheme: unknown;
        };
        return mod.installMetroTheme;
      },
      onStatus: () => {
        this.broadcastState();
      },
    });

    this.watcher = new ThemeFileWatcher(
      [this.palettesDir, this.stylesDir, this.hostDir],
      () => {
        const nextMtime = this.getPayloadMtime();
        const payloadChanged = nextMtime !== this.lastPayloadMtime;
        if (payloadChanged) {
          this.lastPayloadMtime = nextMtime;
        }
        void this.hostController.forceRefresh(payloadChanged);
        this.broadcastState();
      },
    );
  }

  private getPayloadMtime(): number {
    try {
      return fs.statSync(this.payloadFile).mtimeMs;
    } catch {
      return 0;
    }
  }

  start(): void {
    this.watcher.start();
    this.hostController.start(this.settingsStore.getAll());
  }

  async stop(): Promise<void> {
    this.watcher.close();
    await this.hostController.stop();
    for (const res of this.sseClients) {
      try {
        res.end();
      } catch {
        // Ignore stream close errors during shutdown.
      }
    }
    this.sseClients.clear();
  }

  getState(): ThemeState {
    const settings = this.settingsStore.getAll();
    const assembled = assembleTheme({
      palettesDir: this.palettesDir,
      stylesDir: this.stylesDir,
      settings,
    });
    return {
      settings,
      canUndo: this.settingsStore.canUndo(),
      status: this.hostController.status,
      noHostDiscovery: this.noHostDiscovery,
      palettes: assembled.palettes,
      modules: assembled.modules,
      assembled: {
        hash: assembled.hash,
        css: assembled.css,
        chatMode: assembled.chatMode,
        backdropPattern: assembled.backdropPattern,
        backdropOpacity: assembled.backdropOpacity,
        backdropDataUri: assembled.backdropDataUri,
        palette: assembled.palette,
      },
    } as ThemeState;
  }

  /**
   * Return the self-contained browser-serializable `installMetroTheme` function
   * source string so the frontend WYSIWYG iframe runs the exact same injector
   * logic as the CDP host runtime.
   */
  async getHostPayloadSource(): Promise<string> {
    const mod = (await import(
      `${pathToFileURL(this.payloadFile).href}?v=${this.getPayloadMtime()}`
    )) as { installMetroTheme: (...args: unknown[]) => unknown };
    return mod.installMetroTheme.toString();
  }

  broadcastState(): void {
    if (this.sseClients.size === 0) return;
    const payload = `event: state\ndata: ${JSON.stringify(this.getState())}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  subscribeSse(req: Request, res: Response): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`event: state\ndata: ${JSON.stringify(this.getState())}\n\n`);
    this.sseClients.add(res);
    req.on('close', () => {
      this.sseClients.delete(res);
    });
  }

  async updateSettings(patch: Record<string, unknown>): Promise<ThemeState> {
    const prev = this.settingsStore.getAll() as { paletteId?: string };
    const next = this.settingsStore.update(patch);
    await this.hostController.update(next);
    const state = this.getState();
    this.broadcastState();
    if (patch.paletteId && patch.paletteId !== prev.paletteId) {
      this.onThemeChanged?.({
        action: 'palette',
        enabled: state.settings.enabled,
        paletteName: state.assembled.palette.name,
        mode: state.assembled.palette.mode,
      });
    }
    return state;
  }

  async toggle(enabled: boolean): Promise<ThemeState> {
    const next = this.settingsStore.update({ enabled: Boolean(enabled) });
    await this.hostController.update(next);
    const state = this.getState();
    this.broadcastState();
    this.onThemeChanged?.({
      action: 'toggle',
      enabled: state.settings.enabled,
      paletteName: state.assembled.palette.name,
      mode: state.assembled.palette.mode,
    });
    return state;
  }

  async takeover(): Promise<ThemeState> {
    const next = this.settingsStore.update({ enabled: true });
    await this.hostController.takeover(next);
    const state = this.getState();
    this.broadcastState();
    this.onThemeChanged?.({
      action: 'takeover',
      enabled: state.settings.enabled,
      paletteName: state.assembled.palette.name,
      mode: state.assembled.palette.mode,
    });
    return state;
  }

  async reset(): Promise<ThemeState> {
    const next = this.settingsStore.reset();
    await this.hostController.update(next);
    const state = this.getState();
    this.broadcastState();
    this.onThemeChanged?.({
      action: 'reset',
      enabled: state.settings.enabled,
      paletteName: state.assembled.palette.name,
      mode: state.assembled.palette.mode,
    });
    return state;
  }

  async undo(): Promise<ThemeState> {
    const next = this.settingsStore.undo();
    await this.hostController.update(next);
    const state = this.getState();
    this.broadcastState();
    return state;
  }

  async saveCustomPalette(input: {
    id: string;
    name?: string;
    subtitle?: string;
    mode?: 'light' | 'dark';
    colors?: Record<string, string>;
  }): Promise<ThemeState> {
    const current = this.getState().assembled.palette;
    const saved = saveCustomPalette(this.palettesDir, {
      id: input.id,
      name: input.name || input.id,
      subtitle: input.subtitle || '用户自定义艺术配色',
      mode: input.mode === 'light' || input.mode === 'dark' ? input.mode : current.mode,
      author: 'Antigravity Together Studio',
      colors: {
        ...current.colors,
        ...(input.colors && typeof input.colors === 'object' ? input.colors : {}),
      },
    }) as ThemePalette;

    const next = this.settingsStore.update({ paletteId: saved.id, customColors: {} });
    await this.hostController.update(next);
    const state = this.getState();
    this.broadcastState();
    this.onThemeChanged?.({
      action: 'palette',
      enabled: state.settings.enabled,
      paletteName: saved.name,
      mode: saved.mode,
    });
    return state;
  }
}
