import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const existingId = request.headers.get("x-request-id");
  const requestId =
    existingId && /^[a-zA-Z0-9-]{8,64}$/.test(existingId)
      ? existingId
      : crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
