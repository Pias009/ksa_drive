import "server-only";
import { db } from "@/lib/db";
import { haversineKm } from "@/lib/geo";
import { cleanName, reverseOnline, type ReverseFeature } from "@/lib/geocoder";
import { osrmGet } from "@/lib/osrm";
import { hasArabic, normText } from "@/lib/place-search";

type Pt = { lat: number; lng: number };

/** What a chauffeur needs to find a pinned spot: the road, a landmark they can see, the neighbourhood. */
export type Spot = {
  road: string | null; // "Abi Barzah Al Aslami Street"
  roadAr: string | null; // the Arabic street sign, when different
  landmark: string | null; // "Al Rajhi Mosque"
  landmarkM: number | null; // metres from the pin
  area: string | null; // "As Salamah"
  /** nearest drivable road point (the chauffeur stops here) */
  snapped: (Pt & { distanceM: number }) | null;
};

type Nearest = { code?: string; waypoints?: { name: string; distance: number; location: [number, number] }[] };

// What people actually use to give directions here: mosques, malls, petrol stations, hospitals, schools…
const NOTABLE: Record<string, RegExp> = {
  amenity: /place_of_worship|hospital|clinic|school|university|college|fuel|bank|police|townhall|marketplace|cinema|theatre/,
  shop: /mall|supermarket|department_store|hypermarket/,
  tourism: /.*/,
  leisure: /park|stadium|sports_centre/,
  building: /.*/,
  aeroway: /.*/,
  railway: /station/,
  office: /government/,
};
const SKIP = new Set(["highway", "place", "boundary", "landuse", "natural", "waterway", "power", "barrier"]);

// "No. 94", "12": house numbers OSM sometimes puts in a street name, useless to a driver
const realName = (n: string | null | undefined) => (n && !/^(no\.?\s*|رقم\s*)?\d+$/i.test(n.trim()) ? n : null);

const isStreet = (f: ReverseFeature) =>
  Boolean(realName(f.name)) && (f.type === "street" || (f.key === "highway" && !/bus_stop|crossing|traffic_signals|street_lamp/.test(f.value)));

/**
 * Describe a pinned spot from OpenStreetMap: the nearest road (OSRM snaps to the actual road, Photon gives it
 * an English name), a landmark within ~300 m and the neighbourhood. Never throws; missing parts are null.
 */
export async function describeSpot(p: Pt): Promise<Spot> {
  const [near, en, ar, stored] = await Promise.all([
    osrmGet<Nearest>(`/nearest/v1/driving/${p.lng},${p.lat}?number=1`),
    reverseOnline(p, "en"),
    reverseOnline(p, "default"),
    db.place.findMany({
      where: {
        kind: { notIn: ["district", "custom"] },
        city: { enabled: true },
        lat: { gte: p.lat - 0.004, lte: p.lat + 0.004 },
        lng: { gte: p.lng - 0.004, lte: p.lng + 0.004 },
      },
      select: { nameEn: true, lat: true, lng: true },
      take: 20,
    }),
  ]);

  const w = near?.waypoints?.[0];
  const snapped = w ? { lng: w.location[0], lat: w.location[1], distanceM: Math.round(w.distance) } : null;

  // Road: OSRM's name is for the road the chauffeur actually stops on, but often only in Arabic (or empty).
  // Find the same street in the Arabic Photon list and take its English name by OSM id.
  let road: string | null = null;
  let roadAr: string | null = null;
  const osrmName = realName(w?.name ? cleanName(w.name) : null);
  if (osrmName) {
    const n = normText(osrmName);
    const same = ar.find((f) => isStreet(f) && normText(f.name) === n);
    const english = same ? en.find((f) => f.osmId === same.osmId)?.name : undefined;
    if (english && english !== osrmName) {
      road = english;
      roadAr = hasArabic(osrmName) ? osrmName : null;
    } else {
      road = osrmName;
    }
  } else {
    const street = en.find(isStreet);
    if (street) {
      road = street.name;
      const a = ar.find((f) => f.osmId === street.osmId)?.name;
      roadAr = a && a !== street.name && hasArabic(a) ? a : null;
    }
  }

  // Landmark: closest named place, notable ones (mosque, mall, school…) and our own saved places preferred.
  type Cand = { name: string; m: number; rank: number };
  const cands: Cand[] = [];
  for (const f of en) {
    if (SKIP.has(f.key) || isStreet(f) || f.type !== "house") continue;
    const m = Math.round(haversineKm(p, f) * 1000);
    if (m > 300) continue;
    const notable = NOTABLE[f.key]?.test(f.value) ?? false;
    cands.push({ name: f.name, m, rank: m - (notable ? 80 : 0) });
  }
  for (const s of stored) {
    const m = Math.round(haversineKm(p, s) * 1000);
    if (m <= 400) cands.push({ name: s.nameEn, m, rank: m - 120 });
  }
  cands.sort((a, b) => a.rank - b.rank);
  const lm = cands.find((c) => !road || normText(c.name) !== normText(road)) ?? null;

  const area = en.find((f) => f.area)?.area ?? null;
  return { road, roadAr, landmark: lm?.name ?? null, landmarkM: lm?.m ?? null, area, snapped };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * One line for the ride record and the chauffeur, segments joined by " · ":
 * "Abi Barzah Al Aslami Street (أبي برزة الأسلمي) · near Al Rajhi Mosque, 60 m · As Salamah".
 * The first segment is the headline (see stop-point.ts pinnedLabel). Null when nothing useful was found.
 */
export function spotLabel(s: Spot): string | null {
  const parts: string[] = [];
  if (s.road) parts.push(clip(s.roadAr ? `${s.road} (${s.roadAr})` : s.road, 90));
  if (s.landmark) parts.push(clip(`near ${s.landmark}${s.landmarkM != null && s.landmarkM >= 20 ? `, ${s.landmarkM} m` : ""}`, 80));
  if (s.area && !parts.some((x) => x.includes(s.area!))) parts.push(clip(s.area, 40));
  return parts.length ? parts.join(" · ") : null;
}

/** Label for a pinned point, or null (lookups failed). Used when a ride is booked. */
export async function labelSpot(p: Pt | null | undefined): Promise<string | null> {
  if (!p) return null;
  try {
    return spotLabel(await describeSpot(p));
  } catch {
    return null;
  }
}
