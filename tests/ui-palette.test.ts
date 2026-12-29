import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { CATEGORY_META } from "@/lib/constants";

const UI_DIR = path.join(process.cwd(), "src", "components");
const GLOBALS_CSS = path.join(process.cwd(), "src", "app", "globals.css");

const FORBIDDEN_PATTERNS = [
  /bg-gradient-/,
  /radial-gradient/,
  /linear-gradient/,
  /\b(purple|sky|blue|rose|yellow)-\d{2,3}\b/,
];

describe("UI palette & gradient consistency", () => {
  it("contains no gradients or off-palette colors in globals.css or components", () => {
    const files = [
      GLOBALS_CSS,
      ...fs
        .readdirSync(UI_DIR)
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => path.join(UI_DIR, f)),
    ];

    const violations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      for (const pattern of FORBIDDEN_PATTERNS) {
        const match = content.match(pattern);
        if (match) {
          violations.push(`${path.basename(file)}: matched ${match[0]}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("limits CATEGORY_META to the 3 approved palette hex colors", () => {
    const allowed = new Set(["#94a3b8", "#f97316", "#ef4444"]);
    for (const [category, meta] of Object.entries(CATEGORY_META)) {
      expect(allowed.has(meta.color), `Unexpected color ${meta.color} for ${category}`).toBe(true);
    }
  });
});
