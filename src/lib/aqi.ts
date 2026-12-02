// Шкала AQI по PM2.5 — брейкпоинты EPA (редакция 2024 года).
// Станции WAQI отдают индекс AQI, датчики и модель — концентрацию в мкг/м³,
// поэтому переводим в обе стороны и дальше работаем с индексом.

type Breakpoint = { cLo: number; cHi: number; iLo: number; iHi: number };

const PM25: Breakpoint[] = [
  { cLo: 0, cHi: 9.0, iLo: 0, iHi: 50 },
  { cLo: 9.1, cHi: 35.4, iLo: 51, iHi: 100 },
  { cLo: 35.5, cHi: 55.4, iLo: 101, iHi: 150 },
  { cLo: 55.5, cHi: 125.4, iLo: 151, iHi: 200 },
  { cLo: 125.5, cHi: 225.4, iLo: 201, iHi: 300 },
  { cLo: 225.5, cHi: 325.4, iLo: 301, iHi: 500 },
];

/** Концентрация PM2.5 (мкг/м³) → индекс AQI. */
export function pm25ToAqi(c: number): number {
  if (!Number.isFinite(c) || c < 0) return 0;
  const t = Math.floor(c * 10) / 10; // EPA усекает до десятых
  const bp = PM25.find((b) => t <= b.cHi) ?? PM25[PM25.length - 1];
  const v = ((bp.iHi - bp.iLo) / (bp.cHi - bp.cLo)) * (Math.min(t, bp.cHi) - bp.cLo) + bp.iLo;
  return Math.round(Math.max(0, v));
}

/** Индекс AQI → концентрация PM2.5 (мкг/м³), обратная функция. */
export function aqiToPm25(aqi: number): number {
  if (!Number.isFinite(aqi) || aqi <= 0) return 0;
  const bp = PM25.find((b) => aqi <= b.iHi) ?? PM25[PM25.length - 1];
  const c = ((Math.min(aqi, bp.iHi) - bp.iLo) / (bp.iHi - bp.iLo)) * (bp.cHi - bp.cLo) + bp.cLo;
  return Math.round(c * 10) / 10;
}

/** Нормы РК для PM2.5, мкг/м³. */
export const PDK = {
  /** среднесуточная предельно допустимая концентрация */
  daily: 35,
  /** максимальная разовая */
  single: 160,
} as const;

export type LevelKey = "good" | "moderate" | "sensitive" | "unhealthy" | "very" | "hazardous";

export type Level = {
  key: LevelKey;
  label: string;
  /** до какого индекса включительно */
  max: number;
  color: string;
  advice: string;
};

export const LEVELS: Level[] = [
  { key: "good", label: "Хорошо", max: 50, color: "#34d399", advice: "Ограничений нет." },
  { key: "moderate", label: "Умеренно", max: 100, color: "#facc15", advice: "Чувствительным людям — меньше нагрузок на улице." },
  {
    key: "sensitive",
    label: "Вредно для чувствительных",
    max: 150,
    color: "#fb923c",
    advice: "Детям, пожилым и людям с болезнями лёгких и сердца — сократить время на улице.",
  },
  { key: "unhealthy", label: "Вредно", max: 200, color: "#f43f5e", advice: "Всем сократить пребывание на улице, школам — отменить прогулки." },
  { key: "very", label: "Очень вредно", max: 300, color: "#c084fc", advice: "Всем избегать улицы, закрыть окна, включить очистители." },
  { key: "hazardous", label: "Опасно", max: Infinity, color: "#e11d48", advice: "Чрезвычайная ситуация: оповестить население." },
];

export function levelOf(aqi: number): Level {
  return LEVELS.find((l) => aqi <= l.max) ?? LEVELS[LEVELS.length - 1];
}

/** С какого индекса открывается инцидент: «Вредно» и выше. */
export const INCIDENT_OPEN_AQI = 151;
/** Ниже какого индекса инцидент закрывается сам: вернулись в «Умеренно». */
export const INCIDENT_CLOSE_AQI = 100;
