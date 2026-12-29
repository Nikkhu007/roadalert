import crypto from "crypto";
import { getDb } from "@/db";
import { SEVERITY_META, type HazardSeverity } from "./constants";
import { log } from "./logger";

/**
 * Blocks SSRF targets: only http/https allowed, rejects loopback/private/link-local hosts.
 */
export function isSafeWebhookUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return false;
  }
  return true;
}

export function signWebhookPayload(secret: string, timestampSec: number, rawBody: string): string {
  const signed = `${timestampSec}.${rawBody}`;
  const mac = crypto.createHmac("sha256", secret).update(signed).digest("hex");
  return `t=${timestampSec},v1=${mac}`;
}

export function verifyWebhookSignature(
  secret: string,
  header: string,
  rawBody: string,
  maxSkewSec = 300,
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const [k, v] = kv.trim().split("=");
      return [k, v];
    }),
  );
  const ts = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(ts) || !sig) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > maxSkewSec) return false;

  const expected = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function dispatchHazardWebhooks(hazard: {
  id: string;
  title: string;
  area: string;
  category: string;
  severity: HazardSeverity;
  status: string;
}): Promise<void> {
  const db = getDb();
  const subs = db
    .prepare(
      "SELECT id, target_url, signing_secret, min_severity FROM webhook_subscriptions WHERE active = 1",
    )
    .all() as Array<{
    id: string;
    target_url: string;
    signing_secret: string;
    min_severity: HazardSeverity;
  }>;

  const hazardRank = SEVERITY_META[hazard.severity].rank;
  const matching = subs.filter((s) => hazardRank >= SEVERITY_META[s.min_severity].rank);
  if (matching.length === 0) return;

  const rawBody = JSON.stringify({
    event: "hazard.created",
    sentAt: new Date().toISOString(),
    hazard,
  });

  for (const sub of matching) {
    if (!isSafeWebhookUrl(sub.target_url)) continue;
    const ts = Math.floor(Date.now() / 1000);
    const sigHeader = signWebhookPayload(sub.signing_secret, ts, rawBody);
    const deliveryId = crypto.randomUUID();
    let status: "delivered" | "failed" | "dead_letter" = "failed";
    let responseStatus: number | null = null;
    let lastError: string | null = null;

    try {
      const res = await fetch(sub.target_url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(4000),
        headers: {
          "Content-Type": "application/json",
          "X-RoadAlert-Event": "hazard.created",
          "X-RoadAlert-Delivery": deliveryId,
          "X-RoadAlert-Signature": sigHeader,
        },
        body: rawBody,
      });
      responseStatus = res.status;
      status = res.ok ? "delivered" : "dead_letter";
      if (!res.ok) lastError = `HTTP ${res.status}`;
    } catch (err) {
      status = "dead_letter";
      lastError = (err as Error).message.slice(0, 180);
    }

    db.prepare(
      `INSERT INTO webhook_deliveries (id, subscription_id, event_type, hazard_id, payload_json, status, attempts, response_status, last_error)
       VALUES (?, ?, 'hazard.created', ?, ?, ?, 1, ?, ?)`,
    ).run(deliveryId, sub.id, hazard.id, rawBody, status, responseStatus, lastError);

    log(status === "delivered" ? "info" : "warn", "webhook.dispatched", {
      deliveryId,
      subscriptionId: sub.id,
      status,
      responseStatus,
    });
  }
}
