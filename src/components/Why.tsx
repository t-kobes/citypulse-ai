import { Thermometer, Wind, Layers, Flame } from "lucide-react";
import { factors, type Weather } from "@/lib/weather";

// Почему сегодня такой воздух: погода, которая держит или разгоняет смог.

export function Why({ weather, now }: { weather: Weather | null; now: Date }) {
  if (!weather) return <p className="px-5 py-8 text-sm text-muted">Нет данных о погоде.</p>;

  const list = factors(weather, now);
  const bad = list.filter((f) => f.worsens).length;
  const verdict =
    bad >= 3
      ? "Погода запирает смог над городом."
      : bad === 2
        ? "Погода мешает воздуху очищаться."
        : list.some((f) => f.key === "wind")
          ? "Ветер помогает проветривать город."
          : "Погода нейтральна — всё решают выбросы.";

  const stats = [
    { icon: Wind, label: "Ветер", value: `${Math.round(weather.windKmh)} км/ч` },
    { icon: Thermometer, label: "Земля / 1,5 км", value: `${signed(weather.tempC)} / ${signed(weather.temp850C)}` },
    { icon: Layers, label: "Потолок смога", value: `${Math.round(weather.boundaryLayerM)} м` },
  ];

  return (
    <div className="space-y-4 px-4 py-4 sm:px-5">
      <p className="text-[15px] font-medium">{verdict}</p>

      <dl className="grid grid-cols-3 gap-2">
        {stats.map(({ icon: Icon, label, value }) => (
          <div key={label} className="rounded-xl border border-line bg-panel-2/60 px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] text-faint">
              <Icon className="size-3.5" aria-hidden /> {label}
            </dt>
            <dd className="num mt-1 text-[15px] font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {list.length > 0 && (
        <ul className="space-y-2.5">
          {list.map((f) => (
            <li key={f.key} className="flex gap-2.5 text-sm">
              {f.key === "heating" ? (
                <Flame className={`mt-0.5 size-4 shrink-0 ${f.worsens ? "text-[#fb923c]" : "text-[#34d399]"}`} aria-hidden />
              ) : (
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${f.worsens ? "bg-[#fb923c]" : "bg-[#34d399]"}`} />
              )}
              <span>
                <span className="font-medium">{f.label}.</span> <span className="text-muted">{f.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n)}°`;
