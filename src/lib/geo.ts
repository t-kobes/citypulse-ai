// Геометрия без зависимостей: попадание точки в полигон района и медиана.

type Ring = number[][];
type Geometry = { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };

/** Луч вправо: считаем пересечения с рёбрами кольца. */
function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lon: number, lat: number, rings: Ring[]): boolean {
  if (!inRing(lon, lat, rings[0])) return false;
  // остальные кольца — дыры
  return !rings.slice(1).some((hole) => inRing(lon, lat, hole));
}

export function contains(geometry: Geometry, lon: number, lat: number): boolean {
  return geometry.type === "Polygon"
    ? inPolygon(lon, lat, geometry.coordinates)
    : geometry.coordinates.some((poly) => inPolygon(lon, lat, poly));
}

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type { Geometry };
