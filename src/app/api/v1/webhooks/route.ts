import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getSessionFromRequest, hasRole, writeAuditLog } from "@/lib/auth";
import { HAZARD_SEVERITIES } from "@/lib/constants";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";
import { isSafeWebhookUrl } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

const createWebhookSchema = z.object({
  name: z.string().trim().min(2).max(60),
  targetUrl: z.string().trim().url().max(300),
  minSeverity: z.enum(HAZARD_SEVERITIES).optional().default("high"),
});

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!hasRole(user, ["moderator", "admin"])) {
    return NextResponse.json({ error: "Moderator or admin role required" }, { status: 403 });
  }

  const db = getDb();
  const subs = db
    .prepare(
      `SELECT id, name, target_url, min_severity, active, created_at
       FROM webhook_subscriptions
       ORDER BY created_at DESC`,
    )
    .all() as Array<{
    id: string;
    name: string;
    target_url: string;
    min_severity: string;
    active: number;
    created_at: string;
  }>;

  const deliveries = db
    .prepare(
      `SELECT id, subscription_id, event_type, hazard_id, status, attempts, response_status, last_error, created_at
       FROM webhook_deliveries
       ORDER BY created_at DESC
       LIMIT 30`,
    )
    .all();

  return NextResponse.json({
    subscriptions: subs.map((s) => ({
      id: s.id,
      name: s.name,
      targetUrl: s.target_url,
      minSeverity: s.min_severity,
      active: Boolean(s.active),
      createdAt: s.created_at,
    })),
    deliveries,
  });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const user = getSessionFromRequest(request);
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!hasRole(user, ["moderator", "admin"])) {
    return NextResponse.json({ error: "Moderator or admin role required" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid webhook fields" }, { status: 400 });
  }
  if (!isSafeWebhookUrl(parsed.data.targetUrl)) {
    return NextResponse.json(
      { error: "URL blocked by SSRF guard (internal/local addresses and non-HTTP schemes rejected)." },
      { status: 400 },
    );
  }

  const id = crypto.randomUUID();
  const signingSecret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
  const db = getDb();

  db.prepare(
    `INSERT INTO webhook_subscriptions (id, name, target_url, signing_secret, min_severity, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, parsed.data.name, parsed.data.targetUrl, signingSecret, parsed.data.minSeverity, user.id);

  writeAuditLog({
    actorId: user.id,
    action: "webhook.created",
    targetType: "webhook",
    targetId: id,
    metadata: { name: parsed.data.name, minSeverity: parsed.data.minSeverity },
    requestId: makeRequestId(),
    ipPrefix: getIpPrefix(getClientIp(request)),
  });

  // Return signing secret once on creation
  return NextResponse.json(
    {
      subscription: {
        id,
        name: parsed.data.name,
        targetUrl: parsed.data.targetUrl,
        minSeverity: parsed.data.minSeverity,
        active: true,
        signingSecret,
      },
    },
    { status: 201 },
  );
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const user = getSessionFromRequest(request);
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!hasRole(user, ["moderator", "admin"])) {
    return NextResponse.json({ error: "Moderator or admin role required" }, { status: 403 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing webhook id" }, { status: 400 });

  const db = getDb();
  db.prepare("DELETE FROM webhook_subscriptions WHERE id = ?").run(id);
  writeAuditLog({
    actorId: user.id,
    action: "webhook.deleted",
    targetType: "webhook",
    targetId: id,
    requestId: makeRequestId(),
    ipPrefix: getIpPrefix(getClientIp(request)),
  });

  return NextResponse.json({ ok: true });
}
