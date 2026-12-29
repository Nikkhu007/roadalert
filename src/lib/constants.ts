export const HAZARD_CATEGORIES = [
  "waterlogging",
  "oil_spill",
  "pothole",
  "barricade",
  "fallen_wire",
  "traffic_jam",
  "stray_cattle",
  "accident",
] as const;

export type HazardCategory = (typeof HAZARD_CATEGORIES)[number];

export const HAZARD_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type HazardSeverity = (typeof HAZARD_SEVERITIES)[number];

export const HAZARD_STATUSES = ["active", "resolved", "expired", "removed"] as const;
export type HazardStatus = (typeof HAZARD_STATUSES)[number];

export const USER_ROLES = ["rider", "moderator", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CATEGORY_META: Record<
  HazardCategory,
  { label: string; short: string; defaultTtlMin: number; color: string; bg: string }
> = {
  waterlogging: {
    label: "Waterlogging",
    short: "Water",
    defaultTtlMin: 180,
    color: "#94a3b8",
    bg: "rgba(148, 163, 184, 0.14)",
  },
  oil_spill: {
    label: "Oil / Diesel Spill",
    short: "Oil",
    defaultTtlMin: 120,
    color: "#f97316",
    bg: "rgba(249, 115, 22, 0.14)",
  },
  pothole: {
    label: "Deep Pothole",
    short: "Pothole",
    defaultTtlMin: 720,
    color: "#94a3b8",
    bg: "rgba(148, 163, 184, 0.14)",
  },
  barricade: {
    label: "Unlit Barricade",
    short: "Barricade",
    defaultTtlMin: 240,
    color: "#f97316",
    bg: "rgba(249, 115, 22, 0.14)",
  },
  fallen_wire: {
    label: "Fallen Wire / Branch",
    short: "Wire",
    defaultTtlMin: 180,
    color: "#ef4444",
    bg: "rgba(239, 68, 68, 0.15)",
  },
  traffic_jam: {
    label: "Sudden Gridlock",
    short: "Jam",
    defaultTtlMin: 60,
    color: "#94a3b8",
    bg: "rgba(148, 163, 184, 0.14)",
  },
  stray_cattle: {
    label: "Stray Cattle / Dog Zone",
    short: "Cattle",
    defaultTtlMin: 90,
    color: "#94a3b8",
    bg: "rgba(148, 163, 184, 0.14)",
  },
  accident: {
    label: "Crash / Skid Alert",
    short: "Crash",
    defaultTtlMin: 90,
    color: "#ef4444",
    bg: "rgba(239, 68, 68, 0.15)",
  },
};

export const SEVERITY_META: Record<
  HazardSeverity,
  { label: string; color: string; ring: string; rank: number }
> = {
  low: { label: "Low", color: "#22c55e", ring: "rgba(34, 197, 94, 0.25)", rank: 1 },
  medium: { label: "Caution", color: "#f59e0b", ring: "rgba(245, 158, 11, 0.3)", rank: 2 },
  high: { label: "High Risk", color: "#f97316", ring: "rgba(249, 115, 22, 0.35)", rank: 3 },
  critical: { label: "Critical", color: "#ef4444", ring: "rgba(239, 68, 68, 0.45)", rank: 4 },
};

// Pune / PCMC corridor bounds centered near PCCOER Ravet
export const MAP_BOUNDS = {
  minLat: 18.54,
  maxLat: 18.70,
  minLng: 73.70,
  maxLng: 73.88,
  centerLat: 18.635,
  centerLng: 73.785,
} as const;

export const CORRIDOR_LANDMARKS = [
  { name: "PCCOER Ravet", lat: 18.6517, lng: 73.7616, major: true },
  { name: "Nigdi", lat: 18.6519, lng: 73.7704, major: true },
  { name: "Akurdi", lat: 18.6476, lng: 73.7858, major: false },
  { name: "Chinchwad", lat: 18.6298, lng: 73.7997, major: true },
  { name: "Pimpri", lat: 18.6279, lng: 73.8009, major: false },
  { name: "Nashik Phata", lat: 18.6095, lng: 73.8211, major: true },
  { name: "Wakad", lat: 18.5987, lng: 73.7625, major: true },
  { name: "Hinjewadi Ph1", lat: 18.5913, lng: 73.7389, major: true },
  { name: "Bhosari", lat: 18.6285, lng: 73.8484, major: false },
  { name: "Baner", lat: 18.559, lng: 73.7868, major: true },
  { name: "Aundh", lat: 18.558, lng: 73.8075, major: false },
  { name: "Dapodi", lat: 18.5844, lng: 73.8322, major: false },
] as const;

export const SESSION_COOKIE_NAME = "ra_session";
export const SESSION_TTL_HOURS = 24;
export const ADMIN_SESSION_IDLE_MINUTES = 60;
export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 20;
export const CLEAR_CONSENSUS_THRESHOLD = 3;
