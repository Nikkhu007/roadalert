import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, hasRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!hasRole(user, ["moderator", "admin"])) {
    return NextResponse.json({ error: "Moderator or admin role required" }, { status: 403 });
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         a.id,
         a.actor_id,
         u.display_name AS actor_name,
         u.role AS actor_role,
         a.action,
         a.target_type,
         a.target_id,
         a.metadata_json,
         a.request_id,
         a.ip_prefix,
         a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_id
       ORDER BY a.created_at DESC
       LIMIT 60`,
    )
    .all() as Array<{
    id: string;
    actor_id: string | null;
    actor_name: string | null;
    actor_role: string | null;
    action: string;
    target_type: string;
    target_id: string;
    metadata_json: string;
    request_id: string;
    ip_prefix: string;
    created_at: string;
  }>;

  return NextResponse.json({
    logs: rows.map((r) => ({
      id: r.id,
      actorId: r.actor_id,
      actorName: r.actor_name ?? "System",
      actorRole: r.actor_role ?? "system",
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      metadata: safeParse(r.metadata_json),
      requestId: r.request_id,
      ipPrefix: r.ip_prefix,
      createdAt: r.created_at,
    })),
  });
}

function safeParse(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}
