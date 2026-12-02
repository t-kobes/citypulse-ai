import { pm25ToAqi } from "./aqi.ts";
import { DISTRICTS, districtAt, type DistrictId } from "./districts.ts";
import { median } from "./geo.ts";
import { airModel, stations as fetchStations, weather as fetchWeather, type Station } from "./sources.ts";
import type { ForecastPoint, Weather } from "./weather.ts";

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
};

/**
 * Снимок «сейчас» из всех источников. Каждый источник может отвалиться отдельно —
 * тогда страница показывает то, что есть.
 */
export async function takeLive(revalidate?: number): Promise<Live> {
  const opts = { revalidate };
  const [st, model, wx] = await Promise.allSettled([fetchStations(opts), airModel(DISTRICTS, opts), fetchWeather(opts)]);

  const placed: PlacedStation[] =
    st.status === "fulfilled" ? st.value.list.map((s) => ({ ...s, district: districtAt(s.lon, s.lat) })).filter((s) => s.district) : [];
  const modelPm25 = model.status === "fulfilled" ? model.value.byDistrict : {};

  for (const r of [st, model, wx]) if (r.status === "rejected") console.error("источник недоступен:", r.reason);

  return {
    takenAt: new Date().toISOString(),
    provider: st.status === "fulfilled" ? st.value.provider : "нет связи со станциями",
    stations: placed,
    districts: aggregate(placed, modelPm25),
    weather: wx.status === "fulfilled" ? wx.value.now : null,
    weatherNext: wx.status === "fulfilled" ? wx.value.next : [],
    series: model.status === "fulfilled" ? model.value.series : [],
  };
}
