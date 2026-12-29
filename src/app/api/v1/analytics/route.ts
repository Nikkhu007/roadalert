import { NextResponse } from "next/server";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();

  const byArea = db
    .prepare(
      `SELECT area, COUNT(*) AS total,
              SUM(CASE WHEN severity IN ('critical', 'high') THEN 1 ELSE 0 END) AS high_risk,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
       FROM hazards
       GROUP BY area
       ORDER BY total DESC, high_risk DESC
       LIMIT 8`,
    )
    .all() as Array<{ area: string; total: number; high_risk: number; active: number }>;

  const byCategory = db
    .prepare(
      `SELECT category, COUNT(*) AS total
       FROM hazards
       GROUP BY category
       ORDER BY total DESC`,
    )
    .all() as Array<{ category: string; total: number }>;

  const bySeverity = db
    .prepare(
      `SELECT severity, COUNT(*) AS total
       FROM hazards
       GROUP BY severity`,
    )
    .all() as Array<{ severity: string; total: number }>;

  const mttcRow = db
    .prepare(
      `SELECT AVG((julianday(resolved_at) - julianday(created_at)) * 1440.0) AS avg_min,
              COUNT(*) AS resolved_count
       FROM hazards
       WHERE status = 'resolved' AND resolved_at IS NOT NULL`,
    )
    .get() as { avg_min: number | null; resolved_count: number };

  const totalRow = db
    .prepare("SELECT COUNT(*) AS total FROM hazards")
    .get() as { total: number };

  return NextResponse.json({
    totalHazards: totalRow.total,
    meanTimeToClearMin: mttcRow.avg_min ? Math.round(mttcRow.avg_min) : null,
    resolvedCount: mttcRow.resolved_count,
    byArea: byArea.map((r) => ({
      area: r.area,
      total: r.total,
      highRisk: r.high_risk,
      active: r.active,
    })),
    byCategory,
    bySeverity,
  });
}
