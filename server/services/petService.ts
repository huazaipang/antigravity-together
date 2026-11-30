/**
 * @module server/services/petService
 * Single source of truth for the Star Companion widget domain: manages settings
 * (`~/.antigravity-cat-widget/settings.json`), token usage ledger (`usage-v2.json`),
 * Antigravity transcript watcher, CDP quota polling, audio asset resolution,
 * cross-module celebration notifications, and the optional floating Electron
 * desktop overlay process (`pet-runtime/main.cjs`).
 */

import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { Request, Response } from 'express';
import type {
  PetNotification,
  PetOverlayRuntime,
  PetState,
} from '../../shared/types.js';
import { CdpClient } from '../theme-core/cdp-client.mjs';
import { discoverHost } from '../theme-core/host-discovery.mjs';

const require = createRequire(import.meta.url);

export interface PetServiceOptions {
  rootDir: string;
  port: number;
  noHostDiscovery?: boolean;
  dataDir?: string;
}

export interface NotifyInput {
  title: string;
  body: string;
  detail?: string;
  meta?: string;
  durationMs?: number;
  expression?: 'proud' | 'crying' | null;
}

export class PetService {
  private readonly rootDir: string;
  private readonly port: number;
  private readonly noHostDiscovery: boolean;
  private readonly dataDir: string;
  private readonly petRuntimeDir: string;

  // Loaded CJS domain singletons from pet-runtime/
  private readonly settingsManager: any;
  private readonly ledger: any;
  private readonly sm: any;
  private readonly adapter: any;
  private readonly quotaAdapter: any;
  private readonly audio: any;
  private readonly dialogue: { lines: Record<string, string[]> };

  private readonly sseClients = new Set<Response>();
  private readonly runningSteps = new Set<string>();
  private saveTimer: NodeJS.Timeout | null = null;
  private petChild: ChildProcess | null = null;
  private stopping = false;

  private sourceStatus: {
    online: boolean;
    source: string;
    coverage?: string;
    files: number;
    lastUpdated?: string | null;
  } = {
    online: false,
    source: '正在读取本机日志',
    files: 0,
  };

  private overlayRuntime: PetOverlayRuntime = {
    running: false,
    pid: null,
    electronAvailable: false,
    foreground: 'unknown',
    nativeAttached: false,
    withinHost: false,
    facing: 'right',
    dockSide: '',
    lastError: null,
  };

  private lastNotification: PetNotification | null = null;

  constructor(options: PetServiceOptions) {
    this.rootDir = options.rootDir;
    this.port = options.port;
    this.noHostDiscovery = Boolean(options.noHostDiscovery);
    this.dataDir = options.dataDir
      ? path.resolve(options.dataDir)
      : path.join(os.homedir(), '.antigravity-cat-widget');
    this.petRuntimeDir = path.join(this.rootDir, 'pet-runtime');

    const { SettingsManager } = require(path.join(this.petRuntimeDir, 'domain/settings.cjs'));
    const { UsageLedger } = require(path.join(this.petRuntimeDir, 'domain/ledger.cjs'));
    const { WidgetStateMachine } = require(path.join(this.petRuntimeDir, 'domain/state-machine.cjs'));
    const { TranscriptAdapter } = require(path.join(this.petRuntimeDir, 'adapters/transcript-adapter.cjs'));
    const { HostQuotaAdapter } = require(path.join(this.petRuntimeDir, 'adapters/host-quota.cjs'));
    const { AudioManager } = require(path.join(this.petRuntimeDir, 'domain/audio-manager.cjs'));

    this.dialogue = JSON.parse(
      fs.readFileSync(path.join(this.petRuntimeDir, 'assets/dialogue/zh-CN.json'), 'utf8'),
    );

    this.settingsManager = new SettingsManager(path.join(this.dataDir, 'settings.json'));
    this.ledger = new UsageLedger({ storagePath: path.join(this.dataDir, 'usage-v2.json') });
    this.sm = new WidgetStateMachine('offline');
    this.adapter = new TranscriptAdapter();
    this.audio = new AudioManager({ rootDir: this.petRuntimeDir });

    this.quotaAdapter = new HostQuotaAdapter({
      discover: () => discoverHost({ excludePorts: [this.port, 5173] }),
      Client: CdpClient,
    });

    this.overlayRuntime.electronAvailable = Boolean(this.resolveElectronExecutable());
    this.syncAudioConfig();
    this.wireAdapters();
  }

  private resolveElectronExecutable(): string | null {
    const binName = process.platform === 'win32' ? 'electron.exe' : 'electron';
    const localDist = path.join(this.rootDir, 'node_modules', 'electron', 'dist', binName);
    if (fs.existsSync(localDist)) {
      return localDist;
    }
    try {
      const resolved = require('electron');
      if (typeof resolved === 'string' && fs.existsSync(resolved)) {
        return resolved;
      }
    } catch {
      // Electron package missing
    }
    return null;
  }

