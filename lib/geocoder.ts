import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { haversineKm } from "@/lib/geo";
import { hasArabic, normText } from "@/lib/place-search";
import { activeZones, inZone } from "@/lib/zones";

/**
 * Real places from OpenStreetMap (Photon geocoder, no API key) for names that aren't in our database yet.
 * Only places inside an active service zone are returned. Picking one saves it in the database with its
 * real coordinates (importPlace), so it is a normal stored place from then on.
 *
 * PHOTON_URL overrides the server (e.g. a self-hosted Photon); PHOTON_URL=off turns online search off.
 */
const PHOTON = (process.env.PHOTON_URL || "https://photon.komoot.io").replace(/\/$/, "");
export const onlineSearchEnabled = PHOTON !== "off";

export type OnlinePlace = {
  ref: string; // signed payload, handed back to importPlace
  nameEn: string;
  nameAr: string | null;
  kind: string;
  area: string | null;
  cityId: string;
  cityName: string;
  lat: number;
  lng: number;
  rank: number; // Photon's own relevance order, 0 = best
};

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
};

// Coarse results are never a pickup spot.
const TOO_BIG = new Set(["city", "county", "state", "country", "region"]);

function kindOf(p: PhotonFeature["properties"]): string {
  const k = p.osm_key ?? "";
  const v = p.osm_value ?? "";
  if (k === "aeroway") return "airport";
  if (k === "shop" && /mall|department_store/.test(v)) return "mall";
  if (k === "healthcare" || (k === "amenity" && /hospital|clinic|doctors/.test(v))) return "hospital";
  if (k === "amenity" && /university|college/.test(v)) return "university";
  if ((k === "railway" && /station|halt/.test(v)) || (k === "public_transport" && v === "station") || (k === "amenity" && v === "bus_station")) return "station";
  if (p.type === "street" || k === "highway") return "street";
  if (k === "place" || p.type === "district" || p.type === "locality") return "district";
  return "landmark";
}

// ---- signing: the browser can't make up coordinates for a place it asks us to save ----
const secret = () => `goti-place-ref:${process.env.AUTH_SECRET || process.env.DATABASE_URL || "dev-only"}`;
const mac = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

/** x = an exact pasted / pinned point: never swap it for a same-named place further away */
type RefBody = { n: string; a: string | null; k: string; c: string; lat: number; lng: number; ar: string | null; x?: 1 };

export function sign(b: RefBody): string {
  const body = Buffer.from(JSON.stringify(b)).toString("base64url");
  return `${body}.${mac(body)}`;
}

