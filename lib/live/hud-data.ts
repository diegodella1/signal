import "server-only";

import { z } from "zod";
import type { LiveHudData, LiveWeather } from "@/lib/domain/types";
import { isDemoMode } from "@/lib/env";

const cities = [
  { city: "Buenos Aires", latitude: -34.6037, longitude: -58.3816 },
  { city: "New York", latitude: 40.7128, longitude: -74.006 },
  { city: "London", latitude: 51.5074, longitude: -0.1278 },
  { city: "Paris", latitude: 48.8566, longitude: 2.3522 },
  { city: "Tokyo", latitude: 35.6762, longitude: 139.6503 },
  { city: "Beijing", latitude: 39.9042, longitude: 116.4074 },
  { city: "Dubai", latitude: 25.2048, longitude: 55.2708 },
  { city: "Sydney", latitude: -33.8688, longitude: 151.2093 },
] as const;

const weatherResponseSchema = z.array(z.object({
  current: z.object({
    temperature_2m: z.number(),
    weather_code: z.number().int(),
    is_day: z.number().int(),
  }),
}));

const fxResponseSchema = z.array(z.object({
  date: z.string(),
  base: z.literal("USD"),
  quote: z.string().length(3),
  rate: z.number().positive(),
}));

const demoWeather: LiveWeather[] = cities.map((city, index) => ({
  city: city.city,
  temperatureC: [12, 24, 16, 18, 28, 27, 35, 20][index]!,
  weatherCode: [1, 0, 61, 2, 1, 3, 0, 51][index]!,
  isDay: index % 3 !== 0,
}));

async function fetchWeather(): Promise<LiveWeather[]> {
  const query = new URLSearchParams({
    latitude: cities.map((city) => city.latitude).join(","),
    longitude: cities.map((city) => city.longitude).join(","),
    current: "temperature_2m,weather_code,is_day",
    timezone: "auto",
    forecast_days: "1",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}.`);
  const rows = weatherResponseSchema.parse(await response.json());
  return rows.slice(0, cities.length).map((row, index) => ({
    city: cities[index]!.city,
    temperatureC: Math.round(row.current.temperature_2m),
    weatherCode: row.current.weather_code,
    isDay: row.current.is_day === 1,
  }));
}

async function fetchFxRates() {
  const response = await fetch(
    "https://api.frankfurter.dev/v2/rates?base=USD&quotes=EUR,GBP,JPY,CNY,CHF,CAD,AUD",
    { next: { revalidate: 3_600 }, signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) throw new Error(`Frankfurter returned ${response.status}.`);
  const rows = fxResponseSchema.parse(await response.json());
  const order = ["EUR", "GBP", "JPY", "CNY", "CHF", "CAD", "AUD"];
  return {
    fxDate: rows[0]?.date ?? null,
    fxRates: rows
      .map((row) => ({ currency: row.quote, rate: row.rate }))
      .sort((left, right) => order.indexOf(left.currency) - order.indexOf(right.currency)),
  };
}

export async function getLiveHudData(now = new Date()): Promise<LiveHudData> {
  if (isDemoMode()) {
    return {
      weather: demoWeather,
      fxRates: [
        { currency: "EUR", rate: 0.86 }, { currency: "GBP", rate: 0.74 },
        { currency: "JPY", rate: 147.4 }, { currency: "CNY", rate: 7.18 },
        { currency: "CHF", rate: 0.8 }, { currency: "CAD", rate: 1.39 },
        { currency: "AUD", rate: 1.42 },
      ],
      fxDate: now.toISOString().slice(0, 10),
      updatedAt: now.toISOString(),
    };
  }

  const [weatherResult, fxResult] = await Promise.allSettled([fetchWeather(), fetchFxRates()]);
  const fx = fxResult.status === "fulfilled" ? fxResult.value : { fxRates: [], fxDate: null };
  return {
    weather: weatherResult.status === "fulfilled" ? weatherResult.value : [],
    ...fx,
    updatedAt: now.toISOString(),
  };
}
