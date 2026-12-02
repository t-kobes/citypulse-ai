"use server";

import { revalidatePath } from "next/cache";
import { analyze } from "@/lib/analysis";
import { aqiToPm25 } from "@/lib/aqi";
import { createDispatch, createIncident, dbReady, getIncident, openIncidents, setDispatchStatus, updateIncident, type DispatchStatus } from "@/lib/db";
import { DISTRICTS, districtName } from "@/lib/districts";
import { serviceById } from "@/lib/services";
import { notify } from "@/lib/telegram";
import { almatyHour } from "@/lib/time";
import { takeLive } from "@/lib/snapshot";

// Действия оператора. Каждое проверяет входные данные: страница открыта всем,
// поэтому дубли и мусор отсекаются здесь и уникальными индексами в базе.

export type ActionState = { ok: boolean; message: string } | null;

const UUID = /^[0-9a-f-]{36}$/i;
const DRILL_MINUTES = 30;

export async function dispatchService(_: ActionState, form: FormData): Promise<ActionState> {
  const incidentId = String(form.get("incident"));
  const service = serviceById(String(form.get("service")));
  if (!dbReady || !UUID.test(incidentId) || !service) return { ok: false, message: "Не удалось отправить поручение." };

  const incident = await getIncident(incidentId);
  if (!incident || incident.status !== "open") return { ok: false, message: "Инцидент уже закрыт." };

  const message = incident.analysis?.actions.find((a) => a.service === service.id)?.text ?? service.defaultAction;
  const created = await createDispatch({ incident_id: incident.id, service: service.id, message });
  if (!created) return { ok: false, message: `${service.name} уже получил поручение.` };

  const where = incident.kind === "forecast" ? "Алматы, прогноз" : districtName(incident.district) + " район";
  await notify(
    [
      incident.kind === "drill" ? "УЧЕНИЯ · CityPulse" : "CityPulse · поручение",
      `${service.name}`,
      `${where} · AQI ${incident.aqi}`,
      "",
      message,
    ].join("\n"),
  );

  revalidatePath("/");
  return { ok: true, message: `Поручение отправлено: ${service.name}.` };
}

const NEXT: Record<DispatchStatus, DispatchStatus | null> = { sent: "accepted", accepted: "done", done: null };

export async function advanceDispatch(form: FormData) {
  const id = String(form.get("dispatch"));
  const from = String(form.get("status")) as DispatchStatus;
  const to = NEXT[from];
  if (!dbReady || !UUID.test(id) || !to) return;
  await setDispatchStatus(id, to);
  revalidatePath("/");
}

export async function startDrill(_: ActionState, form: FormData): Promise<ActionState> {
  const district = DISTRICTS.find((d) => d.id === form.get("district"));
  if (!dbReady || !district) return { ok: false, message: "Выберите район." };

  // одни учения за раз — чтобы журнал не превратился в полигон
  const open = await openIncidents();
  if (open.some((i) => i.kind === "drill")) return { ok: false, message: "Учения уже идут — завершите их или дождитесь окончания." };

  const now = new Date();
  const aqi = 236;
  const pm25 = aqiToPm25(aqi);
  const live = await takeLive(600);
  const analysis = await analyze({
    kind: "drill",
    districtName: district.name,
    aqi,
    pm25,
    weather: live.weather,
    forecast: live.series.filter((s) => s.time >= almatyHour(now)),
    now,
  });
  const created = await createIncident({
    kind: "drill",
    district: district.id,
    aqi,
    pm25,
    peak_aqi: aqi,
    expires_at: new Date(now.getTime() + DRILL_MINUTES * 60_000).toISOString(),
    analysis,
  });
  if (!created) return { ok: false, message: "Учения уже идут." };

  revalidatePath("/");
  return { ok: true, message: `Учения начались: ${district.name} район, ${DRILL_MINUTES} минут.` };
}

export async function finishDrill(form: FormData) {
  const id = String(form.get("incident"));
  if (!dbReady || !UUID.test(id)) return;
  const incident = await getIncident(id);
  // закрыть вручную можно только учения: настоящий инцидент закрывают данные
  if (incident?.kind !== "drill" || incident.status !== "open") return;
  await updateIncident(id, { status: "resolved", resolved_at: new Date().toISOString(), resolved_by: "operator" });
  revalidatePath("/");
}
