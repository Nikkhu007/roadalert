import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  getSessionFromRequest,
  revokeSessionByRequest,
  writeAuditLog,
} from "@/lib/auth";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = getSessionFromRequest(request);
  revokeSessionByRequest(request);

  if (user) {
    writeAuditLog({
      actorId: user.id,
      action: "auth.logout",
      targetType: "session",
      targetId: user.sessionId,
      requestId: makeRequestId(),
      ipPrefix: getIpPrefix(getClientIp(request)),
    });
  }

  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
