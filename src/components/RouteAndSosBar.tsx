"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Navigation,
  PhoneCall,
  Route,
  ShieldAlert,
  X,
} from "lucide-react";

export const ROUTE_PRESETS = [
  { id: "pccoer-hinjewadi", label: "PCCOER → Hinjewadi", areas: ["Ravet", "Wakad", "Hinjewadi"] },
  { id: "nigdi-pimpri", label: "Nigdi → Pimpri", areas: ["Nigdi", "Akurdi", "Chinchwad", "Pimpri"] },
  { id: "wakad-baner", label: "Wakad → Baner", areas: ["Wakad", "Baner", "Aundh"] },
  { id: "chinchwad-nashik", label: "Chinchwad → Nashik Phata", areas: ["Chinchwad", "Pimpri", "Nashik Phata", "Dapodi"] },
] as const;

interface Props {
  activeRouteAreas: string[];
  onChangeRoute: (areas: string[]) => void;
  onToast: (text: string, kind?: "success" | "error" | "info") => void;
}

export function RouteAndSosBar({ activeRouteAreas, onChangeRoute, onToast }: Props) {
  const [copyingGps, setCopyingGps] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);

  const activePresetId =
    ROUTE_PRESETS.find(
      (p) =>
        p.areas.length === activeRouteAreas.length &&
        p.areas.every((a) => activeRouteAreas.includes(a)),
    )?.id ?? null;

  const handleCopyGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      onToast("GPS not available on this device.", "error");
      return;
    }
    setCopyingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        const text = `RoadAlert SOS — My GPS: https://maps.google.com/?q=${lat},${lng}`;
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          onToast("GPS link copied! Paste into WhatsApp or SMS.", "success");
          setTimeout(() => setCopied(false), 3000);
        } catch {
          onToast(`Location: ${lat}, ${lng}`, "info");
        } finally {
          setCopyingGps(false);
        }
      },
      () => {
        setCopyingGps(false);
        onToast("Could not get GPS. Enable location permission.", "error");
      },
      { enableHighAccuracy: true, timeout: 7000 },
    );
  };

  return (
    <section
      aria-label="Daily commute route watchlist and emergency SOS"
      className="flex flex-col gap-3 rounded-2xl border p-3.5 md:flex-row md:items-center md:justify-between"
      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
    >
      {/* Route Watchlist */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--text)" }}>
          <Route className="h-4 w-4 text-sky-400" />
          My Route:
        </span>

        <button
          type="button"
          onClick={() => onChangeRoute([])}
          className={`h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold transition ${
            activeRouteAreas.length === 0 ? "bg-sky-500 text-white" : "border"
          }`}
          style={
            activeRouteAreas.length === 0
              ? undefined
              : { background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text-muted)" }
          }
        >
          All Pune
        </button>

        {ROUTE_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                if (isActive) {
                  onChangeRoute([]);
                } else {
                  onChangeRoute([...preset.areas]);
                  onToast(`Watching ${preset.label}`, "info");
                }
              }}
              className={`h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold transition ${
                isActive ? "bg-sky-500 text-white" : "border"
              }`}
              style={
                isActive
                  ? undefined
                  : { background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text-muted)" }
              }
            >
              {preset.label}
            </button>
          );
        })}

        {activeRouteAreas.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeRoute([])}
            aria-label="Clear route filter"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border text-xs"
            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Emergency SOS Quick Strip */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t pt-2.5 md:border-l md:border-t-0 md:pl-3 md:pt-0" style={{ borderColor: "var(--border)" }}>
        <button
          type="button"
          onClick={() => setSosOpen((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 text-xs font-bold text-red-400 transition hover:bg-red-500/25"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          SOS
        </button>

        <button
          type="button"
          disabled={copyingGps}
          onClick={handleCopyGps}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text)" }}
          title="Copy Google Maps GPS link for WhatsApp or SMS"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : copyingGps ? (
            <Navigation className="h-3.5 w-3.5 animate-pulse text-sky-400" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-sky-400" />
          )}
          <span>{copied ? "Copied!" : copyingGps ? "Locating..." : "Copy GPS"}</span>
        </button>

        {sosOpen && (
          <div className="flex w-full flex-wrap items-center gap-1.5 pt-1 md:w-auto md:pt-0">
            {[
              { num: "112", label: "Emergency" },
              { num: "108", label: "Ambulance" },
              { num: "103", label: "Traffic" },
            ].map((item) => (
              <a
                key={item.num}
                href={`tel:${item.num}`}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-red-600 px-2.5 text-xs font-bold text-white hover:bg-red-700"
              >
                <PhoneCall className="h-3 w-3" />
                {item.num} {item.label}
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
