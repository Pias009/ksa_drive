import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { osrmGet } from "@/lib/osrm";

// Road route between points for drawing on the map.
// GET /api/route?pts=lat,lng;lat,lng;...  →  { km, minutes, coords: [lat, lng][] }  or  { fallback: true }
// OSRM snaps each point to the nearest road, so a pin inside a building still gets a road route
// (the map links the pin to the road with a dotted line). Fares never depend on this. They use
// lib/quote.ts so pricing works even if routing is down.
type OsrmRoute = { distance: number; duration: number; geometry: { coordinates: [number, number][] } };

const cache = new Map<string, { at: number; data: unknown }>();
const TTL = 6 * 3600_000;

export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const raw = request.nextUrl.searchParams.get("pts") ?? "";
  const pts = raw
    .split(";")
    .map((p) => p.split(",").map(Number))
    .filter((p) => p.length === 2 && p.every(Number.isFinite))
    .slice(0, 8);
  if (pts.length < 2) return NextResponse.json({ error: "Need at least 2 points" }, { status: 400 });

  const key = pts.map(([la, ln]) => `${la.toFixed(4)},${ln.toFixed(4)}`).join(";");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.data);

  const coords = pts.map(([la, ln]) => `${ln},${la}`).join(";");
  const json = await osrmGet<{ code?: string; routes?: OsrmRoute[] }>(`/route/v1/driving/${coords}?overview=full&geometries=geojson`);
  const r = json?.routes?.[0];
  if (!r) return NextResponse.json({ fallback: true });

  const data = {
    km: Math.round((r.distance / 1000) * 10) / 10,
    minutes: Math.round(r.duration / 60),
    coords: r.geometry.coordinates.map(([ln, la]) => [la, ln]),
  };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return NextResponse.json(data);
}
