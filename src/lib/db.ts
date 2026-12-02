import type { Analysis } from "./analysis.ts";
import type { IncidentKind } from "./rules.ts";
import type { ServiceId } from "./services.ts";

// Тонкий REST-клиент Supabase. Только сервер: секретный ключ не уходит в браузер.

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;

export const dbReady = Boolean(URL && KEY);

async function rest(path: string, init?: RequestInit) {
  const res = await fetch(`${URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY!,
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res;
}

export type ReadingRow = {
  taken_at: string;
  district: string;
  aqi: number;
  pm25: number;
  stations: number;
  source: "stations" | "model";
};

export type DispatchStatus = "sent" | "accepted" | "done";

export type DispatchRow = {
  id: string;
  incident_id: string;
  service: ServiceId;
  message: string;
  status: DispatchStatus;
  created_at: string;
  updated_at: string;
};

export type IncidentRow = {
  id: string;
  kind: IncidentKind;
  district: string;
  status: "open" | "resolved";
  aqi: number;
  pm25: number;
  peak_aqi: number;
  opened_at: string;
  resolved_at: string | null;
  resolved_by: "data" | "operator" | "expired" | null;
  expires_at: string | null;
  window_start: string | null;
  window_end: string | null;
  analysis: Analysis | null;
};

export type IncidentWithDispatches = IncidentRow & { city_dispatches: DispatchRow[] };

export async function insertReadings(rows: ReadingRow[]) {
  if (rows.length === 0) return;
  await rest("city_readings?on_conflict=district,taken_at", {
    method: "POST",
    body: JSON.stringify(rows),
    headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
  });
}

export async function lastReadingAt(): Promise<string | null> {
  const res = await rest("city_readings?select=taken_at&order=taken_at.desc&limit=1");
  const rows: { taken_at: string }[] = await res.json();
  return rows[0]?.taken_at ?? null;
}

export async function cityHourly(): Promise<{ hour: string; aqi: number; pm25: number }[]> {
  const res = await rest("city_hourly?select=hour,aqi,pm25");
  return res.json();
}

export async function openIncidents(): Promise<IncidentRow[]> {
  const res = await rest("city_incidents?select=*&status=eq.open");
  return res.json();
}

/** Открытые инциденты и закрытые за последние сутки — вместе с поручениями. */
export async function recentIncidents(): Promise<IncidentWithDispatches[]> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const res = await rest(
    `city_incidents?select=*,city_dispatches(*)&or=(status.eq.open,resolved_at.gt.${since})&order=opened_at.desc&limit=20`,
  );
  return res.json();
}

export async function getIncident(id: string): Promise<IncidentRow | null> {
  const res = await rest(`city_incidents?select=*&id=eq.${encodeURIComponent(id)}`);
  const rows: IncidentRow[] = await res.json();
  return rows[0] ?? null;
}

export async function createIncident(
  row: Pick<IncidentRow, "kind" | "district" | "aqi" | "pm25" | "peak_aqi" | "analysis"> &
    Partial<Pick<IncidentRow, "expires_at" | "window_start" | "window_end">>,
): Promise<IncidentRow | null> {
  // уникальный индекс не даст открыть дубль, если два сборщика сработали одновременно
  const res = await rest("city_incidents", {
    method: "POST",
    body: JSON.stringify(row),
    headers: { prefer: "return=representation" },
  }).catch((e: Error) => {
    if (e.message.includes("23505")) return null;
    throw e;
  });
  if (!res) return null;
  const rows: IncidentRow[] = await res.json();
  return rows[0] ?? null;
}

export async function updateIncident(id: string, patch: Partial<IncidentRow>) {
  await rest(`city_incidents?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function createDispatch(row: Pick<DispatchRow, "incident_id" | "service" | "message">): Promise<boolean> {
  const res = await rest("city_dispatches?on_conflict=incident_id,service", {
    method: "POST",
    body: JSON.stringify(row),
    headers: { prefer: "resolution=ignore-duplicates,return=representation" },
  });
  const rows: DispatchRow[] = await res.json();
  return rows.length > 0;
}

export async function setDispatchStatus(id: string, status: DispatchStatus) {
  await rest(`city_dispatches?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
  });
}
