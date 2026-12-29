import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, writeAuditLog } from "@/lib/auth";
import { CLEAR_CONSENSUS_THRESHOLD } from "@/lib/constants";
import { hazardBus } from "@/lib/events";
import { getHazardById } from "@/lib/hazards";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";
import { voteSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Sign in to confirm or clear hazards" }, { status: 401 });
  }

  const rl = checkRateLimit(`vote:user:${user.id}`, 40, 5 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Voting too quickly. Please pause a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  const { id } = await context.params;
  const db = getDb();
  const hazardRow = db
    .prepare("SELECT id, status, confirm_count, clear_count FROM hazards WHERE id = ?")
    .get(id) as
    | { id: string; status: string; confirm_count: number; clear_count: number }
    | undefined;

  if (!hazardRow) {
    return NextResponse.json({ error: "Hazard not found" }, { status: 404 });
  }
  if (hazardRow.status !== "active") {
    return NextResponse.json(
      { error: "Only active hazards accept live consensus votes" },
      { status: 409 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = voteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Vote must be 'confirm' or 'clear'" }, { status: 400 });
  }

  const nextVote = parsed.data.vote;
  const nowIso = new Date().toISOString();
  let autoResolved = false;

  const tx = db.transaction(() => {
    const existingVote = db
      .prepare("SELECT id, vote FROM hazard_votes WHERE hazard_id = ? AND user_id = ?")
      .get(id, user.id) as { id: string; vote: "confirm" | "clear" } | undefined;

    if (existingVote && existingVote.vote === nextVote) {
      return; // idempotent repeat vote
    }

    if (existingVote) {
      db.prepare("UPDATE hazard_votes SET vote = ?, created_at = ? WHERE id = ?").run(
        nextVote,
        nowIso,
        existingVote.id,
      );
    } else {
      db.prepare(
        "INSERT INTO hazard_votes (id, hazard_id, user_id, vote, created_at) VALUES (?, ?, ?, ?, ?)",
      ).run(crypto.randomUUID(), id, user.id, nextVote, nowIso);
    }

    const counts = db
      .prepare(
        `SELECT
           SUM(CASE WHEN vote = 'confirm' THEN 1 ELSE 0 END) AS confirms,
           SUM(CASE WHEN vote = 'clear' THEN 1 ELSE 0 END) AS clears
         FROM hazard_votes
         WHERE hazard_id = ?`,
      )
      .get(id) as { confirms: number | null; clears: number | null };

    const confirmCount = Math.max(0, counts.confirms ?? 0);
    const clearCount = Math.max(0, counts.clears ?? 0);

    // Auto-clear when enough riders report the road is clear
    const shouldResolve = clearCount >= CLEAR_CONSENSUS_THRESHOLD && clearCount >= confirmCount;
    autoResolved = shouldResolve;

    db.prepare(
      `UPDATE hazards
       SET confirm_count = ?,
           clear_count = ?,
           status = CASE WHEN ? THEN 'resolved' ELSE status END,
           resolved_at = CASE WHEN ? THEN ? ELSE resolved_at END,
           updated_at = ?,
           version = version + 1
       WHERE id = ?`,
    ).run(confirmCount, clearCount, shouldResolve ? 1 : 0, shouldResolve ? 1 : 0, nowIso, nowIso, id);
  });
  tx();

  const updated = getHazardById(id, user.id);
  if (autoResolved) {
    writeAuditLog({
      actorId: user.id,
      action: "hazard.auto_resolved",
      targetType: "hazard",
      targetId: id,
      metadata: { reason: "consensus_clear_threshold_reached" },
      requestId: makeRequestId(),
      ipPrefix: getIpPrefix(getClientIp(request)),
    });
  }

  if (updated) {
    hazardBus.publish(autoResolved ? "hazard:status" : "hazard:voted", updated);
  }

  return NextResponse.json({ hazard: updated, autoResolved });
}
