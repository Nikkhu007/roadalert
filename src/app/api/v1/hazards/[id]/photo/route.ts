import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionFromRequest, hasRole, writeAuditLog } from "@/lib/auth";
import { getClientIp, getIpPrefix, makeRequestId, verifySameOrigin } from "@/lib/security";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Inspects real file magic bytes instead of trusting client Content-Type or filename extension.
 */
function detectImageMime(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT mime_type, data_base64
       FROM hazard_photos
       WHERE hazard_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(id) as { mime_type: string; data_base64: string } | undefined;

  if (!row) {
    return NextResponse.json({ error: "No photo attached" }, { status: 404 });
  }

  const buffer = Buffer.from(row.data_base64, "base64");
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": row.mime_type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
      "Content-Disposition": "inline",
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const user = getSessionFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Sign in to upload a hazard photo" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const hazard = db
    .prepare("SELECT id, reporter_id FROM hazards WHERE id = ?")
    .get(id) as { id: string; reporter_id: string } | undefined;

  if (!hazard) {
    return NextResponse.json({ error: "Hazard not found" }, { status: 404 });
  }

  const canAttach = hazard.reporter_id === user.id || hasRole(user, ["moderator", "admin"]);
  if (!canAttach) {
    return NextResponse.json({ error: "Only the reporter or moderator can attach proof" }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form upload" }, { status: 400 });
  }

  const file = form.get("photo");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing photo file" }, { status: 400 });
  }
  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Photo must be between 1 byte and 2 MB" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMime(buf);
  if (!detectedMime) {
    return NextResponse.json(
      { error: "Unsupported or invalid file content. Only real JPEG, PNG, or WebP images are allowed." },
      { status: 400 },
    );
  }

  const photoId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO hazard_photos (id, hazard_id, uploader_id, mime_type, byte_size, data_base64)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(photoId, id, user.id, detectedMime, buf.length, buf.toString("base64"));

  writeAuditLog({
    actorId: user.id,
    action: "hazard.photo_uploaded",
    targetType: "hazard",
    targetId: id,
    metadata: { mime: detectedMime, bytes: buf.length },
    requestId: makeRequestId(),
    ipPrefix: getIpPrefix(getClientIp(request)),
  });

  return NextResponse.json(
    { photoId, mimeType: detectedMime, byteSize: buf.length, url: `/api/v1/hazards/${id}/photo` },
    { status: 201 },
  );
}
