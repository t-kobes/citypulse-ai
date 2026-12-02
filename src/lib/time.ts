// Всё время в интерфейсе — алматинское. Open-Meteo отдаёт локальные часы без зоны,
// поэтому сравниваем строки вида «2026-12-02T19:00».

export const TZ = "Asia/Almaty";

const parts = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** «2026-12-02T19:00» — текущий час по Алматы. */
export function almatyHour(date = new Date()): string {
  const s = parts.format(date); // «2026-12-02 19:42»
  return `${s.slice(0, 10)}T${s.slice(11, 13)}:00`;
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );
}

/** «сегодня в 19:00», «завтра в 07:00» для локального часа Open-Meteo. */
export function relativeHour(localHour: string, now = new Date()): string {
  const today = almatyHour(now).slice(0, 10);
  const tomorrow = almatyHour(new Date(now.getTime() + 86_400_000)).slice(0, 10);
  const day = localHour.slice(0, 10);
  const time = localHour.slice(11, 16);
  if (day === today) return `сегодня в ${time}`;
  if (day === tomorrow) return `завтра в ${time}`;
  const [, m, d] = day.split("-");
  return `${Number(d)}.${m} в ${time}`;
}

export function ago(iso: string, now = new Date()): string {
  const min = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "только что";
  if (min < 60) return `${min} мин назад`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} ч назад` : formatDateTime(iso);
}
