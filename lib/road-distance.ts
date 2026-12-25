import "server-only";
import { db } from "@/lib/db";
import { osrmGet } from "@/lib/osrm";
import { stopPoint } from "@/lib/stop-point";

/**
 * Saves the trip's real road distance on the ride (the one the map shows). The extra distance charge is priced with it,
 * so the rate stays the same during the trip. Run it with `after()`: the routing servers can be slow, and without an
 * answer the ride keeps its estimated distance (`km`).
 */
export async function saveRoadKm(rideId: string): Promise<void> {
  try {
    const ride = await db.ride.findUnique({
      where: { id: rideId },
      select: {
        tripType: true, km: true, roadKm: true, pickupLat: true, pickupLng: true, dropLat: true, dropLng: true,
        stops: { orderBy: { order: "asc" }, select: { place: { select: { lat: true, lng: true } } } },
      },
    });
    if (!ride || ride.roadKm != null || ride.tripType === "HOURLY" || ride.stops.length < 2) return;
    const coords = ride.stops.map((s, i) => stopPoint(ride, i, ride.stops.length, s.place)).map((p) => `${p.lng},${p.lat}`).join(";");
    const json = await osrmGet<{ code?: string; routes?: { distance: number }[] }>(`/route/v1/driving/${coords}?overview=false`);
    const roadKm = Math.round((json?.routes?.[0]?.distance ?? 0) / 100) / 10;
    if (!(roadKm > 0)) return;
    // `km` changes when a stop is added: an answer for the old route must not be saved
    await db.ride.updateMany({ where: { id: rideId, km: ride.km }, data: { roadKm } });
  } catch (e) {
    console.error("road distance:", e);
  }
}
