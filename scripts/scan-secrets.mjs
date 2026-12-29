import { execSync } from "child_process";

const PATTERNS = [
  { name: "AWS Access Key", regex: /AKIA[0-9A-Z]{16}/ },
  { name: "GitHub Token", regex: /gh[pousr]_[A-Za-z0-9_]{36,}/ },
  { name: "Private Key Block", regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "Google API Key", regex: /AIza[0-9A-Za-z\-_]{35}/ },
  { name: "Slack Token", regex: /xox[baprs]-[0-9A-Za-z-]{10,}/ },
];

const filesRaw = execSync("git ls-files", { encoding: "utf8" }).trim();
const files = filesRaw ? filesRaw.split("\n") : [];

const fs = await import("fs");
let findings = 0;

for (const file of files) {
  if (file === "package-lock.json" || file === "scripts/scan-secrets.mjs") continue;
  if (file.endsWith(".env") || (file.startsWith(".env.") && file !== ".env.example")) {
    console.error(`[SECRET-SCAN] Tracked env file detected: ${file}`);
    findings++;
    continue;
  }
  if (!fs.existsSync(file)) continue;
  const content = fs.readFileSync(file, "utf8");
  for (const p of PATTERNS) {
    if (p.regex.test(content)) {
      console.error(`[SECRET-SCAN] Possible ${p.name} found in ${file}`);
      findings++;
    }
  }
}

if (findings > 0) {
  console.error(`[SECRET-SCAN] Failed with ${findings} finding(s). Rotate leaked secrets immediately.`);
  process.exit(1);
}

console.log(`[SECRET-SCAN] Clean — scanned ${files.length} tracked files.`);
