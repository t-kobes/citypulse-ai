import { pm25ToAqi } from "./aqi.ts";
import { DISTRICTS, districtAt, type DistrictId } from "./districts.ts";
import { median } from "./geo.ts";
import { airModel, stations as fetchStations, trafficFlow, weather as fetchWeather, type Station } from "./sources.ts";
import { summarize, transportShare, type ShareEstimate, type TrafficSummary } from "./traffic.ts";
import { isHeatingSeason, type ForecastPoint, type Weather } from "./weather.ts";

export type DistrictState = {
  district: DistrictId;
  name: string;
  aqi: number;
  pm25: number;
  /** сколько станций в районе; 0 — значение из модели */
  stations: number;
  source: "stations" | "model";
};

export type PlacedStation = Station & { district: DistrictId | null };

/** Медиана станций внутри района; если станций нет — модель CAMS для его жилой части. */
export function aggregate(list: PlacedStation[], modelPm25: Record<string, number>): DistrictState[] {
  return DISTRICTS.map((d) => {
    const own = list.filter((s) => s.district === d.id);
    if (own.length > 0) {
      const aqi = Math.round(median(own.map((s) => s.aqi)));
      const pm25 = Math.round(median(own.map((s) => s.pm25)) * 10) / 10;
      return { district: d.id, name: d.name, aqi, pm25, stations: own.length, source: "stations" as const };
    }
    const pm25 = modelPm25[d.id];
    return {
      district: d.id,
      name: d.name,
      aqi: Number.isFinite(pm25) ? pm25ToAqi(pm25) : NaN,
      pm25: Number.isFinite(pm25) ? Math.round(pm25 * 10) / 10 : NaN,
      stations: 0,
      source: "model" as const,
    };
  }).filter((d) => Number.isFinite(d.aqi));
}

export type Live = {
  takenAt: string;
  provider: string;
  stations: PlacedStation[];
  districts: DistrictState[];
  weather: Weather | null;
  weatherNext: Weather[];
  /** город: история 7 дней и прогноз 3 дня, модель */
  series: ForecastPoint[];
  /** скорость на магистралях; null — нет ключа TomTom или нет ответа */
  traffic: TrafficSummary | null;
  /** NO₂ по городу (модель CAMS), мкг/м³ */
  no2: { now: number; weekMedian: number } | null;
  /** оценка доли транспорта в PM2.5 и сколько это мкг/м³ */
  transport: (ShareEstimate & { pm25: number }) | null;
};

/**
 * Снимок «сейчас» из всех источников. Каждый источник может отвалиться отдельно —
 * тогда страница показывает то, что есть.
 */
export async function takeLive(revalidate?: number): Promise<Live> {
  const opts = { revalidate };
  const tomtom = process.env.TOMTOM_API_KEY;
  const [st, model, wx, tr] = await Promise.allSettled([
    fetchStations(opts),
    airModel(DISTRICTS, opts),
    fetchWeather(opts),
    tomtom ? trafficFlow(tomtom) : Promise.resolve(null),
  ]);

  const placed: PlacedStation[] =
    st.status === "fulfilled" ? st.value.list.map((s) => ({ ...s, district: districtAt(s.lon, s.lat) })).filter((s) => s.district) : [];
  const modelPm25 = model.status === "fulfilled" ? model.value.byDistrict : {};

  for (const r of [st, model, wx, tr]) if (r.status === "rejected") console.error("источник недоступен:", r.reason);

  const districts = aggregate(placed, modelPm25);
  const traffic = tr.status === "fulfilled" && tr.value ? summarize(tr.value) : null;
  const no2 = model.status === "fulfilled" ? model.value.no2 : null;
  const cityPm25 = districts.length ? median(districts.map((d) => d.pm25)) : NaN;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Almaty", hour: "2-digit", hourCycle: "h23" }).format(now));
  const share = transportShare({
    congestion: traffic?.congestion ?? null,
    hour,
    heating: isHeatingSeason(now),
    no2Ratio: no2 && no2.weekMedian > 0 ? no2.now / no2.weekMedian : null,
  });

  return {
    // свежесть — по самому свежему замеру станции, а не по времени открытия страницы
    takenAt: placed.length ? placed.map((p) => p.updatedAt).sort().at(-1)! : new Date().toISOString(),
    provider: st.status === "fulfilled" ? st.value.provider : "нет связи со станциями",
    stations: placed,
    districts,
    weather: wx.status === "fulfilled" ? wx.value.now : null,
    weatherNext: wx.status === "fulfilled" ? wx.value.next : [],
    series: model.status === "fulfilled" ? model.value.series : [],
    traffic,
    no2,
    transport: Number.isFinite(cityPm25) ? { ...share, pm25: Math.round(((cityPm25 * share.share) / 100) * 10) / 10 } : null,
  };
}
