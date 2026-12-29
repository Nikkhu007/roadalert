"use client";

import React from "react";
import {
  CATEGORY_META,
  CORRIDOR_LANDMARKS,
  MAP_BOUNDS,
  SEVERITY_META,
  type HazardCategory,
  type HazardSeverity,
  type HazardStatus,
} from "@/lib/constants";

export interface MapHazard {
  id: string;
  title: string;
  category: HazardCategory;
  severity: HazardSeverity;
  status: HazardStatus;
  lat: number;
  lng: number;
  area: string;
  confirmCount: number;
}

interface Props {
  hazards: MapHazard[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number; area: string }) => void;
}

const SVG_W = 640;
const SVG_H = 420;
const PAD = 34;

function project(lat: number, lng: number): { x: number; y: number } {
  const xRatio = (lng - MAP_BOUNDS.minLng) / (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng);
  const yRatio = (lat - MAP_BOUNDS.minLat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);
  const clampedX = Math.max(0.02, Math.min(0.98, xRatio));
  const clampedY = Math.max(0.02, Math.min(0.98, yRatio));
  return {
    x: PAD + clampedX * (SVG_W - PAD * 2),
    y: SVG_H - PAD - clampedY * (SVG_H - PAD * 2),
  };
}

function unproject(x: number, y: number): { lat: number; lng: number } {
  const xRatio = Math.max(0, Math.min(1, (x - PAD) / (SVG_W - PAD * 2)));
  const yRatio = Math.max(0, Math.min(1, (SVG_H - PAD - y) / (SVG_H - PAD * 2)));
  const lng = MAP_BOUNDS.minLng + xRatio * (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng);
  const lat = MAP_BOUNDS.minLat + yRatio * (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);
  return {
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
  };
}

function nearestArea(lat: number, lng: number): string {
  let best: string = CORRIDOR_LANDMARKS[0].name;
  let bestDist = Infinity;
  for (const lm of CORRIDOR_LANDMARKS) {
    const d = (lm.lat - lat) ** 2 + (lm.lng - lng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = lm.name.replace("PCCOER ", "").replace(" Ph1", "");
    }
  }
  return best;
}

const ARTERIAL_PATHS: Array<Array<[number, number]>> = [
  // Old Pune-Mumbai Highway (Nigdi -> Akurdi -> Chinchwad -> Pimpri -> Nashik Phata -> Dapodi)
  [
    [18.665, 73.758],
    [18.6519, 73.7704],
    [18.6476, 73.7858],
    [18.6298, 73.7997],
    [18.6095, 73.8211],
    [18.5844, 73.8322],
    [18.558, 73.8075],
  ],
  // Ravet -> PCCOER -> Wakad -> Hinjewadi -> Baner bypass (NH48)
  [
    [18.668, 73.748],
    [18.6517, 73.7616],
    [18.625, 73.76],
    [18.5987, 73.7625],
    [18.559, 73.7868],
  ],
  // Hinjewadi -> Wakad -> Pimpri connector
  [
    [18.5913, 73.7389],
    [18.5987, 73.7625],
    [18.6279, 73.8009],
    [18.6285, 73.8484],
  ],
  // Spine Road (Nigdi -> Bhosari)
  [
    [18.6519, 73.7704],
    [18.655, 73.812],
    [18.6285, 73.8484],
  ],
];

