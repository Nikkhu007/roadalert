import { beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db";
import { listHazards, sweepExpiredHazards } from "@/lib/hazards";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/rate-limit";
import {
  generateSessionToken,
  getIpPrefix,
  hashPassword,
  hashToken,
  verifyPassword,
  verifySameOrigin,
} from "@/lib/security";
import { createHazardSchema, signupSchema } from "@/lib/validation";

describe("Security controls", () => {
  it("hashes passwords with scrypt and unique salts, verifies in constant time", () => {
    const h1 = hashPassword("StrongRide!2026");
    const h2 = hashPassword("StrongRide!2026");
    expect(h1).not.toEqual(h2);
    expect(h1.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("StrongRide!2026", h1)).toBe(true);
    expect(verifyPassword("WrongPass!2026", h1)).toBe(false);
    expect(verifyPassword("StrongRide!2026", null)).toBe(false);
  });

  it("generates high-entropy session tokens and stores only SHA-256 hashes", () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toEqual(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(t1)).toHaveLength(64);
    expect(hashToken(t1)).not.toEqual(t1);
  });

  it("enforces same-origin CSRF check when Origin header is present", () => {
    const good = new Request("http://localhost:3000/api/v1/hazards", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000" },
    });
    const evil = new Request("http://localhost:3000/api/v1/hazards", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    });
    expect(verifySameOrigin(good)).toBe(true);
    expect(verifySameOrigin(evil)).toBe(false);
  });

  it("redacts last octet of IP addresses for privacy-safe audit logs", () => {
    expect(getIpPrefix("192.168.14.77")).toBe("192.168.14.0");
    expect(getIpPrefix("2001:db8:abcd:0012::1")).toBe("2001:db8:abcd::");
  });

  it("rate limits requests and returns Retry-After seconds", () => {
    resetRateLimitsForTest();
    expect(checkRateLimit("test:ip", 2, 10_000, 1000).allowed).toBe(true);
    expect(checkRateLimit("test:ip", 2, 10_000, 2000).allowed).toBe(true);
    const blocked = checkRateLimit("test:ip", 2, 10_000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });
});

describe("Input validation schemas", () => {
  it("rejects weak signup passwords and invalid emails", () => {
    expect(
      signupSchema.safeParse({ email: "not-an-email", password: "short", displayName: "A" })
        .success,
    ).toBe(false);
    expect(
      signupSchema.safeParse({
        email: "rider@pccoer.edu.in",
        password: "SafePassword123",
        displayName: "Nik",
      }).success,
    ).toBe(true);
  });

  it("rejects hazards outside supported Pune/PCMC corridor bounds", () => {
    const out = createHazardSchema.safeParse({
      title: "Oil spill near turn",
      category: "oil_spill",
      severity: "high",
      lat: 28.6139, // Delhi
      lng: 77.209,
      area: "Ravet",
    });
    expect(out.success).toBe(false);
  });

  it("accepts valid Pune/PCMC hazard reports", () => {
    const ok = createHazardSchema.safeParse({
      title: "Waterlogging near Akurdi underpass",
      description: "Use service road.",
      category: "waterlogging",
      severity: "critical",
      lat: 18.6476,
      lng: 73.7858,
      area: "Akurdi",
      landmark: "Railway subway",
    });
    expect(ok.success).toBe(true);
  });
});

describe("SQLite domain & TTL decay", () => {
  beforeEach(() => {
    closeDb();
    process.env.DATABASE_PATH = ":memory:";
  });

  it("applies migrations, prevents SQL injection via parameters, and expires stale hazards", () => {
    const db = getDb(":memory:");
    db.prepare(
      "INSERT INTO users (id, email, password_hash, display_name, role) VALUES (?, ?, ?, ?, 'rider')",
    ).run("u1", "a@test.local", hashPassword("TestPass!2026"), "Tester");

    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const futureIso = new Date(Date.now() + 60 * 60_000).toISOString();

    db.prepare(
      `INSERT INTO hazards (id, title, category, severity, status, lat, lng, area, reporter_id, expires_at)
       VALUES (?, ?, 'pothole', 'high', 'active', 18.65, 73.76, 'Ravet', 'u1', ?)`,
    ).run("h-old", "Expired pothole", pastIso);

    db.prepare(
      `INSERT INTO hazards (id, title, category, severity, status, lat, lng, area, reporter_id, expires_at)
       VALUES (?, ?, 'waterlogging', 'critical', 'active', 18.64, 73.78, 'Akurdi', 'u1', ?)`,
    ).run("h-live", "Live waterlogging", futureIso);

    // Sweep expires h-old automatically
    const swept = sweepExpiredHazards();
    expect(swept).toBe(1);

    // SQL injection payload is treated strictly as literal search text
    const sqliResult = listHazards({ q: "' OR 1=1 --", status: "all" });
    expect(sqliResult.items).toHaveLength(0);

    const active = listHazards({ status: "active" });
    expect(active.items).toHaveLength(1);
    expect(active.items[0].id).toBe("h-live");
    expect(active.stats.criticalCount).toBe(1);
  });
});
