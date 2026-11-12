import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";

// Road route between points for drawing on the map.
// GET /api/route?pts=lat,lng;lat,lng;...  →  { km, minutes, coords: [lat, lng][] }
// Uses public OSRM servers (free, rate-limited, and they fail now and then), so several are
// tried in turn. For production, point OSRM_URL at your own OSRM instance. Fares never depend
// on this. They use lib/quote.ts so pricing works even if routing is down.
const SERVERS = [process.env.OSRM_URL, "https://router.project-osrm.org", "https://routing.openstreetmap.de/routed-car"].filter(Boolean) as string[];

type OsrmRoute = { distance: number; duration: number; geometry: { coordinates: [number, number][] } };

async function osrm(base: string, coords: string): Promise<OsrmRoute> {
  const res = await fetch(`${base}/route/v1/driving/${coords}?overview=full&geometries=geojson`, {
    signal: AbortSignal.timeout(5000),
    headers: { "User-Agent": "goti-ride-app" },
  });
  if (!res.ok) throw new Error(`${base} ${res.status}`);
  const json = (await res.json()) as { code?: string; routes?: OsrmRoute[] };
  const r = json.routes?.[0];
  if (!r) throw new Error(`${base} ${json.code ?? "no route"}`);
  return r;
}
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
  for (const base of SERVERS) {
    let r: OsrmRoute;
    try {
      r = await osrm(base, coords);
    } catch (e) {
      if (process.env.NODE_ENV !== "production") console.warn("route:", e instanceof Error ? e.message : e);
      continue; // try the next server
    }
    const data = {
      km: Math.round((r.distance / 1000) * 10) / 10,
      minutes: Math.round(r.duration / 60),
      coords: r.geometry.coordinates.map(([ln, la]) => [la, ln]),
    };
    cache.set(key, { at: Date.now(), data });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return NextResponse.json(data);
  }
  return NextResponse.json({ fallback: true });
}
