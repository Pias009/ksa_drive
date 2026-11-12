import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { osrmGet } from "@/lib/osrm";

// Nearest drivable road to a pinned spot, for the pin picker.
// GET /api/route/nearest?lat=24.7&lng=46.6  →  { road: string | null, lat, lng, distanceM }  or  { road: null, fallback: true }
// The pin itself may sit inside a building or compound; the chauffeur stops at this road point.
type Nearest = { code?: string; waypoints?: { name: string; distance: number; location: [number, number] }[] };

export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ error: "lat/lng required" }, { status: 400 });

  const json = await osrmGet<Nearest>(`/nearest/v1/driving/${lng},${lat}?number=1`);
  const w = json?.waypoints?.[0];
  if (!w) return NextResponse.json({ road: null, fallback: true });
  return NextResponse.json({ road: w.name || null, lng: w.location[0], lat: w.location[1], distanceM: Math.round(w.distance) });
}
