import "server-only";
import { db } from "@/lib/db";
import { haversineKm, normalizePlaceName } from "@/lib/geo";
import { resolveShortLink, searchOnline, sign, verifyRef } from "@/lib/geocoder";
import { hasArabic, matchScore, normText, parseQuery } from "@/lib/place-search";
import { describeSpot } from "@/lib/spot";
import { activeZones, citiesServing, inZone } from "@/lib/zones";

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
 * Score taken off for being far from the passenger. Steep close by, flat far away: 0.5 km ≈ 2, 1 km = 4,
 * 3 km = 8, 10 km ≈ 14, 30 km+ = 20. So of two places that match equally well the nearer one wins even
 * against popularity (max 6 ≈ 2 km), while an exact name across town still beats a weak match next door.
 */
const farPenalty = (near: Pt | null, p: Pt) => (near ? Math.min(20, 4 * Math.log2(1 + haversineKm(near, p))) : 0);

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
  // Pasted text is cleaned first: our pin label, a Google Maps address, coordinates or a maps link.
  const parsed = parseQuery(q);
  let coords = parsed.coords;
  if (!coords && parsed.shortLink && opts.online) {
    const full = await resolveShortLink(parsed.shortLink);
    coords = full ? parseQuery(full).coords : null;
  }
  if (coords) return atPoint(coords, cityId, limit, opts.exclude, parsed.text || null);

  const term = parsed.text;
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

  // best match over the main name and the other names found in pasted text, counted lower:
  // name + area 0.95, its Arabic name 0.9, a second part (landmark, district) 0.7
  const weight = (a: string) => (a.startsWith(term) ? 0.95 : hasArabic(a) && !hasArabic(term) ? 0.9 : 0.7);
  const score = (p: Parameters<typeof matchScore>[1]) => Math.max(matchScore(term, p), ...parsed.alts.map((a) => Math.round(matchScore(a, p) * weight(a))));

  // OpenStreetMap: the name (+ area when pasted with one) and a landmark from pasted text, at most 2 lookups
  const onlineQueries = opts.online && term.length >= 3 ? [...new Set([parsed.alts.find((a) => a.startsWith(term)) ?? term, parsed.alts.find((a) => !a.startsWith(term) && !hasArabic(a))].filter((x): x is string => Boolean(x)))] : [];
  const online = Promise.all(onlineQueries.map((oq) => searchOnline(oq, { cityId, near, realOnly: opts.exclude === "district" })));

  // A few hundred places per city: score them all in memory (word order, Arabic, typos), not a plain "contains".
  const all = await db.place.findMany({ where, include: { city: true }, take: 3000 });

  const scored = all
    .map((p) => {
      const m = score({ nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityName: p.city.nameEn });
      if (m < 30) return null;
      const popular = Math.min(6, Math.log2(1 + p.usageCount) * 1.5);
      return { p: toOption(p) as PlaceOption, s: m + popular + (KIND_BOOST[p.kind] ?? 0) - farPenalty(near, p), m };
    })
    .filter((x) => x !== null);

  // OpenStreetMap results slot in after strong name matches from our own list, ahead of weak ones.
  const lists = await online;
  for (const [qi, list] of lists.entries()) {
    for (const o of list) {
      const nn = normText(o.nameEn);
      const dup = scored.some(({ p }) => {
        const pn = normText(p.nameEn);
        const pa = p.nameAr ? normText(p.nameAr) : "";
        const sameName = pn === nn || pa === nn || (nn.length >= 5 && (pn.includes(nn) || nn.includes(pn) || (pa && (pa.includes(nn) || nn.includes(pa)))));
        return sameName && haversineKm(p, o) < 1.5;
      });
      if (dup) continue;
      // a long road comes back in many pieces: one per neighbourhood, at most 3
      const same = scored.filter(({ p }) => p.ref && normText(p.nameEn) === nn);
      if (same.length >= 3 || same.some(({ p }) => p.area === o.area || haversineKm(p, o) < 0.4)) continue;
      // Same name match as a stored place → listed just below it. Photon may also match on other names
      // (alt/old names) that we can't see: keep its top hits, low in the list.
      const m = score(o);
      const rank = o.rank + qi * 2; // the landmark lookup counts a little lower
      if (m < 30 && rank > 1) continue;
      // Capped at 80 so a stored place whose name starts with / equals the words always stays on top.
      const base = m >= 30 ? Math.min(m, 80) - 5 + Math.max(0, 4 - rank) : 35 - rank;
      scored.push({
        p: { id: `osm:${o.lat.toFixed(5)},${o.lng.toFixed(5)}`, nameEn: o.nameEn, nameAr: o.nameAr, kind: o.kind, cityId: o.cityId, cityName: o.cityName, status: "NEW", lat: o.lat, lng: o.lng, area: o.area, ref: o.ref },
        s: base + (KIND_BOOST[o.kind] ?? 0) - farPenalty(near, o),
        m,
      });
    }
  }

  return scored
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}

/**
 * Coordinates or a maps link were pasted: offer that exact spot first (named by its road and landmark,
 * saved at that point when picked), then our saved places around it.
 */
async function atPoint(p: Pt, cityId: string | null | undefined, limit: number, exclude?: string | null, title?: string | null): Promise<PlaceOption[]> {
  const [spot, zones, around] = await Promise.all([
    describeSpot(p),
    activeZones(cityId),
    searchPlaces("", cityId, Math.max(1, limit - 1), { exclude, near: p }),
  ]);
  const zone = zones.find((z) => inZone(p, z));
  if (!zone) return []; // outside our service area: nothing to offer
  // a name that came with the link ("Kingdom Centre") beats the road; otherwise road, then landmark
  const name = title ?? spot.road ?? (spot.landmark ? `Near ${spot.landmark}` : "Pinned location");
  const area = [title ? spot.road : null, !title && spot.road && spot.landmark ? `near ${spot.landmark}` : null, spot.area].filter(Boolean).join(" · ") || null;
  const ref = sign({ n: name, ar: title ? null : spot.roadAr, a: area, k: "custom", c: zone.cityId, lat: p.lat, lng: p.lng, x: 1 });
  const exact: PlaceOption = { id: `pt:${p.lat.toFixed(6)},${p.lng.toFixed(6)}`, nameEn: name, nameAr: title ? null : spot.roadAr, kind: "custom", cityId: zone.cityId, cityName: zone.city.nameEn, status: "NEW", lat: p.lat, lng: p.lng, area, ref };
  return [exact, ...around.filter((a) => haversineKm(a, p) < 3)].slice(0, limit);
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
  // an exact pasted point keeps its spot: only reuse a saved place right there, else add the area / coordinates
  const sameSpotKm = b.x ? 0.05 : 1.5;
  const tries = [nameEn, b.a ? `${nameEn} (${b.a})`.slice(0, 80) : null, b.x ? `${nameEn} ${b.lat.toFixed(4)},${b.lng.toFixed(4)}`.slice(0, 80) : null].filter((x): x is string => Boolean(x));
  for (const name of tries) {
    const normalizedName = normalizePlaceName(name);
    const existing = await db.place.findUnique({ where: { normalizedName_cityId: { normalizedName, cityId: b.c } } });
    if (existing) {
      if (haversineKm(existing, b) < sameSpotKm) return existing;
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
