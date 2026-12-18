/**
 * @module test/integration
 * Isolated unit + end-to-end integration tests for Antigravity Together.
 * Always runs with `TOGETHER_NO_HOST_DISCOVERY=1` and temporary state/data dirs
 * so user config files and any live Antigravity instance are never touched.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { generateBackdropDataUri } from '../server/theme-core/backdrop-generator.mjs';
import { isOwnControlCenterTarget, rankTargets } from '../server/theme-core/host-discovery.mjs';
import { installMetroTheme } from '../server/theme-core/host-payload.mjs';
import { loadPalettes } from '../server/theme-core/palette-registry.mjs';
import { SettingsStore } from '../server/theme-core/settings-store.mjs';
import { assembleTheme } from '../server/theme-core/style-assembler.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

test('Theme core loads modern & archived palettes, generates futuristic backdrops, and locks protected CSS layers', () => {
  const palettesDir = path.join(ROOT_DIR, 'themes', 'palettes');
  const stylesDir = path.join(ROOT_DIR, 'themes', 'styles');
  const palettes = loadPalettes(palettesDir);

  assert.ok(palettes.length >= 12, 'Expected at least 12 palettes (5 modern + 7 archived art)');
  assert.equal(palettes[0].id, 'win10-fluent-dark');
  assert.equal(palettes[0].category, 'modern');
  assert.ok(palettes.filter((p) => p.category === 'modern').length >= 5);
  assert.ok(palettes.some((p) => p.id === 'future-prism-light' && p.mode === 'light'));
  assert.ok(palettes.some((p) => p.id === 'christmas-festive-light' && p.mode === 'light'));
  assert.ok(palettes.filter((p) => p.category === 'art').length >= 7);

  const assembled = assembleTheme({
    palettesDir,
    stylesDir,
    settings: {
      paletteId: 'monet-waterlilies-light',
      disabledModules: ['00-tokens', '90-protections', '70-motion-reveal'],
      backdropPattern: 'fluent-grid',
      tileRadius: 4,
      tileGap: 6,
    },
  });

  const tokensMod = assembled.modules.find((m) => m.id === '00-tokens');
  const protectMod = assembled.modules.find((m) => m.id === '90-protections');
  const motionMod = assembled.modules.find((m) => m.id === '70-motion-reveal');

  assert.equal(tokensMod?.enabled, true);
  assert.equal(tokensMod?.locked, true);
  assert.equal(protectMod?.enabled, true);
  assert.equal(protectMod?.locked, true);
  assert.equal(motionMod?.enabled, false);
  assert.ok(assembled.backdropDataUri.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.match(decodeURIComponent(assembled.backdropDataUri), /<polygon[^>]+points="128,123/);
  assert.ok(
    generateBackdropDataUri('win8-horizon', assembled.palette.colors).startsWith(
      'data:image/svg+xml;charset=utf-8,',
    ),
  );
  const futureBackdrop = generateBackdropDataUri('future-prism', assembled.palette.colors);
  assert.ok(futureBackdrop.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.match(decodeURIComponent(futureBackdrop), /id="fp-diag"/);
  const xmasBackdrop = generateBackdropDataUri('christmas-festive', assembled.palette.colors);
  assert.ok(xmasBackdrop.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.match(decodeURIComponent(xmasBackdrop), /id="cf-ribbon"/);
  assert.equal(generateBackdropDataUri('none', assembled.palette.colors), '');
});

test('installMetroTheme stays self-contained with performance guardrails and light-over-dark token overrides', () => {
  const source = installMetroTheme.toString();
  const compiled = new Function(`return (${source});`)();
  assert.equal(typeof compiled, 'function');
  assert.match(source, /root\.contains\(region\)/);
  assert.match(source, /data-selected/);
  assert.match(source, /data-closed/);
  assert.match(source, /"presentation"/);
  assert.match(source, /rememberSaved/);
  assert.match(source, /data-agy-metro-palette/);
  assert.match(source, /data-agy-metro-window-titlebar/);
  assert.match(source, /scheduleGeometrySettle/);
  assert.match(source, /onLayoutTransitionEnd/);
  assert.match(source, /data-main-content-body/);
  assert.match(source, /data-has-browser-hole/);
  assert.match(source, /hasBrowserHole/);
  assert.match(source, /el\.tagName === "CANVAS"\s*\|\|\s*el\.tagName === "VIDEO"/);
  assert.doesNotMatch(
    source,
    /querySelectorAll\("header,\s*\.titlebar,\s*\[role='menubar'\],\s*\[role='tablist'\],\s*nav"\)/,
    'topbarSet should not blindly include breadcrumb nav elements',
  );
  assert.doesNotMatch(
    source,
    /attributeFilter:\s*\[\s*["']class["']/,
    'MutationObserver should not listen to generic class attribute mutations',
  );

  const palettesDir = path.join(ROOT_DIR, 'themes', 'palettes');
  const stylesDir = path.join(ROOT_DIR, 'themes', 'styles');
  const lightTheme = assembleTheme({
    palettesDir,
    stylesDir,
    settings: { paletteId: 'win10-fluent-light' },
  });

  assert.match(lightTheme.css, /--foreground:\s*var\(--metro-text-primary\)\s*!important/);
  assert.match(lightTheme.css, /--muted-foreground:\s*var\(--metro-text-secondary\)\s*!important/);
  assert.match(lightTheme.css, /--glass:\s*var\(--metro-popover-bg\)\s*!important/);
  assert.match(lightTheme.css, /--onyx-raised:\s*var\(--metro-tile-bg\)\s*!important/);
  assert.match(lightTheme.css, /--rt-color-dark:\s*var\(--metro-popover-bg\)\s*!important/);
  assert.match(lightTheme.css, /\.agy-takeover-card/);
  assert.match(lightTheme.css, /\.agy-row-actions,\s*\.agy-row-shortcut-badge\)::before/);
  assert.match(lightTheme.css, /:not\(\[role="presentation"\]\).*:not\(\[data-closed\]\)/);
  assert.match(lightTheme.css, /\[data-base-ui-portal\]\s*>\s*\[role="presentation"\]/);
  assert.match(lightTheme.css, /--syntax-string:\s*#116329\s*!important/);
  assert.match(lightTheme.css, /--card-edge:/);
  assert.match(lightTheme.css, /\[data-testid="aux-pane-split"\]\s*>\s*\[data-split-sash\]/);
  assert.match(lightTheme.css, /\[data-testid="browser-url-input"\]\.text-transparent/);
  assert.match(lightTheme.css, /-webkit-text-fill-color:\s*transparent\s*!important/);
  assert.match(lightTheme.css, /\[data-agy-metro-palette="future-prism-light"\]/);
  assert.match(lightTheme.css, /\[data-agy-metro-palette="christmas-festive-light"\]/);
  assert.match(lightTheme.css, /body\[data-has-browser-hole="true"\]/);
  assert.match(lightTheme.css, /\[data-side-panel-body\]:not\(\[data-has-browser-hole="true"\]\)/);
  assert.match(
    lightTheme.css,
    /\[data-main-content-body\]:not\(\[data-agy-metro-clear\]\):not\(\[data-has-browser-hole="true"\]\)/,
  );
  assert.match(lightTheme.css, /\[data-agy-metro-protect\]:not\(canvas\):not\(video\)/);
  assert.match(lightTheme.css, /\[data-testid\*="holiday-"\].*canvas/);
  assert.match(lightTheme.css, /\[data-testid="holiday-snow-overlay"\]/);
  assert.match(lightTheme.css, /\[data-testid="holiday-frost-overlay"\]/);
  assert.match(lightTheme.css, /\[data-testid="holiday-frost-dismiss-button"\]/);
  assert.match(lightTheme.css, /\[data-main-content-body\]::after/);
  assert.match(lightTheme.css, /\[data-side-panel-body\]::after/);
  assert.match(lightTheme.css, /\[data-testid="voice-live-pill"\]/);
  assert.match(lightTheme.css, /nav\[data-agy-metro-topbar\]/);
});

test('SettingsStore persists updates, supports undo, and resets cleanly in temp directory', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-together-theme-'));
  try {
    const store = new SettingsStore({
      filePath: path.join(tmpDir, 'theme-settings.json'),
      defaultsPath: path.join(ROOT_DIR, 'config', 'theme-defaults.json'),
    });

    assert.equal(store.getAll().enabled, false);
    assert.equal(store.getAll().paletteId, 'win10-fluent-dark');
    assert.equal(store.getAll().tileStripeWidth, 2);
    assert.equal(store.canUndo(), false);

    store.update({ tileRadius: 5, paletteId: 'ukiyo-e-indigo' });
    assert.equal(store.getAll().tileRadius, 5);
    assert.equal(store.getAll().paletteId, 'ukiyo-e-indigo');
    assert.equal(store.canUndo(), true);

    const undone = store.undo();
    assert.equal(undone.tileRadius, 0);
    assert.equal(undone.paletteId, 'win10-fluent-dark');

    store.update({ tileGap: 9 });
    const resetState = store.reset();
    assert.equal(resetState.tileGap, 4);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Pet runtime SettingsManager, atomic storage, and AudioManager handle persistence safely', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-together-pet-'));
  try {
    const { SettingsManager } = require(path.join(ROOT_DIR, 'pet-runtime/domain/settings.cjs'));
    const { AudioManager } = require(path.join(ROOT_DIR, 'pet-runtime/domain/audio-manager.cjs'));
    const { readJson, writeJson } = require(path.join(ROOT_DIR, 'pet-runtime/shared/storage.cjs'));

    const memOnlyPath = path.join(tmpDir, 'mem-only.json');
    const memOnly = new SettingsManager(memOnlyPath);
    memOnly.update({ scale: 280 }, { persist: false });
    assert.equal(memOnly.get('scale'), 280);
    assert.equal(fs.existsSync(memOnlyPath), false);

    const settingsPath = path.join(tmpDir, 'settings.json');
    const settings = new SettingsManager(settingsPath);
    assert.equal(settings.get('crossModuleNotify'), true);
    assert.equal(settings.get('autoLaunchPet'), false);

    let saveCount = 0;
    const origSave = settings.save.bind(settings);
    settings.save = () => {
      saveCount += 1;
      return origSave();
    };

    settings.update({ scale: 999, crossModuleNotify: false, autoLaunchPet: true });
    assert.equal(settings.get('scale'), 360);
    assert.equal(settings.get('crossModuleNotify'), false);
    assert.equal(settings.get('autoLaunchPet'), true);
    assert.equal(saveCount, 1);
    assert.equal(fs.existsSync(settingsPath), true);

    settings.update({ scale: 360, crossModuleNotify: false, autoLaunchPet: true });
    assert.equal(saveCount, 1, 'Identical settings patch should not rewrite disk');

    const rapidPath = path.join(tmpDir, 'rapid.json');
    for (let i = 0; i < 20; i += 1) {
      writeJson(rapidPath, { step: i });
    }
    assert.deepEqual(readJson(rapidPath, {}), { step: 19 });
    assert.deepEqual(
      fs.readdirSync(tmpDir).filter((name) => name.endsWith('.tmp')),
      [],
    );

    const audio = new AudioManager({
      rootDir: path.join(ROOT_DIR, 'pet-runtime'),
      enabled: true,
    });
    const presets = audio.getPresetList();
    assert.equal(presets.length, 4);
    const pressFile = audio.getAudioFile('press');
    assert.ok(pressFile && fs.existsSync(pressFile.filePath));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Desktop Electron shell scripts pass syntax check and shortcut assets exist', () => {
  for (const rel of ['desktop-app/main.cjs', 'desktop-app/preload.cjs', 'pet-runtime/main.cjs']) {
    const abs = path.join(ROOT_DIR, rel);
    assert.ok(fs.existsSync(abs), `Missing ${rel}`);
    execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
  }
  for (const rel of ['scripts/install-shortcuts.ps1', 'assets/together.ico']) {
    const abs = path.join(ROOT_DIR, rel);
    assert.ok(fs.existsSync(abs), `Missing ${rel}`);
  }
});

test('Host discovery keeps Antigravity workspace titled antigravity together, filters data splash targets, and excludes Control Center', () => {
  const petHost = require(path.join(ROOT_DIR, 'pet-runtime/shared/host.cjs'));

  const targets = [
    {
      id: 'browser-example',
      type: 'page',
      title: 'Example Domain',
      url: 'https://example.com/',
      webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/browser-example',
    },
    {
      id: 'real-host',
      type: 'page',
      title: 'Combining Projects With Wish Programming - antigravity together - Antigravity',
      url: 'https://127.0.0.1:54988/c/3b48795f-2d6a-4bac-b9b7-b7d4caf1d61d?project=e7752e44&tab=agent-tab-4',
      webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/real-host',
    },
    {
      id: 'splash-data',
      type: 'page',
      title: 'data:text/html,splash',
      url: 'data:text/html,<html></html>',
      webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/splash-data',
    },
    {
      id: 'control-center-main',
      type: 'page',
      title: 'Antigravity Together — 磁贴皮肤 · 星语桌宠 · 能力工作台',
      url: 'http://127.0.0.1:4320/',
      webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/control-center-main',
    },
    {
      id: 'control-center-hub',
      type: 'page',
      title: 'Antigravity Hub',
      url: 'http://127.0.0.1:9999/',
      webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/control-center-hub',
    },
  ];

  const options = { excludePorts: [4320, 5173] };
  assert.equal(isOwnControlCenterTarget(targets[1], options.excludePorts), false);
  assert.equal(isOwnControlCenterTarget(targets[3], options.excludePorts), true);
  assert.equal(isOwnControlCenterTarget(targets[4], options.excludePorts), true);
  assert.equal(petHost.isOwnControlCenterTarget(targets[1], options.excludePorts), false);
  assert.equal(petHost.isOwnControlCenterTarget(targets[3], options.excludePorts), true);
  assert.equal(petHost.isOwnControlCenterTarget(targets[4], options.excludePorts), true);

  for (const ranked of [rankTargets(targets, options), petHost.rankTargets(targets, options)]) {
    assert.deepEqual(
      ranked.map((t) => t.id),
      ['real-host', 'browser-example'],
    );
  }
});

test('HostQuotaAdapter probes multiple targets, retains last known quota across transient failures and host restarts, and recovers', async () => {
  const {
    HostQuotaAdapter,
    readHostQuota,
    queryHostQuota,
  } = require(path.join(ROOT_DIR, 'pet-runtime/adapters/host-quota.cjs'));

  // Serialized browser injectors must compile cleanly standalone without outer closures.
  assert.equal(typeof new Function(`return (${readHostQuota.toString()});`)(), 'function');
  assert.equal(typeof new Function(`return (${queryHostQuota.toString()});`)(), 'function');

  let scenario = 'multi-target';
  const probedUrls = [];
  let fakeNow = 10000;

  class MockClient {
    constructor(wsUrl) {
      this.wsUrl = wsUrl;
      this.closed = false;
    }

    async evaluate() {
      probedUrls.push(this.wsUrl);
      if (this.wsUrl.endsWith('/tab-1')) {
        return { cacheAvailable: false, fiveHour: null, weekly: null, fetchedAt: null };
      }
      if (this.wsUrl.endsWith('/shell-good')) {
        return { cacheAvailable: true, fiveHour: 88, weekly: 42, fetchedAt: 1000 };
      }
      if (this.wsUrl.endsWith('/shell-fail')) {
        throw new Error('transient RPC failure');
      }
      if (this.wsUrl.endsWith('/shell-recovered')) {
        return { cacheAvailable: true, fiveHour: 84, weekly: 40, fetchedAt: 2000 };
      }
      return { fiveHour: null, weekly: null, fetchedAt: null };
    }

    close() {
      this.closed = true;
    }
  }

  const adapter = new HostQuotaAdapter({
    Client: MockClient,
    now: () => fakeNow,
    discover: async () => {
      if (scenario === 'multi-target') {
        return {
          port: 54986,
          target: { webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/tab-1' },
          targets: [
            { webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/tab-1' },
            { webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/shell-good' },
          ],
        };
      }
      if (scenario === 'transient-fail') {
        return {
          port: 54986,
          target: { webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/shell-fail' },
          targets: [{ webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/shell-fail' }],
        };
      }
      if (scenario === 'offline') {
        return null;
      }
      return {
        port: 54986,
        target: { webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/shell-recovered' },
        targets: [{ webSocketDebuggerUrl: 'ws://127.0.0.1:54986/devtools/page/shell-recovered' }],
      };
    },
  });

  try {
    await adapter.tick();
    assert.deepEqual(probedUrls, [
      'ws://127.0.0.1:54986/devtools/page/tab-1',
      'ws://127.0.0.1:54986/devtools/page/shell-good',
    ]);
    assert.equal(adapter.snapshot.fiveHour, 88);
    assert.equal(adapter.snapshot.weekly, 42);
    assert.equal(adapter.snapshot.status, 'ready');
    assert.equal(adapter.snapshot.online, true);
    assert.equal(adapter.snapshot.cached, false);
    assert.equal(adapter.snapshot.stale, false);

    scenario = 'transient-fail';
    fakeNow += 5000;
    await adapter.tick();
    assert.equal(adapter.snapshot.fiveHour, 88);
    assert.equal(adapter.snapshot.weekly, 42);
    assert.equal(adapter.snapshot.status, 'query-failed');
    assert.equal(adapter.snapshot.cached, true);
    assert.equal(adapter.snapshot.stale, false);

    scenario = 'offline';
    fakeNow += 400000;
    await adapter.tick();
    assert.equal(adapter.snapshot.fiveHour, 88);
    assert.equal(adapter.snapshot.weekly, 42);
    assert.equal(adapter.snapshot.status, 'waiting-host');
    assert.equal(adapter.snapshot.online, false);
    assert.equal(adapter.snapshot.cached, true);
    assert.equal(adapter.snapshot.stale, true);

    scenario = 'recovered';
    fakeNow += 1000;
    await adapter.tick();
    assert.equal(adapter.snapshot.fiveHour, 84);
    assert.equal(adapter.snapshot.weekly, 40);
    assert.equal(adapter.snapshot.status, 'ready');
    assert.equal(adapter.snapshot.online, true);
    assert.equal(adapter.snapshot.cached, false);
    assert.equal(adapter.snapshot.stale, false);
  } finally {
    adapter.stop();
  }
});

test('Unified Express server exposes Hub, Theme Studio, and Star Companion endpoints end-to-end', async () => {
  const themeTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-e2e-theme-'));
  const petTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-e2e-pet-'));
  const tsxCli = path.join(ROOT_DIR, 'node_modules/tsx/dist/cli.mjs');
  const serverEntry = path.join(ROOT_DIR, 'server/index.ts');

  const child = spawn(process.execPath, [tsxCli, serverEntry], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      TOGETHER_PORT: '0',
      TOGETHER_NO_HOST_DISCOVERY: '1',
      TOGETHER_THEME_STATE_DIR: themeTmp,
      TOGETHER_PET_DATA_DIR: petTmp,
      TOGETHER_SKIP_AUTOLAUNCH_PET: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const baseUrl = await new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        reject(new Error(`Server startup timeout. stdout=${stdout} stderr=${stderr}`));
      }, 15000);

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
        const match = stdout.match(/http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) {
          clearTimeout(timer);
          resolve(`http://127.0.0.1:${match[1]}`);
        }
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited prematurely (${code}). stderr=${stderr}`));
      });
    });

    // 1. Health & Favicon & SPA
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.service, 'antigravity-together');
    assert.equal(health.noHostDiscovery, true);

    const icoRes = await fetch(`${baseUrl}/api/favicon.ico`);
    assert.equal(icoRes.status, 200);
    assert.ok((await icoRes.arrayBuffer()).byteLength > 100);

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /Antigravity Together/);

    // 2. Pillar 1: Hub APIs
    for (const ep of [
      '/api/scopes',
      '/api/overview',
      '/api/suites',
      '/api/plugins',
      '/api/skills',
      '/api/mcp',
      '/api/rules',
      '/api/hooks',
      '/api/backups',
    ]) {
      const res = await fetch(`${baseUrl}${ep}`);
      assert.equal(res.status, 200, `Expected 200 for ${ep}`);
    }

    // 3. Pillar 2: Theme Studio APIs
    const themeState = await fetch(`${baseUrl}/api/theme/state`).then((r) => r.json());
    assert.ok(themeState.palettes.length >= 7);
    assert.equal(themeState.noHostDiscovery, true);

    const patchedTheme = await fetch(`${baseUrl}/api/theme/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tileRadius: 3 }),
    }).then((r) => r.json());
    assert.equal(patchedTheme.settings.tileRadius, 3);
    assert.equal(patchedTheme.canUndo, true);

    const undoneTheme = await fetch(`${baseUrl}/api/theme/undo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => r.json());
    assert.equal(undoneTheme.settings.tileRadius, 0);

    const payloadRes = await fetch(`${baseUrl}/api/theme/host-payload.json`).then((r) => r.json());
    assert.match(payloadRes.installSource, /installMetroTheme/);

    const cssRes = await fetch(`${baseUrl}/api/theme/css`);
    assert.equal(cssRes.status, 200);
    assert.match(await cssRes.text(), /--metro-canvas-bg/);

    // 4. Pillar 3: Star Companion APIs & Assets
    const petState = await fetch(`${baseUrl}/api/pet/state`).then((r) => r.json());
    assert.equal(petState.presets.length, 4);
    assert.equal(petState.overlay.electronAvailable, true);

    const patchedPet = await fetch(`${baseUrl}/api/pet/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scale: 260, sound: true }),
    }).then((r) => r.json());
    assert.equal(patchedPet.settings.scale, 260);
    assert.equal(patchedPet.settings.sound, true);

    const notifRes = await fetch(`${baseUrl}/api/pet/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '测试标题', body: '测试联动' }),
    }).then((r) => r.json());
    assert.equal(notifRes.ok, true);
    assert.equal(notifRes.notification?.title, '测试标题');

    const audioRes = await fetch(`${baseUrl}/api/pet/audio/press?audition=1`).then((r) => r.json());
    assert.ok(audioRes.asset?.url.startsWith('/pet-assets/'));

    const assetImg = await fetch(`${baseUrl}/pet-assets/character-packs/gemini-star-v1/frames/idle.png`);
    assert.equal(assetImg.status, 200);

    // 5. Clean shutdown via POST /api/shutdown
    const exitPromise = new Promise((resolve) => {
      child.once('exit', (code) => resolve(code));
    });
    const shutdownRes = await fetch(`${baseUrl}/api/shutdown`, { method: 'POST' }).then((r) => r.json());
    assert.equal(shutdownRes.ok, true);

    const exitCode = await exitPromise;
    assert.equal(exitCode, 0);
  } finally {
    if (child.exitCode === null && !child.killed) {
      child.kill();
    }
    fs.rmSync(themeTmp, { recursive: true, force: true });
    fs.rmSync(petTmp, { recursive: true, force: true });
  }
});
