import { after, connection } from "next/server";
import { Assistant } from "@/components/Assistant";
import { CityMap } from "@/components/CityMap";
import { AutoRefresh, DrillControl } from "@/components/Controls";
import { Districts } from "@/components/Districts";
import { Header } from "@/components/Header";
import { Incidents } from "@/components/Incidents";
import { Summary } from "@/components/Summary";
import { Transport } from "@/components/Transport";
import { Trend } from "@/components/Trend";
import { Panel } from "@/components/ui";
import { Why } from "@/components/Why";
import { collect } from "@/lib/collect";
import { cityHourly, dbReady, recentIncidents } from "@/lib/db";
import { DISTRICTS } from "@/lib/districts";
import { takeLive } from "@/lib/snapshot";
import { almatyHour } from "@/lib/time";

export default async function Page() {
  await connection();
  const now = new Date();

  // живые данные кешируются на 10 минут — сотня зрителей не превратится в сотню запросов к API
  const [live, journal, hourly] = await Promise.all([
    takeLive(600),
    // сбой журнала не должен выглядеть как «инцидентов нет» — отдаём признак ошибки
    dbReady
      ? recentIncidents().then(
          (list) => ({ ok: true, list }),
          (e) => {
            console.error("журнал инцидентов:", e);
            return { ok: false, list: [] };
          },
        )
      : Promise.resolve({ ok: false, list: [] }),
    dbReady ? cityHourly().catch(() => []) : Promise.resolve([]),
  ]);
  const incidents = journal.list;

  // страховка на случай, если pg_cron пропустил запуск: досбор после ответа
  after(async () => {
    try {
      await collect();
    } catch (e) {
      console.error("collect after render:", e);
    }
  });

  const nowKey = almatyHour(now);
  const openCount = incidents.filter((i) => i.status === "open").length;
  const measured = hourly.map((h) => ({ time: almatyHour(new Date(h.hour)), pm25: Number(h.pm25) }));

  return (
    <main className="mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-5 sm:px-6 lg:py-6">
      <AutoRefresh />
      <Assistant />
      <Header provider={live.provider} takenAt={live.takenAt} now={now} />
      <Summary districts={live.districts} stations={live.stations.length} incidents={openCount} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(380px,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Карта районов" aside={<span className="text-xs text-faint">цвет — индекс AQI по PM2.5</span>} className="flex h-[440px] flex-col lg:h-[520px]">
            <div className="min-h-0 flex-1">
              <CityMap districts={live.districts} stations={live.stations} roads={live.traffic?.roads ?? []} />
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Районы">
              <Districts districts={live.districts} />
            </Panel>
            <div className="flex min-w-0 flex-col gap-4">
              <Panel title="Почему такой воздух">
                <Why weather={live.weather} now={now} />
              </Panel>
              <Panel title="Дороги и транспорт">
                <Transport traffic={live.traffic} no2={live.no2} transport={live.transport} />
              </Panel>
            </div>
          </div>
        </div>

        <Panel
          title="Инциденты"
          aside={dbReady ? <DrillControl districts={DISTRICTS.map((d) => ({ id: d.id, name: d.name }))} /> : undefined}
          className="order-first self-start xl:sticky xl:top-5 xl:order-none"
        >
          <Incidents incidents={incidents} dbReady={dbReady} failed={dbReady && !journal.ok} now={now} />
        </Panel>
      </div>

      <Panel title="PM2.5 по городу" aside={<span className="text-xs text-faint">неделя истории и 3 дня прогноза</span>}>
        <Trend model={live.series} measured={measured} nowKey={nowKey} />
      </Panel>

      <footer className="flex flex-wrap items-center justify-between gap-3 pt-2 pb-4 text-xs text-faint">
        <span>
          Данные: WAQI (Казгидромет, AirKaz, посольство США), Sensor.Community, Open-Meteo / CAMS. Карта © OpenStreetMap, OpenFreeMap.
        </span>
        <a href="https://github.com/t-kobes/citypulse-ai" className="transition hover:text-ink">
          Код на GitHub
        </a>
      </footer>
    </main>
  );
}
