"use client";

import React, { useEffect, useState } from "react";
import { CloudRain, Sun, Wind, AlertTriangle } from "lucide-react";
import type { WeatherSnapshot } from "@/lib/weather";

export function WeatherBanner() {
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);

  useEffect(() => {
    fetch("/api/v1/weather", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setWeather(data);
      })
      .catch(() => {
        // graceful silent degrade
      });
  }, []);

  if (!weather) return null;

  const isHigh = weather.skidRisk === "high";
  const isMod = weather.skidRisk === "moderate";

  return (
    <div
      role="status"
      aria-label="Live Pune weather and skid risk"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
        isHigh
          ? "border-red-500/40 bg-red-500/10"
          : isMod
            ? "border-amber-500/40 bg-amber-500/10"
            : ""
      }`}
      style={
        isHigh || isMod
          ? undefined
          : { background: "var(--bg-card)", borderColor: "var(--border)" }
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          {isHigh || isMod ? (
            <CloudRain className={`h-4 w-4 ${isHigh ? "text-red-400" : "text-amber-400"}`} />
          ) : (
            <Sun className="h-4 w-4 text-amber-400" />
          )}
          <span>Pune/PCMC Weather: {weather.condition}</span>
        </span>
        <span className="font-bold tabular-nums">{weather.temperatureC}°C</span>
        <span className="inline-flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
          <CloudRain className="h-3.5 w-3.5" /> {weather.rainMm} mm
        </span>
        <span className="inline-flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
          <Wind className="h-3.5 w-3.5" /> {weather.windKmh} km/h
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
            isHigh
              ? "bg-red-500/20 text-red-400"
              : isMod
                ? "bg-amber-500/20 text-amber-400"
                : "bg-emerald-500/15 text-emerald-400"
          }`}
        >
          {(isHigh || isMod) && <AlertTriangle className="h-3 w-3" />}
          {weather.skidRisk} skid risk
        </span>
      </div>
      <span className="hidden text-[11px] xl:inline" style={{ color: "var(--text-muted)" }}>
        {weather.advisory}
      </span>
    </div>
  );
}
