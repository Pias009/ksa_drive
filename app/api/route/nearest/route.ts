import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { describeSpot } from "@/lib/spot";

// Nearest drivable road to a pinned spot, plus what's around it, for the pin picker.
// GET /api/route/nearest?lat=24.7&lng=46.6
//   → { road, roadAr, landmark, landmarkM, area, lat, lng, distanceM }   (lat/lng/distanceM = the road point)
//   → { road: null, fallback: true, … }  when no road was found
// The pin itself may sit inside a building or compound; the chauffeur stops at this road point.
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ error: "lat/lng required" }, { status: 400 });

  const s = await describeSpot({ lat, lng });
  const about = { road: s.road, roadAr: s.roadAr, landmark: s.landmark, landmarkM: s.landmarkM, area: s.area };
  if (!s.snapped) return NextResponse.json({ ...about, fallback: true });
  return NextResponse.json({ ...about, lat: s.snapped.lat, lng: s.snapped.lng, distanceM: s.snapped.distanceM });
}
