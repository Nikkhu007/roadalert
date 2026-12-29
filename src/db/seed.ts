import crypto from "crypto";
import { getDb } from "./index";
import { hashPassword } from "../lib/security";

function seed() {
  const db = getDb();

  const existingUsers = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (existingUsers.c > 0) {
    console.log("Database already seeded — skipping.");
    return;
  }

  const demoUsers = [
    {
      id: "u-rider-1",
      email: "rider@roadalert.local",
      password: "RiderPass!2026",
      displayName: "Aarav (PCMC Rider)",
      role: "rider",
      trustScore: 42,
    },
    {
      id: "u-rider-2",
      email: "sneha@roadalert.local",
      password: "RiderPass!2026",
      displayName: "Sneha K.",
      role: "rider",
      trustScore: 31,
    },
    {
      id: "u-mod-1",
      email: "mod@roadalert.local",
      password: "ModPass!2026",
      displayName: "Rohan (Corridor Mod)",
      role: "moderator",
      trustScore: 88,
    },
    {
      id: "u-admin-1",
      email: "admin@roadalert.local",
      password: "AdminPass!2026",
      displayName: "RoadAlert Ops",
      role: "admin",
      trustScore: 100,
    },
  ];

  const insertUser = db.prepare(
    `INSERT INTO users (id, email, password_hash, display_name, role, trust_score)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  for (const u of demoUsers) {
    insertUser.run(u.id, u.email, hashPassword(u.password), u.displayName, u.role, u.trustScore);
  }

  const now = Date.now();
  const min = (m: number) => new Date(now + m * 60_000).toISOString();
  const ago = (m: number) => new Date(now - m * 60_000).toISOString();

  const seedHazards = [
    {
      id: "hz-01",
      title: "Knee-deep waterlogging under Akurdi subway",
      description: "Two-wheelers stalling in left lane. Use service road bypass near railway crossing.",
      category: "waterlogging",
      severity: "critical",
      status: "active",
      lat: 18.6476,
      lng: 73.7858,
      area: "Akurdi",
      landmark: "Akurdi Railway Underpass",
      reporterId: "u-rider-1",
      confirmCount: 14,
      clearCount: 0,
      createdAt: ago(18),
      expiresAt: min(162),
    },
    {
      id: "hz-02",
      title: "Fresh diesel spill on Wakad flyover exit curve",
      description: "Very slippery patch right after speed breaker on downward slope. Slow to 20 km/h.",
      category: "oil_spill",
      severity: "critical",
      status: "active",
      lat: 18.5987,
      lng: 73.7625,
      area: "Wakad",
      landmark: "Wakad Bridge Exit (Hinjewadi side)",
      reporterId: "u-rider-2",
      confirmCount: 11,
      clearCount: 1,
      createdAt: ago(26),
      expiresAt: min(94),
    },
    {
      id: "hz-03",
      title: "Unlit metro barricade jutting into left lane",
      description: "No reflectors or blinkers after dark near PCCOER turn approach.",
      category: "barricade",
      severity: "high",
      status: "active",
      lat: 18.6517,
      lng: 73.7616,
      area: "Ravet",
      landmark: "Near PCCOER Campus Approach Rd",
      reporterId: "u-rider-1",
      confirmCount: 9,
      clearCount: 0,
      createdAt: ago(42),
      expiresAt: min(198),
    },
    {
      id: "hz-04",
      title: "Low-hanging snapped cable across BRTS feeder lane",
      description: "Dangerous at helmet height for tall riders. Keep right until cleared.",
      category: "fallen_wire",
      severity: "high",
      status: "active",
      lat: 18.6298,
      lng: 73.7997,
      area: "Chinchwad",
      landmark: "Opp. Chinchwad Station Bus Stop",
      reporterId: "u-mod-1",
      confirmCount: 7,
      clearCount: 0,
      createdAt: ago(12),
      expiresAt: min(168),
    },
    {
      id: "hz-05",
      title: "Deep crater pothole filled with rainwater",
      description: "Hidden inside puddle near right turn signal. Bent alloy reported by 2 riders.",
      category: "pothole",
      severity: "high",
      status: "active",
      lat: 18.6095,
      lng: 73.8211,
      area: "Nashik Phata",
      landmark: "Nashik Phata Flyover Merge",
      reporterId: "u-rider-2",
      confirmCount: 19,
      clearCount: 1,
      createdAt: ago(95),
      expiresAt: min(625),
    },
    {
      id: "hz-06",
      title: "Herd of cattle resting on outer blind turn",
      description: "Directly behind parked tempo; hard braking zone near IT park entry.",
      category: "stray_cattle",
      severity: "medium",
      status: "active",
      lat: 18.5913,
      lng: 73.7389,
      area: "Hinjewadi",
      landmark: "Hinjewadi Phase 1 Chowk",
      reporterId: "u-rider-1",
      confirmCount: 5,
      clearCount: 0,
      createdAt: ago(33),
      expiresAt: min(57),
    },
    {
      id: "hz-07",
      title: "Sudden gridlock from stalled bus on bridge",
      description: "Tailback stretching ~600m toward Baner. Two-wheelers advised to take Balewadi side.",
      category: "traffic_jam",
      severity: "medium",
      status: "active",
      lat: 18.559,
      lng: 73.7868,
      area: "Baner",
      landmark: "Baner-Pashan Link Turn",
      reporterId: "u-rider-2",
      confirmCount: 8,
      clearCount: 1,
      createdAt: ago(14),
      expiresAt: min(46),
    },
    {
      id: "hz-08",
      title: "Gravel debris after pipeline patch work",
      description: "Loose stones across middle lane — already cleared by municipal team.",
      category: "pothole",
      severity: "low",
      status: "resolved",
      lat: 18.6519,
      lng: 73.7704,
      area: "Nigdi",
      landmark: "Nigdi Bhakti Shakti Circle",
      reporterId: "u-mod-1",
      confirmCount: 6,
      clearCount: 3,
      createdAt: ago(240),
      expiresAt: min(60),
    },
  ];

  const insertHazard = db.prepare(
    `INSERT INTO hazards (
       id, title, description, category, severity, status,
       lat, lng, area, landmark, reporter_id, confirm_count, clear_count,
       created_at, updated_at, expires_at, resolved_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const h of seedHazards) {
    insertHazard.run(
      h.id,
      h.title,
      h.description,
      h.category,
      h.severity,
      h.status,
      h.lat,
      h.lng,
      h.area,
      h.landmark,
      h.reporterId,
      h.confirmCount,
      h.clearCount,
      h.createdAt,
      h.createdAt,
      h.expiresAt,
      h.status === "resolved" ? ago(30) : null,
    );
  }

  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, metadata_json, request_id, ip_prefix)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    "u-mod-1",
    "hazard.status_updated",
    "hazard",
    "hz-08",
    JSON.stringify({ status: "resolved", reason: "Cleared by PCMC road crew" }),
    "seed-req-1",
    "127.0.0.0",
  );

  console.log("Seeded RoadAlert with 4 demo users and 8 Pune/PCMC corridor hazards.");
}

seed();
