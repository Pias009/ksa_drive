import "server-only";
import { db } from "@/lib/db";
import { haversineKm, normalizePlaceName } from "@/lib/geo";
import { searchOnline, verifyRef } from "@/lib/geocoder";
import { matchScore, normText } from "@/lib/place-search";
import { citiesServing } from "@/lib/zones";

export type PlaceOption = {
  id: string;
  nameEn: string;
  nameAr: string | null;
  kind: string;
  cityId: string;
  cityName: string;
  status: string;
  lat: number;
  lng: number;
  /** neighbourhood / street it is in (online results) */
  area?: string | null;
  /** set on an OpenStreetMap result that isn't saved yet: pass it to importPlace when picked */
  ref?: string;
};

type Pt = { lat: number; lng: number };

const KIND_BOOST: Record<string, number> = { airport: 4, mall: 3, hospital: 2, university: 2, station: 2, landmark: 1 };

/**
 * `exclude` drops a kind (e.g. "district" for the inside-Riyadh search, which lists only real places).
 * `near` favours places around that point (the pickup / pin); with no text typed it sorts purely by distance.
 * `online` also asks OpenStreetMap, so places we haven't stored yet are found at their real location.
 */
export async function searchPlaces(
  q: string,
  cityId?: string | null,
  limit = 8,
  opts: { exclude?: string | null; near?: Pt | null; online?: boolean } = {},
): Promise<PlaceOption[]> {
  const term = q.trim().slice(0, 80);
  const near = opts.near ?? null;
  const where = {
    city: { enabled: true }, // switched-off cities disappear from search
    ...(cityId ? { cityId } : {}),
    ...(opts.exclude ? { kind: { not: opts.exclude } } : {}),
  };

  if (!term) {
    const found = await db.place.findMany({ where, include: { city: true }, orderBy: [{ usageCount: "desc" }, { nameEn: "asc" }], take: near ? 300 : limit });
    const list = near ? found.sort((a, b) => haversineKm(near, a) - haversineKm(near, b)).slice(0, limit) : found;
    return list.map(toOption);
  }

  // A few hundred places per city: score them all in memory (word order, Arabic, typos), not a plain "contains".
  const online = opts.online && term.length >= 3 ? searchOnline(term, { cityId, near, realOnly: opts.exclude === "district" }) : Promise.resolve([]);
  const all = await db.place.findMany({ where, include: { city: true }, take: 3000 });

  const scored = all
    .map((p) => {
      const m = matchScore(term, { nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityName: p.city.nameEn });
      if (m < 30) return null;
      const popular = Math.min(6, Math.log2(1 + p.usageCount) * 1.5);
      const dist = near ? Math.min(15, haversineKm(near, p) * 0.5) : 0;
      return { p: toOption(p), s: m + popular + (KIND_BOOST[p.kind] ?? 0) - dist, m };
    })
    .filter((x) => x !== null);

  // OpenStreetMap results slot in after strong name matches from our own list, ahead of weak ones.
  for (const o of await online) {
    const nn = normText(o.nameEn);
    const dup = scored.some(({ p }) => {
      const pn = normText(p.nameEn);
      const pa = p.nameAr ? normText(p.nameAr) : "";
      const sameName = pn === nn || pa === nn || (nn.length >= 5 && (pn.includes(nn) || nn.includes(pn) || (pa && (pa.includes(nn) || nn.includes(pa)))));
      return sameName && haversineKm(p, o) < 1.5;
    });
    if (dup) continue;
    // Same name match as a stored place → listed just below it. Photon may also match on other names
    // (alt/old names) that we can't see: keep its top hits, low in the list.
    const m = matchScore(term, o);
    if (m < 30 && o.rank > 1) continue;
    // Capped at 80 so a stored place whose name starts with / equals the words always stays on top.
    const base = m >= 30 ? Math.min(m, 80) - 5 + Math.max(0, 4 - o.rank) : 35 - o.rank;
    scored.push({
      p: { id: `osm:${o.lat.toFixed(5)},${o.lng.toFixed(5)}`, nameEn: o.nameEn, nameAr: o.nameAr, kind: o.kind, cityId: o.cityId, cityName: o.cityName, status: "NEW", lat: o.lat, lng: o.lng, area: o.area, ref: o.ref },
      s: base + (KIND_BOOST[o.kind] ?? 0) - (near ? Math.min(15, haversineKm(near, o) * 0.5) : 0),
      m,
    });
  }

  return scored
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}

function toOption(p: { id: string; nameEn: string; nameAr: string | null; kind: string; cityId: string; status: string; lat: number; lng: number; city: { nameEn: string } }): PlaceOption {
  return { id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityId: p.cityId, cityName: p.city.nameEn, status: p.status, lat: p.lat, lng: p.lng };
}

/**
 * Save an OpenStreetMap result the person picked, at its real coordinates. Returns the existing place
 * when we already have one with that name nearby. Pending until an admin approves it, but usable immediately.
 */
export async function importOnlinePlace(ref: string, userId: string) {
  const b = verifyRef(ref);
  if (!b) throw new Error("This result expired. Search again.");
  // zones may have changed since the search
  if (!(await citiesServing(b)).includes(b.c)) throw new Error(`${b.n} is outside our service area.`);

  const nameEn = b.n.replace(/\s+/g, " ").slice(0, 80);
  const tries = [nameEn, b.a ? `${nameEn} (${b.a})`.slice(0, 80) : null].filter((x): x is string => Boolean(x));
  for (const name of tries) {
    const normalizedName = normalizePlaceName(name);
    const existing = await db.place.findUnique({ where: { normalizedName_cityId: { normalizedName, cityId: b.c } } });
    if (existing) {
      if (haversineKm(existing, b) < 1.5) return existing;
      continue; // same name, other place: save it with its area in the name
    }
    return db.place.create({
      data: { nameEn: name, nameAr: b.ar, normalizedName, cityId: b.c, kind: b.k, lat: b.lat, lng: b.lng, status: "PENDING", createdById: userId },
    });
  }
  // both names taken by places elsewhere: give back the first one rather than fail the booking
  return (await db.place.findUnique({ where: { normalizedName_cityId: { normalizedName: normalizePlaceName(nameEn), cityId: b.c } } }))!;
}

/**
 * Save a place name typed by a user. It inherits the coordinates of the area
 * (existing place) the user says it belongs to, so distance/fare still work.
 * Pending until an admin approves it, but usable immediately.
 */
export async function createCustomPlace(name: string, areaPlaceId: string, userId: string) {
  const area = await db.place.findUnique({ where: { id: areaPlaceId } });
  if (!area) throw new Error("Choose the area this place is in.");
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (clean.length < 3) throw new Error("Place name is too short.");
  const normalizedName = normalizePlaceName(clean);
  const existing = await db.place.findUnique({
    where: { normalizedName_cityId: { normalizedName, cityId: area.cityId } },
  });
  if (existing) return existing;
  return db.place.create({
    data: {
      nameEn: clean,
      normalizedName,
      cityId: area.cityId,
      kind: "custom",
      lat: area.lat,
      lng: area.lng,
      parentPlaceId: area.id,
      status: "PENDING",
      createdById: userId,
    },
  });
}
