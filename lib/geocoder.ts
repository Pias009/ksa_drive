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

type RefBody = { n: string; a: string | null; k: string; c: string; lat: number; lng: number; ar: string | null };

function sign(b: RefBody): string {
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

async function photon(q: string, bias: { lat: number; lng: number }, bbox: string, lang: string): Promise<PhotonFeature[]> {
  const key = `${lang}|${bbox}|${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const qs = new URLSearchParams({ q, lat: bias.lat.toFixed(4), lon: bias.lng.toFixed(4), limit: "15", lang, bbox });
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
    features = await photon(term, bias, [w, s, e, n].map((x) => x.toFixed(4)).join(","), arabic ? "default" : "en");
  } catch {
    return [];
  }

  const out: OnlinePlace[] = [];
  for (const f of features) {
    const p = f.properties;
    const name = p.name?.trim();
    if (!name || p.countrycode !== "SA" || TOO_BIG.has(p.type ?? "")) continue;
    const kind = kindOf(p);
    if (opts.realOnly && (kind === "street" || kind === "district" || p.osm_key === "boundary" || p.osm_key === "landuse")) continue;
    const [lng, lat] = f.geometry.coordinates;
    const zone = zones.find((z) => inZone({ lat, lng }, z));
    if (!zone) continue;
    // the same venue often comes back twice (the mall and its building): keep the first
    const nn = normText(name);
    if (out.some((o) => normText(o.nameEn) === nn && haversineKm(o, { lat, lng }) < 0.4)) continue;

    const area = [p.district, p.locality, p.street].find((x) => x && normText(x) !== nn) ?? null;
    const ar = hasArabic(name) ? name : null;
    const body: RefBody = { n: name, ar, a: area, k: kind, c: zone.cityId, lat, lng };
    out.push({ ref: sign(body), nameEn: name, nameAr: ar, kind, area, cityId: zone.cityId, cityName: zone.city.nameEn, lat, lng, rank: out.length });
  }
  return out;
}