export function CorridorRadarMap({
  hazards,
  selectedId,
  onSelect,
  pickMode = false,
  pickedCoords,
  onPickCoords,
}: Props) {
  const [mapMode, setMapMode] = React.useState<"radar" | "streets">("radar");

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!pickMode || !onPickCoords) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const sy = ((e.clientY - rect.top) / rect.height) * SVG_H;
    const coords = unproject(sx, sy);
    onPickCoords({ ...coords, area: nearestArea(coords.lat, coords.lng) });
  };

  // Precomputed Pune/PCMC OpenStreetMap zoom-12 tiles covering 18.54..18.70, 73.70..73.88
  const osmTiles = [
    { x: 2886, y: 1833, left: 0, top: 0 },
    { x: 2887, y: 1833, left: 214, top: 0 },
    { x: 2888, y: 1833, left: 428, top: 0 },
    { x: 2886, y: 1834, left: 0, top: 210 },
    { x: 2887, y: 1834, left: 214, top: 210 },
    { x: 2888, y: 1834, left: 428, top: 210 },
  ];

  return (
    <div
      className="glass-panel relative overflow-hidden rounded-3xl"
      style={{ background: "var(--map-bg)" }}
    >
      <div className="flex items-center justify-between border-b px-4 py-3 text-xs" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <span>Pune · PCMC Live Map</span>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="inline-flex rounded-full border p-0.5 text-[11px]" style={{ borderColor: "var(--border)", background: "var(--bg-elevated)" }}>
            <button
              type="button"
              onClick={() => setMapMode("radar")}
              className={`rounded-full px-3 py-1 font-semibold transition ${mapMode === "radar" ? "bg-orange-500 text-white shadow-sm" : "opacity-70 hover:opacity-100"}`}
            >
              Radar
            </button>
            <button
              type="button"
              onClick={() => setMapMode("streets")}
              className={`rounded-full px-3 py-1 font-semibold transition ${mapMode === "streets" ? "bg-orange-500 text-white shadow-sm" : "opacity-70 hover:opacity-100"}`}
            >
              Streets
            </button>
          </div>
          <span className="hidden text-[11px] font-medium sm:inline" style={{ color: "var(--text-muted)" }}>
            {pickMode ? "Tap to pin" : `${hazards.filter((h) => h.status === "active").length} live`}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={`h-[300px] w-full sm:h-[380px] lg:h-[460px] ${pickMode ? "cursor-crosshair" : ""}`}
        role="img"
        aria-label="Interactive hazard map for Pune and PCMC two-wheeler corridor"
        onClick={handleSvgClick}
      >
        {mapMode === "streets" && (
          <g opacity="0.65">
            {osmTiles.map((tile) => (
              <image
                key={`${tile.x}-${tile.y}`}
                href={`https://tile.openstreetmap.org/12/${tile.x}/${tile.y}.png`}
                x={tile.left}
                y={tile.top}
                width="214"
                height="212"
                preserveAspectRatio="xMidYMid slice"
              />
            ))}
            <rect width={SVG_W} height={SVG_H} fill="rgba(7, 11, 20, 0.35)" />
          </g>
        )}
        {/* Radar Grid */}
        <defs>
          <pattern id="ra-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="var(--map-grid)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width={SVG_W} height={SVG_H} fill="url(#ra-grid)" />

        {/* Subtle range rings centered around PCCOER Ravet / Akurdi */}
        {(() => {
          const c = project(18.63, 73.785);
          return (
            <g opacity="0.35">
              <circle cx={c.x} cy={c.y} r="75" fill="none" stroke="var(--map-grid)" strokeDasharray="4 6" />
              <circle cx={c.x} cy={c.y} r="145" fill="none" stroke="var(--map-grid)" strokeDasharray="4 6" />
              <circle cx={c.x} cy={c.y} r="220" fill="none" stroke="var(--map-grid)" strokeDasharray="4 6" />
            </g>
          );
        })()}

        {/* Arterial roads */}
        {ARTERIAL_PATHS.map((pts, i) => {
          const d = pts
            .map(([lat, lng], idx) => {
              const p = project(lat, lng);
              return `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
            })
            .join(" ");
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke="var(--map-road)"
              strokeWidth={i < 2 ? 4 : 2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {/* Corridor landmarks */}
        {CORRIDOR_LANDMARKS.map((lm) => {
          const p = project(lm.lat, lm.lng);
          const isCampus = lm.name.includes("PCCOER");
          return (
            <g key={lm.name}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isCampus ? 4 : 2.4}
                fill={isCampus ? "#f97316" : "var(--text-subtle)"}
                opacity={isCampus ? 0.95 : 0.65}
              />
              <text
                x={p.x + 7}
                y={p.y + 4}
                fontSize={isCampus ? "11" : lm.major ? "10" : "9"}
                fontWeight={isCampus ? "700" : lm.major ? "600" : "500"}
                fill={isCampus ? "#f97316" : "var(--text-muted)"}
                className="pointer-events-none select-none"
              >
                {lm.name}
              </text>
            </g>
          );
        })}

        {/* Picked location pin when reporting */}
        {pickedCoords && (() => {
          const p = project(pickedCoords.lat, pickedCoords.lng);
          return (
            <g>
              <circle cx={p.x} cy={p.y} r="14" fill="rgba(249, 115, 22, 0.2)" stroke="#f97316" strokeWidth="2" />
              <circle cx={p.x} cy={p.y} r="5" fill="#f97316" />
            </g>
          );
        })()}

        {/* Live hazard beacons */}
        {hazards.map((h) => {
          const p = project(h.lat, h.lng);
          const sev = SEVERITY_META[h.severity];
          const cat = CATEGORY_META[h.category];
          const isSelected = selectedId === h.id;
          const isActive = h.status === "active";
          const radius = h.severity === "critical" ? 9 : h.severity === "high" ? 7.5 : 6;

          return (
            <g
              key={h.id}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(h.id);
              }}
            >
              <title>
                {h.title} ({h.area} • {sev.label} • {h.confirmCount} confirmed)
              </title>
              {isActive && (h.severity === "critical" || h.severity === "high") && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={radius}
                  fill={sev.color}
                  className="animate-beacon"
                />
              )}
              {isSelected && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={radius + 6}
                  fill="none"
                  stroke="#f8fafc"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={radius}
                fill={isActive ? cat.color : "#64748b"}
                stroke={isActive ? sev.color : "#94a3b8"}
                strokeWidth="2.5"
                opacity={isActive ? 1 : 0.55}
              />
            </g>
          );
        })}
      </svg>

      {/* Legend footer */}
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-4 py-2 text-[11px]"
        style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
      >
        {(["critical", "high", "medium", "low"] as HazardSeverity[]).map((sev) => (
          <span key={sev} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: SEVERITY_META[sev].color }}
            />
            {SEVERITY_META[sev].label}
          </span>
        ))}
        <span className="ml-auto hidden sm:inline">Powered by live SSE stream</span>
      </div>
    </div>
  );
}
