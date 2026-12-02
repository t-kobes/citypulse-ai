import { analyze } from "./analysis.ts";
import { aqiToPm25, pm25ToAqi } from "./aqi.ts";
import {
  createIncident,
  dbReady,
  insertReadings,
  lastReadingAt,
  openIncidents,
  updateIncident,
  type IncidentRow,
} from "./db.ts";
import { districtName } from "./districts.ts";
import { plan } from "./rules.ts";
import { takeLive } from "./snapshot.ts";
import { almatyHour } from "./time.ts";
import { smogWindow } from "./weather.ts";

// Сборщик: раз в 10 минут его вызывает pg_cron в Supabase, а страница — если данные устарели.
// Снимает показания, пишет историю и ведёт жизненный цикл инцидентов.

const STEP_MS = 10 * 60_000;

export type CollectResult =
  | { skipped: string }
  | { takenAt: string; readings: number; opened: number; updated: number; resolved: number };

export async function collect(force = false): Promise<CollectResult> {
  if (!dbReady) return { skipped: "база не настроена" };

  // истёкшие учения закрываем при каждом вызове — даже когда снимок ещё свежий
  const expired = await expireDrills();

  const last = await lastReadingAt();
  if (!force && last && Date.now() - new Date(last).getTime() < STEP_MS - 60_000) {
    return { skipped: expired ? `данные свежие, закрыто учений: ${expired}` : "данные свежие" };
  }

  const now = new Date();
  const live = await takeLive();
  if (live.districts.length === 0) return { skipped: "источники недоступны" };

  // время снимка округляем до 10 минут — второй сборщик в том же окне не задвоит историю
  const takenAt = new Date(Math.floor(now.getTime() / STEP_MS) * STEP_MS).toISOString();
  await insertReadings(
    live.districts.map((d) => ({ taken_at: takenAt, district: d.district, aqi: d.aqi, pm25: d.pm25, stations: d.stations, source: d.source })),
  );

  const open = await openIncidents();
  const p = plan(
    live.districts.map((d) => ({ district: d.district, aqi: d.aqi })),
    open,
    now,
  );

  const nowKey = almatyHour(now);
  const forecast = live.series.filter((s) => s.time >= nowKey);
  let opened = 0;
  let updated = 0;

  for (const r of p.open) {
    const d = live.districts.find((x) => x.district === r.district)!;
    const analysis = await analyze({
      kind: "pollution",
      districtName: d.name,
      aqi: d.aqi,
      pm25: d.pm25,
      weather: live.weather,
      forecast,
      now,
    });
    if (await createIncident({ kind: "pollution", district: d.district, aqi: d.aqi, pm25: d.pm25, peak_aqi: d.aqi, analysis })) opened++;
  }

  // текущий индекс открытых инцидентов обновляем каждый раз, пик — когда вырос
  for (const i of open.filter((x) => x.kind === "pollution")) {
    const d = live.districts.find((x) => x.district === i.district);
    if (!d || p.resolve.some((r) => r.id === i.id)) continue;
    await updateIncident(i.id, { aqi: d.aqi, pm25: d.pm25, peak_aqi: Math.max(i.peak_aqi, d.aqi) });
    updated++;
  }

  const resolvedAt = now.toISOString();
  for (const r of p.resolve) {
    await updateIncident(r.id, { status: "resolved", resolved_at: resolvedAt, resolved_by: r.by });
  }

  const resolvedForecast = await syncForecast(open, forecast, live.weather, now);

  return {
    takenAt,
    readings: live.districts.length,
    opened: opened + resolvedForecast.opened,
    updated,
    resolved: p.resolve.length + resolvedForecast.resolved,
  };
}

async function expireDrills(): Promise<number> {
  const now = new Date();
  const drills = (await openIncidents()).filter((i) => i.kind === "drill" && i.expires_at && new Date(i.expires_at) <= now);
  for (const d of drills) {
    await updateIncident(d.id, { status: "resolved", resolved_at: d.expires_at!, resolved_by: "expired" });
  }
  return drills.length;
}

/** Прогнозное предупреждение по городу: открываем, когда модель видит смог в ближайшие сутки. */
async function syncForecast(
  open: IncidentRow[],
  forecast: { time: string; pm25: number }[],
  weather: Awaited<ReturnType<typeof takeLive>>["weather"],
  now: Date,
) {
  const existing = open.find((i) => i.kind === "forecast");
  const window = smogWindow(forecast.slice(0, 24));
  const nowKey = almatyHour(now);

  if (existing) {
    const passed = existing.window_end != null && existing.window_end < nowKey;
    if (!window || passed) {
      await updateIncident(existing.id, { status: "resolved", resolved_at: now.toISOString(), resolved_by: "data" });
      return { opened: 0, resolved: 1 };
    }
    return { opened: 0, resolved: 0 };
  }

  // смог уже идёт — предупреждать заранее поздно
  if (!window || window.start <= nowKey) return { opened: 0, resolved: 0 };

  const aqi = pm25ToAqi(window.peakPm25);
  const analysis = await analyze({
    kind: "forecast",
    districtName: districtName("city"),
    aqi,
    pm25: window.peakPm25,
    weather,
    forecast,
    window,
    now,
  });
  const created = await createIncident({
    kind: "forecast",
    district: "city",
    aqi,
    pm25: aqiToPm25(aqi),
    peak_aqi: aqi,
    window_start: window.start,
    window_end: window.end,
    analysis,
  });
  return { opened: created ? 1 : 0, resolved: 0 };
}
