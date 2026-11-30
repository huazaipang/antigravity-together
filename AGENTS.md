# AGENTS.md — AI Engineering Guide for Antigravity Together

This document gives AI coding agents and human maintainers a complete mental model, ownership map, safety invariants, and verification workflow for **Antigravity Together**.

## 1. Three-Pillar Mental Model

Antigravity Together merges three formerly separate tools into one unified local server (`127.0.0.1:4320`), one native Electron desktop Control Center (`desktop-app/` + `src/`), and one optional floating Electron desktop pet (`pet-runtime/`):

1. **Antigravity Hub (`server/services/*` except theme/pet, `src/views/{Suites,Plugins,Skills,Mcp,RulesHooks,Import,Backups}View.tsx`)**
   - Manages `~/.gemini/config/` (Global) and `<project>/.agents/` (Workspace) scopes.
   - Non-destructive toggles move disabled items to `.plugin-manager/` vaults and auto-create rollback snapshots in `.plugin-manager/backups/`.
2. **Metro Theme Studio (`server/theme-core/*`, `server/services/themeService.ts`, `themes/`, `src/views/ThemeStudioView.tsx`)**
   - Applies reversible Win8.1/Win10 Metro tile themes to the live Antigravity desktop window via **localhost CDP injection** (`Runtime.evaluate` with `installMetroTheme`).
   - **Zero host-disk mutation invariant**: never edits Antigravity's installation directory, `app.asar`, shortcuts, or registry. Turning off the toggle or calling `POST /api/shutdown` removes all injected DOM nodes cleanly.
3. **Star Companion Widget (`pet-runtime/*`, `server/services/petService.ts`, `src/views/PetCompanionView.tsx`)**
   - `PetService` in the Node/Express backend is the **single source of truth** for:
     - `SettingsManager` (`~/.antigravity-cat-widget/settings.json`)
     - `UsageLedger` (`~/.antigravity-cat-widget/usage-v2.json`)
     - `TranscriptAdapter` (read-only watcher over `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript_full.jsonl`)
     - `HostQuotaAdapter` (read-only CDP query for Gemini 5h/weekly remaining quota)
     - `AudioManager` (`pet-runtime/assets/audio/codex-maid-widget/`)
     - Cross-module celebration notifications (`notifyCrossModule`)
   - `pet-runtime/main.cjs` runs as an optional transparent Electron overlay window that subscribes to `GET /api/pet/events` via SSE, manages Win32 `ForegroundHost.exe` host-window attachment, and reports overlay telemetry back to `POST /api/pet/overlay-telemetry`.

## 2. Directory & File Ownership Map

```text
antigravity together/
├── desktop-app/                     # Native Electron desktop shell (window, single Tray, backend supervisor)
│   ├── main.cjs                     # Spawns/monitors server/index.ts, hosts SPA & unified tray
│   └── preload.cjs                  # Sandboxed IPC bridge (`window.togetherDesktop`)
├── shared/types.ts                  # Shared TypeScript contracts for all 3 pillars
├── config/theme-defaults.json       # Default Theme Studio settings
├── themes/
│   ├── palettes/*.json              # 7+ artistic Metro palettes (add JSON to extend)
│   └── styles/*.css                 # Modular CSS layers (00-tokens & 90-protections locked)
├── server/
│   ├── index.ts                     # Express 5 entry (PORT=4320), mounts all REST + SSE routes
│   ├── theme-core/                  # CDP client, host discovery, style assembler, payload
│   │   ├── host-payload.mjs         # CRITICAL: self-contained browser injector
│   │   └── host-discovery.mjs       # Localhost DevToolsActivePort scanner & target ranker
│   └── services/
│       ├── themeService.ts          # Theme Studio orchestrator + file watcher + SSE
│       ├── petService.ts            # Star Companion orchestrator + Electron process manager
│       └── {scopes,suites,plugins,skills,mcp,rulesHooks,importer,backups,safety}.ts
├── pet-runtime/
│   ├── main.cjs                     # Electron transparent overlay + Tray + SSE client
│   ├── preload.cjs                  # Sandboxed IPC bridge (`window.widgetApi`)
│   ├── adapters/                    # `transcript-adapter.cjs`, `host-quota.cjs`
│   ├── domain/                      # `settings.cjs`, `ledger.cjs`, `state-machine.cjs`, `audio-manager.cjs`, `host-visibility.cjs`
│   ├── shared/                      # `storage.cjs`, `host.cjs`
│   ├── native/ForegroundHost.exe    # Win32 host-window z-order & geometry tracker (plus .cs source)
│   ├── renderer/                    # Overlay HTML/CSS/JS (`index.html`, `renderer.cjs`, `widget.css`, `personality.js`)
│   └── assets/                      # Character frames, SVG effects, audio WAVs, `zh-CN.json`, `ASSETS.md`, `NOTICE.md`
├── src/
│   ├── App.tsx                      # Root coordinator + dual SSE listeners + `?tab=` deep-linking
│   ├── api/client.ts                # Typed REST client
│   ├── theme/palettes.ts            # Control Center palettes + Atelier-to-Console sync mapper
│   ├── utils/mockAntigravity.ts     # Isolated Antigravity DOM replica for iframe preview
│   ├── components/                  # `Layout.tsx`, `CommandPalette.tsx`, `MetroTile.tsx`, `Drawer.tsx`, `ToggleSwitch.tsx`, `Toast.tsx`
│   └── views/                       # `OverviewView.tsx`, `ThemeStudioView.tsx`, `PetCompanionView.tsx`, plus Hub views
├── scripts/                         # `build-icon.mjs`, `start-together.ps1`, `stop-together.ps1`, `install-shortcuts.ps1`
├── docs/ARCHITECTURE.md             # Topology diagram, REST/SSE endpoints, persistence map
└── test/integration.test.mjs        # Isolated unit + live server E2E test suite
```

