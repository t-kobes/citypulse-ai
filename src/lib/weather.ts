// Почему смог: погодные факторы, которые запирают выбросы над Алматы.
// Город лежит в котловине у гор, поэтому решают штиль, инверсия и высота слоя перемешивания.

export type Weather = {
  /** локальное время Алматы, ISO без зоны */
  time: string;
  windKmh: number;
  tempC: number;
  /** температура на уровне 850 гПа — около 1,5 км над морем, ~700 м над городом */
  temp850C: number;
  /** высота слоя перемешивания, м — до неё поднимаются выбросы */
  boundaryLayerM: number;
};

export type FactorKey = "calm" | "inversion" | "lowMixing" | "heating" | "wind";

export type Factor = {
  key: FactorKey;
  label: string;
  detail: string;
  /** true — фактор ухудшает воздух, false — помогает */
  worsens: boolean;
};

const fmt = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n)}°`;

export function isHeatingSeason(date: Date): boolean {
  // отопительный сезон в Алматы — с 15 октября по 15 апреля
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return m > 10 || m < 4 || (m === 10 && d >= 15) || (m === 4 && d <= 15);
}

export function factors(w: Weather, date: Date): Factor[] {
  const out: Factor[] = [];
  const wind = Math.round(w.windKmh);

  if (w.windKmh < 7) {
    out.push({ key: "calm", label: "Штиль", detail: `Ветер ${wind} км/ч — дыму некуда уходить из котловины.`, worsens: true });
  } else if (w.windKmh >= 15) {
    out.push({ key: "wind", label: "Ветер", detail: `Ветер ${wind} км/ч выдувает смог из города.`, worsens: false });
  }

  // в норме на 700 м выше города холоднее на 4–5°; если почти так же тепло или теплее — инверсия
  if (w.temp850C >= w.tempC - 1) {
    out.push({
      key: "inversion",
      label: "Инверсия",
      detail: `На высоте ${fmt(w.temp850C)}, у земли ${fmt(w.tempC)}: тёплый слой накрывает город как крышка.`,
      worsens: true,
    });
  }

  if (w.boundaryLayerM < 300) {
    out.push({
      key: "lowMixing",
      label: "Низкий слой перемешивания",
      detail: `Выбросы поднимаются всего на ${Math.round(w.boundaryLayerM)} м и остаются у земли.`,
      worsens: true,
    });
  }

  if (isHeatingSeason(date)) {
    out.push({
      key: "heating",
      label: "Отопительный сезон",
      detail: "ТЭЦ на угле и печное отопление частного сектора — главные источники зимнего смога.",
      worsens: true,
    });
  }

  return out;
}

export type ForecastPoint = { time: string; pm25: number };

export type SmogWindow = { start: string; end: string; peakPm25: number };

/**
 * Первое окно, когда прогноз PM2.5 держится на уровне «Вредно» и выше (≥ 55,5 мкг/м³).
 * points — почасовой прогноз начиная с текущего часа.
 */
export function smogWindow(points: ForecastPoint[], threshold = 55.5): SmogWindow | null {
  const start = points.findIndex((p) => p.pm25 >= threshold);
  if (start === -1) return null;
  let end = start;
  let peak = points[start].pm25;
  while (end + 1 < points.length && points[end + 1].pm25 >= threshold) {
    end++;
    peak = Math.max(peak, points[end].pm25);
  }
  return { start: points[start].time, end: points[end].time, peakPm25: Math.round(peak * 10) / 10 };
}
