# Architecture — Antigravity Together

## System Topology

```text
+-----------------------------------------------------------------------+
|            Native Electron Desktop Shell (`desktop-app/`)             |
|   Top Master Switch Bar (Skin | Pet | Minimize to Tray | Quit All)    |
|   Unified System Tray  <--- SSE --->  `window.togetherDesktop` IPC    |
+-----------------------------------+-----------------------------------+
                                    | loads http://127.0.0.1:4320
                                    v
+-----------------------------------------------------------------------+
|                       Control Center SPA (React 19)                    |
|   Overview | Theme Studio (WYSIWYG iframe) | Star Pet | Hub Views     |
|   http://127.0.0.1:4320  (or Vite dev proxy :5173 -> :4320)           |
+------------------------+-----------------------+----------------------+
                         | REST + EventSource    |
                         v                       |
+------------------------------------------------+----------------------+
|                  Unified Backend (Express 5 · :4320)                  |
|                                                                       |
|  [Hub Services]          [ThemeService]            [PetService]       |
|  scopes, suites,         SettingsStore             SettingsManager    |
|  plugins, skills,        assembleTheme()           UsageLedger        |
|  mcp, rulesHooks,        ThemeFileWatcher          TranscriptAdapter  |
|  importer, backups       HostController            HostQuotaAdapter   |
+--------+-------------------------+-----------------------+------------+
         |                         |                       |
         v                         v                       | SSE (/api/pet/events)
  ~/.gemini/config/          Antigravity IDE               v
  <workspace>/.agents/    (Localhost CDP Port)    +---------------------+
                          - CSS Injection         | Electron Overlay    |
                          - Quota Read            | pet-runtime/        |
                                                  | - Transparent Win   |
                                                  | - ForegroundHost.exe|
                                                  | - System Tray       |
                                                  +---------------------+
```

## REST & SSE API Reference

### System
- `GET /api/health` — Returns `{ ok, service: 'antigravity-together', port, pid, noHostDiscovery }`
- `GET /api/favicon.ico` — Serves `assets/together.ico`
- `POST /api/shutdown` — Restores Antigravity CDP skin, flushes pet ledger, closes Electron pet, exits server

### Pillar 1: Antigravity Hub
- `GET / POST /api/scopes`, `DELETE /api/scopes/:id`
- `GET /api/overview`
- `GET /api/suites`, `POST /api/suites/:id/toggle`, `POST /api/suites/:id/consolidate`
- `GET /api/plugins`, `POST /api/plugins/:dirName/toggle`, `DELETE /api/plugins/:dirName`, `POST /api/plugins/pack`
- `GET / POST / PUT / DELETE /api/skills*`
- `GET / POST / PUT / DELETE /api/mcp*`, `POST /api/mcp/:name/probe`
- `GET / POST / PUT / DELETE /api/rules`, `/api/hooks*`
- `GET / POST /api/import/*`, `GET / POST /api/backups*`

### Pillar 2: Metro Theme Studio
- `GET /api/theme/state` — Returns full `ThemeState` (settings, palettes, CSS modules, assembled CSS & SVG backdrop, CDP host status)
- `GET /api/theme/css` — Returns compiled CSS text
- `GET /api/theme/events` — SSE stream emitting `event: state`
- `GET /api/theme/host-payload.json` — Returns `{ installSource }` for isolated WYSIWYG iframe preview
- `PATCH /api/theme/settings` — Debounced/live update of palette, custom colors, geometry, disabled CSS modules, host port
- `POST /api/theme/toggle` — Enable/disable CDP theme injection (`{ enabled }`)
- `POST /api/theme/takeover` — Clean orphaned theme owner and apply
- `POST /api/theme/undo` / `POST /api/theme/reset`
- `POST /api/theme/palettes` — Save custom palette JSON into `themes/palettes/`

### Pillar 3: Star Companion Widget
- `GET /api/pet/state` — Returns `PetState` (settings, quota, ledger, source status, presets, dialogue, overlay runtime, lastNotification)
- `GET /api/pet/events` — SSE stream emitting `state`, `step`, `reaction`, `command`, `notification`
- `PATCH /api/pet/settings` — Update pet settings (`scale`, `hostWindowOnly`, `sound`, `crossModuleNotify`, `autoLaunchPet`, etc.)
- `POST /api/pet/launch` / `POST /api/pet/stop` — Spawn or gracefully terminate Electron overlay
- `POST /api/pet/command` — Dispatch `recall`, `reset`, `dock-left`, `dock-right`, `quota-refresh`, `refresh`, `preview-reaction`
- `POST /api/pet/pointer` — Sync `press`, `release`, `pet` state transitions
- `POST /api/pet/notify` — Trigger a cross-module celebration bubble
- `POST /api/pet/overlay-telemetry` — Electron overlay reports native attachment, foreground status, and coordinates
- `GET /api/pet/audio/:type` — Returns web-accessible `/pet-assets/...` URL + `effectiveVolume`
- `GET /pet-assets/*` — Static files from `pet-runtime/assets/`

## Persistence Paths

| Domain | Default Path | Override Env Var |
|---|---|---|
| Hub Config (Global) | `~/.gemini/config/` | — |
| Hub Vault & Backups | `<scopeConfigDir>/.plugin-manager/` | — |
| Theme Settings | `<repo>/.local-state/theme-settings.json` | `TOGETHER_THEME_STATE_DIR` |
| Theme Palettes & CSS | `<repo>/themes/{palettes,styles}/` | — |
| Pet Settings & Ledger | `~/.antigravity-cat-widget/{settings.json,usage-v2.json}` | `TOGETHER_PET_DATA_DIR` |
