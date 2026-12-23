import { bearingDeg, haversineKm } from "@/lib/geo";

export type Pt = { lat: number; lng: number };

/**
 * The way along the roads from a to b (same point twice = the nearest spot on a road). GPS is often a few metres
 * inside a building, so cars are only ever drawn on this. If routing is unavailable, the raw points are used.
 */
export async function roadPath(a: Pt, b: Pt): Promise<Pt[]> {
  try {
    const res = await fetch(`/api/route?pts=${a.lat},${a.lng};${b.lat},${b.lng}`);
    const coords = ((await res.json()) as { coords?: [number, number][] }).coords;
    if (!coords?.length) return [a, b];
    const path = coords.map(([lat, lng]) => ({ lat, lng }));
    // a one-way street or GPS jitter can make the route loop round the block: then just slide between the ends
    return length(path) > haversineKm(a, b) * 2.5 + 0.15 ? [path[0], path[path.length - 1]] : path;
  } catch {
    return [a, b];
  }
}

const length = (path: Pt[]) => path.slice(1).reduce((sum, p, i) => sum + haversineKm(path[i], p), 0);

/** Position and road direction a fraction k (0–1) of the way along the path. */
export function along(path: Pt[], k: number): { pos: Pt; heading: number | null } {
  let left = length(path) * k;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const km = haversineKm(a, b);
    if (km > 0 && (left <= km || i === path.length - 1)) {
      const f = Math.min(1, left / km);
      return { pos: { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }, heading: bearingDeg(a, b) };
    }
    left -= km;
  }
  return { pos: path[path.length - 1], heading: null };
}
