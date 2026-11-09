import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";

// Road route between points for drawing on the map.
// GET /api/route?pts=lat,lng;lat,lng;...  →  { km, minutes, coords: [lat, lng][] }
// Uses the public OSRM server (free, rate-limited). For production, point
// OSRM_URL at your own OSRM instance. Fares never depend on this. They use
// lib/quote.ts so pricing works even if routing is down.
const OSRM = process.env.OSRM_URL || "https://router.project-osrm.org";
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

  try {
    const coords = pts.map(([la, ln]) => `${ln},${la}`).join(";");
    const res = await fetch(`${OSRM}/route/v1/driving/${coords}?overview=full&geometries=geojson`, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "onthego-ride-app" },
    });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = (await res.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const r = json.routes?.[0];
    if (!r) throw new Error("No route");
    const data = {
      km: Math.round((r.distance / 1000) * 10) / 10,
      minutes: Math.round(r.duration / 60),
      coords: r.geometry.coordinates.map(([ln, la]) => [la, ln]),
    };
    cache.set(key, { at: Date.now(), data });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ fallback: true });
  }
}
