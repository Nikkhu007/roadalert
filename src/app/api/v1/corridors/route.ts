import { NextResponse } from "next/server";
import { listHazards } from "@/lib/hazards";
import { computeCorridorScore, PUNE_CORRIDORS } from "@/lib/risk-engine";
import { recordRouteMetric } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const t0 = performance.now();
  const url = new URL(request.url);
  const rawRisk = url.searchParams.get("skidRisk");
  const skidRisk = rawRisk === "high" || rawRisk === "moderate" ? rawRisk : "low";

  const { items } = listHazards({ status: "active", page: 1, pageSize: 50 });
  const scores = PUNE_CORRIDORS.map((c) => computeCorridorScore(c, items, skidRisk));
  const safest = [...scores].sort((a, b) => b.score - a.score)[0] ?? null;

  recordRouteMetric("GET /api/v1/corridors", performance.now() - t0, 200);
  return NextResponse.json({
    corridors: scores,
    safestCorridorId: safest?.id ?? null,
    skidRisk,
    computedAt: new Date().toISOString(),
  });
}
