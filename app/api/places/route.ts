import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { haversineKm } from "@/lib/geo";
import { searchPlaces } from "@/lib/places";
import { citiesServing } from "@/lib/zones";

// GET /api/places?q=olaya&city=<cityId>[&exclude=district][&near=lat,lng][&online=1] → autocomplete
//   online=1 also searches OpenStreetMap for places we haven't stored yet (picked ones are saved via importPlace)
// GET /api/places?lat=24.7&lng=46.6&city=<cityId> → nearest stored place (one-time location, no tracking)
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const city = sp.get("city") || null;

  const lat = Number(sp.get("lat"));
  const lng = Number(sp.get("lng"));
  if (sp.has("lat") && Number.isFinite(lat) && Number.isFinite(lng)) {
    const kind = sp.get("kind");
    const exclude = sp.get("exclude");
    // A pin inside a service zone is labelled only by places of that zone's city. Otherwise a pin near the edge
    // of one city (inside Dammam's zone, next to Khobar) took the nearest place of the other city and was then
    // judged against that city's zone: "outside our service area" for a spot we serve.
    const serving = (await citiesServing({ lat, lng })).filter((id) => !city || id === city);
    const cityFilter = serving.length ? { cityId: { in: serving } } : city ? { cityId: city } : {};
    const kindFilter = kind && exclude && kind !== exclude ? { kind } : kind ? { kind } : exclude ? { kind: { not: exclude } } : {};
    const places = await db.place.findMany({
      where: { city: { enabled: true }, ...cityFilter, ...kindFilter, ...(kind ? { status: "APPROVED" as const } : {}) },
      include: { city: true },
    });
    let best = null as (typeof places)[number] | null;
    let bestD = Infinity;
    for (const p of places) {
      const d = haversineKm({ lat, lng }, p);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) return NextResponse.json({ place: null });
    return NextResponse.json({
      place: { id: best.id, nameEn: best.nameEn, nameAr: best.nameAr, kind: best.kind, cityId: best.cityId, cityName: best.city.nameEn, status: best.status, lat: best.lat, lng: best.lng },
      distanceKm: Math.round(bestD * 10) / 10,
      // is the pin itself inside an active service zone of that city?
      served: serving.includes(best.cityId),
    });
  }

  const [nl, ng] = (sp.get("near") ?? "").split(",").map(Number);
  const near = Number.isFinite(nl) && Number.isFinite(ng) && sp.has("near") ? { lat: nl, lng: ng } : null;
  const results = await searchPlaces(sp.get("q") ?? "", city, Math.min(20, Number(sp.get("limit")) || 8), {
    exclude: sp.get("exclude"),
    near,
    online: sp.get("online") === "1",
  });
  return NextResponse.json({ results });
}
