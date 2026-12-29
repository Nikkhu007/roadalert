import crypto from "crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  ADMIN_SESSION_IDLE_MINUTES,
  SESSION_COOKIE_NAME,
  SESSION_TTL_HOURS,
  type UserRole,
} from "./constants";
import {
  generateSessionToken,
  getClientIp,
  getIpPrefix,
  hashToken,
  parseDeviceLabel,
} from "./security";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  trustScore: number;
  sessionId: string;
}

export interface SessionInfo {
  id: string;
  deviceLabel: string;
  ipPrefix: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export function writeAuditLog(params: {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  requestId: string;
  ipPrefix: string;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, metadata_json, request_id, ip_prefix)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    params.actorId,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.metadata ?? {}),
    params.requestId,
    params.ipPrefix,
  );
}

export function createSession(
  userId: string,
  request: NextRequest | Request,
): { token: string; sessionId: string; expiresAt: Date } {
  const db = getDb();
  const token = generateSessionToken();
  const idHash = hashToken(token);
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);
  const ipPrefix = getIpPrefix(getClientIp(request));
  const deviceLabel = parseDeviceLabel(request.headers.get("user-agent"));

  db.prepare(
    `INSERT INTO sessions (id_hash, id, user_id, device_label, ip_prefix, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(idHash, sessionId, userId, deviceLabel, ipPrefix, expiresAt.toISOString());

  return { token, sessionId, expiresAt };
}

export function setSessionCookie(response: NextResponse, token: string, expiresAt: Date): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function getSessionFromRequest(request: NextRequest | Request): AuthUser | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  let token: string | null = null;
  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === SESSION_COOKIE_NAME) {
      token = decodeURIComponent(rest.join("="));
      break;
    }
  }
  if (!token) {
    return null;
  }

  const db = getDb();
  const idHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT
         s.id AS session_id,
         s.expires_at,
         s.revoked_at,
         s.last_seen_at,
         u.id AS user_id,
         u.email,
         u.display_name,
         u.role,
         u.trust_score
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id_hash = ?`,
    )
    .get(idHash) as
    | {
        session_id: string;
        expires_at: string;
        revoked_at: string | null;
        last_seen_at: string;
        user_id: string;
        email: string;
        display_name: string;
        role: UserRole;
        trust_score: number;
      }
    | undefined;

  if (!row || row.revoked_at) {
    return null;
  }

  const now = Date.now();
  if (new Date(row.expires_at).getTime() <= now) {
    return null;
  }

  // Stricter idle timeout for moderator/admin roles
  if (row.role === "admin" || row.role === "moderator") {
    const idleMs = now - new Date(row.last_seen_at).getTime();
    if (idleMs > ADMIN_SESSION_IDLE_MINUTES * 60 * 1000) {
      db.prepare("UPDATE sessions SET revoked_at = ? WHERE id_hash = ?").run(
        new Date(now).toISOString(),
        idHash,
      );
      return null;
    }
  }

  // Refresh last_seen_at (throttled to reduce write churn)
  if (now - new Date(row.last_seen_at).getTime() > 60_000) {
    db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?").run(
      new Date(now).toISOString(),
      idHash,
    );
  }

  return {
    id: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    trustScore: row.trust_score,
    sessionId: row.session_id,
  };
}

export function revokeSessionByRequest(request: NextRequest | Request): void {
  const cookieHeader = request.headers.get("cookie") ?? "";
  let token: string | null = null;
  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === SESSION_COOKIE_NAME) {
      token = decodeURIComponent(rest.join("="));
      break;
    }
  }
  if (!token) return;
  const db = getDb();
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE id_hash = ?").run(
    new Date().toISOString(),
    hashToken(token),
  );
}

export function hasRole(user: AuthUser | null, allowed: UserRole[]): boolean {
  if (!user) return false;
  return allowed.includes(user.role);
}
