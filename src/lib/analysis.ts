import { levelOf, PDK } from "./aqi.ts";
import type { IncidentKind } from "./rules.ts";
import { SERVICES, type ServiceId } from "./services.ts";
import { relativeHour } from "./time.ts";
import { factors, type ForecastPoint, type Weather } from "./weather.ts";

// Разбор инцидента: что происходит, почему, когда станет лучше и что делать каждой службе.
// Gemini отвечает строго по схеме; если ИИ недоступен — тот же ответ собирают правила.

export type Analysis = {
  summary: string;
  causes: string[];
  outlook: string;
  actions: { service: ServiceId; text: string }[];
  source: "ai" | "rules";
};

export type AnalysisInput = {
  kind: IncidentKind;
  districtName: string;
  aqi: number;
  pm25: number;
  weather: Weather | null;
  /** прогноз PM2.5 по городу начиная с текущего часа */
  forecast: ForecastPoint[];
  /** для прогнозного инцидента — окно смога */
  window?: { start: string; end: string; peakPm25: number };
  now: Date;
};

/** Когда прогноз опускается ниже среднесуточной ПДК. */
function improvesAt(forecast: ForecastPoint[], now: Date): string {
  // модель CAMS грубая (ячейка ~40 км): если она уже в норме, превышение локальное — смотрим на станции
  if (forecast[0] && forecast[0].pm25 < PDK.daily) {
    return "Модель по городу в норме — превышение локальное: держим район под наблюдением по станциям.";
  }
  const better = forecast.findIndex((p, i) => i > 0 && p.pm25 < PDK.daily);
  if (better === -1) return "По прогнозу в ближайшие сутки воздух не станет чище нормы.";
  return `По прогнозу воздух вернётся к норме ${relativeHour(forecast[better].time, now)}.`;
}

export function analyzeByRules(i: AnalysisInput): Analysis {
  const level = levelOf(i.aqi);
  const f = i.weather ? factors(i.weather, i.now).filter((x) => x.worsens) : [];
  const causes = f.length ? f.map((x) => x.detail) : ["Источник выбросов не очевиден по погоде — нужна проверка на месте."];
  const times = Math.round((i.pm25 / PDK.daily) * 10) / 10;

  if (i.kind === "forecast" && i.window) {
    return {
      summary: `Модель ожидает смог ${relativeHour(i.window.start, i.now)} — ${relativeHour(i.window.end, i.now).replace(/^.* в /, "до ")}, пик ${i.window.peakPm25} мкг/м³. Есть время предупредить заранее.`,
      causes,
      outlook: "Предупреждение снимется само, когда окно смога пройдёт.",
      actions: [
        { service: "education", text: "Заранее перенести прогулки и уроки физкультуры в помещения на время смога." },
        { service: "health", text: "Предупредить поликлиники и группы риска: астма, болезни сердца, беременные." },
        { service: "utilities", text: "Подготовить полив и влажную уборку магистралей к началу смога." },
      ],
      source: "rules",
    };
  }

  return {
    summary: `${i.districtName}: ${level.label.toLowerCase()} — PM2.5 ${i.pm25} мкг/м³, в ${String(times).replace(".", ",")} раза выше среднесуточной нормы. ${level.advice}`,
    causes,
    outlook:
      i.kind === "drill"
        ? "Учебный сценарий: индекс условный, погода и прогноз — настоящие. Проверьте, что каждая служба получила и закрыла поручение."
        : improvesAt(i.forecast, i.now),
    actions: SERVICES.filter((s) => i.aqi >= s.fromAqi).map((s) => ({ service: s.id, text: s.defaultAction })),
    source: "rules",
  };
}

const MODELS = (process.env.GEMINI_MODELS ?? "gemini-3.1-flash-lite,gemini-flash-lite-latest").split(",");

