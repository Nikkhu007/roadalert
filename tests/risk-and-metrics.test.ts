import { describe, expect, it } from "vitest";
import {
  computeCorridorScore,
  findNearbyDuplicate,
  haversineMeters,
  PUNE_CORRIDORS,
} from "@/lib/risk-engine";
import { getMetricsSnapshot, recordRouteMetric } from "@/lib/metrics";

describe("Corridor risk engine & geo-proximity duplicate detection", () => {
  it("computes accurate Haversine distance between nearby Pune landmarks", () => {
    const dist = haversineMeters(18.6517, 73.7616, 18.6525, 73.7622);
    expect(dist).toBeGreaterThan(80);
    expect(dist).toBeLessThan(150);
  });

  it("flags same-category active hazards within 350m as duplicates", () => {
    const active = [
      {
        id: "h1",
        title: "Waterlogging under subway",
        category: "waterlogging" as const,
        severity: "critical" as const,
        status: "active" as const,
        lat: 18.6476,
        lng: 73.7858,
        area: "Akurdi",
        confirmCount: 8,
        clearCount: 0,
        createdAt: new Date().toISOString(),
      },
    ];
    expect(
      findNearbyDuplicate(active, { category: "waterlogging", lat: 18.6481, lng: 73.786 }),
    ).not.toBeNull();
    // Different category should not be flagged as duplicate
    expect(
      findNearbyDuplicate(active, { category: "oil_spill", lat: 18.6481, lng: 73.786 }),
    ).toBeNull();
    // Far away (>350m) should not be flagged
    expect(
      findNearbyDuplicate(active, { category: "waterlogging", lat: 18.5987, lng: 73.7625 }),
    ).toBeNull();
  });

  it("drops corridor safety score when critical hazards and high rain skid risk hit", () => {
    const corridor = PUNE_CORRIDORS[0]; // PCCOER -> Hinjewadi
    const clearScore = computeCorridorScore(corridor, [], "low");
    expect(clearScore.score).toBe(100);
    expect(clearScore.label).toBe("Safe");

    const riskyScore = computeCorridorScore(
      corridor,
      [
        {
          id: "h-crit",
          title: "Unlit barricade",
          category: "barricade",
          severity: "critical",
          status: "active",
          lat: 18.6517,
          lng: 73.7616,
          area: "Ravet",
          confirmCount: 10,
          clearCount: 0,
          createdAt: new Date().toISOString(),
        },
      ],
      "high",
    );
    expect(riskyScore.score).toBeLessThan(60);
    expect(riskyScore.weatherPenalty).toBe(16);
  });
});

describe("Observability metrics snapshot", () => {
  it("computes p50/p95 latency and error rates per route", () => {
    recordRouteMetric("GET /api/v1/test-route", 10, 200);
    recordRouteMetric("GET /api/v1/test-route", 25, 200);
    recordRouteMetric("GET /api/v1/test-route", 90, 500);

    const snap = getMetricsSnapshot();
    const r = snap.routes.find((x) => x.route === "GET /api/v1/test-route");
    expect(r).toBeDefined();
    expect(r?.count).toBeGreaterThanOrEqual(3);
    expect(r?.p95Ms).toBeGreaterThanOrEqual(25);
    expect(r?.errors).toBeGreaterThanOrEqual(1);
  });
});
