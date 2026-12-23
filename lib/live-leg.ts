import "server-only";
import { cutLine, pathKm, pointToPolyline, type LatLng } from "@/lib/geo";
import { osrmGet } from "@/lib/osrm";

// Road distance and time left for a moving car. The routing servers are free and rate-limited, so a route is asked for
// about once a minute per trip (sooner when the car leaves it); in between, the car is followed along that route.

export type Leg = {
  km: number;
  minutes: number;
  /** Not measured along a road route, only estimated. */
  approx: boolean;
  /** Road ahead. `v` changes with every new route; `alongKm` is how much of `line` the car has already driven. */
  route: { v: number; line: LatLng[]; alongKm: number } | null;
};

type Entry = { targets: string; at: number; line: LatLng[]; lineKm: number; km: number; minutes: number };
type Slot = { entry: Entry | null; asking: Promise<void> | null; askedFor: string; askedAt: number };

const REFRESH_MS = 60_000;
const RETRY_MS = 10_000; // between requests for one trip, also after a failure
const EXPIRE_MS = 4 * 60_000;
const OFF_ROUTE_KM = 0.12;
const FIRST_WAIT_MS = 3_000;
const MAX_KMH = 200;

// on globalThis like lib/timings-store.ts: pages and API routes get their own copy of a module
const memory = globalThis as unknown as { gotiLegs?: Map<string, Slot> };
const slots = (memory.gotiLegs ??= new Map());

const keyOf = (targets: LatLng[]) => targets.map((t) => `${t.lat.toFixed(5)},${t.lng.toFixed(5)}`).join(";");

/** Without a road route: the straight line, with the detour and speed of this trip's last route when there was one. */
function estimate(slot: Slot | undefined, car: LatLng, targets: LatLng[]): Leg {
  const straight = pathKm([car, ...targets]);
  const e = slot?.entry;
  const before = e && e.targets === keyOf(targets) ? pathKm([e.line[0], ...targets]) : 0;
  const km = straight * (e && before > 0.5 ? e.km / before : 1.3);
  const minPerKm = e && before > 0.5 && e.km > 0 ? e.minutes / e.km : 60 / 40;
  return { km, minutes: km * minPerKm, approx: true, route: null };
}

/** Where the car is on a known route, or null when that route no longer fits. */
function follow(slot: Slot | undefined, car: LatLng, targets: string): Leg | null {
  const e = slot?.entry;
  if (!e || e.targets !== targets) return null;
  const age = Date.now() - e.at;
  if (age > EXPIRE_MS) return null;
  // only the part the car can have reached by now: the other side of a dual carriageway comes later on the same route
  const reach = cutLine(e.line, 0, (age / 3_600_000) * MAX_KMH + 0.3);
  const p = pointToPolyline(car, reach);
  if (p.distanceKm > OFF_ROUTE_KM) return null;
  const left = e.lineKm > 0 ? Math.max(0, 1 - p.alongKm / e.lineKm) : 0;
  return { km: e.km * left, minutes: e.minutes * left, approx: false, route: { v: e.at, line: e.line, alongKm: p.alongKm } };
}

function ask(id: string, car: LatLng, targets: LatLng[]): Promise<void> {
  const key = keyOf(targets);
  let slot = slots.get(id);
  if (!slot) slots.set(id, (slot = { entry: null, asking: null, askedFor: "", askedAt: 0 }));
  const s = slot;
  if (s.asking && s.askedFor === key) return s.asking;
  if (s.askedFor === key && Date.now() - s.askedAt < RETRY_MS) return Promise.resolve();
  s.askedFor = key;
  s.askedAt = Date.now();
  const pts = [car, ...targets].map((p) => `${p.lng},${p.lat}`).join(";");
  const job = osrmGet<{ code?: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(`/route/v1/driving/${pts}?overview=full&geometries=geojson`)
    .then((json) => {
      const r = json?.routes?.[0];
      if (!r || s.askedFor !== key) return;
      const line = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
      s.entry = { targets: key, at: s.askedAt, line, lineKm: pathKm(line), km: r.distance / 1000, minutes: r.duration / 60 };
    })
    .finally(() => {
      if (s.askedFor === key) s.asking = null;
    });
  s.asking = job;
  if (slots.size > 500) slots.delete(slots.keys().next().value!);
  return job;
}

/** Distance and time left from the car through `targets`. */
export async function liveLeg(id: string, car: LatLng, targets: LatLng[]): Promise<Leg> {
  const key = keyOf(targets);
  const now = follow(slots.get(id), car, key);
  if (now) {
    if (Date.now() - slots.get(id)!.entry!.at > REFRESH_MS) void ask(id, car, targets);
    return now;
  }
  await Promise.race([ask(id, car, targets), new Promise((r) => setTimeout(r, FIRST_WAIT_MS))]);
  return follow(slots.get(id), car, key) ?? estimate(slots.get(id), car, targets);
}

/** The same without asking the routing servers: for lists with many cars. */
export const knownLeg = (id: string, car: LatLng, targets: LatLng[]): Leg => follow(slots.get(id), car, keyOf(targets)) ?? estimate(slots.get(id), car, targets);
