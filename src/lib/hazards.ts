import { getDb } from "@/db";
import type { HazardCategory, HazardSeverity, HazardStatus } from "./constants";
import { hazardBus } from "./events";

export interface HazardRecord {
  id: string;
  title: string;
  description: string;
  category: HazardCategory;
  severity: HazardSeverity;
  status: HazardStatus;
  lat: number;
  lng: number;
  area: string;
  landmark: string;
  reporterId: string;
  reporterName: string;
  confirmCount: number;
  clearCount: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  resolvedAt: string | null;
  version: number;
  myVote?: "confirm" | "clear" | null;
}

interface RawHazardRow {
  id: string;
  title: string;
  description: string;
  category: HazardCategory;
  severity: HazardSeverity;
  status: HazardStatus;
  lat: number;
  lng: number;
  area: string;
  landmark: string;
  reporter_id: string;
  reporter_name: string;
  confirm_count: number;
  clear_count: number;
  created_at: string;
  updated_at: string;
  expires_at: string;
  resolved_at: string | null;
  version: number;
  my_vote?: "confirm" | "clear" | null;
}

export function mapHazardRow(row: RawHazardRow): HazardRecord {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    severity: row.severity,
    status: row.status,
    lat: row.lat,
    lng: row.lng,
    area: row.area,
    landmark: row.landmark,
    reporterId: row.reporter_id,
    reporterName: row.reporter_name,
    confirmCount: row.confirm_count,
    clearCount: row.clear_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    expiresAt: row.expires_at,
    resolvedAt: row.resolved_at,
    version: row.version,
    myVote: row.my_vote ?? null,
  };
}

export function sweepExpiredHazards(): number {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const expiredRows = db
    .prepare("SELECT id FROM hazards WHERE status = 'active' AND expires_at <= ?")
    .all(nowIso) as Array<{ id: string }>;

  if (expiredRows.length === 0) {
    return 0;
  }

  const update = db.prepare(
    "UPDATE hazards SET status = 'expired', updated_at = ?, version = version + 1 WHERE id = ?",
  );
  const tx = db.transaction(() => {
    for (const row of expiredRows) {
      update.run(nowIso, row.id);
    }
  });
  tx();

  for (const row of expiredRows) {
    hazardBus.publish("hazard:expired", { id: row.id, status: "expired" });
  }
  return expiredRows.length;
}

export function getHazardById(id: string, viewerId?: string | null): HazardRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
         h.*,
         u.display_name AS reporter_name,
         ${viewerId ? "(SELECT hv.vote FROM hazard_votes hv WHERE hv.hazard_id = h.id AND hv.user_id = ?)" : "NULL"} AS my_vote
       FROM hazards h
       JOIN users u ON u.id = h.reporter_id
       WHERE h.id = ?`,
    )
    .get(...(viewerId ? [viewerId, id] : [id])) as RawHazardRow | undefined;

  return row ? mapHazardRow(row) : null;
}

export function listHazards(params: {
  q?: string;
  category?: HazardCategory | "all";
  severity?: HazardSeverity | "all";
  status?: HazardStatus | "all";
  area?: string;
  page?: number;
  pageSize?: number;
  viewerId?: string | null;
}): {
  items: HazardRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: {
    activeCount: number;
    criticalCount: number;
    resolvedToday: number;
    totalConfirmations: number;
  };
} {
  sweepExpiredHazards();
  const db = getDb();

  const where: string[] = [];
  const values: unknown[] = [];

  if (params.status && params.status !== "all") {
    where.push("h.status = ?");
    values.push(params.status);
  }
  if (params.category && params.category !== "all") {
    where.push("h.category = ?");
    values.push(params.category);
  }
  if (params.severity && params.severity !== "all") {
    where.push("h.severity = ?");
    values.push(params.severity);
  }
  if (params.area) {
    where.push("LOWER(h.area) = LOWER(?)");
    values.push(params.area);
  }
  if (params.q) {
    const pattern = `%${params.q}%`;
    where.push("(h.title LIKE ? OR h.area LIKE ? OR h.landmark LIKE ? OR h.description LIKE ?)");
    values.push(pattern, pattern, pattern, pattern);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS count FROM hazards h ${whereSql}`)
    .get(...values) as { count: number };

  const voteSelect = params.viewerId
    ? "(SELECT hv.vote FROM hazard_votes hv WHERE hv.hazard_id = h.id AND hv.user_id = ?)"
    : "NULL";

  const rows = db
    .prepare(
      `SELECT h.*, u.display_name AS reporter_name, ${voteSelect} AS my_vote
       FROM hazards h
       JOIN users u ON u.id = h.reporter_id
       ${whereSql}
       ORDER BY
         CASE h.status WHEN 'active' THEN 0 ELSE 1 END,
         CASE h.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
         h.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...(params.viewerId ? [params.viewerId] : []), ...values, pageSize, offset) as RawHazardRow[];

  const sinceDay = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const statsRow = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_count,
         SUM(CASE WHEN status = 'active' AND severity IN ('critical', 'high') THEN 1 ELSE 0 END) AS critical_count,
         SUM(CASE WHEN status = 'resolved' AND resolved_at >= ? THEN 1 ELSE 0 END) AS resolved_today,
         COALESCE(SUM(CASE WHEN status = 'active' THEN confirm_count ELSE 0 END), 0) AS total_confirmations
       FROM hazards`,
    )
    .get(sinceDay) as {
    active_count: number | null;
    critical_count: number | null;
    resolved_today: number | null;
    total_confirmations: number | null;
  };

  return {
    items: rows.map(mapHazardRow),
    total: totalRow.count,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalRow.count / pageSize)),
    stats: {
      activeCount: statsRow.active_count ?? 0,
      criticalCount: statsRow.critical_count ?? 0,
      resolvedToday: statsRow.resolved_today ?? 0,
      totalConfirmations: statsRow.total_confirmations ?? 0,
    },
  };
}
