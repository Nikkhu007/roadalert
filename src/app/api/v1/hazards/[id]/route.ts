import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, hasRole, writeAuditLog } from "@/lib/auth";
import { hazardBus } from "@/lib/events";
import { getHazardById } from "@/lib/hazards";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";
import { updateHazardStatusSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const user = getSessionFromRequest(request);
  const hazard = getHazardById(id, user?.id ?? null);
  if (!hazard) {
    return NextResponse.json({ error: "Hazard not found" }, { status: 404 });
  }
  return NextResponse.json({ hazard });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = getHazardById(id, user.id);
  if (!existing) {
    return NextResponse.json({ error: "Hazard not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateHazardStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status update" }, { status: 400 });
  }

  const { status, reason } = parsed.data;
  const isOwner = existing.reporterId === user.id;
  const isMod = hasRole(user, ["moderator", "admin"]);

  // Deny by default RBAC:
  // - removing or restoring requires moderator/admin
  // - resolving allowed for owner or moderator/admin
  if ((status === "removed" || existing.status === "removed") && !isMod) {
    return NextResponse.json({ error: "Moderator access required" }, { status: 403 });
  }
  if (!isOwner && !isMod) {
    return NextResponse.json({ error: "You can only update your own reports" }, { status: 403 });
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE hazards
     SET status = ?,
         updated_at = ?,
         resolved_at = ?,
         version = version + 1
     WHERE id = ?`,
  ).run(status, nowIso, status === "resolved" ? nowIso : null, id);

  const updated = getHazardById(id, user.id);
  writeAuditLog({
    actorId: user.id,
    action: "hazard.status_updated",
    targetType: "hazard",
    targetId: id,
    metadata: { from: existing.status, to: status, reason },
    requestId: makeRequestId(),
    ipPrefix: getIpPrefix(getClientIp(request)),
  });

  if (updated) {
    hazardBus.publish("hazard:status", updated);
  }

  return NextResponse.json({ hazard: updated });
}
