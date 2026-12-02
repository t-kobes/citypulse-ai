"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap, Marker } from "maplibre-gl";
import { levelOf } from "@/lib/aqi";
import { DISTRICT_GEOJSON, DISTRICTS } from "@/lib/districts";
import type { DistrictState, PlacedStation } from "@/lib/snapshot";
import { flowColor, flowRatio, type RoadFlow } from "@/lib/traffic";

// Карта на MapLibre и бесплатных тайлах OpenFreeMap: районы окрашены по индексу,
// станции — точками, у каждого района — метка с индексом.

type Props = { districts: DistrictState[]; stations: PlacedStation[]; roads: RoadFlow[] };

const STYLE = "https://tiles.openfreemap.org/styles/dark";
const CITY_BOUNDS: [[number, number], [number, number]] = [
  [76.74, 43.15],
  [77.12, 43.41],
];

function districtFeatures(districts: DistrictState[]) {
  return {
    ...DISTRICT_GEOJSON,
    features: DISTRICT_GEOJSON.features.map((f) => {
      const s = districts.find((d) => d.district === f.properties.id);
      return { ...f, properties: { ...f.properties, color: s ? levelOf(s.aqi).color : "#5b6782" } };
    }),
  } as GeoJSON.FeatureCollection;
}

function roadFeatures(roads: RoadFlow[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: roads
      .filter((r) => r.coords.length > 1)
      .map((r) => ({
        type: "Feature",
        geometry: { type: "LineString", coordinates: r.coords },
        properties: { name: r.name, speed: r.speed, color: flowColor(flowRatio(r)) },
      })),
  };
}

function stationFeatures(stations: PlacedStation[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: stations.map((s) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [s.lon, s.lat] },
      properties: { name: s.name, aqi: s.aqi, pm25: s.pm25, color: levelOf(s.aqi).color },
    })),
  };
}

export function CityMap({ districts, stations, roads }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // карта создаётся один раз; данные обновляет второй эффект
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        if (cancelled || !box.current) return;
        // воркер лежит в public/ — его кладёт scripts/copy-maplibre-worker.mjs
        ml.setWorkerUrl(`/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
        const m = new ml.Map({
          container: box.current,
          style: STYLE,
          bounds: CITY_BOUNDS,
          fitBoundsOptions: { padding: 16 },
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        m.touchZoomRotate.disableRotation();
        m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        map.current = m;

        m.on("load", () => {
          m.addSource("districts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          m.addLayer({ id: "district-fill", type: "fill", source: "districts", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.16 } });
          m.addLayer({
            id: "district-line",
            type: "line",
            source: "districts",
            paint: { "line-color": ["get", "color"], "line-width": 1.4, "line-opacity": 0.85 },
          });
          m.addSource("roads", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          m.addLayer({
            id: "road-line",
            type: "line",
            source: "roads",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 14, 5], "line-opacity": 0.9 },
          });
          m.addSource("stations", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          m.addLayer({
            id: "station-dot",
            type: "circle",
            source: "stations",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 14, 7],
              "circle-color": ["get", "color"],
              "circle-stroke-color": "#070b14",
              "circle-stroke-width": 1.5,
            },
          });

          const popup = new ml.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
          m.on("mouseenter", "station-dot", (e) => {
            m.getCanvas().style.cursor = "pointer";
            const f = e.features?.[0];
            if (!f || f.geometry.type !== "Point") return;
            const p = f.properties as { name: string; aqi: number; pm25: number };
            popup
              .setLngLat(f.geometry.coordinates as [number, number])
              .setHTML(
                `<div style="font-size:12px;color:#8b98ae">${p.name}</div><div style="font-size:15px;font-weight:600">AQI ${p.aqi} · ${p.pm25} мкг/м³</div>`,
              )
              .addTo(m);
          });
          m.on("mouseleave", "station-dot", () => {
            m.getCanvas().style.cursor = "";
            popup.remove();
          });
          m.on("mousemove", "road-line", (e) => {
            m.getCanvas().style.cursor = "pointer";
            const p = e.features?.[0]?.properties as { name: string; speed: number } | undefined;
            if (!p) return;
            popup
              .setLngLat(e.lngLat)
              .setHTML(`<div style="font-size:12px;color:#8b98ae">${p.name}</div><div style="font-size:15px;font-weight:600">${p.speed} км/ч</div>`)
              .addTo(m);
          });
          m.on("mouseleave", "road-line", () => {
            m.getCanvas().style.cursor = "";
            popup.remove();
          });
          setReady(true);
        });
      } catch (e) {
        console.error("карта не загрузилась", e);
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    (m.getSource("districts") as GeoJSONSource).setData(districtFeatures(districts));
    (m.getSource("stations") as GeoJSONSource).setData(stationFeatures(stations));
    (m.getSource("roads") as GeoJSONSource).setData(roadFeatures(roads));

    // метки районов — обычные DOM-элементы: свой шрифт и цвета без глифов карты
    (async () => {
      const ml = await import("maplibre-gl");
      markers.current.forEach((mk) => mk.remove());
      markers.current = districts.map((d) => {
        const level = levelOf(d.aqi);
        const el = document.createElement("div");
        el.className = "pointer-events-none flex flex-col items-center leading-none";
        el.innerHTML = `<span class="num rounded-md px-1.5 py-0.5 text-[13px] font-semibold" style="background:#070b14e6;color:${level.color};box-shadow:inset 0 0 0 1px ${level.color}66">${d.aqi}</span><span class="mt-1 text-[11px] font-medium text-[#c9d4e5] [text-shadow:0_1px_3px_#000]">${d.name}</span>`;
        const anchor = DISTRICTS.find((x) => x.id === d.district)!.anchor;
        return new ml.Marker({ element: el }).setLngLat(anchor).addTo(m);
      });
    })();
  }, [ready, districts, stations, roads]);

  return (
    <div className="relative h-full min-h-[340px] overflow-hidden rounded-b-2xl">
      {/* позиция инлайном: CSS MapLibre ставит .maplibregl-map { position: relative } вне слоёв и перебивает утилиты */}
      <div ref={box} style={{ position: "absolute", inset: 0 }} />
      {!ready && !failed && <div className="absolute inset-0 animate-pulse bg-panel-2/60" />}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted">
          Карта не загрузилась. Данные по районам — в списке ниже.
        </div>
      )}
    </div>
  );
}
