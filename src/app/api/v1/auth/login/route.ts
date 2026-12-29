import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { createSession, setSessionCookie, writeAuditLog } from "@/lib/auth";
import type { UserRole } from "@/lib/constants";
import { log } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getClientIp,
  getIpPrefix,
  makeRequestId,
  verifyPassword,
  verifySameOrigin,
} from "@/lib/security";
import { loginSchema } from "@/lib/validation";

const GENERIC_LOGIN_ERROR = "Invalid email or password";

export async function POST(request: Request) {
  const requestId = makeRequestId();
  const ip = getClientIp(request);
  const ipPrefix = getIpPrefix(ip);

  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const rl = checkRateLimit(`login:ip:${ip}`, 15, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: GENERIC_LOGIN_ERROR }, { status: 401 });
  }

  const { email, password } = parsed.data;
  const db = getDb();
  const user = db
    .prepare(
      "SELECT id, email, password_hash, display_name, role, trust_score FROM users WHERE email = ?",
    )
    .get(email) as
    | {
        id: string;
        email: string;
        password_hash: string;
        display_name: string;
        role: UserRole;
        trust_score: number;
      }
    | undefined;

  // Constant-time verification even when email does not exist
  const valid = verifyPassword(password, user?.password_hash ?? null);
  if (!valid || !user) {
    log("warn", "auth.login_failed", { requestId, ipPrefix });
    return NextResponse.json({ error: GENERIC_LOGIN_ERROR }, { status: 401 });
  }

  const session = createSession(user.id, request);
  writeAuditLog({
    actorId: user.id,
    action: "auth.login",
    targetType: "session",
    targetId: session.sessionId,
    requestId,
    ipPrefix,
  });

  log("info", "auth.login_ok", { requestId, userId: user.id, role: user.role, ipPrefix });

  const response = NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      role: user.role,
      trustScore: user.trust_score,
    },
  });
  setSessionCookie(response, session.token, session.expiresAt);
  return response;
}
