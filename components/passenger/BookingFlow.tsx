"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import { MapView, type MapPoint } from "@/components/map/MapView";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import type { District } from "@/components/passenger/DistrictSelect";
import { CarPicker } from "@/components/passenger/CarPicker";
import { PinPicker } from "@/components/passenger/PinPicker";
import { Spinner } from "@/components/forms";
import { createRide } from "@/lib/actions/ride";
import { BREAK_OPTIONS } from "@/lib/constants";
import type { FareQuote } from "@/lib/fare";
import { getCurrentSpot, locationAllowed } from "@/lib/current-location";
import { cn, leadLabel, sar } from "@/lib/utils";

export type TripType = "RIYADH_DISTRICT" | "STANDARD" | "HOURLY";
type Quote = FareQuote & { km: number; minutes: number; breakMinutes: number; destinations: number; cityId: string; options?: { categoryId: string; recommended: number }[] };
type Dest = { key: number; place: PlaceValue | null; breakMin: number };
type Availability = Record<string, { total: number; free: number }>;

export type BookingInit = {
  tripType?: TripType;
  /** hourly chauffeur: hours booked */
  hours?: number;
  places?: PlaceValue[];
  breaks?: number[];
  seats?: number;
  categoryId?: string | null;
  acRequired?: boolean;
  womenOnly?: boolean;
  services?: string[];
  destination?: PlaceValue | null;
  /** exact pickup spot already pinned (from the home map) */
  pin?: { lat: number; lng: number } | null;
};

export type BookingConfig = {
  cityId: string | null;
  riyadhCityId: string | null;
  isFemale: boolean;
  maxDestinations: number;
  minLeadMin: number;
  intercityMinLeadMin: number;
  riyadhMinLeadMin: number;
  hourlyMinLeadMin: number;
  hourly: { enabled: boolean; minHours: number; maxHours: number; ratePerHour: number };
  districts: District[];
  categories: { id: string; key: string; name: string; seats: number; multiplier: number; photo: string | null }[];
  services: { key: string; label: string }[];
  recent: PlaceValue[];
};

let keySeq = 1;
const localInput = (ms: number) => {
  const d = new Date(ms);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};
/** Earliest allowed pickup: now + lead time, rounded up to the next 5 minutes. */
const earliestMs = (leadMin: number) => Math.ceil((Date.now() + leadMin * 60_000) / 300_000) * 300_000;

const FROM_HOME = "otg:fromHome";
/** Called by links on the home screen so "close" can go back instead of stacking history. */
export function markFromHome() {
  try {
    sessionStorage.setItem(FROM_HOME, "1");
  } catch {}
}

/**
 * Full-screen booking page: step 1 "Where", step 2 "Review" (map + time + fare).
 * /ride/book = city to city, /ride/book/district = inside Riyadh, /ride/book/hourly = hourly (fixed per page).
 * Pickup comes from the place list, a pin the passenger drags on the map, or their current location (read once, on tap).
 */
