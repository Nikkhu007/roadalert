import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Firebase Auth & Service Worker compatibility", () => {
  it("never intercepts cross-origin or /__/ auth requests in service worker", () => {
    const sw = read("public/sw.js");
    expect(sw).toContain("if (url.origin !== self.location.origin) return;");
    expect(sw).toContain('url.pathname.startsWith("/__/")');
    expect(sw).toContain('req.mode === "navigate"');
    expect(sw).not.toContain('caches.match(req).then((cached) => cached || caches.match("/"))');
  });

  it("allows required Google/Firebase origins in CSP and enables popup opener policy", () => {
    const cfg = read("next.config.ts");
    expect(cfg).toContain("https://apis.google.com");
    expect(cfg).toContain("https://www.gstatic.com");
    expect(cfg).toContain("https://ssl.gstatic.com");
    expect(cfg).toContain("https://www.google.com");
    expect(cfg).toContain("https://accounts.google.com");
    expect(cfg).toContain("https://*.firebaseapp.com");
    expect(cfg).toContain("same-origin-allow-popups");
  });
});
