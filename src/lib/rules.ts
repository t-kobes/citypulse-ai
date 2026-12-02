import { INCIDENT_CLOSE_AQI, INCIDENT_OPEN_AQI } from "./aqi.ts";

// Правила жизненного цикла инцидентов. Чистые функции: на входе показания и открытые
// инциденты, на выходе — что открыть, обновить и закрыть. Запись в базу — в collect.ts.

export type IncidentKind = "pollution" | "forecast" | "drill";

export type OpenIncident = {
  id: string;
  kind: IncidentKind;
  district: string;
  peak_aqi: number;
  expires_at: string | null;
};

export type DistrictReading = { district: string; aqi: number };

export type Plan = {
  open: DistrictReading[];
  bump: { id: string; peak: number }[];
  resolve: { id: string; by: "data" | "expired" }[];
};

export function plan(readings: DistrictReading[], open: OpenIncident[], now: Date): Plan {
  const result: Plan = { open: [], bump: [], resolve: [] };

  for (const r of readings) {
    const existing = open.find((i) => i.kind === "pollution" && i.district === r.district);
    if (!existing) {
      if (r.aqi >= INCIDENT_OPEN_AQI) result.open.push(r);
      continue;
    }
    // гистерезис: открываем с «Вредно», закрываем только после возврата в «Умеренно»,
    // чтобы инцидент не мигал на границе
    if (r.aqi <= INCIDENT_CLOSE_AQI) result.resolve.push({ id: existing.id, by: "data" });
    else if (r.aqi > existing.peak_aqi) result.bump.push({ id: existing.id, peak: r.aqi });
  }

  for (const i of open) {
    if (i.kind === "drill" && i.expires_at && new Date(i.expires_at) <= now) {
      result.resolve.push({ id: i.id, by: "expired" });
    }
  }

  return result;
}
