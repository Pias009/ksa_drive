// A small 3D car built from map extrusions, so it needs no model file or 3D library. Sizes are in metres for a
// 4.6 m car; `scale` enlarges it so it stays readable at any zoom. Heading: degrees clockwise from north.

type Part = { x: number; y: number; w: number; l: number; base: number; top: number; color?: string; round?: number };

/** x = right of centre, y = forward of centre. Parts without a colour take the car's colour. */
const PARTS: Part[] = [
  // wheels
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ x: sx * 0.92, y: sy * 1.45, w: 0.34, l: 0.86, base: 0, top: 0.72, color: "#111827", round: 0.12 }))),
  { x: 0, y: 0, w: 1.94, l: 4.6, base: 0.34, top: 1.02, round: 0.5 }, // body
  { x: 0, y: -0.3, w: 1.72, l: 2.5, base: 1.02, top: 1.56, color: "#1e293b", round: 0.45 }, // windows
  { x: 0, y: -0.42, w: 1.6, l: 1.75, base: 1.56, top: 1.72, round: 0.4 }, // roof
  { x: -0.6, y: 2.27, w: 0.45, l: 0.14, base: 0.66, top: 0.88, color: "#fef9c3" }, // headlights
  { x: 0.6, y: 2.27, w: 0.45, l: 0.14, base: 0.66, top: 0.88, color: "#fef9c3" },
  { x: -0.6, y: -2.27, w: 0.45, l: 0.14, base: 0.66, top: 0.9, color: "#ef4444" }, // tail lights
  { x: 0.6, y: -2.27, w: 0.45, l: 0.14, base: 0.66, top: 0.9, color: "#ef4444" },
];

/** rectangle with cut corners, as [x, y] metres */
function outline({ x, y, w, l, round = 0 }: Part) {
  const a = w / 2;
  const b = l / 2;
  const r = Math.min(round, a, b);
  return [[-a + r, b], [a - r, b], [a, b - r], [a, -b + r], [a - r, -b], [-a + r, -b], [-a, -b + r], [-a, b - r], [-a + r, b]].map(([px, py]) => [x + px, y + py]);
}

export function carFeatures(id: string, pos: { lat: number; lng: number }, heading: number, color: string, scale: number): GeoJSON.Feature[] {
  const t = (heading * Math.PI) / 180;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const perLat = 111_320;
  const perLng = perLat * Math.cos((pos.lat * Math.PI) / 180);
  return PARTS.map((p) => ({
    type: "Feature",
    properties: { id, color: p.color ?? color, base: p.base * scale, top: p.top * scale },
    geometry: {
      type: "Polygon",
      coordinates: [outline(p).map(([x, y]) => [pos.lng + ((x * cos + y * sin) * scale) / perLng, pos.lat + ((y * cos - x * sin) * scale) / perLat])],
    },
  }));
}
