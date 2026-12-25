import type { maplibregl } from "@/components/map/maplibre";
import { bearing, type LatLng } from "@/lib/geo";
import { metresBetween, segmentsNear, type Segment } from "@/lib/road-match";

// The road shapes the map has already loaded, to keep cars on the road (lib/road-match.ts): instant, and no positions
// leave the page.

/** Further out, the map only has simplified roads and leaves small ones out: a car would be put on the wrong one. GPS errors are too small to see there anyway. */
const MIN_ZOOM = 14;
/** after moving this far the map may show other roads, also without loading any */
const MOVED_M = 150;
const NOT_FOR_CARS = new Set(["path", "track", "pier", "rail", "transit", "ferry", "aerialway", "cable_car", "gondola"]);

export class Roads {
  private segments: Segment[] = [];
  private readAt = 0;
  private dirty = true;
  private source: string | null = null;
  private readFrom: LatLng | null = null;

  constructor(private map: maplibregl.Map) {
    map.on("sourcedata", (e) => {
      if (e.tile) this.dirty = true;
    });
  }

  private read() {
    if (this.map.getZoom() < MIN_ZOOM) {
      this.segments = [];
      this.dirty = true;
      return;
    }
    const center = this.map.getCenter();
    if (this.readFrom && metresBetween(this.readFrom, center) > MOVED_M) this.dirty = true;
    // tiles arrive in bursts, so re-read at most twice a second
    if (!this.dirty || performance.now() - this.readAt < 500) return;
    if (!this.source) {
      const layer = this.map.getStyle().layers.find((l) => "source-layer" in l && l["source-layer"] === "transportation");
      if (!layer || !("source" in layer) || typeof layer.source !== "string") return;
      this.source = layer.source;
    }
    this.readFrom = { lat: center.lat, lng: center.lng };
    this.readAt = performance.now();
    this.dirty = false;
    this.segments = [];
    for (const f of this.map.querySourceFeatures(this.source, { sourceLayer: "transportation" })) {
      if (NOT_FOR_CARS.has(String(f.properties.class))) continue;
      const g = f.geometry;
      const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      const oneway = Number(f.properties.oneway ?? 0);
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const p = { lng: line[i - 1][0], lat: line[i - 1][1] };
          const q = { lng: line[i][0], lat: line[i][1] };
          const [a, b] = oneway === -1 ? [q, p] : [p, q];
          this.segments.push({ a, b, heading: bearing(a, b), oneway: oneway !== 0 });
        }
      }
    }
  }

  near(p: LatLng): Segment[] {
    this.read();
    return segmentsNear(this.segments, p);
  }
}
