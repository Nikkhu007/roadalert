export interface WeatherSnapshot {
  temperatureC: number;
  rainMm: number;
  windKmh: number;
  weatherCode: number;
  condition: string;
  skidRisk: "low" | "moderate" | "high";
  advisory: string;
  updatedAt: string;
  source: "live" | "fallback";
}

export function classifyWeather(code: number, rainMm: number, windKmh: number): {
  condition: string;
  skidRisk: "low" | "moderate" | "high";
  advisory: string;
} {
  if (rainMm >= 2.5 || code >= 95 || (code >= 63 && code <= 67) || (code >= 81 && code <= 82)) {
    return {
      condition: code >= 95 ? "Thunderstorm" : "Heavy Rain",
      skidRisk: "high",
      advisory: "Wet tarmac & hidden potholes — keep speed under 35 km/h and avoid painted lane lines.",
    };
  }
  if (rainMm > 0 || (code >= 51 && code <= 61) || code === 80 || windKmh >= 28) {
    return {
      condition: rainMm > 0 || code >= 51 ? "Light Rain / Drizzle" : "Gusty Winds",
      skidRisk: "moderate",
      advisory: "Damp braking zones & possible oil slicks — increase following distance on slopes.",
    };
  }
  if (code === 45 || code === 48) {
    return {
      condition: "Fog / Low Visibility",
      skidRisk: "moderate",
      advisory: "Low visibility near expressway & river crossings — keep low-beam DRL on.",
    };
  }
  if (code >= 1 && code <= 3) {
    return {
      condition: "Partly Cloudy",
      skidRisk: "low",
      advisory: "Clear riding surface — stay alert for sudden potholes and unlit barricades.",
    };
  }
  return {
    condition: "Clear Sky",
    skidRisk: "low",
    advisory: "Dry roads across Pune/PCMC — watch blind turns and speed breakers.",
  };
}
