"use client";

import { useEffect, useState } from "react";
import {
  CircleDollarSign,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from "lucide-react";
import type { LiveHudData, LiveWeather } from "@/lib/domain/types";

function WeatherGlyph({ weather }: { weather: LiveWeather }) {
  const code = weather.weatherCode;
  const props = { size: 16, strokeWidth: 1.6, "aria-hidden": true } as const;
  if (code === 0) return weather.isDay ? <Sun {...props} /> : <Moon {...props} />;
  if (code <= 2) return weather.isDay ? <CloudSun {...props} /> : <CloudMoon {...props} />;
  if (code === 3) return <Cloud {...props} />;
  if (code <= 48) return <CloudFog {...props} />;
  if (code <= 67 || (code >= 80 && code <= 82)) return <CloudRain {...props} />;
  if (code <= 77 || (code >= 85 && code <= 86)) return <CloudSnow {...props} />;
  return <CloudLightning {...props} />;
}

const formatRate = (currency: string, rate: number) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: currency === "JPY" ? 2 : 4,
    maximumFractionDigits: currency === "JPY" ? 2 : 4,
  }).format(rate);

export function LiveDataHud({ initialData }: { initialData: LiveHudData }) {
  const [data, setData] = useState(initialData);
  const [weatherIndex, setWeatherIndex] = useState(0);

  useEffect(() => {
    const rotation = window.setInterval(() => {
      setWeatherIndex((index) => data.weather.length > 0 ? (index + 1) % data.weather.length : 0);
    }, 6_500);
    return () => window.clearInterval(rotation);
  }, [data.weather.length]);

  useEffect(() => {
    const refresh = window.setInterval(() => {
      void fetch("/api/live-data", { cache: "no-store" })
        .then((response) => response.ok ? response.json() as Promise<LiveHudData> : Promise.reject())
        .then((next) => {
          setData(next);
          setWeatherIndex((index) => next.weather.length > 0 ? index % next.weather.length : 0);
        })
        .catch(() => undefined);
    }, 15 * 60_000);
    return () => window.clearInterval(refresh);
  }, []);

  const weather = data.weather[weatherIndex];

  return (
    <>
      {weather ? (
        <aside className="weather-hud" aria-label="Live weather">
          <div key={`${weather.city}-${weatherIndex}`} className="weather-hud-current">
            <WeatherGlyph weather={weather} />
            <span>{weather.city}</span>
            <strong>{weather.temperatureC}°</strong>
          </div>
          <ul className="sr-only">
            {data.weather.map((item) => <li key={item.city}>{item.city}: {item.temperatureC} degrees Celsius</li>)}
          </ul>
        </aside>
      ) : null}

      {data.fxRates.length > 0 ? (
        <aside className="fx-hud" aria-label="USD reference exchange rates">
          <span className="fx-hud-label"><CircleDollarSign size={13} strokeWidth={1.6} aria-hidden="true" /> USD FX</span>
          <div className="fx-hud-rates">
            {data.fxRates.map((item) => (
              <span key={item.currency}><b>{item.currency}</b> {formatRate(item.currency, item.rate)}</span>
            ))}
          </div>
        </aside>
      ) : null}
    </>
  );
}