export function BookingFlow({ cfg, init }: { cfg: BookingConfig; init: BookingInit }) {
  const router = useRouter();
  const [step, setStepState] = useState<"where" | "review">("where");

  // The review step gets its own history entry so the phone's back button/gesture returns to "where".
  const goReview = () => {
    window.history.pushState({ ...window.history.state, otgStep: "review" }, "");
    setStepState("review");
    play("tap");
  };
  const goWhere = () => {
    if (window.history.state?.otgStep === "review") window.history.back();
    else setStepState("where");
  };
  useEffect(() => {
    const onPop = () => setStepState(window.history.state?.otgStep === "review" ? "review" : "where");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const close = () => {
    let fromHome = false;
    try {
      fromHome = sessionStorage.getItem(FROM_HOME) === "1";
      sessionStorage.removeItem(FROM_HOME);
    } catch {}
    if (fromHome) router.back();
    else router.replace("/ride");
  };
  const tripType: TripType = init.tripType ?? "STANDARD";
  const [pickup, setPickupState] = useState<PlaceValue | null>(init.places?.[0] ?? null);
  // exact spot the passenger pinned on the map (pickup place = nearest saved place)
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(init.pin ?? null);
  const [pinOpen, setPinOpen] = useState(false);
  // true when the pickup pin came from the device's current location
  const [pinIsGps, setPinIsGps] = useState(false);
  const [locating, setLocating] = useState(false);
  const setPickup = (p: PlaceValue | null) => {
    setPickupState(p);
    setPin(null);
    setPinIsGps(false);
  };
  // exact drop-off the passenger pinned (snapped to the nearest road); belongs to the destination it was set on
  const [dropPin, setDropPin] = useState<{ key: number; lat: number; lng: number } | null>(null);
  const [dropPinOpen, setDropPinOpen] = useState(false);
  /**
   * Pickup = where the passenger is now: read the device location once, label it with the nearest saved place
   * (Riyadh places only on the inside-Riyadh page) and keep the exact point as the pickup pin.
   * `quiet` = automatic fill on page open: no error popups.
   */
  async function fillFromMyLocation(quiet: boolean) {
    setLocating(true);
    try {
      const spot = await getCurrentSpot();
      const qs = new URLSearchParams({ lat: String(spot.lat), lng: String(spot.lng) });
      if (tripType === "RIYADH_DISTRICT") {
        qs.set("exclude", "district");
        if (cfg.riyadhCityId) qs.set("city", cfg.riyadhCityId);
      }
      const d = await (await fetch(`/api/places?${qs}`)).json();
      if (!d.place) throw new Error("No saved place near you. Search a place or drop a pin.");
      if (d.served === false) throw new Error(`You're outside our service area${d.place.cityName ? ` in ${d.place.cityName}` : ""}. Search your pickup place instead.`);
      setPickupState(d.place);
      setPin({ lat: spot.lat, lng: spot.lng });
      setPinIsGps(true);
      if (!quiet) play("tap");
    } catch (e) {
      if (!quiet) toast.error(e instanceof Error ? e.message : "Couldn't find your location.");
    } finally {
      setLocating(false);
    }
  }
  // empty pickup + location already allowed for this site → fill it from where the passenger is, once
  useEffect(() => {
    if (pickup || init.pin || tripType === "HOURLY") return;
    let live = true;
    locationAllowed().then((ok) => { if (ok && live) fillFromMyLocation(true); });
    return () => {
      live = false;
    };
    // once, on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // optional flight number: the chauffeur meets the passenger at arrivals
  const [flightNo, setFlightNo] = useState("");
  const [dests, setDests] = useState<Dest[]>(
    init.places && init.places.length > 1
      ? init.places.slice(1).map((p, i) => ({ key: keySeq++, place: p, breakMin: init.breaks?.[i + 1] ?? 0 }))
      : [{ key: keySeq++, place: init.destination ?? null, breakMin: 0 }],
  );
  const lastDest = dests[dests.length - 1];
  const lastKey = lastDest?.key;
  const drop = useMemo(() => (tripType !== "HOURLY" && dropPin && lastKey === dropPin.key ? { lat: dropPin.lat, lng: dropPin.lng } : null), [tripType, dropPin, lastKey]);
  // Passengers don't pick seats; the car type (Economy / Business / SUV) sets the size.
  const seats = 1;
  // Economy / Business / SUV are offered; default to the first (Economy).
  const [categoryId, setCategoryId] = useState<string | null>(
    cfg.categories.some((c) => c.id === init.categoryId) ? init.categoryId! : cfg.categories[0]?.id ?? null,
  );
  // No AC / non-AC choice for passengers; never filter drivers by AC.
  const acRequired = false;
  const [womenOnly, setWomenOnly] = useState(init.womenOnly ?? false);
  const [svc, setSvc] = useState<string[]>(init.services ?? []);
  const [note, setNote] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const isDistrict = tripType === "RIYADH_DISTRICT";
  const isHourly = tripType === "HOURLY";
  const hourChoices = useMemo(() => {
    const { minHours, maxHours } = cfg.hourly;
    return [minHours, 2, 3, 4, 5, 6, 8, 10, 12, maxHours].filter((h, i, a) => h >= minHours && h <= maxHours && a.indexOf(h) === i).sort((a, b) => a - b);
  }, [cfg.hourly]);
  const [hours, setHours] = useState(() => (init.hours && init.hours >= cfg.hourly.minHours && init.hours <= cfg.hourly.maxHours ? init.hours : cfg.hourly.minHours));
  const cityIds = new Set([pickup?.cityId, ...dests.map((d) => d.place?.cityId)].filter(Boolean));
  const intercity = !isDistrict && !isHourly && cityIds.size > 1;
  const minLead = isDistrict ? cfg.riyadhMinLeadMin : isHourly ? cfg.hourlyMinLeadMin : intercity ? cfg.intercityMinLeadMin : cfg.minLeadMin;
  // pickup date and time, chosen on the first screen (defaults to the earliest allowed time)
  const [date, setDate] = useState(() => localInput(earliestMs(minLead)).slice(0, 10));
  const [time, setTime] = useState(() => localInput(earliestMs(minLead)).slice(11, 16));
  const [avail, setAvail] = useState<Availability | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [fare, setFare] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // ticks the clock and re-checks prices + car availability on the review screen
    const t = setInterval(() => setNow(Date.now()), 15_000);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearInterval(t);
      document.body.style.overflow = prev;
    };
  }, []);

  const allSet = Boolean(pickup && (isHourly || dests.every((d) => d.place)));
  const placeIds = useMemo(() => (isHourly ? [pickup?.id] : [pickup?.id, ...dests.map((d) => d.place?.id)]).filter(Boolean) as string[], [pickup, dests, isHourly]);
  const breaks = useMemo(() => (isHourly ? [0] : [0, ...dests.map((d, i) => (i === dests.length - 1 ? 0 : d.breakMin))]), [dests, isHourly]);
  const pickupIso = useMemo(() => {
    const d = new Date(`${date}T${time}`);
    return date && time && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
  }, [date, time]);

  useEffect(() => {
    if (step !== "review" || !allSet) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/fare/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ placeIds, breaks, categoryId, at: pickupIso, pickupPoint: pin, dropPoint: drop, hours: isHourly ? hours : undefined }),
          signal: ctrl.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          setQuote(null);
          setQuoteErr(data.error ?? "Could not calculate fare.");
        } else {
          setQuoteErr("");
          setQuote(data.quote);
          // hourly: always the fixed price; other trips keep the passenger's offer while it stays in range
          setFare((f) => (isHourly || f == null || f < data.quote.min || f > data.quote.max ? data.quote.recommended : f));
          const av: Availability = data.availability ?? {};
          setAvail(av);
          // the chosen car type just got fully booked: move to the first type that still has a free car
          if (categoryId && (av[categoryId]?.free ?? 0) === 0) {
            const alt = cfg.categories.find((c) => (av[c.id]?.free ?? 0) > 0);
            if (alt) {
              setCategoryId(alt.id);
              setFare(null);
            }
          }
        }
      } catch {}
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [step, allSet, placeIds, breaks, categoryId, pickupIso, pin, drop, isHourly, hours, now, cfg.categories]);

  const setDest = (i: number, patch: Partial<Dest>) => setDests((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  function chooseRecent(p: PlaceValue) {
    if (!pickup) {
      setPickup(p);
      return;
    }
    const empty = dests.findIndex((d) => !d.place);
    setDest(empty >= 0 ? empty : dests.length - 1, { place: p });
  }

  const mapPoints: MapPoint[] = useMemo(() => {
    const pts: MapPoint[] = [];
    const pk = pin ?? (pickup?.lat != null ? { lat: pickup.lat, lng: pickup.lng! } : null);
    if (pk) pts.push({ ...pk, kind: "pickup", label: pickup?.nameEn ?? "Pickup" });
    if (!isHourly) dests.forEach((d, i) => {
      const lastOne = i === dests.length - 1;
      if (lastOne && drop) pts.push({ ...drop, kind: "drop", label: d.place?.nameEn ?? "Drop-off" });
      else if (d.place?.lat != null) pts.push({ lat: d.place.lat, lng: d.place.lng!, kind: lastOne ? "drop" : "stop", label: d.place.nameEn });
    });
    return pts;
  }, [pickup, dests, pin, drop, isHourly]);

  const fail = (m: string) => {
    setError(m);
    toast({ title: "Can't book yet", body: m, tone: "error" });
  };

  async function book() {
    setError("");
    if (!quote || fare == null || !pickupIso) return;
    const timeErr = pickupTimeError();
    if (timeErr) return fail(timeErr);
    if (selectedBusy) return fail("That car type is busy at this time. Choose another car or time.");
    const flight = flightNo.trim().toUpperCase();
    const whenText = new Date(pickupIso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    const ok = await confirmSheet({
      title: `Book this ride for ${sar(fare)}?`,
      icon: "car",
      body: (
        <span className="block space-y-0.5">
          <span className="block truncate">{isHourly ? `${pickup?.nameEn} · ${hours} hours with your chauffeur` : `${pickup?.nameEn} → ${dests[dests.length - 1]?.place?.nameEn}`}</span>
          <span className="block">Pickup {whenText} · {cfg.categories.find((c) => c.id === categoryId)?.name ?? "Any car"} · cash</span>
          {flight && <span className="block">Flight {flight} · your chauffeur meets you at arrivals</span>}
          <span className="block pt-1 text-xs opacity-80">Our team will assign the best-rated chauffeur and notify you.</span>
        </span>
      ),
      confirmLabel: "Confirm Ride",
      cancelLabel: "Edit",
    });
    if (!ok) return;
    start(async () => {
      const res = await createRide({
        tripType,
        hours: isHourly ? hours : undefined,
        placeIds,
        breaks,
        offeredFare: fare,
        seats,
        categoryId,
        acRequired,
        womenOnly,
        services: svc,
        note,
        when: { at: pickupIso },
        pickupPoint: pin,
        dropPoint: drop,
        arrival: flight ? { mode: "FLIGHT", ref: flight, at: null, info: "" } : null,
      });
      if (res?.error) fail(res.error);
      else if (res?.data?.rideId) {
        toast({ title: "Ride booked!", body: "We'll notify you when a chauffeur is assigned.", tone: "success" });
        router.push(`/ride/${res.data.rideId}`);
      }
    });
  }

  // inside Riyadh: real places only (malls, centres, landmarks…), never district names
  const recent = cfg.recent.filter((p) => (isDistrict ? p.cityId === cfg.riyadhCityId && p.kind !== "district" : true)).slice(0, 6);
  const nearPt = pin ?? (pickup?.lat != null && pickup.lng != null ? { lat: pickup.lat, lng: pickup.lng } : null);
  /** The route decides the minimum lead time (in city vs city to city), so check it when leaving each screen. */
  function pickupTimeError() {
    if (!pickupIso) return "Choose a pickup date and time.";
    if ((new Date(pickupIso).getTime() - Date.now()) / 60_000 < minLead - 1) return `Pickup must be at least ${leadLabel(minLead)} from now.`;
    return null;
  }
  /** Where → Review (car types, availability and price). */
  const next = () => {
    const err = pickupTimeError();
    if (err) {
      // too soon for this kind of trip (e.g. city to city needs a day): offer the earliest allowed time
      const e = localInput(earliestMs(minLead));
      setDate(e.slice(0, 10));
      setTime(e.slice(11, 16));
      return fail(`${err} We set the earliest time; tap Next again to continue.`);
    }
    setError("");
    goReview();
  };
  const selectedBusy = Boolean(avail && categoryId && (avail[categoryId]?.free ?? 0) === 0);
  const noneFree = Boolean(avail && cfg.categories.every((c) => (avail[c.id]?.free ?? 0) === 0));
  const step5 = quote ? Math.max(1, Math.round((quote.max - quote.min) / 20)) : 1;

  return (
    <div className="otg-flow fixed inset-0 z-[1000] flex h-dvh flex-col bg-white text-black" role="dialog" aria-modal="true" aria-label="Book a ride">
      <header className="flex shrink-0 items-center gap-3 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 sm:pt-4">
        <button onClick={() => (step === "review" ? goWhere() : close())} className="flex size-11 items-center justify-center rounded-full transition hover:bg-black/10 active:scale-95" aria-label={step === "review" ? "Back to route" : "Close"}>
          <Icon name="arrowLeft" size={22} />
        </button>
        <div className="flex-1 text-center">
          <h1 className="text-lg font-semibold leading-tight">{step === "review" ? "Review & book" : isDistrict ? "Ride in Riyadh" : isHourly ? "Hourly chauffeur" : "City to city"}</h1>
          <div className="mx-auto mt-1.5 flex w-16 gap-1" aria-hidden="true">
            <span className="h-1 flex-1 rounded-full bg-black" />
            <span className={cn("h-1 flex-1 rounded-full transition-colors duration-300", step === "review" ? "bg-black" : "bg-black/20")} />
          </div>
        </div>
        <span className="size-11" />
      </header>

      {step === "where" ? (
        <div key="where" className="otg-step no-scrollbar mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-32">
          <ModeTabs active={tripType} hourly={cfg.hourly.enabled} leads={{ RIYADH_DISTRICT: cfg.riyadhMinLeadMin, HOURLY: cfg.hourlyMinLeadMin, STANDARD: cfg.intercityMinLeadMin }} />

          <div className="space-y-2.5">
            {isDistrict ? (
              <PlaceInput value={pickup} onChange={setPickup} cityId={cfg.riyadhCityId} exclude="district" near={pin} allowCreate={false} dot="pickup" placeholder="Pickup: mall, centre, place…" ariaLabel="Pickup" emptyHint="Can't find it? Drop a pin on the map below." />
            ) : (
              <PlaceInput value={pickup} onChange={setPickup} cityId={cfg.cityId} dot="pickup" placeholder="Pickup" ariaLabel="Pickup" />
            )}
            {!pinIsGps && (
              <button onClick={() => fillFromMyLocation(false)} disabled={locating} className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-[#0b6466] disabled:opacity-60">
                <Icon name="locate" size={16} className={locating ? "animate-pulse" : ""} /> {locating ? "Finding your location…" : "Use my current location"}
              </button>
            )}
            {pin ? (
              <div className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-50 px-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
                <Icon name={pinIsGps ? "locate" : "pin"} size={16} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">{pinIsGps ? "Your current location" : "Exact pin set"}{pickup ? ` · near ${pickup.nameEn}` : ""}</span>
                <button onClick={() => setPinOpen(true)} className="h-9 rounded-lg px-2 font-medium underline-offset-2 hover:underline">Change</button>
                <button onClick={() => { setPin(null); setPinIsGps(false); }} className="grid size-9 place-items-center rounded-lg hover:bg-emerald-100" aria-label="Remove pin"><Icon name="x" size={16} /></button>
              </div>
            ) : (
              <button onClick={() => setPinOpen(true)} className="flex min-h-11 items-center gap-2 px-1 text-sm font-medium text-[#0b6466]">
                <Icon name="pin" size={16} /> {pickup ? "Set exact pickup spot on map" : "Or drop a pin on the map"}
              </button>
            )}

            {isHourly && (
              <div className="pt-3">
                <p className="mb-2 flex items-center gap-2 text-sm text-black/60"><Icon name="clock" size={16} /> How long?</p>
                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Hours">
                  {hourChoices.map((h) => (
                    <button
                      key={h}
                      role="radio"
                      aria-checked={hours === h}
                      onClick={() => { play("tap"); setHours(h); }}
                      className={cn("press flex h-14 flex-col items-center justify-center rounded-2xl text-base font-semibold transition-colors", hours === h ? "bg-black text-white" : "bg-stone-100 text-black hover:bg-stone-200")}
                    >
                      {h}<span className={cn("text-[11px] font-medium", hours === h ? "text-white/70" : "text-black/50")}>hours</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!isHourly && dests.map((d, i) => {
              const last = i === dests.length - 1;
              const label = last ? "Destination" : `Stop ${i + 1}`;
              return (
                <div key={d.key}>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      {isDistrict ? (
                        <PlaceInput value={d.place} onChange={(p) => { setDest(i, { place: p }); if (last) setDropPin(null); }} cityId={cfg.riyadhCityId} exclude="district" near={nearPt} allowCreate={false} dot={last ? "drop" : "stop"} placeholder={last ? "Where to? Mall, centre, place…" : `Stop ${i + 1}`} ariaLabel={label} />
                      ) : (
                        <PlaceInput value={d.place} onChange={(p) => { setDest(i, { place: p }); if (last) setDropPin(null); }} dot={last ? "drop" : "stop"} placeholder={last ? "Where to?" : `Stop ${i + 1}`} ariaLabel={label} autoFocus={i === 0 && Boolean(init.pin) && !d.place} />
                      )}
                    </div>
                    {dests.length > 1 && (
                      <button onClick={() => setDests(dests.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center rounded-full text-black/60 hover:bg-black/10" aria-label={`Remove ${label}`}>
                        <Icon name="x" size={18} />
                      </button>
                    )}
                  </div>
                  {last && (drop ? (
                    <div className="mt-2 flex min-h-11 items-center gap-2 rounded-xl bg-teal-50 px-3 text-sm text-teal-900 ring-1 ring-teal-200">
                      <Icon name="pin" size={16} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">Exact drop-off pin set{d.place ? ` · near ${d.place.nameEn}` : ""}</span>
                      <button onClick={() => setDropPinOpen(true)} className="h-9 rounded-lg px-2 font-medium underline-offset-2 hover:underline">Change</button>
                      <button onClick={() => setDropPin(null)} className="grid size-9 place-items-center rounded-lg hover:bg-teal-100" aria-label="Remove drop-off pin"><Icon name="x" size={16} /></button>
                    </div>
                  ) : (
                    <button onClick={() => setDropPinOpen(true)} className="mt-1 flex min-h-11 items-center gap-2 px-1 text-sm font-medium text-[#0b6466]">
                      <Icon name="pin" size={16} /> {d.place ? "Set exact drop-off spot on map" : "Or drop a pin for your destination"}
                    </button>
                  ))}
                  {!last && (
                    <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-6">
                      {BREAK_OPTIONS.map((b) => (
                        <button key={b} onClick={() => setDest(i, { breakMin: b })} className={cn("press h-9 shrink-0 rounded-full px-3.5 text-[13px]", d.breakMin === b ? "bg-amber-500 text-black" : "bg-stone-200 text-black/70")}>
                          {b === 0 ? "No break" : `☕ ${b}m`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {!isHourly && dests.length < cfg.maxDestinations && (
              <button onClick={() => { play("tap"); setDests([...dests, { key: keySeq++, place: null, breakMin: 0 }]); }} className="flex min-h-11 items-center gap-2 px-1 text-sm font-medium text-black/80">
                <Icon name="plus" size={16} /> Add stop
              </button>
            )}
          </div>

          <fieldset className="mt-5 space-y-2.5">
            <legend className="mb-2 flex items-center gap-2 text-sm text-black/60"><Icon name="clock" size={16} /> Pickup date &amp; time</legend>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block px-1 text-xs font-medium text-black/55">Date</span>
                <input type="date" value={date} min={localInput(now).slice(0, 10)} onChange={(e) => setDate(e.target.value)} required className="h-12 w-full rounded-2xl bg-stone-100 px-4 text-black outline-none focus-visible:ring-2 focus-visible:ring-[#12807F]" />
              </label>
              <label className="block">
                <span className="mb-1 block px-1 text-xs font-medium text-black/55">Time</span>
                <input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} required className="h-12 w-full rounded-2xl bg-stone-100 px-4 text-black outline-none focus-visible:ring-2 focus-visible:ring-[#12807F]" />
              </label>
            </div>
            <p className="px-1 text-xs text-black/45">Earliest pickup: {leadLabel(minLead)} from now.</p>
            <label className="block">
              <span className="mb-1 block px-1 text-xs font-medium text-black/55">Flight number <span className="font-normal text-black/40">(optional)</span></span>
              <input value={flightNo} onChange={(e) => setFlightNo(e.target.value)} maxLength={12} autoCapitalize="characters" autoComplete="off" placeholder="e.g. SV 1022" className="h-12 w-full rounded-2xl bg-stone-100 px-4 uppercase text-black outline-none placeholder:normal-case placeholder:text-black/35 focus-visible:ring-2 focus-visible:ring-[#12807F]" />
            </label>
          </fieldset>

          {recent.length > 0 && (
            <>
              <p className="mb-1 mt-6 text-sm text-black/50">Recent locations</p>
              <ul>
                {recent.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => chooseRecent(p)} className="press flex min-h-12 w-full items-center gap-4 rounded-xl py-3 text-left transition hover:bg-black/5">
                      <Icon name="history" size={20} className="shrink-0 text-black/60" />
                      <span className="min-w-0 flex-1 truncate text-[15px]">{p.nameEn}{p.cityName ? <span className="text-black/45">, {p.cityName}</span> : null}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {tripType === "STANDARD" && <p className="mt-6 text-xs text-black/40">Book ahead: at least {leadLabel(cfg.minLeadMin)} before pickup inside a city, {leadLabel(cfg.intercityMinLeadMin)} for city to city trips.</p>}
        </div>
      ) : (
        <div key="review" className="otg-step no-scrollbar mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-32">
          <MapView points={mapPoints} route stats theme="light" className="relative -mx-4 h-[52dvh] min-h-80 shrink-0 overflow-hidden sm:mx-0 sm:h-[28rem] sm:rounded-3xl" />

          <div className="mt-4 space-y-1 rounded-2xl bg-stone-100 px-4 py-3 text-sm">
            <p className="flex items-center gap-3"><span className="size-2.5 rounded-full bg-emerald-500" /><span className="truncate">{pickup?.nameEn}</span>{pin && <span className="shrink-0 text-xs text-emerald-700">· exact pin</span>}</p>
            {isHourly && (
              <p className="flex items-center gap-3"><Icon name="clock" size={14} className="text-black/60" /><span>{hours} hours with your chauffeur</span></p>
            )}
            {!isHourly && dests.map((d, i) => (
              <p key={d.key} className="flex items-center gap-3">
                <span className={cn("size-2.5 rounded-full", i === dests.length - 1 ? "bg-[#12807F]" : "bg-amber-500")} />
                <span className="truncate">{d.place?.nameEn}</span>
                {drop && i === dests.length - 1 && <span className="shrink-0 text-xs text-teal-700">· exact pin</span>}
                {d.breakMin > 0 && i < dests.length - 1 && <span className="text-xs text-amber-700">☕ {d.breakMin}m</span>}
              </p>
            ))}
            {pickupIso && (
              <p className="flex items-center gap-3 border-t border-black/5 pt-1.5 text-black/70">
                <Icon name="clock" size={14} className="text-black/60" />
                <span>{new Date(pickupIso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}{flightNo.trim() ? ` · Flight ${flightNo.trim().toUpperCase()}` : ""}</span>
                <button onClick={goWhere} className="ml-auto text-xs font-medium text-[#0b6466] underline-offset-2 hover:underline">Change</button>
              </p>
            )}
          </div>

          {cfg.categories.length > 0 && (
            <>
              <p className="mb-2 mt-5 flex items-center justify-between text-sm text-black/60">
                <span className="flex items-center gap-2"><Icon name="car" size={16} /> Choose your car</span>
                <span className="text-xs text-black/40">{avail ? "Live availability" : "Checking cars…"} · Swipe →</span>
              </p>
              <CarPicker
                options={cfg.categories}
                value={categoryId}
                onChange={(id) => {
                  if (id === categoryId) return;
                  setCategoryId(id);
                  setFare(null);
                }}
                price={(c) => (quote ? (c.id === categoryId ? quote.recommended : quote.options?.find((o) => o.categoryId === c.id)?.recommended ?? null) : null)}
                free={(c) => (avail ? avail[c.id]?.free ?? 0 : null)}
              />
              {noneFree && (
                <p className="mt-2 rounded-xl bg-rose-500/10 px-4 py-3 text-sm text-rose-700">
                  All cars are busy at this time. <button onClick={goWhere} className="font-semibold underline underline-offset-2">Pick another time</button>
                </p>
              )}
            </>
          )}

          <button onClick={() => setShowOptions(!showOptions)} aria-expanded={showOptions} className="mt-5 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-stone-100 px-4 py-3 text-left text-sm">
            <span className="flex min-w-0 items-center gap-2"><Icon name="settings" size={16} className="shrink-0" /> {[svc.length ? `${svc.length} extra${svc.length > 1 ? "s" : ""}` : "Extras & note", womenOnly ? "Women-only" : ""].filter(Boolean).join(" · ")}</span>
            <Icon name={showOptions ? "chevronDown" : "chevronRight"} size={16} className="text-black/50" />
          </button>
          {showOptions && (
            <div className="mt-2 space-y-3 rounded-2xl bg-stone-100 p-4">
              <div className="flex flex-wrap gap-2">
                {cfg.isFemale && <Chip on={womenOnly} onClick={() => setWomenOnly(!womenOnly)}>Women-only</Chip>}
                {cfg.services.map((s) => <Chip key={s.key} on={svc.includes(s.key)} onClick={() => setSvc(svc.includes(s.key) ? svc.filter((x) => x !== s.key) : [...svc, s.key])}>{s.label}</Chip>)}
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note for chauffeur" className="h-12 w-full rounded-xl bg-stone-200 px-3 text-black outline-none placeholder:text-black/40" />
            </div>
          )}

          <div className="mt-5 rounded-2xl bg-stone-100 p-4">
            {quoteErr ? (
              <p className="text-sm text-rose-600">{quoteErr}</p>
            ) : !quote || fare == null ? (
              <div className="flex justify-center py-4 text-black/60"><Spinner className="size-6" /></div>
            ) : isHourly ? (
              <div className="text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-black/50">Fixed price</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums" aria-live="polite">{sar(quote.recommended)}</p>
                <p className="mt-1 text-xs text-black/50">{hours} h with your chauffeur · cash · no km or traffic charges</p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <button onClick={() => { play("tap"); setFare(Math.max(quote.min, fare - step5)); }} disabled={fare <= quote.min} className="press size-12 rounded-full bg-stone-200 text-2xl disabled:opacity-40" aria-label="Lower fare">−</button>
                  <div className="text-center">
                    <p className="text-3xl font-semibold tabular-nums" aria-live="polite">{sar(fare)}</p>
                    <p className="text-xs text-black/50">{sar(quote.min)} – {sar(quote.max)}{quote.trafficCost ? ` · 🚦 traffic +${sar(quote.trafficCost)}` : ""}</p>
                  </div>
                  <button onClick={() => { play("tap"); setFare(Math.min(quote.max, fare + step5)); }} disabled={fare >= quote.max} className="press size-12 rounded-full bg-stone-200 text-2xl disabled:opacity-40" aria-label="Raise fare">+</button>
                </div>
                <input type="range" min={quote.min} max={quote.max} value={fare} onChange={(e) => setFare(Number(e.target.value))} className="mt-4 h-8 w-full accent-black" aria-label="Fare" />
                <p className="mt-1 text-center text-xs text-black/40">{quote.km} km · cash</p>
              </>
            )}
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-500/15 px-4 py-3 text-sm text-rose-700">{error}</p>}
        </div>
      )}

      {dropPinOpen && lastDest && (
        <PinPicker
          mode="drop"
          start={drop ?? (lastDest.place?.lat != null ? { lat: lastDest.place.lat, lng: lastDest.place.lng! } : pin ?? (pickup?.lat != null ? { lat: pickup.lat, lng: pickup.lng! } : null))}
          exclude={isDistrict ? "district" : undefined}
          area={isDistrict ? "Riyadh" : undefined}
          cityId={isDistrict ? cfg.riyadhCityId : null}
          onClose={() => setDropPinOpen(false)}
          onConfirm={(r) => {
            // the route ends on the road next to the pin (where the chauffeur can stop)
            const pt = r.road ?? { lat: r.lat, lng: r.lng };
            setDest(dests.length - 1, { place: r.place });
            setDropPin({ key: lastDest.key, lat: pt.lat, lng: pt.lng });
            setDropPinOpen(false);
          }}
        />
      )}

      {pinOpen && (
        <PinPicker
          start={pin ?? (pickup?.lat != null ? { lat: pickup.lat, lng: pickup.lng! } : null)}
          exclude={isDistrict ? "district" : undefined}
          area={isDistrict ? "Riyadh" : undefined}
          cityId={isDistrict ? cfg.riyadhCityId : null}
          onClose={() => setPinOpen(false)}
          onConfirm={(r) => {
            setPickupState(r.place);
            setPin({ lat: r.lat, lng: r.lng });
            setPinIsGps(false);
            setPinOpen(false);
          }}
        />
      )}

      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-white via-white/95 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
        <div className="mx-auto max-w-xl">
          {step === "where" ? (
            <button disabled={!allSet} onClick={next} className="h-14 w-full rounded-2xl bg-black text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40">
              Next
            </button>
          ) : (
            <button disabled={!quote || pending || selectedBusy} onClick={book} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-black text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40">
              {pending ? <Spinner /> : null} {selectedBusy ? "Busy / Unavailable" : `Confirm Ride${fare != null && quote ? ` · ${sar(fare)}` : ""}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cn("press h-10 rounded-full px-4 text-sm font-medium", on ? "bg-black text-white" : "bg-stone-200 text-black")}>
      {children}
    </button>
  );
}

const MODES: { type: TripType; href: string; label: string; icon: "car" | "clock" | "route" }[] = [
  { type: "RIYADH_DISTRICT", href: "/ride/book/district", label: "Riyadh", icon: "car" },
  { type: "HOURLY", href: "/ride/book/hourly", label: "Hourly", icon: "clock" },
  { type: "STANDARD", href: "/ride/book", label: "City to city", icon: "route" },
];

/** The three ways to book: a ride inside Riyadh, a chauffeur by the hour, or a trip between cities. */
/** 120 → "2h", 1440 → "1d", 30 → "30m" for the small badge on each tab. */
const shortLead = (m: number) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440}d` : m >= 60 && m % 60 === 0 ? `${m / 60}h` : `${m}m`);

function ModeTabs({ active, leads, hourly }: { active: TripType; leads: Record<TripType, number>; hourly: boolean }) {
  // admins can switch hourly booking off
  const modes = MODES.filter((m) => hourly || m.type !== "HOURLY");
  return (
    <nav aria-label="Ride type" className={cn("mb-4 grid gap-1 rounded-2xl bg-stone-100 p-1", modes.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {modes.map((m) => {
        const on = m.type === active;
        return (
          <Link
            key={m.type}
            href={m.href}
            replace
            aria-current={on ? "page" : undefined}
            className={cn(
              "press relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[13px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[#12807F]",
              on ? "bg-black text-white shadow-md" : "text-black/60 hover:bg-white hover:text-black",
            )}
          >
            <Icon name={m.icon} size={19} strokeWidth={on ? 2.1 : 1.8} />
            {m.label}
            <span
              className={cn("absolute right-1.5 top-1.5 rounded-full px-1.5 text-[10px] font-bold leading-4", on ? "bg-emerald-400 text-black" : "bg-emerald-100 text-emerald-800")}
              title={`Book at least ${leadLabel(leads[m.type])} ahead`}
            >
              {shortLead(leads[m.type])}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