const SYSTEM = `Ты — дежурный аналитик ситуационного центра акимата Алматы по качеству воздуха.
Пиши по-русски, коротко и по делу, как в служебной сводке. Не выдумывай цифры, источники выбросов и названия предприятий —
опирайся только на данные ниже. Алматы стоит в котловине у гор: зимой смог держат штиль, температурная инверсия и низкий слой
перемешивания, а главные источники — ТЭЦ на угле, печное отопление частного сектора и транспорт.
Службы: ${SERVICES.map((s) => `${s.id} — ${s.name}`).join("; ")}. ДЧС (emergency) подключай только при индексе выше 300.
Погодные причины бери только из списка «Погодные факторы» — он рассчитан по правилам. Если инверсии или низкого слоя
перемешивания нет в списке, не упоминай их. Время улучшения бери только из прогноза в данных.`;

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "Что происходит, 1–2 предложения с цифрами из данных" },
    causes: { type: "array", items: { type: "string" }, description: "2–3 причины, каждая — одно предложение" },
    outlook: { type: "string", description: "Когда станет лучше, по прогнозу из данных, одно предложение" },
    actions: {
      type: "array",
      description: "2–4 конкретных поручения, по одному на службу",
      items: {
        type: "object",
        properties: {
          service: { type: "string", enum: SERVICES.map((s) => s.id) },
          text: { type: "string", description: "Поручение службе, одно предложение в повелительном наклонении" },
        },
        required: ["service", "text"],
      },
    },
  },
  required: ["summary", "causes", "outlook", "actions"],
};

function describe(i: AnalysisInput): string {
  const lines = [
    i.kind === "forecast" && i.window
      ? `Тип: прогноз смога по городу. Окно: ${i.window.start} — ${i.window.end}, пик PM2.5 ${i.window.peakPm25} мкг/м³.`
      : `Тип: ${i.kind === "drill" ? "учения (условные данные)" : "превышение по станциям"}. Район: ${i.districtName}. AQI ${i.aqi} (${levelOf(i.aqi).label}), PM2.5 ${i.pm25} мкг/м³. Среднесуточная ПДК РК — ${PDK.daily} мкг/м³.`,
    i.weather
      ? `Погода сейчас: ветер ${Math.round(i.weather.windKmh)} км/ч, у земли ${Math.round(i.weather.tempC)}°, на 850 гПа ${Math.round(i.weather.temp850C)}°, слой перемешивания ${Math.round(i.weather.boundaryLayerM)} м.`
      : "Погода: нет данных.",
    `Погодные факторы: ${
      i.weather
        ? factors(i.weather, i.now)
            .map((f) => `${f.label} (${f.worsens ? "ухудшает" : "помогает"}) — ${f.detail}`)
            .join(" ") || "нет выраженных факторов."
        : "нет данных."
    }`,
    `Прогноз PM2.5 по городу на 24 часа (локальное время): ${i.forecast
      .slice(0, 24)
      .filter((_, k) => k % 3 === 0)
      .map((p) => `${p.time.slice(5, 16)} — ${p.pm25}`)
      .join("; ")}.`,
    `Сейчас: ${i.now.toISOString()}.`,
  ];
  return lines.join("\n");
}

export async function analyze(i: AnalysisInput): Promise<Analysis> {
  const fallback = analyzeByRules(i);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fallback;

  const ask = async (model: string) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: describe(i) }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.3 },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`Gemini ${model} ${res.status}`);
    const data = await res.json();
    return JSON.parse(data.candidates[0].content.parts[0].text) as Omit<Analysis, "source">;
  };

  try {
    const ai = await Promise.any(MODELS.map(ask));
    const known = new Set(SERVICES.map((s) => s.id));
    const actions = ai.actions.filter((a) => known.has(a.service)).slice(0, 4);
    return {
      summary: ai.summary,
      causes: ai.causes.slice(0, 3),
      // у учений цифры условные — прогноз от модели только запутает, берём текст правил
      outlook: i.kind === "drill" ? fallback.outlook : ai.outlook,
      actions: actions.length ? actions : fallback.actions,
      source: "ai",
    };
  } catch (e) {
    console.error("analysis: ИИ недоступен, разбор по правилам", e);
    return fallback;
  }
}
