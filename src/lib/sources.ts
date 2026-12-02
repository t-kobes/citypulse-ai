import { aqiToPm25, pm25ToAqi } from "./aqi.ts";
import { median } from "./geo.ts";
import { ROADS, type RoadFlow } from "./traffic.ts";
import type { District } from "./districts.ts";
import { almatyHour } from "./time.ts";
import type { ForecastPoint, Weather } from "./weather.ts";

// Внешние данные:
//  • WAQI — станции Казгидромета, AirKaz и посольства США (нужен бесплатный токен);
//  • Sensor.Community — открытые датчики, запасной источник без ключа;
//  • Open-Meteo — модель качества воздуха CAMS и погода, без ключа.

export type Station = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  aqi: number;
  pm25: number;
  source: "waqi" | "sensor.community";
  updatedAt: string;
};

const BOUNDS = { south: 43.1, west: 76.7, north: 43.42, east: 77.15 };
const CENTER = { lat: 43.24, lon: 76.92 };
/** станции, молчащие дольше трёх часов, не учитываем */
const MAX_AGE_MS = 3 * 3600_000;

type FetchOpts = { revalidate?: number };

async function getJson<T>(url: string, opts: FetchOpts = {}): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
    ...(opts.revalidate ? { next: { revalidate: opts.revalidate } } : { cache: "no-store" as const }),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json() as Promise<T>;
}

type WaqiBounds = {
  status: string;
  data: { lat: number; lon: number; uid: number; aqi: string; station: { name: string; time: string } }[] | string;
};

export async function waqiStations(token: string, opts?: FetchOpts): Promise<Station[]> {
  const { south, west, north, east } = BOUNDS;
  const json = await getJson<WaqiBounds>(
    `https://api.waqi.info/v2/map/bounds?latlng=${south},${west},${north},${east}&networks=all&token=${token}`,
    opts,
  );
  if (json.status !== "ok" || typeof json.data === "string") throw new Error(`WAQI: ${json.data}`);
  const now = Date.now();
  return json.data
    .filter((s) => Number.isFinite(Number(s.aqi)) && now - new Date(s.station.time).getTime() < MAX_AGE_MS)
    .map((s) => ({
      id: `waqi:${s.uid}`,
      name: s.station.name.replace(/,?\s*(Almaty|Алматы)[^,]*$/i, "").trim() || s.station.name,
      lat: s.lat,
      lon: s.lon,
      aqi: Number(s.aqi),
      pm25: aqiToPm25(Number(s.aqi)),
      source: "waqi" as const,
      updatedAt: new Date(s.station.time).toISOString(),
    }));
}

type ScEntry = {
  timestamp: string;
  location: { id: number; latitude: string; longitude: string };
  sensordatavalues: { value_type: string; value: string }[];
};

export async function sensorCommunityStations(opts?: FetchOpts): Promise<Station[]> {
  const rows = await getJson<ScEntry[]>(`https://data.sensor.community/airrohr/v1/filter/area=${CENTER.lat},${CENTER.lon},25`, opts);
  const byLocation = new Map<number, Station>();
  for (const r of rows) {
    const p2 = r.sensordatavalues.find((v) => v.value_type === "P2");
    const pm25 = Number(p2?.value);
    // оптические датчики врут в тумане и при сбоях — отсекаем явный мусор
    if (!Number.isFinite(pm25) || pm25 < 0 || pm25 > 600) continue;
    const updatedAt = new Date(`${r.timestamp.replace(" ", "T")}Z`).toISOString();
    const prev = byLocation.get(r.location.id);
    if (prev && prev.updatedAt >= updatedAt) continue;
    byLocation.set(r.location.id, {
      id: `sc:${r.location.id}`,
      name: `Датчик #${r.location.id}`,
      lat: Number(r.location.latitude),
      lon: Number(r.location.longitude),
      aqi: pm25ToAqi(pm25),
      pm25: Math.round(pm25 * 10) / 10,
      source: "sensor.community",
      updatedAt,
    });
  }
  return [...byLocation.values()];
}

type AirModel = { hourly: { time: string[]; pm2_5: (number | null)[]; nitrogen_dioxide: (number | null)[] } };

export type ModelResult = {
  /** текущее значение модели PM2.5 по каждому району */
  byDistrict: Record<string, number>;
  /** среднее по городу: 7 дней назад и 3 дня вперёд, почасово */
  series: ForecastPoint[];
  /** NO₂ по городу сейчас и медиана за прошедшую неделю, мкг/м³ — маркер выхлопов */
  no2: { now: number; weekMedian: number } | null;
};

