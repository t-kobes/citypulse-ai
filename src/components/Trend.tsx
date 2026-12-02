import { PDK } from "@/lib/aqi";
import type { ForecastPoint } from "@/lib/weather";

// Неделя назад и трое суток вперёд на одной оси: модель CAMS (средняя по районам)
// и, если накопилась, история станций из нашей базы. Линия — среднесуточная ПДК.

type Props = {
  model: ForecastPoint[];
  measured: { time: string; pm25: number }[];
  nowKey: string;
};

const W = 1000;
const H = 220;
const PAD = { l: 36, r: 12, t: 14, b: 26 };

export function Trend({ model, measured, nowKey }: Props) {
  if (model.length < 2) return <p className="px-5 py-10 text-center text-sm text-muted">Модель недоступна — график появится, когда вернётся связь.</p>;

  const times = model.map((p) => p.time);
  const t0 = Date.parse(times[0]);
  const t1 = Date.parse(times[times.length - 1]);
  const x = (time: string) => PAD.l + ((Date.parse(time) - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const max = Math.max(PDK.daily * 2, ...model.map((p) => p.pm25), ...measured.map((p) => p.pm25)) * 1.1;
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);

  const nowIdx = Math.max(0, times.indexOf(nowKey));
  const past = model.slice(0, nowIdx + 1);
  const future = model.slice(nowIdx);
  const line = (pts: { time: string; pm25: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.time).toFixed(1)},${y(p.pm25).toFixed(1)}`).join("");
  const area = `${line(past)}L${x(past[past.length - 1].time).toFixed(1)},${y(0)}L${x(past[0].time).toFixed(1)},${y(0)}Z`;

  const peak = future.reduce((a, b) => (b.pm25 > a.pm25 ? b : a), future[0]);
  const days = times.filter((t) => t.endsWith("T00:00"));
  // круглые деления шкалы; ПДК подписана отдельно, поэтому близкие к ней деления пропускаем
  const step = max > 200 ? 100 : max > 100 ? 50 : 20;
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, k) => k * step).filter(
    (v) => v < max && (v === 0 || Math.abs(v - PDK.daily) > step * 0.4),
  );

  return (
    <div className="px-2 pt-2 pb-3 sm:px-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="PM2.5 по городу: неделя истории и прогноз на трое суток">
        <defs>
          <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#7dd3fc" stopOpacity="0.28" />
            <stop offset="1" stopColor="#7dd3fc" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="rgb(148 163 184 / 0.1)" />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" className="num fill-faint text-[11px]">
              {v}
            </text>
          </g>
        ))}

        {days.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={PAD.t} y2={H - PAD.b} stroke="rgb(148 163 184 / 0.07)" />
            <text x={x(d) + 4} y={H - 8} className="num fill-faint text-[11px]">
              {Number(d.slice(8, 10))}.{d.slice(5, 7)}
            </text>
          </g>
        ))}

        <line x1={PAD.l} x2={W - PAD.r} y1={y(PDK.daily)} y2={y(PDK.daily)} stroke="#fb923c" strokeDasharray="5 5" strokeOpacity="0.8" />
        <text x={W - PAD.r} y={y(PDK.daily) - 6} textAnchor="end" className="fill-[#fb923c] text-[11px]">
          ПДК РК, сутки — {PDK.daily}
        </text>

        <path d={area} fill="url(#trend-fill)" />
        <path d={line(past)} fill="none" stroke="#7dd3fc" strokeWidth="2" strokeLinejoin="round" />
        <path d={line(future)} fill="none" stroke="#7dd3fc" strokeWidth="2" strokeDasharray="4 4" strokeOpacity="0.85" />
        {measured.length > 2 && <path d={line(measured)} fill="none" stroke="#f8fafc" strokeWidth="1.6" strokeOpacity="0.9" />}

        <line x1={x(nowKey)} x2={x(nowKey)} y1={PAD.t} y2={H - PAD.b} stroke="#e6edf7" strokeOpacity="0.5" />
        <text x={x(nowKey) + 5} y={PAD.t + 10} className="fill-ink text-[11px] font-medium">
          сейчас
        </text>

        {peak && peak.pm25 > PDK.daily && (
          <g>
            <circle cx={x(peak.time)} cy={y(peak.pm25)} r="4" fill="#f43f5e" />
            <text x={x(peak.time)} y={y(peak.pm25) - 9} textAnchor="middle" className="num fill-[#f43f5e] text-[11px] font-semibold">
              пик {Math.round(peak.pm25)}
            </text>
          </g>
        )}
      </svg>
      <div className="flex flex-wrap gap-x-5 gap-y-1 px-2 pt-1 text-xs text-muted sm:px-0">
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-5 bg-accent" /> модель CAMS, мкг/м³
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0 w-5 border-t-2 border-dashed border-accent" /> прогноз
        </span>
        {measured.length > 2 && (
          <span className="inline-flex items-center gap-2">
            <span className="h-0.5 w-5 bg-ink" /> станции, среднее по районам со станциями
          </span>
        )}
      </div>
      <p className="px-2 pt-2 text-[11px] leading-snug text-faint sm:px-0">
        Модель CAMS считает воздух ячейками около 40 км: она показывает фон и тренд по городу и сглаживает локальные пики. Точные значения по
        районам — у станций, их история копится в базе с 2 декабря 2026 года.
      </p>
    </div>
  );
}
