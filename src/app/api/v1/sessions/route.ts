import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, writeAuditLog } from "@/lib/auth";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, device_label, ip_prefix, created_at, last_seen_at, expires_at
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY last_seen_at DESC`,
    )
    .all(user.id, new Date().toISOString()) as Array<{
    id: string;
    device_label: string;
    ip_prefix: string;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
  }>;

  return NextResponse.json({
    sessions: rows.map((r) => ({
      id: r.id,
      deviceLabel: r.device_label,
      ipPrefix: r.ip_prefix,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      expiresAt: r.expires_at,
      isCurrent: r.id === user.sessionId,
    })),
  });
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const url = new URL(request.url);
  const sessionId = url.searchParams.get("id");
  const allOther = url.searchParams.get("all") === "true";
  const db = getDb();
  const nowIso = new Date().toISOString();

  if (allOther) {
    db.prepare(
      "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL",
    ).run(nowIso, user.id, user.sessionId);
  } else if (sessionId) {
    db.prepare(
      "UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
    ).run(nowIso, sessionId, user.id);
  } else {
    return NextResponse.json({ error: "Provide session id or all=true" }, { status: 400 });
  }

  writeAuditLog({
    actorId: user.id,
    action: "session.revoked",
    targetType: "session",
    targetId: allOther ? "all_others" : String(sessionId),
    requestId: makeRequestId(),
    ipPrefix: getIpPrefix(getClientIp(request)),
  });

  return NextResponse.json({ ok: true });
}
