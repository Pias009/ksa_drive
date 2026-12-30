import "server-only";
import { db } from "@/lib/db";
import { nextRoad } from "@/lib/extra-distance";
import { osrmGet } from "@/lib/osrm";

type Match = { code?: string; matchings?: { geometry: { coordinates: [number, number][] } }[]; tracepoints?: (unknown | null)[] };

/** The road driven through these positions (lat, lng, lat, lng, …), or null when they are not one drive along roads. */
export async function matchRoad(path: number[]): Promise<number[] | null> {
  const points = Array.from({ length: path.length / 2 }, (_, i) => `${path[i * 2 + 1]},${path[i * 2]}`);
  const json = await osrmGet<Match>(`/match/v1/driving/${points.join(";")}?overview=full&geometries=geojson&radiuses=${points.map(() => 25).join(";")}`);
  // more than one piece, or an end that is on no road (a car park): the line would miss a part of the drive
  const seen = json?.tracepoints;
  if (json?.matchings?.length !== 1 || !seen?.[0] || !seen[seen.length - 1]) return null;
  return json.matchings[0].geometry.coordinates.flatMap(([lng, lat]) => [lat, lng]);
}

/** A drive kept on a ride: the one past the drop-off, or the whole trip. */
const FIELDS = {
  extra: { path: "extraPath", road: "extraRoad", n: "extraRoadN" },
  driven: { path: "drivenPath", road: "drivenRoad", n: "drivenRoadN" },
} as const;

/** Requests to the routing servers in one go. */
const MAX_PIECES = 20;

/**
 * Puts a drive on the roads the car used, instead of straight lines between its positions. Run it with `after()`: the
 * servers can be slow, and without an answer the map keeps the positions themselves. `ended`: also the last few.
 */
export async function saveRoad(rideId: string, which: keyof typeof FIELDS, ended = false): Promise<void> {
  const f = FIELDS[which];
  try {
    for (let i = 0; i < MAX_PIECES; i++) {
      const ride = await db.ride.findUnique({ where: { id: rideId }, select: { [f.path]: true, [f.road]: true, [f.n]: true } });
      if (!ride) return;
      const path = ride[f.path] as unknown as number[], road = ride[f.road] as unknown as number[], n = (ride[f.n] as unknown as number | null) ?? 0;
      const next = await nextRoad(path, road, n, matchRoad, ended ? 1 : undefined);
      if (!next) return;
      // the car can have been back at the drop-off meanwhile, which starts a new drive
      const now = (await db.ride.findUnique({ where: { id: rideId }, select: { [f.path]: true } }))?.[f.path] as unknown as number[] | undefined;
      if (!now || path.some((v, j) => now[j] !== v)) return;
      // n: two reports at once must not both add the same road
      const { count } = await db.ride.updateMany({ where: { id: rideId, [f.n]: n }, data: { [f.road]: next.road, [f.n]: next.n } });
      if (!count) return;
    }
  } catch (e) {
    console.error("driven road:", e);
  }
}
