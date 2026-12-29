import { SEVERITY_META, type HazardCategory, type HazardSeverity, type HazardStatus } from "./constants";

export interface RiskHazardInput {
  id: string;
  title: string;
  category: HazardCategory;
  severity: HazardSeverity;
  status: HazardStatus;
  lat: number;
  lng: number;
  area: string;
  confirmCount: number;
  clearCount: number;
  createdAt: string;
}

export interface CorridorDefinition {
  id: string;
  name: string;
  areas: string[];
}

export const PUNE_CORRIDORS: CorridorDefinition[] = [
  { id: "pccoer-hinjewadi", name: "PCCOER → Hinjewadi", areas: ["Ravet", "Wakad", "Hinjewadi"] },
  { id: "nigdi-pimpri", name: "Nigdi → Pimpri", areas: ["Nigdi", "Akurdi", "Chinchwad", "Pimpri"] },
  { id: "wakad-baner", name: "Wakad → Baner", areas: ["Wakad", "Baner", "Aundh"] },
  { id: "chinchwad-nashik", name: "Chinchwad → Nashik Phata", areas: ["Chinchwad", "Pimpri", "Nashik Phata", "Dapodi"] },
];

export interface CorridorScore {
  id: string;
  name: string;
  areas: string[];
  score: number; // 0 (extreme danger) to 100 (clear & safe)
  label: "Safe" | "Caution" | "High Risk" | "Critical";
  activeHazards: number;
  criticalHazards: number;
  weatherPenalty: number;
}

const EARTH_RADIUS_M = 6_371_000;

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearbyDuplicate(
  hazards: RiskHazardInput[],
  candidate: { category: HazardCategory; lat: number; lng: number },
  radiusMeters = 350,
): { hazard: RiskHazardInput; distanceMeters: number } | null {
  let closest: { hazard: RiskHazardInput; distanceMeters: number } | null = null;
  for (const h of hazards) {
    if (h.status !== "active" || h.category !== candidate.category) continue;
    const dist = Math.round(haversineMeters(h.lat, h.lng, candidate.lat, candidate.lng));
    if (dist <= radiusMeters && (!closest || dist < closest.distanceMeters)) {
      closest = { hazard: h, distanceMeters: dist };
    }
  }
  return closest;
}

const SEVERITY_WEIGHT: Record<HazardSeverity, number> = {
  low: 5,
  medium: 12,
  high: 22,
  critical: 34,
};

export function computeCorridorScore(
  corridor: CorridorDefinition,
  hazards: RiskHazardInput[],
  skidRisk: "low" | "moderate" | "high" = "low",
  nowMs = Date.now(),
): CorridorScore {
  const matched = hazards.filter(
    (h) =>
      h.status === "active" &&
      corridor.areas.some((a) => h.area.toLowerCase().includes(a.toLowerCase())),
  );

  let penalty = 0;
  let criticalHazards = 0;

  for (const h of matched) {
    if (SEVERITY_META[h.severity].rank >= 3) {
      criticalHazards += 1;
    }
    const base = SEVERITY_WEIGHT[h.severity];
    const ageHours = Math.max(0, (nowMs - new Date(h.createdAt).getTime()) / 3_600_000);
    // Older hazards decay gently down to 55% weight
    const decay = Math.max(0.55, 1 - ageHours * 0.08);
    // Higher rider confirmation boosts confidence; clear votes reduce weight
    const consensusBoost = Math.min(1.25, 1 + Math.max(0, h.confirmCount - h.clearCount) * 0.02);
    penalty += base * decay * consensusBoost;
  }

  const weatherPenalty = skidRisk === "high" ? 16 : skidRisk === "moderate" ? 8 : 0;
  const rawScore = Math.round(100 - Math.min(96, penalty + weatherPenalty));
  const score = Math.max(4, Math.min(100, rawScore));

  const label: CorridorScore["label"] =
    score >= 80 ? "Safe" : score >= 58 ? "Caution" : score >= 35 ? "High Risk" : "Critical";

  return {
    id: corridor.id,
    name: corridor.name,
    areas: corridor.areas,
    score,
    label,
    activeHazards: matched.length,
    criticalHazards,
    weatherPenalty,
  };
}