  private syncAudioConfig(): void {
    this.audio.setEnabled(this.settingsManager.get('sound'));
    this.audio.setVolume(this.settingsManager.get('volume'));
    this.audio.setPreset(this.settingsManager.get('soundSet'));
  }

  private syncQuotaWarningState(): void {
    if (!['idle', 'warning'].includes(this.sm.persistentState)) return;
    const isManual = this.settingsManager.get('manualQuota') === true;
    const values = isManual
      ? [this.settingsManager.get('manualPercent'), this.settingsManager.get('manualWeeklyPercent')]
      : [this.quotaAdapter.snapshot.fiveHour, this.quotaAdapter.snapshot.weekly];
    const isLow = values.some((v) => typeof v === 'number' && v <= 20);
    this.sm.setPersistentState(isLow ? 'warning' : 'idle');
  }

  private wireAdapters(): void {
    this.quotaAdapter.on('change', () => {
      this.syncQuotaWarningState();
      this.broadcastEvent('state', this.getState());
    });

    this.sm.subscribe(() => {
      this.broadcastEvent('state', this.getState());
    });

    this.adapter.on('turnDone', (step: any) => {
      const recorded = this.ledger.recordStep(step);
      this.runningSteps.delete(`${step.sessionId}:${step.step_index}`);
      if (!step.historical) {
        this.sm.setPersistentState(this.runningSteps.size ? 'thinking' : 'idle');
        this.syncQuotaWarningState();
      }
      if (recorded) {
        if (this.saveTimer) clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
          this.ledger.save();
        }, 1000);
        if (!step.historical && !recorded.updated) {
          this.sm.handleTurnSuccess();
          this.broadcastEvent('step', recorded);
        }
      }
    });

    this.adapter.on('turnRunning', (s: any) => {
      if (!s.historical) {
        this.runningSteps.add(`${s.sessionId}:${s.stepIndex}`);
        this.sm.setPersistentState('thinking');
      }
    });

    this.adapter.on('turnError', (s: any) => {
      this.runningSteps.delete(`${s.sessionId}:${s.stepIndex}`);
      if (!s.historical) {
        this.sm.setPersistentState('error');
      }
    });

    this.adapter.on('status', (status: any) => {
      this.sourceStatus = status;
      if (!status.online) {
        this.sm.setPersistentState('offline');
      } else if (this.sm.persistentState === 'offline') {
        this.sm.setPersistentState(this.runningSteps.size ? 'thinking' : 'idle');
      }
      this.syncQuotaWarningState();
      this.broadcastEvent('state', this.getState());
    });
  }

  start(): void {
    this.adapter.start();
    if (!this.noHostDiscovery) {
      this.quotaAdapter.start();
    }
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.adapter.stop();
    this.quotaAdapter.stop();
    this.sm.destroy();
    try {
      this.ledger.save();
    } catch {
      // Ignore flush error on shutdown
    }

    await this.stopOverlay();

    for (const res of this.sseClients) {
      try {
        res.end();
      } catch {
        // Ignore stream close errors
      }
    }
    this.sseClients.clear();
  }

  getState(): PetState {
    this.ledger.quotaRemainingPercent =
      this.settingsManager.get('manualQuota') === true
        ? this.settingsManager.get('manualPercent')
        : null;

    return {
      state: this.sm.currentState,
      persistentState: this.sm.persistentState,
      settings: this.settingsManager.getAll(),
      quotaWindows: this.quotaAdapter.snapshot,
      ledger: this.ledger.getSnapshot(),
      source: this.sourceStatus,
      presets: this.audio.getPresetList(),
      dialogue: this.dialogue.lines,
      overlay: { ...this.overlayRuntime },
      lastNotification: this.lastNotification,
    };
  }

  private broadcastEvent(eventName: string, data: unknown): void {
    if (this.sseClients.size === 0) return;
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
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

  updateSettings(partial: Record<string, unknown>): PetState {
    this.settingsManager.update(partial);
    this.syncAudioConfig();
    this.syncQuotaWarningState();
    const state = this.getState();
    this.broadcastEvent('state', state);
    return state;
  }

  async launchOverlay(): Promise<PetState> {
    if (this.petChild && !this.petChild.killed && this.petChild.exitCode === null) {
      this.broadcastEvent('command', { command: 'recall' });
      return this.getState();
    }

    const electronExe = this.resolveElectronExecutable();
    if (!electronExe) {
      this.overlayRuntime.electronAvailable = false;
      this.overlayRuntime.lastError = '未找到 Electron 运行时二进制文件，请执行 pnpm install。';
      const state = this.getState();
      this.broadcastEvent('state', state);
      throw new Error(this.overlayRuntime.lastError);
    }

    const mainEntry = path.join(this.petRuntimeDir, 'main.cjs');
    const spawnArgs = [
      mainEntry,
      `--server-url=http://127.0.0.1:${this.port}`,
      `--data-dir=${this.dataDir}`,
    ];
    if (process.env.TOGETHER_MANAGED_BY_SHELL === '1') {
      spawnArgs.push('--managed-by-shell');
    }

    const child = spawn(
      electronExe,
      spawnArgs,
      {
        cwd: this.rootDir,
        detached: false,
        windowsHide: false,
        stdio: 'ignore',
      },
    );

    this.petChild = child;
    this.overlayRuntime = {
      ...this.overlayRuntime,
      running: true,
      pid: child.pid ?? null,
      electronAvailable: true,
      lastError: null,
    };

    child.on('error', (err) => {
      if (this.petChild === child) {
        this.petChild = null;
        this.overlayRuntime.running = false;
        this.overlayRuntime.pid = null;
        this.overlayRuntime.lastError = err.message;
        if (!this.stopping) {
          this.broadcastEvent('state', this.getState());
        }
      }
    });

    child.on('exit', () => {
      if (this.petChild === child) {
        this.petChild = null;
        this.overlayRuntime.running = false;
        this.overlayRuntime.pid = null;
        this.overlayRuntime.nativeAttached = false;
        this.overlayRuntime.withinHost = false;
        if (!this.stopping) {
          this.broadcastEvent('state', this.getState());
        }
      }
    });

    const state = this.getState();
    this.broadcastEvent('state', state);
    return state;
  }

  async stopOverlay(): Promise<PetState> {
    const child = this.petChild;
    if (!child) {
      this.overlayRuntime.running = false;
      this.overlayRuntime.pid = null;
      const state = this.getState();
      this.broadcastEvent('state', state);
      return state;
    }

    this.broadcastEvent('command', { command: 'quit' });

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      child.once('exit', done);
      setTimeout(() => {
        try {
          if (child.exitCode === null && !child.killed) {
            child.kill();
          }
        } catch {
          // Ignore kill errors
        }
        done();
      }, 650);
    });

    this.petChild = null;
    this.overlayRuntime.running = false;
    this.overlayRuntime.pid = null;
    this.overlayRuntime.nativeAttached = false;
    this.overlayRuntime.withinHost = false;
    const state = this.getState();
    this.broadcastEvent('state', state);
    return state;
  }

  sendCommand(command: string, payload?: unknown): PetState {
    if (command === 'quota-refresh') {
      if (!this.noHostDiscovery) {
        void this.quotaAdapter.openNativeQuota().catch(() => {});
      }
    } else if (command === 'refresh') {
      this.adapter.scan();
      if (!this.noHostDiscovery) {
        void this.quotaAdapter.tick().catch(() => {});
      }
    } else if (command === 'preview-reaction') {
      this.broadcastEvent('reaction', { manual: true });
    } else {
      this.broadcastEvent('command', { command, payload });
    }
    return this.getState();
  }

  handlePointer(action: string): PetState {
    if (action === 'press') {
      this.sm.handlePointerDown();
    } else if (action === 'release') {
      this.sm.handlePointerUp();
    } else if (action === 'pet') {
      this.sm.handlePetting();
    }
    return this.getState();
  }

  reportOverlayTelemetry(patch: Partial<PetOverlayRuntime> & { x?: number; y?: number }): PetState {
    const { x, y, ...runtimePatch } = patch;
    if (typeof x === 'number' && typeof y === 'number') {
      this.settingsManager.update({ x, y });
    }
    this.overlayRuntime = {
      ...this.overlayRuntime,
      ...runtimePatch,
    };
    const state = this.getState();
    this.broadcastEvent('state', state);
    return state;
  }

  notifyCrossModule(input: NotifyInput): PetNotification | null {
    if (!this.settingsManager.get('crossModuleNotify')) {
      return null;
    }
    const notif: PetNotification = {
      id: crypto.randomUUID(),
      title: input.title,
      body: input.body,
      detail: input.detail,
      meta: input.meta || 'Antigravity Together 中枢联动',
      durationMs: input.durationMs ?? 4500,
      expression: input.expression ?? null,
      createdAt: new Date().toISOString(),
    };
    this.lastNotification = notif;
    this.broadcastEvent('notification', notif);
    return notif;
  }

  getAudioAsset(
    type: 'press' | 'release',
    forceAudition = false,
  ): { url: string; effectiveVolume: number; gain: number } | null {
    const prevEnabled = this.audio.enabled;
    if (forceAudition) {
      this.audio.setEnabled(true);
    }
    const file = this.audio.getAudioFile(type);
    if (forceAudition) {
      this.audio.setEnabled(prevEnabled);
    }
    if (!file || !file.filePath) {
      return null;
    }
    const assetsRoot = path.join(this.petRuntimeDir, 'assets');
    const rel = path.relative(assetsRoot, file.filePath).replace(/\\/g, '/');
    return {
      url: `/pet-assets/${rel}`,
      effectiveVolume: file.effectiveVolume,
      gain: file.gain,
    };
  }
}
