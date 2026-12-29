"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, ShieldAlert, Users, Webhook, X } from "lucide-react";

interface MetricsData {
  uptimeSec: number;
  activeSseClients: number;
  activeSessions: number;
  rateLimitHits: number;
  duplicateBlocks: number;
  webhooks: { delivered: number; deadLetter: number };
  routes: Array<{
    route: string;
    count: number;
    errors: number;
    errorRatePct: number;
    p50Ms: number;
    p95Ms: number;
  }>;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export function OpsConsoleModal({ open, onClose }: Props) {
  const [data, setData] = useState<MetricsData | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/metrics", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ops-title"
      onClick={onClose}
    >
      <div
        className="max-h-[86vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-emerald-400" />
            <h2 id="ops-title" className="text-lg font-bold">
              Live Ops &amp; Telemetry Console
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={load}
              aria-label="Refresh metrics"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
              style={{ borderColor: "var(--border)" }}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close ops console"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
              style={{ borderColor: "var(--border)" }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!data ? (
          <p className="py-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>
            Loading telemetry...
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border p-3" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <Activity className="h-3 w-3 text-emerald-400" /> SSE Clients
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-400">{data.activeSseClients}</p>
              </div>
              <div className="rounded-xl border p-3" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <Users className="h-3 w-3 text-orange-400" /> Sessions
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.activeSessions}</p>
              </div>
              <div className="rounded-xl border p-3" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <ShieldAlert className="h-3 w-3 text-amber-400" /> Dedupe / 429
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {data.duplicateBlocks} / {data.rateLimitHits}
                </p>
              </div>
              <div className="rounded-xl border p-3" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <Webhook className="h-3 w-3 text-orange-400" /> Hooks OK/DLQ
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {data.webhooks.delivered} / {data.webhooks.deadLetter}
                </p>
              </div>
            </div>

            <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span>Route Latency (p50 / p95)</span>
                <span style={{ color: "var(--text-subtle)" }}>Uptime {data.uptimeSec}s</span>
              </div>
              {data.routes.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--text-subtle)" }}>No API requests recorded yet in this instance.</p>
              ) : (
                <div className="space-y-1.5 font-mono text-[11px]">
                  {data.routes.map((r) => (
                    <div
                      key={r.route}
                      className="flex items-center justify-between rounded-lg border px-2.5 py-1.5"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <span className="truncate font-semibold">{r.route}</span>
                      <span style={{ color: "var(--text-muted)" }}>
                        n={r.count} • p50={r.p50Ms}ms • p95={r.p95Ms}ms • err={r.errorRatePct}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
