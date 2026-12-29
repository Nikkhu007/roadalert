"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Route } from "lucide-react";
import type { CorridorScore } from "@/lib/risk-engine";

interface Props {
  onSelectCorridor: (areas: string[]) => void;
}

export function CorridorScoresStrip({ onSelectCorridor }: Props) {
  const [scores, setScores] = useState<CorridorScore[]>([]);
  const [safestId, setSafestId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/corridors", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.corridors) {
          setScores(data.corridors);
          setSafestId(data.safestCorridorId ?? null);
        }
      })
      .catch(() => {
        // silent degrade
      });
  }, []);

  if (scores.length === 0) return null;

  return (
    <section
      aria-label="Live corridor safety scores"
      className="grid grid-cols-2 gap-2.5 lg:grid-cols-4"
    >
      {scores.map((c) => {
        const isSafest = c.id === safestId;
        const tone =
          c.score >= 80
            ? "text-emerald-400 border-emerald-500/30"
            : c.score >= 58
              ? "text-amber-400 border-amber-500/30"
              : "text-red-400 border-red-500/35";
        const barColor =
          c.score >= 80 ? "#22c55e" : c.score >= 58 ? "#f59e0b" : "#ef4444";

        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectCorridor(c.areas)}
            className="rounded-2xl border p-3 text-left transition hover:opacity-95"
            style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 truncate text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                <Route className="h-3 w-3 shrink-0 text-orange-400" />
                <span className="truncate">{c.name}</span>
              </span>
              {isSafest && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-400">
                  <ShieldCheck className="h-2.5 w-2.5" /> Safest
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className={`text-xl font-bold tabular-nums ${tone.split(" ")[0]}`}>
                {c.score}
                <span className="text-[11px] font-normal" style={{ color: "var(--text-subtle)" }}>/100</span>
              </span>
              <span className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                {c.label} • {c.activeHazards} active
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${c.score}%`, background: barColor }}
              />
            </div>
          </button>
        );
      })}
    </section>
  );
}
