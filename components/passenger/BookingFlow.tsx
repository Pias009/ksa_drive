"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import { MapView, type MapPoint } from "@/components/map/MapView";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { DistrictSelect, type District } from "@/components/passenger/DistrictSelect";
import { CarPicker } from "@/components/passenger/CarPicker";
import { ArrivalForm, type ArrivalValue } from "@/components/passenger/ArrivalForm";
import { PinPicker } from "@/components/passenger/PinPicker";
import { Spinner } from "@/components/forms";
import { createRide } from "@/lib/actions/ride";
import { arrivalMode, BREAK_OPTIONS, RIYADH_QUICK_MINUTES } from "@/lib/constants";
import type { FareQuote } from "@/lib/fare";
import { cn, leadLabel, sar } from "@/lib/utils";

export type TripType = "RIYADH_DISTRICT" | "STANDARD" | "HOURLY";
type Quote = FareQuote & { km: number; minutes: number; breakMinutes: number; destinations: number; cityId: string };
type Dest = { key: number; place: PlaceValue | null; breakMin: number };
type When = { kind: "in"; minutes: number } | { kind: "at"; value: string };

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
  hourly: { minHours: number; maxHours: number; ratePerHour: number };
  districts: District[];
  categories: { id: string; key: string; name: string; seats: number; multiplier: number }[];
  services: { key: string; label: string }[];
  recent: PlaceValue[];
};

let keySeq = 1;
const localInput = (ms: number) => {
  const d = new Date(ms);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};

const FROM_HOME = "otg:fromHome";
/** Called by links on the home screen so "close" can go back instead of stacking history. */
export function markFromHome() {
  try {
    sessionStorage.setItem(FROM_HOME, "1");
  } catch {}
}