export function verifyRef(ref: string): RefBody | null {
  const [body, sig] = ref.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(mac(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return null;
  }
}

// ---- small in-memory cache so typing back and forth doesn't hit Photon again ----
const cache = new Map<string, { at: number; v: PhotonFeature[] }>();
const TTL = 15 * 60 * 1000;

/** `near` = the bias is where the passenger really is (not just the city centre): weigh distance more. */
async function photon(q: string, bias: { lat: number; lng: number }, bbox: string, lang: string, near: boolean): Promise<PhotonFeature[]> {
  // the bias point is part of the key: "Starbucks" near Olaya and near Al Malqa are 15 different branches
  const key = `${lang}|${bbox}|${bias.lat.toFixed(2)},${bias.lng.toFixed(2)}|${near ? 1 : 0}|${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const qs = new URLSearchParams({ q, lat: bias.lat.toFixed(4), lon: bias.lng.toFixed(4), limit: "15", lang, bbox });
  // Photon: `zoom` = how wide the focus around the point is (higher = tighter, default 16); `location_bias_scale` =
  // how much a place's prominence still counts against distance (0 = almost only distance, default 0.2).
  // Near the passenger: tight focus, distance first, so the closest branch of a chain comes back.
  // Only the city centre known: a wide, city-sized focus, so the centre doesn't outrank the rest of the city.
  qs.set("zoom", near ? "15" : "11");
  qs.set("location_bias_scale", near ? "0.1" : "0.4");
  const res = await fetch(`${PHOTON}/api/?${qs}`, {
    headers: { "User-Agent": "goti.site place search", Accept: "application/json" },
    signal: AbortSignal.timeout(2500),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`photon ${res.status}`);
  const v = ((await res.json()) as { features?: PhotonFeature[] }).features ?? [];
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), v });
  return v;
}

/** OSM names sometimes carry a stray leading Arabic vowel mark ("ِArafat") or transliteration backticks ("Al `Ulayya"). */
export const cleanName = (s: string) => s.replace(/^[\u0300-\u036f\u064B-\u065F\u0670]+/, "").replace(/[`ʻʼ]/g, "").replace(/\s+/g, " ").trim();

export type ReverseFeature = { name: string; key: string; value: string; type: string; osmId: string; area: string | null; lat: number; lng: number };

/** OpenStreetMap features around a point (streets, shops, mosques…), nearest first. [] when unavailable. */
export async function reverseOnline(p: { lat: number; lng: number }, lang: "en" | "default", radiusKm = 0.35): Promise<ReverseFeature[]> {
  if (!onlineSearchEnabled) return [];
  const key = `rev|${lang}|${p.lat.toFixed(4)},${p.lng.toFixed(4)}|${radiusKm}`;
  let v = cache.get(key);
  if (!v || Date.now() - v.at >= TTL) {
    try {
      const qs = new URLSearchParams({ lat: p.lat.toFixed(6), lon: p.lng.toFixed(6), limit: "15", radius: String(radiusKm), lang });
      const res = await fetch(`${PHOTON}/reverse?${qs}`, {
        headers: { "User-Agent": "goti.site place search", Accept: "application/json" },
        signal: AbortSignal.timeout(2500),
        cache: "no-store",
      });
      if (!res.ok) return [];
      v = { at: Date.now(), v: ((await res.json()) as { features?: PhotonFeature[] }).features ?? [] };
      if (cache.size > 500) cache.delete(cache.keys().next().value!);
      cache.set(key, v);
    } catch {
      return [];
    }
  }
  return v.v
    .filter((f) => f.properties.name)
    .map((f) => ({
      name: cleanName(f.properties.name!),
      key: f.properties.osm_key ?? "",
      value: f.properties.osm_value ?? "",
      type: f.properties.type ?? "",
      osmId: `${f.properties.osm_type ?? ""}${f.properties.osm_id ?? ""}`,
      area: (f.properties.district ?? f.properties.locality) ? cleanName((f.properties.district ?? f.properties.locality)!) : null,
      lng: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    }));
}

/**
 * Search OpenStreetMap. `realOnly` keeps actual venues (malls, hospitals, landmarks…) and drops streets and
 * neighbourhoods, for the inside-Riyadh search. Never throws: a slow or failing geocoder just adds nothing.
 */
export async function searchOnline(
  q: string,
  opts: { cityId?: string | null; near?: { lat: number; lng: number } | null; realOnly?: boolean },
): Promise<OnlinePlace[]> {
  const term = q.trim();
  if (!onlineSearchEnabled || term.length < 3) return [];
  const zones = await activeZones(opts.cityId);
  if (!zones.length) return [];

  // box around every zone (degrees), so results from far away are not even returned
  let s = 90, w = 180, n = -90, e = -180;
  for (const z of zones) {
    const dLat = z.radiusKm / 111;
    const dLng = z.radiusKm / (111 * Math.cos((z.lat * Math.PI) / 180));
    s = Math.min(s, z.lat - dLat);
    n = Math.max(n, z.lat + dLat);
    w = Math.min(w, z.lng - dLng);
    e = Math.max(e, z.lng + dLng);
  }
  const bias = opts.near ?? { lat: zones[0].lat, lng: zones[0].lng };
  const arabic = hasArabic(term);

  let features: PhotonFeature[];
  try {
    features = await photon(term, bias, [w, s, e, n].map((x) => x.toFixed(4)).join(","), arabic ? "default" : "en", Boolean(opts.near));
  } catch {
    return [];
  }

  const out: OnlinePlace[] = [];
  for (const f of features) {
    const p = f.properties;
    const name = p.name ? cleanName(p.name) : "";
    if (!name || p.countrycode !== "SA" || TOO_BIG.has(p.type ?? "")) continue;
    const kind = kindOf(p);
    // inside Riyadh: no neighbourhood or city names, but streets are fine (people paste road names)
    if (opts.realOnly && (kind === "district" || p.osm_key === "boundary" || p.osm_key === "landuse")) continue;
    const [lng, lat] = f.geometry.coordinates;
    const zone = zones.find((z) => inZone({ lat, lng }, z));
    if (!zone) continue;
    // the same venue often comes back twice (the mall and its building): keep the first
    const nn = normText(name);
    if (out.some((o) => normText(o.nameEn) === nn && haversineKm(o, { lat, lng }) < 0.4)) continue;

    const areaRaw = [p.district, p.locality, p.street].find((x) => x && normText(x) !== nn);
    const area = areaRaw ? cleanName(areaRaw) : null;
    const ar = hasArabic(name) ? name : null;
    const body: RefBody = { n: name, ar, a: area, k: kind, c: zone.cityId, lat, lng };
    out.push({ ref: sign(body), nameEn: name, nameAr: ar, kind, area, cityId: zone.cityId, cityName: zone.city.nameEn, lat, lng, rank: out.length });
  }
  return out;
}

const MAP_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.(com|com\.sa))$/i;

/**
 * Follow a short Google Maps link (maps.app.goo.gl/…) to the full URL, which carries the coordinates.
 * Only Google hosts are ever requested. Null when it can't be resolved.
 */
export async function resolveShortLink(link: string): Promise<string | null> {
  let url = link;
  for (let i = 0; i < 4; i++) {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (u.protocol !== "https:" || !MAP_HOSTS.test(u.hostname)) return i > 0 ? url : null;
    if (i > 0 && /google\./i.test(u.hostname)) return url; // reached the full maps URL
    try {
      const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(3000), headers: { "User-Agent": "goti.site place search" } });
      const next = res.headers.get("location");
      if (!next) return null;
      url = new URL(next, u).toString();
    } catch {
      return null;
    }
  }
  return url;
}
