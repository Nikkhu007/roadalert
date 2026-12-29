import { NextResponse } from "next/server";
import { MAP_BOUNDS } from "@/lib/constants";
import { classifyWeather, type WeatherSnapshot } from "@/lib/weather";

export const dynamic = "force-dynamic";

let cached: { data: WeatherSnapshot; expiresAt: number } | null = null;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function GET() {
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.data, {
      headers: { "Cache-Control": "public, max-age=120" },
    });
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${MAP_BOUNDS.centerLat}&longitude=${MAP_BOUNDS.centerLng}` +
      `&current=temperature_2m,rain,wind_speed_10m,weather_code&timezone=Asia%2FKolkata`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 600 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        rain?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
    };

    const temp = Number(json.current?.temperature_2m ?? 26);
    const rain = Number(json.current?.rain ?? 0);
    const wind = Number(json.current?.wind_speed_10m ?? 10);
    const code = Number(json.current?.weather_code ?? 0);
    const classified = classifyWeather(code, rain, wind);

    const snapshot: WeatherSnapshot = {
      temperatureC: Math.round(temp * 10) / 10,
      rainMm: Math.round(rain * 10) / 10,
      windKmh: Math.round(wind),
      weatherCode: code,
      ...classified,
      updatedAt: new Date().toISOString(),
      source: "live",
    };

    cached = { data: snapshot, expiresAt: now + CACHE_TTL_MS };
    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "public, max-age=120" },
    });
  } catch {
    const fallback: WeatherSnapshot = {
      temperatureC: 26,
      rainMm: 0,
      windKmh: 10,
      weatherCode: 1,
      ...classifyWeather(1, 0, 10),
      updatedAt: new Date().toISOString(),
      source: "fallback",
    };
    return NextResponse.json(fallback, {
      headers: { "Cache-Control": "public, max-age=60" },
    });
  }
}
