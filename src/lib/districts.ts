import geo from "../data/districts.json" with { type: "json" };
import { contains, type Geometry } from "./geo.ts";

// Границы районов — OpenStreetMap (через Nominatim), упрощены до ~650 точек на весь город.

export type DistrictId = "alatau" | "almaly" | "auezov" | "bostandyk" | "zhetysu" | "medeu" | "nauryzbay" | "turksib";

export type District = {
  id: DistrictId;
  name: string;
  /** точка в жилой части района: подпись на карте и запрос к модели воздуха */
  anchor: [number, number];
};

// Центроиды Бостандыкского и Медеуского уходят в горы, поэтому опорные точки заданы вручную.
const ANCHORS: Record<DistrictId, [number, number]> = {
  alatau: [76.845, 43.29],
  almaly: [76.91, 43.252],
  auezov: [76.855, 43.226],
  bostandyk: [76.915, 43.215],
  zhetysu: [76.925, 43.3],
  medeu: [76.975, 43.245],
  nauryzbay: [76.8, 43.195],
  turksib: [76.985, 43.33],
};

type Feature = { properties: { id: DistrictId; name: string }; geometry: Geometry };
const features = (geo as unknown as { features: Feature[] }).features;

export const DISTRICTS: District[] = features.map((f) => ({
  id: f.properties.id,
  name: f.properties.name,
  anchor: ANCHORS[f.properties.id],
}));

export const DISTRICT_GEOJSON = geo;

export function districtName(id: string): string {
  return DISTRICTS.find((d) => d.id === id)?.name ?? "Алматы";
}

/** В каком районе точка. null — за пределами города. */
export function districtAt(lon: number, lat: number): DistrictId | null {
  return features.find((f) => contains(f.geometry, lon, lat))?.properties.id ?? null;
}