## 3. Critical Invariants ("Do Not Break")

1. **`server/theme-core/host-payload.mjs` must stay 100% self-contained**:
   - `installMetroTheme(config)` is serialized via `Function.prototype.toString()` and evaluated inside both Antigravity's Chromium runtime (over CDP) and `ThemeStudioView`'s preview iframe.
   - **Never** reference outer module imports, helper functions, or module-scope constants inside `installMetroTheme`. Everything it needs must live inside its function body.
2. **Self-exclusion in `server/theme-core/host-discovery.mjs` and `pet-runtime/shared/host.cjs`**:
   - Both `rankTargets` and `discover` must exclude windows titled `Antigravity (Metro Atelier|Hub|Together)` and exclude our own server/Vite ports (`[boundPort, 5173]`), otherwise CDP injection or quota probing could connect to our own Control Center browser app window.
3. **Test & preview isolation env vars**:
   - Never run automated tests against the user's real `~/.antigravity-cat-widget/` or live Antigravity window.
   - Always pass:
     - `TOGETHER_PORT=0` (or dedicated test port)
     - `TOGETHER_NO_HOST_DISCOVERY=1`
     - `TOGETHER_THEME_STATE_DIR=<tempDir>`
     - `TOGETHER_PET_DATA_DIR=<tempDir>`
     - `TOGETHER_SKIP_AUTOLAUNCH_PET=1`
4. **`pnpm-workspace.yaml` build allowlist**:
   - Both `esbuild` and `electron` must remain in `onlyBuiltDependencies` / `allowBuilds`. If `node_modules/electron/dist/electron.exe` is ever missing, run `node node_modules/electron/install.js`.
5. **Backward-compatible user data paths**:
   - Star Companion reads/writes `~/.antigravity-cat-widget/settings.json` and `usage-v2.json` by default so existing StarWidget history and settings carry over seamlessly.
   - Theme Studio stores its settings in `.local-state/theme-settings.json` inside the project root.
6. **Module headers & documentation hygiene**:
   - Add a `@module` header comment to every new module describing its responsibility and invariants.
   - Keep all source files, comments, and docs strictly technical and clean. Leave `pet-runtime/assets/dialogue/zh-CN.json`, `ASSETS.md`, and `NOTICE.md` unmodified.

## 4. Verification Commands

Run all four checks before considering any change complete:

```bash
pnpm icon:build   # Regenerates assets/together.ico
pnpm typecheck    # Runs tsc --noEmit across src/, server/, shared/, vite.config.ts
pnpm build        # Builds production React SPA into dist/
pnpm test         # Runs node --test test/*.test.mjs with full env isolation
```

## 5. Extension Recipes

- **Add a new Theme Studio palette**: Drop a valid JSON file into `themes/palettes/<id>.json` following `bauhaus-atelier.json`. `ThemeFileWatcher` reloads it automatically.
- **Add a new CSS theme layer**: Add `themes/styles/<NN>-<name>.css` with a `/* @title ... | @desc ... | @locked false */` header on line 1.
- **Trigger a pet celebration from a new backend endpoint**: Call `petService.notifyCrossModule({ title, body, detail, expression: 'proud' })`. It respects `settings.crossModuleNotify` and fans out over SSE to both the Electron overlay and web UI.
