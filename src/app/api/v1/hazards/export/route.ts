import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { listHazards } from "@/lib/hazards";
import { hazardQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) before writing CSV cells.
 */
function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const user = getSessionFromRequest(request);
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "json" ? "json" : "csv";

  const parsed = hazardQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    severity: url.searchParams.get("severity") ?? undefined,
    status: url.searchParams.get("status") ?? "all",
    area: url.searchParams.get("area") ?? undefined,
    page: 1,
    pageSize: 50,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export filter" }, { status: 400 });
  }

  const result = listHazards({
    ...parsed.data,
    viewerId: user?.id ?? null,
  });

  if (format === "json") {
    return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), items: result.items }, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="roadalert-hazards.json"',
        "Cache-Control": "no-store",
      },
    });
  }

  const header = [
    "id",
    "title",
    "category",
    "severity",
    "status",
    "area",
    "landmark",
    "lat",
    "lng",
    "confirm_count",
    "clear_count",
    "created_at",
    "expires_at",
  ].join(",");

  const rows = result.items.map((h) =>
    [
      h.id,
      h.title,
      h.category,
      h.severity,
      h.status,
      h.area,
      h.landmark,
      h.lat,
      h.lng,
      h.confirmCount,
      h.clearCount,
      h.createdAt,
      h.expiresAt,
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return new NextResponse([header, ...rows].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="roadalert-hazards.csv"',
      "Cache-Control": "no-store",
    },
  });
}
