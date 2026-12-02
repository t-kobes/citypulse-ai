import { levelOf, PDK } from "./aqi.ts";
import type { IncidentWithDispatches } from "./db.ts";
import { districtName } from "./districts.ts";
import { median } from "./geo.ts";
import { serviceById, SERVICES } from "./services.ts";
import type { Live } from "./snapshot.ts";
import { almatyHour, formatDateTime } from "./time.ts";
import { factors, smogWindow } from "./weather.ts";

// Сводка живых данных для ИИ-ассистента: компактный текст, из которого модель отвечает
// и за пределы которого не выходит.

const KIND = { pollution: "превышение", forecast: "прогноз смога", drill: "учения" } as const;
const STATUS = { sent: "отправлено", accepted: "принято", done: "выполнено" } as const;

export function brief(live: Live, incidents: IncidentWithDispatches[], now: Date): string {
  const lines: string[] = [];
  const hour = almatyHour(now);
  lines.push(`Сейчас в Алматы: ${hour.slice(0, 10)} ${hour.slice(11, 16)}.`);

  if (live.districts.length) {
    const pm = Math.round(median(live.districts.map((d) => d.pm25)) * 10) / 10;
    lines.push(`Город: PM2.5 ${pm} мкг/м³ (среднесуточная ПДК РК ${PDK.daily}). Источник станций: ${live.provider}.`);
    lines.push("Районы (AQI, уровень, PM2.5, откуда цифра):");
    for (const d of [...live.districts].sort((a, b) => b.aqi - a.aqi)) {
      lines.push(
        `- ${d.name}: AQI ${d.aqi}, ${levelOf(d.aqi).label}, ${d.pm25} мкг/м³, ${d.source === "stations" ? `станций ${d.stations}` : "модель CAMS"}`,
      );
    }
  } else {
    lines.push("Данных по районам сейчас нет.");
  }

  const worstStations = [...live.stations].sort((a, b) => b.aqi - a.aqi).slice(0, 5);
  if (worstStations.length) {
    lines.push(`Самые загрязнённые станции: ${worstStations.map((s) => `${s.name} (${districtName(s.district ?? "")}) AQI ${s.aqi}`).join("; ")}.`);
  }

  if (live.weather) {
    const w = live.weather;
    lines.push(
      `Погода: ветер ${Math.round(w.windKmh)} км/ч, у земли ${Math.round(w.tempC)}°, на высоте ~1,5 км ${Math.round(w.temp850C)}°, слой перемешивания ${Math.round(w.boundaryLayerM)} м.`,
    );
    const f = factors(w, now);
    lines.push(`Погодные факторы: ${f.length ? f.map((x) => `${x.label} (${x.worsens ? "ухудшает" : "помогает"})`).join(", ") : "выраженных нет"}.`);
  }

  const forecast = live.series.filter((p) => p.time >= hour);
  if (forecast.length) {
    lines.push(
      `Прогноз PM2.5 по городу (модель CAMS): ${forecast
        .slice(0, 24)
        .filter((_, i) => i % 3 === 0)
        .map((p) => `${p.time.slice(11, 16)} ${p.pm25}`)
        .join(", ")}.`,
    );
    const w = smogWindow(forecast.slice(0, 24));
    lines.push(w ? `Окно смога в ближайшие сутки: ${w.start} — ${w.end}, пик ${w.peakPm25} мкг/м³.` : "Смога в ближайшие сутки модель не ждёт.");
  }

  if (live.traffic) {
    const t = live.traffic;
    lines.push(
      `Дороги (TomTom): средняя скорость ${t.avgSpeed} км/ч, без пробок ${t.avgFreeFlow} км/ч, загрузка ${Math.round(t.congestion * 100)}%. По магистралям: ${t.roads
        .map((r) => `${r.name} ${r.speed} км/ч`)
        .join(", ")}.`,
    );
  } else {
    lines.push("Скорость на дорогах сейчас недоступна.");
  }
  if (live.no2) lines.push(`NO₂ (модель CAMS): ${live.no2.now} мкг/м³, обычно за неделю ${live.no2.weekMedian}, ПДК РК 40.`);
  if (live.transport) {
    lines.push(
      `Вклад транспорта в PM2.5 — ОЦЕНКА: около ${live.transport.share}% (диапазон ${live.transport.low}–${live.transport.high}%), примерно ${live.transport.pm25} мкг/м³. Учтено: ${live.transport.basis.join("; ")}. База метода — локдаун весны 2020 года: без машин PM2.5 в Алматы снизился на 21%.`,
    );
  }

  const open = incidents.filter((i) => i.status === "open");
  if (open.length) {
    lines.push("Открытые инциденты:");
    for (const i of open) {
      const where = i.kind === "forecast" ? "Алматы" : districtName(i.district);
      const sent = i.city_dispatches.map((d) => `${serviceById(d.service)?.name ?? d.service} — ${STATUS[d.status]}`);
      lines.push(
        `- ${KIND[i.kind]}, ${where}, AQI ${i.aqi}, открыт ${formatDateTime(i.opened_at)} по Алматы. ${i.analysis?.summary ?? ""} Поручения: ${sent.length ? sent.join("; ") : "ещё не отправлены"}.`,
      );
    }
  } else {
    lines.push("Открытых инцидентов нет.");
  }
  const closed = incidents.length - open.length;
  if (closed) lines.push(`Закрыто инцидентов за сутки: ${closed}.`);
  lines.push(`Службы, которым оператор может отправить поручение: ${SERVICES.map((s) => s.name).join(", ")}.`);

  return lines.join("\n");
}