/**
 * Full-screen booking page: step 1 "Where", step 2 "Review" (map + time + fare).
 * /ride/book = book-ahead trips, /ride/book/district = Riyadh district to district (fixed per page).
 * Pickup comes from the place list or a pin the passenger drags on the map; no live location is read.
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
  const setPickup = (p: PlaceValue | null) => {
    setPickupState(p);
    setPin(null);
  };
  const [arrival, setArrivalState] = useState<ArrivalValue | null>(null);
  const [dests, setDests] = useState<Dest[]>(
    init.places && init.places.length > 1
      ? init.places.slice(1).map((p, i) => ({ key: keySeq++, place: p, breakMin: init.breaks?.[i + 1] ?? 0 }))
      : [{ key: keySeq++, place: init.destination ?? null, breakMin: 0 }],
  );
  // Passengers don't pick seats; the car type (Economy / SUV / Premium) sets the size.
  const seats = 1;
  // Only Economy / SUV / Premium are offered; default to the first (Economy).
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
  const quick = useMemo(() => RIYADH_QUICK_MINUTES.filter((m) => m >= cfg.riyadhMinLeadMin), [cfg.riyadhMinLeadMin]);
  const cityIds = new Set([pickup?.cityId, ...dests.map((d) => d.place?.cityId)].filter(Boolean));
  const intercity = !isDistrict && !isHourly && cityIds.size > 1;
  const minLead = isDistrict ? cfg.riyadhMinLeadMin : intercity ? cfg.intercityMinLeadMin : cfg.minLeadMin;
  const [when, setWhen] = useState<When>({ kind: "in", minutes: isDistrict ? quick[0] ?? cfg.riyadhMinLeadMin : cfg.minLeadMin });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [fare, setFare] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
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
    if (when.kind === "at") return when.value ? new Date(when.value).toISOString() : null;
    return new Date(Math.ceil((now + when.minutes * 60_000) / 60_000) * 60_000).toISOString();
  }, [when, now]);

  useEffect(() => {
    if (step !== "review" || !allSet) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/fare/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ placeIds, breaks, categoryId, at: pickupIso, pickupPoint: pin, hours: isHourly ? hours : undefined }),
          signal: ctrl.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          setQuote(null);
          setQuoteErr(data.error ?? "Could not calculate fare.");
        } else {
          setQuoteErr("");
          setQuote(data.quote);
          setFare((f) => (f == null || f < data.quote.min || f > data.quote.max ? data.quote.recommended : f));
        }
      } catch {}
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [step, allSet, placeIds, breaks, categoryId, pickupIso, pin, isHourly, hours]);

  /** Arrival details change; a new arrival time moves pickup to arrival + buffer when that's allowed. */
  function setArrival(v: ArrivalValue | null) {
    const prevAt = arrival?.at;
    setArrivalState(v);
    if (!v?.at || v.at === prevAt) return;
    const at = new Date(v.at).getTime();
    if (Number.isNaN(at)) return;
    const pickupMs = Math.ceil((at + (arrivalMode(v.mode)?.bufferMin ?? 15) * 60_000) / 300_000) * 300_000;
    if (pickupMs >= Date.now() + minLead * 60_000) setWhen({ kind: "at", value: localInput(pickupMs) });
  }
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
      if (d.place?.lat != null) pts.push({ lat: d.place.lat, lng: d.place.lng!, kind: i === dests.length - 1 ? "drop" : "stop", label: d.place.nameEn });
    });
    return pts;
  }, [pickup, dests, pin, isHourly]);

  const fail = (m: string) => {
    setError(m);
    toast({ title: "Can't book yet", body: m, tone: "error" });
  };

  async function book() {
    setError("");
    if (!quote || fare == null) return;
    if (when.kind === "at") {
      if (!when.value) return fail("Choose a pickup time.");
      if ((new Date(when.value).getTime() - Date.now()) / 60_000 < minLead - 1) return fail(`Pickup must be at least ${leadLabel(minLead)} from now.`);
    }
    if (arrival && !arrival.ref.trim()) return fail(`Add your ${arrivalMode(arrival.mode)?.refLabel.toLowerCase()} so the chauffeur can find you.`);
    if (arrival?.at && pickupIso && new Date(arrival.at).getTime() > new Date(pickupIso).getTime()) return fail("Pickup time must be after your arrival time.");
    const whenText = when.kind === "in" ? `in ${when.minutes >= 60 ? `${when.minutes / 60} hr` : `${when.minutes} min`}` : new Date(when.value).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
    const ok = await confirmSheet({
      title: `Book this ride for ${sar(fare)}?`,
      icon: "car",
      body: (
        <span className="block space-y-0.5">
          <span className="block truncate">{isHourly ? `${pickup?.nameEn} · ${hours} hours with your chauffeur` : `${pickup?.nameEn} → ${dests[dests.length - 1]?.place?.nameEn}`}</span>
          <span className="block">Pickup {whenText} · {cfg.categories.find((c) => c.id === categoryId)?.name ?? "Any car"} · cash</span>
          {arrival && <span className="block">Arriving by {arrivalMode(arrival.mode)?.label.toLowerCase()} {arrival.ref}{arrival.info ? ` · ${arrival.info}` : ""}</span>}
          <span className="block pt-1 text-xs opacity-80">Our team will assign the best-rated chauffeur and notify you.</span>
        </span>
      ),
      confirmLabel: "Book now",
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
        when: when.kind === "in" ? { inMinutes: when.minutes } : { at: new Date(when.value).toISOString() },
        pickupPoint: pin,
        arrival: arrival
          ? { mode: arrival.mode, ref: arrival.ref.trim(), at: arrival.at ? new Date(arrival.at).toISOString() : null, info: arrival.info.trim() }
          : null,
      });
      if (res?.error) fail(res.error);
      else if (res?.data?.rideId) {
        toast({ title: "Ride booked!", body: "We'll notify you when a chauffeur is assigned.", tone: "success" });
        router.push(`/ride/${res.data.rideId}`);
      }
    });
  }

  const districtIds = useMemo(() => new Set(cfg.districts.map((d) => d.id)), [cfg.districts]);
  const recent = cfg.recent.filter((p) => (isDistrict ? districtIds.has(p.id) : true)).slice(0, 6);
  const timeOptions = (
    isDistrict ? quick : intercity ? [minLead, minLead + 1440] : [minLead, Math.max(120, minLead), Math.max(180, minLead)]
  )
    .filter((m, i, a) => a.indexOf(m) === i)
    .map((m) => ({ label: leadLabel(m), minutes: m }));
  /** Where → Review. The route decides the minimum (in city vs city to city), so drop a quick time that's now too soon. */
  const next = () => {
    if (when.kind === "in" && !timeOptions.some((o) => o.minutes === when.minutes)) setWhen({ kind: "in", minutes: timeOptions[0].minutes });
    goReview();
  };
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
          <ModeTabs active={tripType} riyadhLead={cfg.riyadhMinLeadMin} />

          <div className="space-y-2.5">
            {isDistrict ? (
              <DistrictSelect districts={cfg.districts} value={pickup} onChange={setPickup} dot="pickup" placeholder="Pickup district" ariaLabel="Pickup" />
            ) : (
              <PlaceInput value={pickup} onChange={setPickup} cityId={cfg.cityId} dot="pickup" placeholder="Pickup" ariaLabel="Pickup" />
            )}
            {pin ? (
              <div className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-50 px-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
                <Icon name="pin" size={16} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">Exact pin set{pickup ? ` · near ${pickup.nameEn}` : ""}</span>
                <button onClick={() => setPinOpen(true)} className="h-9 rounded-lg px-2 font-medium underline-offset-2 hover:underline">Change</button>
                <button onClick={() => setPin(null)} className="grid size-9 place-items-center rounded-lg hover:bg-emerald-100" aria-label="Remove pin"><Icon name="x" size={16} /></button>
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
                        <DistrictSelect districts={cfg.districts} value={d.place} onChange={(p) => setDest(i, { place: p })} dot={last ? "drop" : "stop"} placeholder={last ? "Where to?" : `Stop ${i + 1}`} ariaLabel={label} exclude={i === 0 ? pickup?.id : dests[i - 1].place?.id} />
                      ) : (
                        <PlaceInput value={d.place} onChange={(p) => setDest(i, { place: p })} dot={last ? "drop" : "stop"} placeholder={last ? "Where to?" : `Stop ${i + 1}`} ariaLabel={label} autoFocus={i === 0 && Boolean(init.pin) && !d.place} />
                      )}
                    </div>
                    {dests.length > 1 && (
                      <button onClick={() => setDests(dests.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center rounded-full text-black/60 hover:bg-black/10" aria-label={`Remove ${label}`}>
                        <Icon name="x" size={18} />
                      </button>
                    )}
                  </div>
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
                {d.breakMin > 0 && i < dests.length - 1 && <span className="text-xs text-amber-700">☕ {d.breakMin}m</span>}
              </p>
            ))}
          </div>

          {cfg.categories.length > 0 && (
            <>
              <p className="mb-2 mt-5 flex items-center justify-between text-sm text-black/60">
                <span className="flex items-center gap-2"><Icon name="settings" size={16} /> Choose your car</span>
                <span className="text-xs text-black/40">Swipe →</span>
              </p>
              <CarPicker
                options={cfg.categories}
                value={categoryId}
                onChange={(id) => {
                  if (id === categoryId) return;
                  setCategoryId(id);
                  setFare(null);
                }}
                price={(c) => (quote ? (c.id === categoryId ? quote.recommended : Math.round((quote.recommended / (quote.categoryMult || 1)) * c.multiplier)) : null)}
              />
            </>
          )}

          <div className="mt-5">
            <ArrivalForm value={arrival} onChange={setArrival} minAt={localInput(now - 24 * 3600_000)} />
          </div>

          <p className="mb-2 mt-5 flex items-center gap-2 text-sm text-black/60"><Icon name="clock" size={16} /> Pickup</p>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {timeOptions.map((o) => (
              <button key={o.minutes} onClick={() => setWhen({ kind: "in", minutes: o.minutes })} className={cn("press h-11 shrink-0 rounded-full px-4 text-sm font-medium", when.kind === "in" && when.minutes === o.minutes ? "bg-black text-white" : "bg-stone-200 text-black")}>
                In {o.label}
              </button>
            ))}
            <button onClick={() => setWhen({ kind: "at", value: localInput(Date.now() + (minLead + 5) * 60_000) })} className={cn("press h-11 shrink-0 rounded-full px-4 text-sm font-medium", when.kind === "at" ? "bg-black text-white" : "bg-stone-200 text-black")}>
              Pick time
            </button>
          </div>
          {when.kind === "at" && (
            <input type="datetime-local" value={when.value} min={localInput(now + minLead * 60_000)} onChange={(e) => setWhen({ kind: "at", value: e.target.value })} className="mt-2 h-12 w-full rounded-2xl bg-stone-100 px-4 text-black outline-none" aria-label="Pickup time" />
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
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <button onClick={() => { play("tap"); setFare(Math.max(quote.min, fare - step5)); }} disabled={fare <= quote.min} className="press size-12 rounded-full bg-stone-200 text-2xl disabled:opacity-40" aria-label="Lower fare">−</button>
                  <div className="text-center">
                    <p className="text-3xl font-semibold tabular-nums" aria-live="polite">{sar(fare)}</p>
                    <p className="text-xs text-black/50">{sar(quote.min)} – {sar(quote.max)}{quote.trafficMult > 1 ? ` · 🚦×${quote.trafficMult}` : ""}</p>
                  </div>
                  <button onClick={() => { play("tap"); setFare(Math.min(quote.max, fare + step5)); }} disabled={fare >= quote.max} className="press size-12 rounded-full bg-stone-200 text-2xl disabled:opacity-40" aria-label="Raise fare">+</button>
                </div>
                <input type="range" min={quote.min} max={quote.max} value={fare} onChange={(e) => setFare(Number(e.target.value))} className="mt-4 h-8 w-full accent-black" aria-label="Fare" />
                <p className="mt-1 text-center text-xs text-black/40">{isHourly ? `${hours} h` : `${quote.km} km`} · cash</p>
              </>
            )}
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-500/15 px-4 py-3 text-sm text-rose-700">{error}</p>}
        </div>
      )}

      {pinOpen && (
        <PinPicker
          start={pin ?? (pickup?.lat != null ? { lat: pickup.lat, lng: pickup.lng! } : null)}
          kind={isDistrict ? "district" : undefined}
          cityId={isDistrict ? cfg.riyadhCityId : null}
          maxKm={isDistrict ? 6 : 25}
          onClose={() => setPinOpen(false)}
          onConfirm={(r) => {
            setPickupState(r.place);
            setPin({ lat: r.lat, lng: r.lng });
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
            <button disabled={!quote || pending} onClick={book} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-black text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40">
              {pending ? <Spinner /> : null} Book{fare != null && quote ? ` · ${sar(fare)}` : ""}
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
function ModeTabs({ active, riyadhLead }: { active: TripType; riyadhLead: number }) {
  return (
    <nav aria-label="Ride type" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-stone-100 p-1">
      {MODES.map((m) => {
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
            {m.type === "RIYADH_DISTRICT" && (
              <span className={cn("absolute right-1.5 top-1.5 rounded-full px-1.5 text-[10px] font-bold leading-4", on ? "bg-emerald-400 text-black" : "bg-emerald-100 text-emerald-800")}>{riyadhLead}m</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
