interface RouteMetric {
  count: number;
  errors: number;
  samplesMs: number[];
}

interface MetricsStore {
  startedAt: number;
  activeSseClients: number;
  rateLimitHits: number;
  duplicateBlocks: number;
  routes: Map<string, RouteMetric>;
}

const MAX_SAMPLES = 200;

const globalForMetrics = globalThis as unknown as { __roadAlertMetrics?: MetricsStore };
const store: MetricsStore =
  globalForMetrics.__roadAlertMetrics ?? {
    startedAt: Date.now(),
    activeSseClients: 0,
    rateLimitHits: 0,
    duplicateBlocks: 0,
    routes: new Map(),
  };
if (!globalForMetrics.__roadAlertMetrics) {
  globalForMetrics.__roadAlertMetrics = store;
}

export function recordRouteMetric(route: string, durationMs: number, statusCode: number): void {
  const entry = store.routes.get(route) ?? { count: 0, errors: 0, samplesMs: [] };
  entry.count += 1;
  if (statusCode >= 400) entry.errors += 1;
  entry.samplesMs.push(Math.max(0, Math.round(durationMs * 10) / 10));
  if (entry.samplesMs.length > MAX_SAMPLES) {
    entry.samplesMs.shift();
  }
  store.routes.set(route, entry);
}

export function adjustSseClients(delta: number): void {
  store.activeSseClients = Math.max(0, store.activeSseClients + delta);
}

export function incrementRateLimitHits(): void {
  store.rateLimitHits += 1;
}

export function incrementDuplicateBlocks(): void {
  store.duplicateBlocks += 1;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function getMetricsSnapshot() {
  const routes = [...store.routes.entries()].map(([route, m]) => ({
    route,
    count: m.count,
    errors: m.errors,
    errorRatePct: m.count > 0 ? Math.round((m.errors / m.count) * 1000) / 10 : 0,
    p50Ms: percentile(m.samplesMs, 50),
    p95Ms: percentile(m.samplesMs, 95),
  }));

  return {
    uptimeSec: Math.floor((Date.now() - store.startedAt) / 1000),
    activeSseClients: store.activeSseClients,
    rateLimitHits: store.rateLimitHits,
    duplicateBlocks: store.duplicateBlocks,
    routes: routes.sort((a, b) => b.count - a.count),
  };
}
