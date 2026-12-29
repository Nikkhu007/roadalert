import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("UI consistency checklist invariants", () => {
  it("enables interactiveWidget resizes-content in root viewport", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('interactiveWidget: "resizes-content"');
  });

  it("defines active press feedback in globals.css", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(":active");
    expect(css).toContain("scale(0.97)");
  });

  it("uses consistent 16:10 ratio and rounded-2xl radius for photos and map", () => {
    const detail = read("src/components/HazardDetailModal.tsx");
    const map = read("src/components/CorridorRadarMap.tsx");
    expect(detail).toContain("aspect-[16/10]");
    expect(detail).toContain("rounded-2xl");
    expect(map).not.toContain("rounded-3xl");
  });

  it("avoids non-standard icon sizes and text-glyph Google mark", () => {
    const componentsDir = path.join(ROOT, "src/components");
    for (const file of fs.readdirSync(componentsDir)) {
      if (!file.endsWith(".tsx")) continue;
      const src = read(`src/components/${file}`);
      expect(src, file).not.toMatch(/\b[hw]-4\.5\b/);
    }
    const app = read("src/components/RoadAlertApp.tsx");
    expect(app).not.toContain('<span className="font-extrabold text-slate-900">G</span>');
    expect(app).toContain('<svg className="h-4 w-4" viewBox="0 0 24 24"');
  });
});
