import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const sourcePath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "roadalert.db");
const backupDir = path.join(process.cwd(), "data", "backups");

if (!fs.existsSync(sourcePath)) {
  console.error(`[BACKUP] Database not found at ${sourcePath}. Run npm run db:seed first.`);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
const targetPath = path.join(backupDir, `roadalert-${stamp}.db`);

const startMs = Date.now();
const src = new Database(sourcePath, { readonly: true });

await src.backup(targetPath);
src.close();

// Verify backup integrity & row counts on restored copy
const verifyDb = new Database(targetPath, { readonly: true });
const integrity = verifyDb.pragma("integrity_check", { simple: true });
const hazards = verifyDb.prepare("SELECT COUNT(*) AS c FROM hazards").get().c;
const users = verifyDb.prepare("SELECT COUNT(*) AS c FROM users").get().c;
const auditLogs = verifyDb.prepare("SELECT COUNT(*) AS c FROM audit_logs").get().c;
verifyDb.close();

const elapsedMs = Date.now() - startMs;

console.log(
  JSON.stringify({
    event: "db.backup_verified",
    targetPath,
    integrity,
    counts: { users, hazards, auditLogs },
    elapsedMs,
  }),
);

if (integrity !== "ok") {
  console.error("[BACKUP] Integrity check FAILED!");
  process.exit(1);
}
