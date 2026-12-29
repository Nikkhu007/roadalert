import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, hasRole } from "@/lib/auth";
import { getMetricsSnapshot } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!hasRole(user, ["moderator", "admin"])) {
    return NextResponse.json({ error: "Moderator or admin role required" }, { status: 403 });
  }

  const db = getDb();
  const activeSessions = (
    db
      .prepare("SELECT COUNT(*) AS c FROM sessions WHERE revoked_at IS NULL AND expires_at > ?")
      .get(new Date().toISOString()) as { c: number }
  ).c;

  const webhookStats = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
         SUM(CASE WHEN status = 'dead_letter' THEN 1 ELSE 0 END) AS dead_letter
       FROM webhook_deliveries`,
    )
    .get() as { delivered: number | null; dead_letter: number | null };

  return NextResponse.json({
    ...getMetricsSnapshot(),
    activeSessions,
    webhooks: {
      delivered: webhookStats.delivered ?? 0,
      deadLetter: webhookStats.dead_letter ?? 0,
    },
    ts: new Date().toISOString(),
  });
}
