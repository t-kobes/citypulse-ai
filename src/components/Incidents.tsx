import { CloudFog, Siren, TriangleAlert, CircleCheck } from "lucide-react";
import { levelOf } from "@/lib/aqi";
import type { IncidentWithDispatches } from "@/lib/db";
import { districtName } from "@/lib/districts";
import { SERVICES, serviceById } from "@/lib/services";
import { ago, formatTime, relativeHour } from "@/lib/time";
import { DispatchButton, DispatchStatusControl, FinishDrill } from "./Controls";
import { AqiBadge } from "./ui";

// Инциденты: превышение по станциям, прогноз смога и учения. У каждого — разбор и поручения службам.

const KIND = {
  pollution: { label: "Превышение", icon: TriangleAlert },
  forecast: { label: "Прогноз смога", icon: CloudFog },
  drill: { label: "Учения", icon: Siren },
} as const;

const RESOLVED_BY = { data: "воздух вернулся в норму", operator: "завершено оператором", expired: "время учений вышло" } as const;

export function Incidents({
  incidents,
  dbReady,
  failed,
  now,
}: {
  incidents: IncidentWithDispatches[];
  dbReady: boolean;
  failed: boolean;
  now: Date;
}) {
  if (!dbReady) {
    return <p className="px-5 py-10 text-center text-sm text-muted">Журнал инцидентов недоступен: база не подключена.</p>;
  }
  if (failed) {
    return (
      <p className="px-5 py-10 text-center text-sm text-muted">
        Журнал временно не отвечает. Страница обновится сама через пару минут.
      </p>
    );
  }

  const open = incidents.filter((i) => i.status === "open");
  const closed = incidents.filter((i) => i.status === "resolved");

  return (
    <div className="divide-y divide-line">
      {open.length === 0 && (
        <div className="flex items-start gap-3 px-4 py-6 sm:px-5">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-[#34d399]" aria-hidden />
          <div>
            <p className="font-medium">Активных инцидентов нет</p>
            <p className="mt-1 text-sm text-muted">
              Инцидент открывается сам, когда район уходит в «Вредно» (AQI выше 150). Чтобы проверить порядок действий, запустите учения.
            </p>
          </div>
        </div>
      )}
      {open.map((i) => (
        <IncidentCard key={i.id} incident={i} now={now} />
      ))}
      {closed.length > 0 && (
        <details className="group px-4 py-3 sm:px-5">
          <summary className="cursor-pointer list-none text-sm text-muted transition hover:text-ink">
            Закрыто за сутки: {closed.length} <span className="text-faint group-open:hidden">— показать</span>
          </summary>
          <ul className="mt-3 space-y-2">
            {closed.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  {KIND[i.kind].label} · {i.kind === "forecast" ? "Алматы" : districtName(i.district)}
                  <span className="text-faint"> · {i.resolved_by ? RESOLVED_BY[i.resolved_by] : "закрыт"}</span>
                </span>
                <span className="num shrink-0 text-xs text-faint">
                  {formatTime(i.opened_at)}–{i.resolved_at ? formatTime(i.resolved_at) : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function IncidentCard({ incident: i, now }: { incident: IncidentWithDispatches; now: Date }) {
  const kind = KIND[i.kind];
  const Icon = kind.icon;
  const level = levelOf(i.aqi);
  const a = i.analysis;
  const title = i.kind === "forecast" ? "Алматы" : `${districtName(i.district)} район`;

  // рекомендованные службы, затем те, что уже получили поручение не из рекомендаций
  const recommended = a?.actions ?? SERVICES.filter((s) => i.aqi >= s.fromAqi).map((s) => ({ service: s.id, text: s.defaultAction }));
  const rows = [
    ...recommended,
    ...i.city_dispatches.filter((d) => !recommended.some((r) => r.service === d.service)).map((d) => ({ service: d.service, text: d.message })),
  ];

  return (
    <article className="rise px-4 py-4 sm:px-5" style={{ boxShadow: `inset 3px 0 0 ${i.kind === "drill" ? "#c084fc" : level.color}` }}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide" style={{ color: i.kind === "drill" ? "#c084fc" : level.color }}>
            <Icon className="size-3.5" aria-hidden /> {kind.label}
          </p>
          <h3 className="mt-1 text-lg font-semibold">{title}</h3>
          <p className="mt-0.5 text-xs text-faint">
            {i.kind === "forecast" && i.window_start
              ? `ожидается ${relativeHour(i.window_start, now)}`
              : `открыт ${ago(i.opened_at, now)}`}
            {i.peak_aqi > i.aqi && i.kind !== "forecast" ? ` · пик ${i.peak_aqi}` : ""}
            {i.kind === "drill" && i.expires_at ? ` · до ${formatTime(i.expires_at)}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <AqiBadge aqi={i.aqi} size="lg" />
          <span className="num text-xs text-muted">{i.pm25} мкг/м³</span>
        </div>
      </header>

      {a && (
        <div className="mt-3 space-y-2.5 text-sm">
          <p className="leading-relaxed">{a.summary}</p>
          {a.causes.length > 0 && (
            <ul className="space-y-1 text-muted">
              {a.causes.map((c) => (
                <li key={c} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-faint" />
                  {c}
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted">{a.outlook}</p>
          <p className="text-[11px] text-faint">{a.source === "ai" ? "Разбор сформирован ИИ по данным станций, погоды и прогноза" : "Разбор по правилам ситуационного центра"}</p>
        </div>
      )}

      <div className="mt-4">
        <h4 className="text-xs font-medium uppercase tracking-wide text-faint">Поручения службам</h4>
        <ul className="mt-2 space-y-2">
          {rows.map((r) => {
            const service = serviceById(r.service);
            const sent = i.city_dispatches.find((d) => d.service === r.service);
            return (
              <li key={r.service} className="flex flex-col gap-2 rounded-xl border border-line bg-panel-2/50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{service?.name ?? r.service}</p>
                  <p className="mt-0.5 text-[13px] leading-snug text-muted">{sent?.message ?? r.text}</p>
                </div>
                {sent ? <DispatchStatusControl id={sent.id} status={sent.status} /> : <DispatchButton incident={i.id} service={r.service} />}
              </li>
            );
          })}
        </ul>
      </div>

      {i.kind === "drill" && (
        <div className="mt-3 flex justify-end">
          <FinishDrill incident={i.id} />
        </div>
      )}
    </article>
  );
}
