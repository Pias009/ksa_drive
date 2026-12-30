import { VAT_RATE } from "@/lib/fare";
import { haversineKm, type LatLng } from "@/lib/geo";

// Driving on after the drop-off. The chauffeur's phone reports its position during the trip; once the car has been at
// the drop-off and leaves it again, every metre from the drop-off is counted and charged at the trip's own price per metre.

/** What is kept on the ride between two positions. */
export type ExtraState = { dropReachedAt: Date | null; extraM: number | null; extraLat: number | null; extraLng: number | null; extraAt: Date | null };
export type ExtraFix = LatLng & { accuracy: number | null; at: Date };

export const NO_EXTRA: ExtraState = { dropReachedAt: null, extraM: null, extraLat: null, extraLng: null, extraAt: null };
/** The drive on the map, cleared together with the count. */
export const NO_EXTRA_PATH = { extraPath: [] as number[], extraRoad: [] as number[], extraRoadN: 0 };

/** A rougher position than this says too little to charge for. */
const MAX_ACCURACY_M = 50;
/** A standing car's position wanders by a few metres: smaller moves are not counted. */
const MIN_STEP_M = 15;
/** Faster than any car (250 km/h): a wrong position. */
const MAX_SPEED_MPS = 70;
/** Below this, GPS error alone could look like leaving the drop-off. */
const MIN_FREE_M = 100;

/**
 * The next state after a position, or null when nothing changes.
 * Within `freeM` of the drop-off nothing is charged (parking, another gate). Coming back to it clears the count, so a
 * U-turn or a wrong turn next to the drop-off costs the passenger nothing.
 */
export function trackExtra(s: ExtraState, fix: ExtraFix, drop: LatLng, freeM: number): ExtraState | null {
  if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return null;
  if (haversineKm(fix, drop) * 1000 <= Math.max(MIN_FREE_M, freeM)) {
    if (s.dropReachedAt && !s.extraM) return null;
    return { ...NO_EXTRA, dropReachedAt: s.dropReachedAt ?? fix.at };
  }
  if (!s.dropReachedAt) return null; // still on the way
  const from = s.extraLat != null && s.extraLng != null ? { lat: s.extraLat, lng: s.extraLng } : drop;
  const step = haversineKm(from, fix) * 1000;
  if (step < MIN_STEP_M) return null;
  const sec = (fix.at.getTime() - (s.extraAt ?? s.dropReachedAt).getTime()) / 1000;
  if (step > Math.max(1, sec) * MAX_SPEED_MPS) return null;
  return { dropReachedAt: s.dropReachedAt, extraM: (s.extraM ?? 0) + step, extraLat: fix.lat, extraLng: fix.lng, extraAt: fix.at };
}

/**
 * The positions near the drop-off before anything is charged, so the line on the map starts where the car passed the
 * drop-off and not at the pin: from the closest position on. Null when nothing changes.
 */
export function nearPath(path: number[], fix: ExtraFix, drop: LatLng, freeM: number): number[] | null {
  if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return null;
  const m = haversineKm(fix, drop) * 1000;
  if (m > Math.max(MIN_FREE_M, freeM)) return null;
  const here = [fix.lat, fix.lng];
  if (path.length < 2 || m < haversineKm({ lat: path[0], lng: path[1] }, drop) * 1000) return here;
  const last = { lat: path[path.length - 2], lng: path[path.length - 1] };
  return haversineKm(last, fix) * 1000 < MIN_STEP_M ? null : [...path, ...here];
}

/** Positions the free routing servers take at a time. */
const MATCH_MAX = 10;
/** New positions before the roads are asked for again. */
const MATCH_EVERY = 3;

/**
 * The road line with the newest positions of `path` added, when there are enough of them: `road` covers the first `n`.
 * Positions `match` finds no road for (a car park) stay as they are once a full request went without an answer.
 */
export async function nextRoad(path: number[], road: number[], n: number, match: (path: number[]) => Promise<number[] | null>, every = MATCH_EVERY): Promise<{ road: number[]; n: number } | null> {
  const total = Math.floor(path.length / 2);
  if (total - n < Math.max(1, every) || total < 2) return null;
  const from = Math.max(0, n - 1); // from the last known one, so the pieces join
  const to = Math.min(total, from + MATCH_MAX);
  const found = await match(path.slice(from * 2, to * 2));
  if (found && found.length >= 4) return { road: [...road, ...found], n: to };
  return to - from < MATCH_MAX ? null : { road: [...road, ...path.slice(n * 2, to * 2)], n: to };
}

/** The line for the map, [lat, lng] in order: along the roads as far as that is known, then the newest positions. */
export const extraLine = (r: { extraPath?: number[]; extraRoad?: number[]; extraRoadN?: number | null }) => roadLine(r.extraPath, r.extraRoad, r.extraRoadN);

/** Points of a line sent to a phone; more can't be seen on a map of a whole trip. */
const LINE_MAX = 1500;

/** The whole drive of a trip for the map, from "Start" to "End". */
export function drivenLine(r: { drivenPath?: number[]; drivenRoad?: number[]; drivenRoadN?: number | null }): [number, number][] {
  const all = roadLine(r.drivenPath, r.drivenRoad, r.drivenRoadN);
  return all.length <= LINE_MAX ? all : Array.from({ length: LINE_MAX }, (_, i) => all[Math.round((i * (all.length - 1)) / (LINE_MAX - 1))]);
}

function roadLine(path: number[] = [], road: number[] = [], covered: number | null = 0): [number, number][] {
  const n = covered ?? 0;
  const flat = road.length >= 4 && n > 0 && n * 2 <= path.length ? [...road, ...path.slice(n * 2)] : path;
  return Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);
}

export type ExtraDistance = { meters: number; perKm: number; charge: number };

/** The charge: metres driven × (trip fee ÷ trip metres). `fee` and `km` both include stops added during the trip. */
export function extraCharge(extraM: number | null, fee: number, km: number): ExtraDistance | null {
  const meters = Math.round(extraM ?? 0);
  if (meters <= 0 || !(km > 0) || !(fee > 0)) return null;
  return { meters, perKm: Math.round((fee / km) * 100) / 100, charge: Math.round((meters * fee * 100) / (km * 1000)) / 100 };
}

/** The charge of a ride, priced with its real road distance (or the estimate when that isn't known): added stops made the trip longer, so their amount belongs to its price per metre. */
export function extraOfRide(
  ride: { tripType: string; extraM: number | null; km: number; roadKm: number | null; finalFare: number | null; offeredFare: number; fareBreakdown?: string },
  extensions: { kind: string; status: string; amount: number }[],
) {
  if (ride.tripType === "HOURLY") return null; // paid by time, there is no drop-off
  const added = extensions.filter((e) => e.kind === "STOP" && e.status === "ACCEPTED").reduce((a, e) => a + e.amount, 0);
  // the flat booking fee doesn't buy distance, so it is left out of the price per metre
  const q = JSON.parse(ride.fareBreakdown || "{}") as { bookingFee?: number; vat?: number };
  const bookingFee = (q.bookingFee ?? 0) * (q.vat ? 1 + VAT_RATE : 1);
  return extraCharge(ride.extraM, (ride.finalFare ?? ride.offeredFare) - bookingFee + added, ride.roadKm ?? ride.km);
}

/** "640 m" / "2.35 km" */
export const metresText = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(2)} km`);
