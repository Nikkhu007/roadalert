import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, writeAuditLog } from "@/lib/auth";
import { CATEGORY_META } from "@/lib/constants";
import { hazardBus } from "@/lib/events";
import { getHazardById, listHazards } from "@/lib/hazards";
import { log } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";
import { createHazardSchema, hazardQuerySchema } from "@/lib/validation";
import { dispatchHazardWebhooks } from "@/lib/webhooks";
import { findNearbyDuplicate } from "@/lib/risk-engine";
import { incrementDuplicateBlocks, incrementRateLimitHits, recordRouteMetric } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  const url = new URL(request.url);

  const parsed = hazardQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    severity: url.searchParams.get("severity") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    area: url.searchParams.get("area") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    pageSize: url.searchParams.get("pageSize") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid filter parameters", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const result = listHazards({
    ...parsed.data,
    viewerId: user?.id ?? null,
  });

  const etag = `"${crypto.createHash("sha1").update(JSON.stringify(result)).digest("hex").slice(0, 16)}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  return NextResponse.json(result, {
    headers: {
      ETag: etag,
      "Cache-Control": "private, max-age=5",
    },
  });
}

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);
  const ipPrefix = getIpPrefix(ip);

  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Please sign in to report a road hazard" }, { status: 401 });
  }

  const t0 = performance.now();
  const rlUser = checkRateLimit(`hazard:create:user:${user.id}`, 12, 10 * 60_000);
  if (!rlUser.allowed) {
    incrementRateLimitHits();
    recordRouteMetric("POST /api/v1/hazards", performance.now() - t0, 429);
    return NextResponse.json(
      { error: "Report limit reached. Wait a moment before posting another hazard." },
      { status: 429, headers: { "Retry-After": String(rlUser.retryAfterSec) } },
    );
  }

  const db = getDb();
  const idempotencyKey = request.headers.get("idempotency-key")?.trim().slice(0, 128);
  if (idempotencyKey) {
    const existing = db
      .prepare(
        `SELECT status_code, response_json
         FROM idempotency_keys
         WHERE key = ? AND user_id = ? AND method = 'POST' AND path = '/api/v1/hazards'
           AND expires_at > ?`,
      )
      .get(idempotencyKey, user.id, new Date().toISOString()) as
      | { status_code: number; response_json: string }
      | undefined;

    if (existing) {
      return new NextResponse(existing.response_json, {
        status: existing.status_code,
        headers: {
          "Content-Type": "application/json",
          "X-Idempotent-Replay": "true",
        },
      });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createHazardSchema.safeParse(body);
  if (!parsed.success) {
    recordRouteMetric("POST /api/v1/hazards", performance.now() - t0, 400);
    return NextResponse.json(
      {
        error: "Please fix the highlighted fields",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const forceCreate =
    typeof body === "object" &&
    body !== null &&
    (body as { forceCreate?: boolean }).forceCreate === true;

  if (!forceCreate) {
    const activeList = listHazards({ status: "active", page: 1, pageSize: 50 });
    const dup = findNearbyDuplicate(activeList.items, {
      category: data.category,
      lat: data.lat,
      lng: data.lng,
    });
    if (dup) {
      incrementDuplicateBlocks();
      recordRouteMetric("POST /api/v1/hazards", performance.now() - t0, 409);
      return NextResponse.json(
        {
          error: `Similar active hazard already reported ~${dup.distanceMeters}m away (${dup.hazard.title}). Confirm it instead of duplicating.`,
          duplicate: dup.hazard,
          distanceMeters: dup.distanceMeters,
        },
        { status: 409 },
      );
    }
  }

  recordRouteMetric("POST /api/v1/hazards", performance.now() - t0, 201);
  const id = `hz-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date();
  const ttlMin = data.ttlMinutes ?? CATEGORY_META[data.category].defaultTtlMin;
  const expiresAt = new Date(now.getTime() + ttlMin * 60_000).toISOString();
  const nowIso = now.toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO hazards (
         id, title, description, category, severity, status,
         lat, lng, area, landmark, reporter_id, confirm_count, clear_count,
         created_at, updated_at, expires_at
       ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`,
    ).run(
      id,
      data.title,
      data.description,
      data.category,
      data.severity,
      data.lat,
      data.lng,
      data.area,
      data.landmark,
      user.id,
      nowIso,
      nowIso,
      expiresAt,
    );

    db.prepare(
      `INSERT INTO hazard_votes (id, hazard_id, user_id, vote)
       VALUES (?, ?, ?, 'confirm')`,
    ).run(crypto.randomUUID(), id, user.id);

    db.prepare("UPDATE users SET trust_score = MIN(100, trust_score + 1) WHERE id = ?").run(
      user.id,
    );
  });
  tx();

  const hazard = getHazardById(id, user.id);
  writeAuditLog({
    actorId: user.id,
    action: "hazard.created",
    targetType: "hazard",
    targetId: id,
    metadata: { category: data.category, severity: data.severity, area: data.area },
    requestId,
    ipPrefix,
  });

  if (hazard) {
    hazardBus.publish("hazard:created", hazard);
    void dispatchHazardWebhooks(hazard).catch(() => {
      // webhook failures are recorded in webhook_deliveries dead-letter table
    });
  }

  log("info", "hazard.created", {
    requestId,
    hazardId: id,
    userId: user.id,
    category: data.category,
    severity: data.severity,
  });

  const payload = JSON.stringify({ hazard });
  if (idempotencyKey) {
    db.prepare(
      `INSERT OR REPLACE INTO idempotency_keys (key, user_id, method, path, status_code, response_json, expires_at)
       VALUES (?, ?, 'POST', '/api/v1/hazards', 201, ?, ?)`,
    ).run(
      idempotencyKey,
      user.id,
      payload,
      new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    );
  }

  return new NextResponse(payload, {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
}
