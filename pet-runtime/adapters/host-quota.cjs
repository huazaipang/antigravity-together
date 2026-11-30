/**
 * @module pet-runtime/adapters/host-quota
 * Read-only CDP poller for Antigravity Gemini 5-hour and weekly quota windows.
 * Iterates ranked CDP page targets, awaits cloudCodeService RPC queries, and
 * preserves last-known valid quota values across transient poll failures or
 * target changes.
 */

const { EventEmitter } = require("node:events");
const { discover, Cdp } = require("../shared/host.cjs");

/**
 * Self-contained browser helper (serialized via Function.prototype.toString).
 * Reads cached quota groups from host globals or Models dialog React fiber state.
 */
function readHostQuota() {
  const result = { fiveHour: null, weekly: null, fetchedAt: null };
  const groups =
    typeof nY !== "undefined" && Array.isArray(nY)
      ? nY
      : typeof pY !== "undefined" && Array.isArray(pY)
        ? pY
        : [];
  const isGeminiGroup = (g) =>
    Boolean(
      g &&
        (g.displayName === "Gemini Models" ||
          (Array.isArray(g.buckets) &&
            g.buckets.some(
              (b) => b && (b.bucketId === "gemini-5h" || b.bucketId === "gemini-weekly")
            )))
    );

  let group = groups.find(isGeminiGroup);
  if (!group && typeof document !== "undefined") {
    const seen = new Set();
    for (const el of document.querySelectorAll("[role=dialog] *")) {
      const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
      let fiber = fk ? el[fk] : null;
      for (let i = 0; fiber && i < 40; fiber = fiber.return, i++) {
        if (seen.has(fiber)) break;
        seen.add(fiber);
        for (let state = fiber.memoizedState, j = 0; state && j < 80; state = state.next, j++) {
          if (Array.isArray(state.memoizedState)) {
            group = state.memoizedState.find(isGeminiGroup) || group;
          }
        }
      }
      if (group) break;
    }
  }
  if (!group) return result;

  result.cacheAvailable = true;
  for (const b of group.buckets || []) {
    const key =
      b?.bucketId === "gemini-5h"
        ? "fiveHour"
        : b?.bucketId === "gemini-weekly"
          ? "weekly"
          : null;
    const value =
      b?.remaining?.case === "remainingFraction"
        ? b.remaining.value
        : typeof b?.remainingFraction === "number"
          ? b.remainingFraction
          : null;
    if (
      key &&
      !b.disabled &&
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 1
    ) {
      result[key] = value * 100;
    }
  }
  const timestamp =
    typeof nY !== "undefined" && Array.isArray(nY) && typeof mFb === "number"
      ? mFb
      : typeof jFb === "number"
        ? jFb
        : null;
  if (
    typeof timestamp === "number" &&
    Number.isFinite(timestamp) &&
    timestamp > 0 &&
    timestamp <= Date.now() + 60000
  ) {
    result.fetchedAt = timestamp;
  }
  return result;
}

/**
 * Self-contained async browser injector (serialized via Function.prototype.toString).
 * Uses only the logged-in host's quota service; no credentials or conversation data leave the host.
 * @param {typeof readHostQuota} readCache
 */
async function queryHostQuota(readCache) {
  const seen = new Set();
  const triedServices = new Set();
  let lastError = null;

  const isGeminiGroup = (g) =>
    Boolean(
      g &&
        (g.displayName === "Gemini Models" ||
          (Array.isArray(g.buckets) &&
            g.buckets.some(
              (b) => b && (b.bucketId === "gemini-5h" || b.bucketId === "gemini-weekly")
            )))
    );

  const tryNodes = async (nodes) => {
    for (const el of nodes) {
      const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
      let fiber = fk ? el[fk] : null;
      for (; fiber && !seen.has(fiber); fiber = fiber.return) {
        seen.add(fiber);
        const service = fiber.memoizedProps?.value?.core?.cloudCodeService;
        if (typeof service?.retrieveUserQuotaSummary !== "function") continue;
        if (triedServices.has(service)) continue;
        triedServices.add(service);

        try {
          const response = await service.retrieveUserQuotaSummary(undefined, false);
          const group = response?.response?.groups?.find(isGeminiGroup);
          if (group) {
            const result = {
              cacheAvailable: true,
              fiveHour: null,
              weekly: null,
              fetchedAt: Date.now(),
            };
            for (const bucket of group.buckets || []) {
              const key =
                bucket?.bucketId === "gemini-5h"
                  ? "fiveHour"
                  : bucket?.bucketId === "gemini-weekly"
                    ? "weekly"
                    : null;
              const value =
                bucket?.remaining?.case === "remainingFraction"
                  ? bucket.remaining.value
                  : typeof bucket?.remainingFraction === "number"
                    ? bucket.remainingFraction
                    : null;
              if (
                key &&
                !bucket.disabled &&
                typeof value === "number" &&
                Number.isFinite(value) &&
                value >= 0 &&
                value <= 1
              ) {
                result[key] = value * 100;
              }
            }
            return result;
          }
          lastError = new Error("Gemini quota group unavailable");
        } catch (err) {
          lastError = err;
        }
      }
    }
    return null;
  };

  if (typeof document !== "undefined") {
    const fastNodes = document.querySelectorAll("#root, #root > *, #app, #app > *");
    const fastResult = await tryNodes(fastNodes);
    if (fastResult) return fastResult;

    if (triedServices.size === 0) {
      const bodyNodes = document.querySelectorAll("body *");
      const fallbackResult = await tryNodes(bodyNodes);
      if (fallbackResult) return fallbackResult;
    }
  }

  const cached = typeof readCache === "function" ? readCache() : null;
  if (cached && cached.cacheAvailable) {
    return cached;
  }
  if (lastError) {
    throw lastError;
  }
  return cached || { fiveHour: null, weekly: null, fetchedAt: null };
}

