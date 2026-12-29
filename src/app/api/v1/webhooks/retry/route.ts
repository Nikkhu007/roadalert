import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, hasRole, writeAuditLog } from "@/lib/auth";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";
import { isSafeWebhookUrl, signWebhookPayload } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const user = getSessionFromRequest(request);
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!hasRole(user, ["moderator", "admin"])) {
    return NextResponse.json({ error: "Moderator or admin role required" }, { status: 403 });
  }

  let body: { deliveryId?: string };
  try {
    body = (await request.json()) as { deliveryId?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.deliveryId) {
    return NextResponse.json({ error: "Missing deliveryId" }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT d.id, d.event_type, d.payload_json, d.attempts,
              s.target_url, s.signing_secret
       FROM webhook_deliveries d
       JOIN webhook_subscriptions s ON s.id = d.subscription_id
       WHERE d.id = ?`,
    )
    .get(body.deliveryId) as
    | {
        id: string;
        event_type: string;
        payload_json: string;
        attempts: number;
        target_url: string;
        signing_secret: string;
      }
    | undefined;

  if (!row) {
    return NextResponse.json({ error: "Delivery not found" }, { status: 404 });
  }
  if (!isSafeWebhookUrl(row.target_url)) {
    return NextResponse.json({ error: "Target URL blocked by SSRF guard" }, { status: 400 });
  }

  const ts = Math.floor(Date.now() / 1000);
  const sig = signWebhookPayload(row.signing_secret, ts, row.payload_json);
  let status: "delivered" | "dead_letter" = "dead_letter";
  let responseStatus: number | null = null;
  let lastError: string | null = null;

  try {
    const res = await fetch(row.target_url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers: {
        "Content-Type": "application/json",
        "X-RoadAlert-Event": row.event_type,
        "X-RoadAlert-Delivery": row.id,
        "X-RoadAlert-Signature": sig,
        "X-RoadAlert-Retry": "true",
      },
      body: row.payload_json,
    });
    responseStatus = res.status;
    status = res.ok ? "delivered" : "dead_letter";
    if (!res.ok) lastError = `HTTP ${res.status}`;
  } catch (err) {
    lastError = (err as Error).message.slice(0, 180);
  }

  db.prepare(
    `UPDATE webhook_deliveries
     SET status = ?, attempts = attempts + 1, response_status = ?, last_error = ?
     WHERE id = ?`,
  ).run(status, responseStatus, lastError, row.id);

  writeAuditLog({
    actorId: user.id,
    action: "webhook.retried",
    targetType: "webhook_delivery",
    targetId: row.id,
    metadata: { status, responseStatus },
    requestId: makeRequestId(),
    ipPrefix: getIpPrefix(getClientIp(request)),
  });

  return NextResponse.json({ ok: status === "delivered", status, responseStatus, lastError });
}
