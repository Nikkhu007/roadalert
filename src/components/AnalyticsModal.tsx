"use client";

import React, { useEffect, useState } from "react";
import { BarChart3, Clock, Flame, MapPin, X } from "lucide-react";
import { CATEGORY_META, SEVERITY_META, type HazardCategory, type HazardSeverity } from "@/lib/constants";

interface AnalyticsData {
  totalHazards: number;
  meanTimeToClearMin: number | null;
  resolvedCount: number;
  byArea: Array<{ area: string; total: number; highRisk: number; active: number }>;
  byCategory: Array<{ category: string; total: number }>;
  bySeverity: Array<{ severity: string; total: number }>;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AnalyticsModal({ open, onClose }: Props) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetch("/api/v1/analytics", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => setData(json))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const maxArea = Math.max(1, ...(data?.byArea.map((a) => a.total) ?? [1]));
  const maxCat = Math.max(1, ...(data?.byCategory.map((c) => c.total) ?? [1]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analytics-title"
      onClick={onClose}
    >
      <div
        className="max-h-[86vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-orange-400" />
            <h2 id="analytics-title" className="text-lg font-bold">
              Corridor Hotspot Analytics
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close analytics dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{ borderColor: "var(--border)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm" style={{ color: "var(--text-muted)" }}>
            Crunching corridor data...
          </p>
        ) : !data ? (
          <p className="py-10 text-center text-sm text-red-400">Could not load analytics.</p>
        ) : (
          <div className="space-y-5">
            {/* Summary Metrics */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border p-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Total Reports</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.totalHazards}</p>
              </div>
              <div className="rounded-xl border p-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <Clock className="h-3 w-3 text-emerald-400" /> Avg Clear Time
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {data.meanTimeToClearMin !== null ? `${data.meanTimeToClearMin}m` : "—"}
                </p>
              </div>
              <div className="rounded-xl border p-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Resolved Total</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-400">{data.resolvedCount}</p>
              </div>
            </div>

            {/* Danger Zones by Area */}
            <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
              <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <MapPin className="h-4 w-4 text-orange-400" /> Top Hazard Zones
              </h3>
              <div className="space-y-2.5">
                {data.byArea.map((row) => (
                  <div key={row.area} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{row.area}</span>
                      <span style={{ color: "var(--text-muted)" }}>
                        {row.total} report{row.total > 1 ? "s" : ""} • {row.highRisk} high/critical
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
                      <div
                        className="h-full rounded-full bg-orange-500 transition-all"
                        style={{ width: `${Math.max(8, (row.total / maxArea) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
              <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <Flame className="h-4 w-4 text-red-400" /> Hazard Categories
              </h3>
              <div className="space-y-2.5">
                {data.byCategory.map((row) => {
                  const meta = CATEGORY_META[row.category as HazardCategory];
                  return (
                    <div key={row.category} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{meta?.label ?? row.category}</span>
                        <span className="font-semibold tabular-nums">{row.total}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(8, (row.total / maxCat) * 100)}%`,
                            background: meta?.color ?? "#f97316",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Severity Pills */}
            <div className="flex flex-wrap gap-2">
              {data.bySeverity.map((s) => {
                const meta = SEVERITY_META[s.severity as HazardSeverity];
                return (
                  <span
                    key={s.severity}
                    className="rounded-xl border px-3 py-1.5 text-xs font-semibold"
                    style={{ background: meta?.ring, borderColor: "var(--border)", color: meta?.color }}
                  >
                    {meta?.label ?? s.severity}: {s.total}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