function hasKnownQuota(snap) {
  return typeof snap?.fiveHour === "number" || typeof snap?.weekly === "number";
}

function normalizePercent(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100
    ? value
    : null;
}

class HostQuotaAdapter extends EventEmitter {
  constructor(options = {}) {
    super();
    this.discover = options.discover || discover;
    this.Client = options.Client || Cdp;
    this.now = options.now || Date.now;
    this.commandTimeout = Number.isFinite(options.commandTimeout)
      ? Math.max(1000, Math.min(30000, options.commandTimeout))
      : 12000;
    this.snapshot = { fiveHour: null, weekly: null, fetchedAt: null, online: false };
    this.active = false;
    this.busy = false;
    this.failures = 0;
    this.generation = 0;
    this.sampleAt = null;
    this.hostIdentity = null;
    this.lastWorkingTargetUrl = null;
    this.client = null;
    this.timer = null;
    this.setTimer = options.setTimer || setTimeout;
    this.clearTimer = options.clearTimer || clearTimeout;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.generation++;
    this.failures = 0;
    this.tick();
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    this.clearTimer(this.timer);
    const generation = this.generation;
    const startedActive = this.active;
    let ready = false;

    const current = () =>
      generation === this.generation && (!startedActive || this.active);

    const retainOrReset = (status, online) => {
      if (!current()) return;
      if (hasKnownQuota(this.snapshot)) {
        this.snapshot = {
          ...this.snapshot,
          status,
          online,
          cached: true,
          stale: this.sampleAt != null ? this.now() - this.sampleAt >= 300000 : true,
        };
      } else {
        this.snapshot = {
          fiveHour: null,
          weekly: null,
          fetchedAt: null,
          online,
          cached: false,
          stale: false,
          status,
        };
      }
    };

    try {
      const host = await this.discover();
      if (!current()) return;

      const rawCandidates = host
        ? Array.isArray(host.targets) && host.targets.length > 0
          ? host.targets
          : host.target
            ? [host.target]
            : []
        : [];

      const candidates = [];
      const seenWs = new Set();
      for (const target of rawCandidates) {
        const wsUrl = target?.webSocketDebuggerUrl;
        if (!wsUrl || seenWs.has(wsUrl)) continue;
        seenWs.add(wsUrl);
        candidates.push(target);
      }

      if (candidates.length === 0) {
        retainOrReset("waiting-host", false);
        return;
      }

      if (this.lastWorkingTargetUrl) {
        const idx = candidates.findIndex(
          (t) => t.webSocketDebuggerUrl === this.lastWorkingTargetUrl
        );
        if (idx > 0) {
          const [preferred] = candidates.splice(idx, 1);
          candidates.unshift(preferred);
        }
      }

      this.snapshot = { ...this.snapshot, status: "querying" };
      const evalExpr = "(" + queryHostQuota.toString() + ")(" + readHostQuota.toString() + ")";
      let anyTargetResponded = false;
      let sawQuotaUnavailable = false;

      for (const target of candidates) {
        if (!current()) break;
        const wsUrl = target.webSocketDebuggerUrl;
        let client = null;
        try {
          client = new this.Client(wsUrl, { commandTimeout: this.commandTimeout });
          this.client = client;
          const sample = await client.evaluate(evalExpr);
          anyTargetResponded = true;
          if (!current()) break;

          if (sample?.cacheAvailable) {
            const fiveHour = normalizePercent(sample.fiveHour);
            const weekly = normalizePercent(sample.weekly);
            if (fiveHour !== null || weekly !== null) {
              ready = true;
              this.lastWorkingTargetUrl = wsUrl;
              this.hostIdentity = wsUrl;
              this.sampleAt = this.now();
              this.snapshot = {
                status: "ready",
                fiveHour,
                weekly,
                cached: false,
                stale: false,
                observedAt: this.sampleAt,
                fetchedAt:
                  typeof sample.fetchedAt === "number" ? sample.fetchedAt : this.sampleAt,
                online: true,
              };
              break;
            }
            sawQuotaUnavailable = true;
          }
        } catch {
          // Try remaining ranked candidates on target-level RPC failure.
        } finally {
          try {
            client?.close();
          } catch {
            // Ignore close errors.
          }
          if (this.client === client) {
            this.client = null;
          }
        }
      }

      if (!ready && current()) {
        const status = sawQuotaUnavailable
          ? "quota-unavailable"
          : anyTargetResponded
            ? "unsupported-or-initializing"
            : "query-failed";
        retainOrReset(status, anyTargetResponded);
      }
    } catch {
      retainOrReset("query-failed", false);
    } finally {
      this.client = null;
      this.busy = false;
      if (current()) {
        this.failures = ready ? 0 : Math.min(this.failures + 1, 5);
        this.emit("change", this.snapshot);
        if (this.active && generation === this.generation) {
          const delay = ready
            ? 30000
            : Math.min(30000, 3000 * 2 ** Math.max(0, this.failures - 1));
          this.timer = this.setTimer(() => {
            if (this.active && generation === this.generation) {
              this.tick();
            }
          }, delay);
        }
      } else if (this.active) {
        this.timer = this.setTimer(() => this.tick(), 0);
      }
    }
  }

  async openNativeQuota() {
    return this.tick();
  }

  stop() {
    this.active = false;
    this.generation++;
    this.clearTimer(this.timer);
    this.client?.close();
    this.client = null;
  }
}

module.exports = { HostQuotaAdapter, readHostQuota, queryHostQuota };
