# CLAUDE.md

See [`AGENTS.md`](AGENTS.md) for the complete architecture, directory ownership map, invariants, and extension recipes, and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for REST/SSE endpoint specifications.

## Quick Commands

```bash
pnpm desktop      # Launch native Electron desktop app directly
pnpm dev          # Start Express API (:4320) + Vite HMR (:5173)
pnpm typecheck    # TypeScript check across frontend + backend
pnpm build        # Build dist/ SPA
pnpm test         # Run isolated unit + E2E tests
pnpm icon:build   # Generate assets/together.ico
```

## Key Invariants

- Never break `installMetroTheme` self-containment in `server/theme-core/host-payload.mjs` (serialized via `.toString()`).
- Always isolate automated tests using `TOGETHER_NO_HOST_DISCOVERY=1`, `TOGETHER_THEME_STATE_DIR`, `TOGETHER_PET_DATA_DIR`, and `TOGETHER_SKIP_AUTOLAUNCH_PET=1`.
- Never mutate Antigravity's installation directory or `app.asar`.
