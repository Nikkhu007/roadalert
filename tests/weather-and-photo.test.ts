import { describe, expect, it } from "vitest";
import { detectImageMime } from "@/lib/photo-validation";
import { classifyWeather } from "@/lib/weather";

describe("Magic-byte image upload validation", () => {
  it("accepts real JPEG, PNG, and WebP magic bytes", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const webp = Buffer.from("RIFFxxxxWEBP");

    expect(detectImageMime(jpeg)).toBe("image/jpeg");
    expect(detectImageMime(png)).toBe("image/png");
    expect(detectImageMime(webp)).toBe("image/webp");
  });

  it("rejects spoofed HTML/script payloads disguised as images", () => {
    const fakeJpg = Buffer.from("<script>alert('xss')</script>");
    const empty = Buffer.from([]);
    expect(detectImageMime(fakeJpg)).toBeNull();
    expect(detectImageMime(empty)).toBeNull();
  });
});

describe("Two-wheeler weather skid-risk classifier", () => {
  it("flags high skid risk for heavy rain or thunderstorms", () => {
    expect(classifyWeather(65, 4.2, 18).skidRisk).toBe("high");
    expect(classifyWeather(95, 0.5, 22).skidRisk).toBe("high");
  });

  it("flags moderate risk for drizzle, fog, or gusty winds", () => {
    expect(classifyWeather(53, 0.4, 12).skidRisk).toBe("moderate");
    expect(classifyWeather(45, 0, 8).skidRisk).toBe("moderate");
    expect(classifyWeather(1, 0, 32).skidRisk).toBe("moderate");
  });

  it("flags low risk for clear dry skies", () => {
    expect(classifyWeather(0, 0, 10).skidRisk).toBe("low");
  });
});
