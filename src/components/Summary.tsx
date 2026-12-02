import { levelOf, pm25ToAqi, PDK } from "@/lib/aqi";
import { median } from "@/lib/geo";
import type { DistrictState } from "@/lib/snapshot";
import { plural } from "./Districts";

// Верхняя строка: город одной цифрой, худший район, станции и инциденты.

export function Summary({ districts, stations, incidents }: { districts: DistrictState[]; stations: number; incidents: number }) {
  if (districts.length === 0) return null;

  const pm25 = Math.round(median(districts.map((d) => d.pm25)) * 10) / 10;
  const aqi = pm25ToAqi(pm25);
  const level = levelOf(aqi);
  const worst = districts.reduce((a, b) => (b.aqi > a.aqi ? b : a));
  const ratio = pm25 / PDK.daily;

  const cells = [
    {
      label: "Худший район",
      value: worst.name,
      note: `AQI ${worst.aqi} · ${levelOf(worst.aqi).label.toLowerCase()}`,
      color: levelOf(worst.aqi).color,
    },
    { label: "Станций в работе", value: String(stations), note: stations ? "внутри границ города" : "районы по модели CAMS" },
    {
      label: "Активные инциденты",
      value: String(incidents),
      note: incidents ? plural(incidents, "требует решения", "требуют решения", "требуют решения") : "всё спокойно",
      color: incidents ? "#f43f5e" : undefined,
    },
  ];

  return (
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
      <div className="relative col-span-2 overflow-hidden rounded-2xl border border-line bg-panel/80 px-5 py-4 lg:col-span-1">
        <div className="absolute inset-y-0 left-0 w-1" style={{ background: level.color }} />
        <p className="text-xs text-muted">Алматы сейчас</p>
        <div className="mt-1 flex items-end gap-3">
          <span className="num text-5xl leading-none font-semibold tracking-tight" style={{ color: level.color }}>
            {aqi}
          </span>
          <div className="pb-1">
            <p className="text-sm font-medium" style={{ color: level.color }}>
              {level.label}
            </p>
            <p className="num text-xs text-muted">
              PM2.5 {pm25} мкг/м³{ratio >= 1.05 ? ` — в ${ratio.toFixed(1).replace(".", ",")} раза выше нормы` : " — в пределах нормы"}
            </p>
          </div>
        </div>
      </div>
      {cells.map((c, k) => (
        <div key={c.label} className={`min-w-0 rounded-2xl border border-line bg-panel/80 px-4 py-3.5 sm:px-5 sm:py-4 ${k === 0 ? "col-span-2 lg:col-span-1" : ""}`}>
          <p className="text-xs text-muted">{c.label}</p>
          <p className="num mt-1.5 truncate text-2xl font-semibold" style={c.color ? { color: c.color } : undefined}>
            {c.value}
          </p>
          <p className="mt-0.5 truncate text-xs text-faint">{c.note}</p>
        </div>
      ))}
    </section>
  );
}
