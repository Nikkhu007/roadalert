import { NextResponse } from "next/server";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const row = db.prepare("SELECT COUNT(*) AS count FROM hazards").get() as { count: number };
    return NextResponse.json({
      status: "ready",
      db: "connected",
      hazardsCount: row.count,
      ts: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { status: "unavailable", db: "error", ts: new Date().toISOString() },
      { status: 503 },
    );
  }
}
