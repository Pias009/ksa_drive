"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import type { PlaceValue } from "@/components/PlaceInput";
import { getCurrentSpot, locationAllowed, ROUGH_M } from "@/lib/current-location";
import { spotText, type SpotAbout } from "@/lib/spot-text";
import { cn } from "@/lib/utils";

const PinPickerMap = dynamic(() => import("@/components/map/PinPickerMap").then((m) => m.PinPickerMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-stone-100" />,
});

const RIYADH = { lat: 24.7136, lng: 46.6753 };

/** `road` = nearest drivable road point (where the chauffeur stops / the route ends), null if not found. */
/** `about` = road / landmark / area around the pin, shown in the pickup / drop-off box after confirming. */
export type PinResult = { lat: number; lng: number; place: PlaceValue; distanceKm: number; road: { lat: number; lng: number; name: string | null } | null; about: SpotAbout | null };

type Road = { name: string | null; lat: number; lng: number; distanceM: number };
/** what's around the pin (OpenStreetMap): shown so the passenger can check it, and it tells the chauffeur where to go */
type About = SpotAbout;

/**
 * Full-screen "set pickup pin": drag the map so the pin sits on the exact spot. Any spot can be pinned.
 * The nearest saved place labels the pickup (and sets its city); the exact point goes to the chauffeur.
 * The nearest road is shown too: off the road (inside a building, a compound…) a dotted line links
 * the pin to the road point where the chauffeur stops.
 * `kind`/`exclude`/`cityId` restrict which saved places can label it (e.g. Riyadh places, no district names).
 */
