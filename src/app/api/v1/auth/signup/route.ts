import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { createSession, setSessionCookie, writeAuditLog } from "@/lib/auth";
import { log } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getClientIp,
  getIpPrefix,
  hashPassword,
  makeRequestId,
  verifySameOrigin,
} from "@/lib/security";
import { signupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);
  const ipPrefix = getIpPrefix(ip);

  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const rl = checkRateLimit(`signup:ip:${ip}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many signup attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Please fix the highlighted fields",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const { email, password, displayName } = parsed.data;
  const db = getDb();

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as
    | { id: string }
    | undefined;
  if (existing) {
    // Generic message avoids overly detailed account enumeration
    return NextResponse.json(
      { error: "Could not create account with those details" },
      { status: 409 },
    );
  }

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users (id, email, password_hash, display_name, role, trust_score)
     VALUES (?, ?, ?, ?, 'rider', 10)`,
  ).run(userId, email, passwordHash, displayName);

  const session = createSession(userId, request);
  writeAuditLog({
    actorId: userId,
    action: "auth.signup",
    targetType: "user",
    targetId: userId,
    metadata: { role: "rider" },
    requestId,
    ipPrefix,
  });

  log("info", "auth.signup", { requestId, userId, ipPrefix });

  const response = NextResponse.json(
    {
      user: {
        id: userId,
        email,
        displayName,
        role: "rider",
        trustScore: 10,
      },
    },
    { status: 201 },
  );
  setSessionCookie(response, session.token, session.expiresAt);
  return response;
}
