import { Car, Gauge } from "lucide-react";
import type { Live } from "@/lib/snapshot";
import { flowColor, flowRatio } from "@/lib/traffic";

// Дороги и вклад машин: скорость на магистралях (TomTom), NO₂ как маркер выхлопов
// и оценка доли транспорта в PM2.5.

const NO2_DAILY = 40; // среднесуточная ПДК РК для NO₂, мкг/м³

const num = (n: number) => String(n).replace(".", ",");

export function Transport({ traffic, no2, transport }: Pick<Live, "traffic" | "no2" | "transport">) {
  return (
    <div className="space-y-4 px-4 py-4 sm:px-5">
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-line bg-panel-2/60 px-3 py-2.5">
          <dt className="flex items-center gap-1.5 text-[11px] text-faint">
            <Gauge className="size-3.5" aria-hidden /> Средняя скорость
          </dt>
          <dd className="num mt-1 text-[15px] font-semibold">{traffic ? `${traffic.avgSpeed} км/ч` : "—"}</dd>
          <dd className="mt-0.5 text-[11px] text-faint">
            {traffic ? `без пробок ${traffic.avgFreeFlow} · загрузка ${Math.round(traffic.congestion * 100)}%` : "данные TomTom недоступны"}
          </dd>
        </div>
        <div className="rounded-xl border border-line bg-panel-2/60 px-3 py-2.5">
          <dt className="flex items-center gap-1.5 text-[11px] text-faint">
            <Car className="size-3.5" aria-hidden /> NO₂ — след выхлопов
          </dt>
          <dd className="num mt-1 text-[15px] font-semibold" style={no2 && no2.now > NO2_DAILY ? { color: "#fb923c" } : undefined}>
            {no2 ? `${num(no2.now)} мкг/м³` : "—"}
          </dd>
          <dd className="mt-0.5 text-[11px] text-faint">{no2 ? `норма ${NO2_DAILY} · обычно ${num(no2.weekMedian)}` : "модель недоступна"}</dd>
        </div>
      </dl>

      {transport && (
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm text-muted">Вклад машин в PM2.5 сейчас</p>
            <p className="num text-2xl font-semibold">≈ {transport.share}%</p>
          </div>
          <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-line">
            <div className="absolute inset-y-0 left-0 rounded-full bg-[#7dd3fc]/25" style={{ left: `${transport.low}%`, width: `${transport.high - transport.low}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-full bg-[#7dd3fc]" style={{ width: `${transport.share}%` }} />
          </div>
          <p className="num mt-1.5 text-xs text-faint">
            оценка {transport.low}–{transport.high}% · около {num(transport.pm25)} мкг/м³ из городского PM2.5
          </p>
          <p className="mt-2 text-[13px] leading-snug text-muted">Учтено: {transport.basis.join("; ")}.</p>
        </div>
      )}

      {traffic && (
        <ul className="space-y-1.5">
          {[...traffic.roads]
            .sort((a, b) => flowRatio(a) - flowRatio(b))
            .map((r) => {
              const ratio = flowRatio(r);
              return (
                <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-sm">
                  <span className="truncate">{r.name}</span>
                  <span className="num text-xs" style={{ color: flowColor(ratio) }}>
                    {r.speed} км/ч
                  </span>
                  <span className="col-span-2 mt-0.5 h-1 overflow-hidden rounded-full bg-line">
                    <span className="block h-full rounded-full" style={{ width: `${Math.round(ratio * 100)}%`, background: flowColor(ratio) }} />
                  </span>
                </li>
              );
            })}
        </ul>
      )}

      <p className="text-[11px] leading-snug text-faint">
        Это оценка, а не замер. Основа — весна 2020 года: когда машин на улицах почти не стало, PM2.5 в Алматы снизился на 21%, NO₂ — на 35%
        (Kerimray и др., 2020).
      </p>
    </div>
  );
}
