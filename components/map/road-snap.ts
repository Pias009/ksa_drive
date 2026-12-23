import type { maplibregl } from "@/components/map/maplibre";
import { bearingDeg } from "@/lib/geo";

// Keeps cars on the road using the road shapes the map has already loaded: instant, and no positions leave the page.

export type Pt = { lat: number; lng: number };
type Segment = { a: Pt; b: Pt; heading: number; oneway: boolean };

const M_PER_DEG = 111_320;
/** GPS is rarely further off than this; beyond it the car really is off the mapped roads (e.g. a large car park) */
const MAX_M = 90;
const NOT_FOR_CARS = new Set(["path", "track", "pier", "rail", "transit", "ferry", "aerialway", "cable_car", "gondola"]);

const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export class Roads {
  private segments: Segment[] = [];
  private readAt = 0;
  private dirty = true;

  constructor(private map: maplibregl.Map) {
    map.on("sourcedata", (e) => {
      if (e.tile) this.dirty = true;
    });
  }

  private read() {
    // tiles arrive in bursts, so re-read at most twice a second
    if (!this.dirty || performance.now() - this.readAt < 500) return;
    const source = this.map.getStyle().layers.find((l) => "source-layer" in l && l["source-layer"] === "transportation");
    if (!source || !("source" in source) || typeof source.source !== "string") return;
    this.readAt = performance.now();
    this.dirty = false;
    this.segments = [];
    for (const f of this.map.querySourceFeatures(source.source, { sourceLayer: "transportation" })) {
      if (NOT_FOR_CARS.has(String(f.properties.class))) continue;
      const g = f.geometry;
      const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      const oneway = Number(f.properties.oneway ?? 0);
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const p = { lng: line[i - 1][0], lat: line[i - 1][1] };
          const q = { lng: line[i][0], lat: line[i][1] };
          const [a, b] = oneway === -1 ? [q, p] : [p, q];
          this.segments.push({ a, b, heading: bearingDeg(a, b), oneway: oneway !== 0 });
        }
      }
    }
  }

  /** Road pieces around a point, so the per-frame search below stays tiny. */
  near(p: Pt, metres = MAX_M * 2): Segment[] {
    this.read();
    const dLat = metres / M_PER_DEG;
    const dLng = dLat / Math.cos((p.lat * Math.PI) / 180);
    return this.segments.filter(
      ({ a, b }) =>
        Math.min(a.lat, b.lat) < p.lat + dLat && Math.max(a.lat, b.lat) > p.lat - dLat && Math.min(a.lng, b.lng) < p.lng + dLng && Math.max(a.lng, b.lng) > p.lng - dLng,
    );
  }
}

/**
 * The spot on the best matching road and its direction, or null if there is none near. With a known travel direction,
 * roads that run that way win over closer ones that don't (the right carriageway, not the side street being passed).
 */
export function snap(p: Pt, heading: number | null, segments: Segment[]): { pos: Pt; heading: number } | null {
  const kx = M_PER_DEG * Math.cos((p.lat * Math.PI) / 180);
  let best: { pos: Pt; heading: number } | null = null;
  let bestScore = Infinity;
  for (const s of segments) {
    const ax = (s.a.lng - p.lng) * kx;
    const ay = (s.a.lat - p.lat) * M_PER_DEG;
    const dx = (s.b.lng - s.a.lng) * kx;
    const dy = (s.b.lat - s.a.lat) * M_PER_DEG;
    const len2 = dx * dx + dy * dy;
    if (!len2) continue;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const metres = Math.hypot(ax + dx * t, ay + dy * t);
    if (metres > MAX_M) continue;
    let dir = s.heading;
    let off = 0;
    if (heading != null) {
      off = angle(heading, dir);
      if (!s.oneway && off > 90) {
        dir = (dir + 180) % 360;
        off = 180 - off;
      }
    }
    const score = metres + off * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = { pos: { lat: s.a.lat + (s.b.lat - s.a.lat) * t, lng: s.a.lng + (s.b.lng - s.a.lng) * t }, heading: dir };
    }
  }
  return best;
}

/** The point `metres` ahead of p. */
export function ahead(p: Pt, heading: number, metres: number): Pt {
  const r = (heading * Math.PI) / 180;
  return { lat: p.lat + (Math.cos(r) * metres) / M_PER_DEG, lng: p.lng + (Math.sin(r) * metres) / (M_PER_DEG * Math.cos((p.lat * Math.PI) / 180)) };
}