/** Модель CAMS через Open-Meteo: сразу по всем опорным точкам районов. */
export async function airModel(districts: District[], opts?: FetchOpts): Promise<ModelResult> {
  const lat = districts.map((d) => d.anchor[1]).join(",");
  const lon = districts.map((d) => d.anchor[0]).join(",");
  const raw = await getJson<AirModel | AirModel[]>(
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=pm2_5,nitrogen_dioxide&past_days=7&forecast_days=3&timezone=Asia%2FAlmaty`,
    opts,
  );
  const list = Array.isArray(raw) ? raw : [raw];
  const times = list[0].hourly.time;
  const nowKey = almatyHour();
  const nowIdx = Math.max(0, times.indexOf(nowKey));

  const byDistrict: Record<string, number> = {};
  districts.forEach((d, i) => {
    byDistrict[d.id] = list[i]?.hourly.pm2_5[nowIdx] ?? NaN;
  });

  const series = times.map((time, t) => {
    const vals = list.map((l) => l.hourly.pm2_5[t]).filter((v): v is number => v != null);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : NaN;
    return { time, pm25: Math.round(avg * 10) / 10 };
  });

  const cityNo2 = times.map((_, t) => {
    const vals = list.map((l) => l.hourly.nitrogen_dioxide?.[t]).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : NaN;
  });
  const past = cityNo2.slice(0, nowIdx + 1).filter(Number.isFinite);
  const no2 =
    Number.isFinite(cityNo2[nowIdx]) && past.length > 24
      ? { now: Math.round(cityNo2[nowIdx] * 10) / 10, weekMedian: Math.round(median(past) * 10) / 10 }
      : null;

  return { byDistrict, series: series.filter((p) => Number.isFinite(p.pm25)), no2 };
}

type WeatherApi = {
  hourly: {
    time: string[];
    wind_speed_10m: number[];
    temperature_2m: number[];
    temperature_850hPa: number[];
    boundary_layer_height: number[];
  };
};

/** Погода на текущий час и почасовой прогноз на сутки вперёд. */
export async function weather(opts?: FetchOpts): Promise<{ now: Weather; next: Weather[] }> {
  const json = await getJson<WeatherApi>(
    `https://api.open-meteo.com/v1/forecast?latitude=${CENTER.lat}&longitude=${CENTER.lon}&hourly=wind_speed_10m,temperature_2m,temperature_850hPa,boundary_layer_height&forecast_days=2&timezone=Asia%2FAlmaty`,
    opts,
  );
  const h = json.hourly;
  const all: Weather[] = h.time.map((time, i) => ({
    time,
    windKmh: h.wind_speed_10m[i],
    tempC: h.temperature_2m[i],
    temp850C: h.temperature_850hPa[i],
    boundaryLayerM: h.boundary_layer_height[i],
  }));
  const idx = Math.max(0, h.time.indexOf(almatyHour()));
  return { now: all[idx], next: all.slice(idx, idx + 24) };
}

type FlowApi = {
  flowSegmentData: {
    currentSpeed: number;
    freeFlowSpeed: number;
    roadClosure?: boolean;
    coordinates?: { coordinate: { latitude: number; longitude: number }[] };
  };
};

/**
 * Скорость на магистралях — TomTom Traffic Flow. Ответ кешируется на 10 минут всегда,
 * даже в сборщике: 8 дорог × 6 раз в час укладываются в бесплатный лимит.
 */
export async function trafficFlow(key: string): Promise<RoadFlow[]> {
  const results = await Promise.allSettled(
    ROADS.map((r) =>
      getJson<FlowApi>(
        `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${r.point[0]},${r.point[1]}&unit=KMPH&key=${key}`,
        { revalidate: 600 },
      ).then(({ flowSegmentData: f }) => ({
        id: r.id,
        name: r.name,
        speed: f.roadClosure ? 0 : f.currentSpeed,
        freeFlow: f.freeFlowSpeed,
        coords: (f.coordinates?.coordinate ?? []).map((c) => [c.longitude, c.latitude] as [number, number]),
      })),
    ),
  );
  const ok = results.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
  if (ok.length === 0) throw new Error("TomTom: ни одна дорога не ответила");
  return ok;
}

/** Станции: WAQI при наличии токена, иначе открытые датчики. */
export async function stations(opts?: FetchOpts): Promise<{ list: Station[]; provider: string }> {
  const token = process.env.WAQI_TOKEN;
  if (token) {
    try {
      return { list: await waqiStations(token, opts), provider: "WAQI · Казгидромет, AirKaz" };
    } catch (e) {
      console.error("WAQI недоступен, переключаемся на Sensor.Community", e);
    }
  }
  return { list: await sensorCommunityStations(opts), provider: "Sensor.Community" };
}
