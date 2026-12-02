// Дороги и вклад транспорта. Чистые функции: скорость с магистралей (TomTom) сводится
// в загруженность, а загруженность, NO₂ и час пик — в оценку доли машин в PM2.5.

export type Road = { id: string; name: string; /** [широта, долгота] точки на магистрали */ point: [number, number] };

// Магистрали, по которым город судит о пробках. Точка ставится на проезжую часть:
// TomTom возвращает сегмент дороги, ближайший к ней.
export const ROADS: Road[] = [
  { id: "al-farabi", name: "пр. Аль-Фараби", point: [43.2186, 76.9275] },
  { id: "abay", name: "пр. Абая", point: [43.2398, 76.9087] },
  { id: "tole-bi", name: "ул. Толе би", point: [43.2507, 76.9089] },
  { id: "raiymbek", name: "пр. Райымбека", point: [43.2697, 76.94] },
  { id: "dostyk", name: "пр. Достык", point: [43.2405, 76.9575] },
  { id: "seifullin", name: "пр. Сейфуллина", point: [43.2595, 76.9358] },
  { id: "sain", name: "ул. Саина", point: [43.236, 76.853] },
  { id: "ryskulov", name: "пр. Рыскулова", point: [43.286, 76.92] },
];

export type RoadFlow = {
  id: string;
  name: string;
  /** текущая скорость, км/ч */
  speed: number;
  /** скорость без пробок, км/ч */
  freeFlow: number;
  /** геометрия сегмента [долгота, широта] — для линии на карте */
  coords: [number, number][];
};

export type TrafficSummary = {
  avgSpeed: number;
  avgFreeFlow: number;
  /** 0 — свободно, 1 — стоим */
  congestion: number;
  roads: RoadFlow[];
};

export function summarize(roads: RoadFlow[]): TrafficSummary | null {
  const ok = roads.filter((r) => r.speed > 0 && r.freeFlow > 0);
  if (ok.length === 0) return null;
  const avgSpeed = ok.reduce((s, r) => s + r.speed, 0) / ok.length;
  const avgFreeFlow = ok.reduce((s, r) => s + r.freeFlow, 0) / ok.length;
  return {
    avgSpeed: Math.round(avgSpeed),
    avgFreeFlow: Math.round(avgFreeFlow),
    congestion: Math.round(Math.max(0, Math.min(1, 1 - avgSpeed / avgFreeFlow)) * 100) / 100,
    roads: ok,
  };
}

/** Насколько свободна дорога: доля от скорости без пробок. */
export function flowRatio(r: Pick<RoadFlow, "speed" | "freeFlow">): number {
  return r.freeFlow > 0 ? Math.max(0, Math.min(1, r.speed / r.freeFlow)) : 1;
}

export function flowColor(ratio: number): string {
  if (ratio >= 0.8) return "#34d399";
  if (ratio >= 0.6) return "#facc15";
  if (ratio >= 0.4) return "#fb923c";
  return "#f43f5e";
}

export type ShareInput = {
  /** загруженность 0..1 или null, если данных о дорогах нет */
  congestion: number | null;
  /** час по Алматы, 0..23 */
  hour: number;
  heating: boolean;
  /** NO₂ сейчас относительно медианы за неделю; null — нет данных */
  no2Ratio: number | null;
};

export type ShareEstimate = { share: number; low: number; high: number; basis: string[] };

/**
 * Оценка доли транспорта в PM2.5, %.
 * База — 21%: на столько упал PM2.5 в Алматы весной 2020 года, когда машин почти не было
 * (Kerimray et al., 2020). Дальше поправки: зимой отопление добавляет своё и доля машин ниже,
 * пробки и рост NO₂ — маркера выхлопов — её повышают. Это оценка, а не замер.
 */
export function transportShare(i: ShareInput): ShareEstimate {
  const basis: string[] = [];
  let k = i.heating ? 0.8 : 1.25;
  basis.push(i.heating ? "отопительный сезон: уголь даёт большую часть смога" : "без отопления машины — главный городской источник");

  if (i.congestion != null) {
    k *= 0.75 + 0.6 * i.congestion;
    basis.push(`загруженность дорог ${Math.round(i.congestion * 100)}%`);
  } else {
    const rush = (i.hour >= 7 && i.hour <= 10) || (i.hour >= 17 && i.hour <= 20);
    const night = i.hour >= 23 || i.hour <= 5;
    k *= rush ? 1.2 : night ? 0.6 : 1;
    basis.push(rush ? "час пик" : night ? "ночь: машин мало" : "обычный трафик по часу суток");
  }

  if (i.no2Ratio != null) {
    const r = Math.max(0.7, Math.min(1.4, i.no2Ratio));
    k *= r;
    basis.push(`NO₂ ${r >= 1 ? "выше" : "ниже"} обычного для недели в ${r.toFixed(1).replace(".", ",")} раза`);
  }

  const share = Math.round(Math.max(5, Math.min(50, 21 * k)));
  return { share, low: Math.max(3, share - 7), high: Math.min(60, share + 7), basis };
}
