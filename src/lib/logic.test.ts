import assert from "node:assert/strict";
import { test } from "node:test";
import { aqiToPm25, levelOf, pm25ToAqi } from "./aqi.ts";
import { districtAt } from "./districts.ts";
import { median } from "./geo.ts";
import { plan, type OpenIncident } from "./rules.ts";
import { factors, isHeatingSeason, smogWindow } from "./weather.ts";

test("AQI по брейкпоинтам EPA 2024", () => {
  assert.equal(pm25ToAqi(0), 0);
  assert.equal(pm25ToAqi(9.0), 50);
  assert.equal(pm25ToAqi(35.4), 100);
  assert.equal(pm25ToAqi(55.5), 151);
  assert.equal(pm25ToAqi(125.4), 200);
  assert.equal(pm25ToAqi(400), 500);
});

test("обратный перевод AQI → PM2.5 сходится", () => {
  for (const c of [5, 20, 40, 80, 150, 260]) {
    assert.ok(Math.abs(aqiToPm25(pm25ToAqi(c)) - c) < 1.5, `c=${c}`);
  }
});

test("уровни по индексу", () => {
  assert.equal(levelOf(42).key, "good");
  assert.equal(levelOf(100).key, "moderate");
  assert.equal(levelOf(151).key, "unhealthy");
  assert.equal(levelOf(420).key, "hazardous");
});

test("точка попадает в свой район", () => {
  assert.equal(districtAt(76.954, 43.262), "medeu"); // Зелёный базар
  assert.equal(districtAt(77.08, 43.13), "medeu"); // Шымбулак
  assert.equal(districtAt(77.04, 43.352), "turksib"); // аэропорт
  assert.equal(districtAt(76.89, 43.2), "bostandyk"); // Розыбакиева
  assert.equal(districtAt(75.0, 43.0), null);
});

test("медиана", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.ok(Number.isNaN(median([])));
});

const now = new Date("2026-12-02T20:00:00+05:00");

test("инцидент открывается с «Вредно» и не дублируется", () => {
  const p = plan(
    [
      { district: "medeu", aqi: 180 },
      { district: "almaly", aqi: 120 },
    ],
    [],
    now,
  );
  assert.deepEqual(p.open.map((r) => r.district), ["medeu"]);

  const open: OpenIncident[] = [{ id: "a", kind: "pollution", district: "medeu", peak_aqi: 180, expires_at: null }];
  const again = plan([{ district: "medeu", aqi: 210 }], open, now);
  assert.equal(again.open.length, 0);
  assert.deepEqual(again.bump, [{ id: "a", peak: 210 }]);
});

test("гистерезис: закрываем только после возврата в «Умеренно»", () => {
  const open: OpenIncident[] = [{ id: "a", kind: "pollution", district: "medeu", peak_aqi: 180, expires_at: null }];
  assert.equal(plan([{ district: "medeu", aqi: 130 }], open, now).resolve.length, 0);
  assert.deepEqual(plan([{ district: "medeu", aqi: 95 }], open, now).resolve, [{ id: "a", by: "data" }]);
});

test("учения истекают сами", () => {
  const drill: OpenIncident = { id: "d", kind: "drill", district: "auezov", peak_aqi: 230, expires_at: "2026-12-02T14:30:00Z" };
  assert.deepEqual(plan([], [drill], now).resolve, [{ id: "d", by: "expired" }]);
});

test("погодные факторы смога", () => {
  const winterNight = factors({ time: "", windKmh: 3, tempC: -8, temp850C: -4, boundaryLayerM: 40 }, now);
  assert.deepEqual(
    winterNight.map((f) => f.key),
    ["calm", "inversion", "lowMixing", "heating"],
  );
  const windyDay = factors({ time: "", windKmh: 22, tempC: 20, temp850C: 12, boundaryLayerM: 1500 }, new Date("2026-07-01"));
  assert.deepEqual(windyDay.map((f) => f.key), ["wind"]);
});

test("отопительный сезон", () => {
  assert.ok(isHeatingSeason(new Date("2026-12-02")));
  assert.ok(isHeatingSeason(new Date("2026-10-15")));
  assert.ok(!isHeatingSeason(new Date("2026-04-16")));
  assert.ok(!isHeatingSeason(new Date("2026-07-01")));
});

test("окно смога в прогнозе", () => {
  const pts = [30, 50, 60, 90, 70, 40, 80].map((pm25, h) => ({ time: `2026-12-02T${18 + h}:00`, pm25 }));
  assert.deepEqual(smogWindow(pts), { start: "2026-12-02T20:00", end: "2026-12-02T22:00", peakPm25: 90 });
  assert.equal(smogWindow(pts.map((p) => ({ ...p, pm25: 10 }))), null);
});

test("сводка по дорогам и загруженность", async () => {
  const { summarize, flowRatio } = await import("./traffic.ts");
  const s = summarize([
    { id: "a", name: "A", speed: 30, freeFlow: 60, coords: [] },
    { id: "b", name: "B", speed: 50, freeFlow: 60, coords: [] },
    { id: "c", name: "C", speed: 0, freeFlow: 0, coords: [] },
  ]);
  assert.equal(s?.avgSpeed, 40);
  assert.equal(s?.avgFreeFlow, 60);
  assert.equal(s?.congestion, 0.33);
  assert.equal(s?.roads.length, 2);
  assert.equal(summarize([]), null);
  assert.equal(flowRatio({ speed: 90, freeFlow: 60 }), 1);
});

test("оценка вклада транспорта", async () => {
  const { transportShare } = await import("./traffic.ts");
  // зимой без пробок и при обычном NO₂ — ниже базы, летом в пробку — выше
  const winterCalm = transportShare({ congestion: 0, hour: 14, heating: true, no2Ratio: 1 });
  const summerJam = transportShare({ congestion: 0.6, hour: 18, heating: false, no2Ratio: 1.3 });
  assert.ok(winterCalm.share < 21, `зима ${winterCalm.share}`);
  assert.ok(summerJam.share > 30, `лето ${summerJam.share}`);
  assert.ok(winterCalm.low < winterCalm.share && winterCalm.share < winterCalm.high);
  // без данных о дорогах работает поправка по часу суток
  const night = transportShare({ congestion: null, hour: 3, heating: true, no2Ratio: null });
  const rush = transportShare({ congestion: null, hour: 8, heating: true, no2Ratio: null });
  assert.ok(night.share < rush.share);
  assert.ok(rush.basis.includes("час пик"));
});
