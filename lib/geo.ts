// Lightweight geo helpers: no maps API.

export type LatLng = { lat: number; lng: number };

const R = 6371; // km

const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Straight-line length of a path through the given points. */
export function pathKm(points: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversineKm(points[i - 1], points[i]);
  return total;
}

// Local equirectangular projection (km) around a reference latitude.
function project(p: LatLng, refLat: number) {
  return { x: rad(p.lng) * R * Math.cos(rad(refLat)), y: rad(p.lat) * R };
}

/**
 * Distance from point to a polyline, plus how far along the polyline (km)
 * the closest point is. Used to check if a pickup/drop-off lies on a driver's route
 * and in the right direction.
 */
export function pointToPolyline(p: LatLng, line: LatLng[]): { distanceKm: number; alongKm: number } {
  if (line.length === 0) return { distanceKm: Infinity, alongKm: 0 };
  if (line.length === 1) return { distanceKm: haversineKm(p, line[0]), alongKm: 0 };
  const refLat = line[0].lat;
  const P = project(p, refLat);
  let best = { distanceKm: Infinity, alongKm: 0 };
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const A = project(line[i - 1], refLat);
    const B = project(line[i], refLat);
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2));
    const cx = A.x + t * dx;
    const cy = A.y + t * dy;
    const d = Math.hypot(P.x - cx, P.y - cy);
    const segLen = Math.sqrt(len2);
    if (d < best.distanceKm) best = { distanceKm: d, alongKm: walked + t * segLen };
    walked += segLen;
  }
  return best;
}

/** Compass direction from a to b in degrees (0 = north, 90 = east). */
export function bearing(a: LatLng, b: LatLng): number {
  const dLng = rad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The part of a line between two distances (km) from its start. */
export function cutLine(line: LatLng[], fromKm: number, toKm = Infinity): LatLng[] {
  const out: LatLng[] = [];
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const len = haversineKm(a, b);
    const at = (km: number) => {
      const t = len === 0 ? 0 : (km - walked) / len;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    };
    if (walked + len > fromKm) {
      if (!out.length) out.push(fromKm > walked ? at(fromKm) : a);
      if (walked + len >= toKm) {
        out.push(at(toKm));
        return out;
      }
      out.push(b);
    }
    walked += len;
  }
  return out;
}

export function normalizePlaceName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(al|el|ar|as|ash|at|ad)[\s-]/g, "al ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Saudi Arabia is UTC+3 all year (no DST). */
export function ksaClock(date: Date = new Date()) {
  const k = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const hh = String(k.getUTCHours()).padStart(2, "0");
  const mm = String(k.getUTCMinutes()).padStart(2, "0");
  return { day: k.getUTCDay(), hhmm: `${hh}:${mm}` };
}

export function inTimeWindow(hhmm: string, start: string, end: string): boolean {
  if (start <= end) return hhmm >= start && hhmm <= end;
  return hhmm >= start || hhmm <= end; // crosses midnight
}
