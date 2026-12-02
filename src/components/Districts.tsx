import { levelOf, PDK } from "@/lib/aqi";
import type { DistrictState } from "@/lib/snapshot";
import { AqiBadge } from "./ui";

// Районы от худшего к лучшему: индекс, превышение нормы и откуда цифра.

export function Districts({ districts }: { districts: DistrictState[] }) {
  const sorted = [...districts].sort((a, b) => b.aqi - a.aqi);
  const maxPm = Math.max(PDK.daily * 2, ...sorted.map((d) => d.pm25));

  return (
    <ul className="divide-y divide-line">
      {sorted.map((d) => {
        const level = levelOf(d.aqi);
        const ratio = d.pm25 / PDK.daily;
        return (
          <li key={d.district} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 sm:px-5">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="truncate font-medium">{d.name}</span>
                <span className="shrink-0 text-xs text-faint">
                  {d.source === "stations" ? `${d.stations} ${plural(d.stations, "станция", "станции", "станций")}` : "модель"}
                </span>
              </div>
            </div>
            <AqiBadge aqi={d.aqi} />
            <div className="col-span-2 flex items-center gap-3">
              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (d.pm25 / maxPm) * 100)}%`, background: level.color }} />
                <div className="absolute inset-y-0 w-px bg-ink/50" style={{ left: `${(PDK.daily / maxPm) * 100}%` }} title="ПДК" />
              </div>
              <span className="num w-28 shrink-0 text-right text-xs text-muted">
                {d.pm25} мкг/м³{ratio >= 1.05 ? ` · ${ratio.toFixed(1).replace(".", ",")}×` : ""}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