export function PinPicker({
  start,
  mode = "pickup",
  kind,
  exclude,
  area,
  cityId,
  onConfirm,
  onClose,
}: {
  start: { lat: number; lng: number } | null;
  /** pickup or drop-off: only changes the wording */
  mode?: "pickup" | "drop";
  kind?: string;
  exclude?: string;
  /** city name used in messages, e.g. "Riyadh" */
  area?: string;
  cityId?: string | null;
  onConfirm: (r: PinResult) => void;
  onClose: () => void;
}) {
  const [center, setCenter] = useState(start ?? RIYADH);
  const [moving, setMoving] = useState(false);
  const [near, setNear] = useState<{ place: PlaceValue; distanceKm: number; served: boolean } | null>(null);
  const [road, setRoad] = useState<Road | null>(null);
  const [about, setAbout] = useState<About | null>(null);
  const [loading, setLoading] = useState(true);
  const reqId = useRef(0);
  const [flyTo, setFlyTo] = useState<{ lat: number; lng: number; key: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoErr, setGeoErr] = useState("");
  // how exact the device location was; shown while it is only approximate
  const [geoAcc, setGeoAcc] = useState<number | null>(null);
  async function locate() {
    setLocating(true);
    setGeoErr("");
    setGeoAcc(null);
    try {
      // move the map on the first reading, then again each time the GPS gets more exact
      const s = await getCurrentSpot({
        onFix: (f) => {
          setFlyTo({ lat: f.lat, lng: f.lng, key: Date.now() });
          setGeoAcc(f.accuracy);
        },
      });
      setGeoAcc(s.accuracy); // the map is already there (onFix gets every better reading)
    } catch (e) {
      setGeoErr(e instanceof Error ? e.message : "Couldn't find your location.");
    } finally {
      setLocating(false);
    }
  }
  // pickup with no starting point: jump to where the passenger is, if they already allowed location
  useEffect(() => {
    if (start || mode !== "pickup") return;
    let live = true;
    locationAllowed().then((ok) => { if (ok && live) locate(); });
    return () => {
      live = false;
    };
    // once, when the picker opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (moving) return;
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng) });
        if (kind) qs.set("kind", kind);
        if (exclude) qs.set("exclude", exclude);
        if (cityId) qs.set("city", cityId);
        // nearest saved place (label + city) and nearest road (where the chauffeur stops), together
        const [data, r] = await Promise.all([
          fetch(`/api/places?${qs}`).then((x) => x.json()),
          fetch(`/api/route/nearest?lat=${center.lat}&lng=${center.lng}`)
            .then((x) => x.json())
            .catch(() => null),
        ]);
        if (id !== reqId.current) return;
        setNear(data.place ? { place: data.place, distanceKm: data.distanceKm, served: data.served !== false } : null);
        setRoad(r && typeof r.lat === "number" ? { name: r.road, lat: r.lat, lng: r.lng, distanceM: r.distanceM } : null);
        setAbout(r && !r.error ? { road: r.road ?? null, roadAr: r.roadAr ?? null, landmark: r.landmark ?? null, landmarkM: r.landmarkM ?? null, area: r.area ?? null } : null);
      } catch {
        if (id === reqId.current) {
          setNear(null);
          setRoad(null);
          setAbout(null);
        }
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [center, moving, kind, exclude, cityId]);

  // Esc closes, like the other sheets.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // any spot can be pinned; it only needs a saved place nearby (any distance) to label it
  // …and the pin must be inside an active service zone (admin → Fares & traffic → Service zones)
  const canConfirm = !moving && !loading && near != null && near.served;
  const offRoad = !moving && !loading && road != null && road.distanceM > 15;
  // headline: the road; then a landmark the chauffeur can see, the neighbourhood and the city
  const text = spotText(about, near?.place.nameEn);
  const title = text?.title ?? "";
  const subtitle = [text?.sub, near?.place.cityName].filter(Boolean).join(" · ");

  return (
    <div className="otg-step fixed inset-0 z-[1100] bg-white text-black" role="dialog" aria-modal="true" aria-label={mode === "drop" ? "Set drop-off pin" : "Set pickup pin"}>
      {/* map fills the whole screen; header and bottom panel float on top */}
      <div className="absolute inset-0">
        <PinPickerMap
          center={start ?? RIYADH}
          onMove={(p) => {
            setMoving(p.moving);
            if (!p.moving) setCenter({ lat: p.lat, lng: p.lng });
          }}
          road={offRoad ? { from: center, to: road } : null}
          flyTo={flyTo}
          className="otg-pinmap h-full w-full"
        />
        {/* tall fixed pin: the tip of the stem marks the map centre; it lifts while dragging */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-full" aria-hidden="true">
          <div className={cn("flex flex-col items-center transition-transform duration-150 ease-out", moving && "-translate-y-3")}>
            <span className="grid size-14 place-items-center rounded-full bg-black text-white shadow-xl ring-4 ring-white">
              <Icon name="user" size={24} />
            </span>
            <span className="h-14 w-1 rounded-b-full bg-black shadow" />
          </div>
        </div>
        <span
          className={cn("pointer-events-none absolute left-1/2 top-1/2 z-10 h-2 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 transition-all duration-150", moving && "h-1.5 w-6 bg-black/25")}
          aria-hidden="true"
        />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button onClick={onClose} className="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-white shadow-lg ring-1 ring-black/10 transition active:scale-95" aria-label="Close">
          <Icon name="arrowLeft" size={22} />
        </button>
        <p className="mx-auto rounded-full bg-white/95 px-4 py-2 text-sm font-medium shadow-lg ring-1 ring-black/10">{mode === "drop" ? "Drag the map to where you’re going" : "Drag the map to your exact spot"}</p>
        <button
          onClick={locate}
          disabled={locating}
          className="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-white text-[#0b6466] shadow-lg ring-1 ring-black/10 transition active:scale-95 disabled:opacity-60"
          aria-label="Go to my current location"
          title="My current location"
        >
          <Icon name="locate" size={22} className={locating ? "animate-pulse" : ""} />
        </button>
      </header>
      {!geoErr && geoAcc != null && (locating || geoAcc > ROUGH_M) && (
        <p role="status" className="absolute inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-20 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 shadow-lg ring-1 ring-amber-200">
          {locating
            ? `Finding your exact spot… (±${geoAcc} m)`
            : `Your location is approximate (±${geoAcc} m). Drag the map so the pin is on your exact spot.`}
        </p>
      )}
      {geoErr && (
        <p role="alert" className="absolute inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-20 rounded-xl bg-rose-600 px-3 py-2 text-sm text-white shadow-lg">
          {geoErr}
        </p>
      )}

      <div className="absolute inset-x-0 bottom-0 z-20 space-y-3 rounded-t-3xl bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-8px_30px_rgb(0_0_0/0.15)] sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 sm:rounded-3xl">
        <div className="flex min-h-12 items-center gap-3" aria-live="polite">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-stone-100"><Icon name="pin" size={18} /></span>
          <div className="min-w-0 flex-1">
            {moving || loading ? (
              <p className="text-sm text-black/50">Finding the road and landmarks…</p>
            ) : !near ? (
              <p className="text-sm text-rose-700">Couldn&apos;t find a nearby area{area ? ` in ${area}` : ""}. Move the pin a little and try again.</p>
            ) : !near.served ? (
              <p className="text-sm text-rose-700">This spot is outside our service area{area ? ` in ${area}` : ""}. Move the pin into the city.</p>
            ) : (
              <>
                <p className="flex items-baseline gap-2">
                  <span className="truncate font-semibold">{title}</span>
                  {about?.roadAr && (
                    <span dir="rtl" lang="ar" className="ml-auto max-w-[45%] shrink-0 truncate text-xs text-black/55">
                      {about.roadAr}
                    </span>
                  )}
                </p>
                <p className="truncate text-xs text-black/55">{subtitle}</p>
                {offRoad && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#0b6466]">
                    <span aria-hidden className="tracking-[0.2em]">•••</span> {road.distanceM < 1000 ? `${road.distanceM} m` : `${(road.distanceM / 1000).toFixed(1)} km`} to the road · {mode === "drop" ? "the ride ends at the dot" : "your chauffeur stops at the dot"}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <button
          disabled={!canConfirm}
          onClick={() => {
            if (!near) return;
            play("tap");
            onConfirm({ lat: center.lat, lng: center.lng, place: near.place, distanceKm: near.distanceKm, road: road ? { lat: road.lat, lng: road.lng, name: road.name } : null, about });
          }}
          className="h-14 w-full rounded-2xl bg-black text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40"
        >
          {mode === "drop" ? "Confirm drop-off here" : "Confirm pickup here"}
        </button>
      </div>
    </div>
  );
}
