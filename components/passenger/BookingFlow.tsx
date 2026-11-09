"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import { MapView, type MapPoint } from "@/components/map/MapView";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { DistrictSelect, type District } from "@/components/passenger/DistrictSelect";
import { Spinner } from "@/components/forms";
import { createRide } from "@/lib/actions/ride";
import { BREAK_OPTIONS, RIYADH_QUICK_MINUTES } from "@/lib/constants";
import type { FareQuote } from "@/lib/fare";
import { cn, sar } from "@/lib/utils";

export type TripType = "RIYADH_DISTRICT" | "STANDARD";
type Quote = FareQuote & { km: number; minutes: number; breakMinutes: number; destinations: number; cityId: string };
type Dest = { key: number; place: PlaceValue | null; breakMin: number };
type When = { kind: "in"; minutes: number } | { kind: "at"; value: string };

export type BookingInit = {
  tripType?: TripType;
  places?: PlaceValue[];
  breaks?: number[];
  seats?: number;
  categoryId?: string | null;
  acRequired?: boolean;
  womenOnly?: boolean;
  services?: string[];
  destination?: PlaceValue | null;
};

export type BookingConfig = {
  cityId: string | null;
  riyadhCityId: string | null;
  isFemale: boolean;
  maxDestinations: number;
  minLeadMin: number;
  riyadhMinLeadMin: number;
  districts: District[];
  categories: { id: string; name: string; multiplier: number }[];
  services: { key: string; label: string }[];
  recent: PlaceValue[];
};

let keySeq = 1;
const localInput = (ms: number) => {
  const d = new Date(ms);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};

/** Full-screen booking: step 1 "Where", step 2 "Review" (map + time + fare). */
export function BookingFlow({ cfg, init, onClose }: { cfg: BookingConfig; init: BookingInit; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"where" | "review">("where");
  const [tripType, setTripType] = useState<TripType>(init.tripType ?? "RIYADH_DISTRICT");
  const [pickup, setPickup] = useState<PlaceValue | null>(init.places?.[0] ?? null);
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [usingGps, setUsingGps] = useState(!init.places?.length);
  const [gpsState, setGpsState] = useState<"idle" | "locating" | "far" | "denied">("idle");
  const [dests, setDests] = useState<Dest[]>(
    init.places && init.places.length > 1
      ? init.places.slice(1).map((p, i) => ({ key: keySeq++, place: p, breakMin: init.breaks?.[i + 1] ?? 0 }))
      : [{ key: keySeq++, place: init.destination ?? null, breakMin: 0 }],
  );
  const [seats, setSeats] = useState(init.seats ?? 1);
  const [categoryId, setCategoryId] = useState<string | null>(init.categoryId ?? null);
  const [acRequired, setAcRequired] = useState(init.acRequired ?? true);
  const [womenOnly, setWomenOnly] = useState(init.womenOnly ?? false);
  const [svc, setSvc] = useState<string[]>(init.services ?? []);
  const [note, setNote] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const isDistrict = tripType === "RIYADH_DISTRICT";
  const quick = useMemo(() => RIYADH_QUICK_MINUTES.filter((m) => m >= cfg.riyadhMinLeadMin), [cfg.riyadhMinLeadMin]);
  const minLead = isDistrict ? cfg.riyadhMinLeadMin : cfg.minLeadMin;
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

  // Current location → nearest district (Riyadh trips) or nearest place.
  useEffect(() => {
    if (!usingGps || !("geolocation" in navigator)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGpsState("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const city = isDistrict ? cfg.riyadhCityId : cfg.cityId;
        const res = await fetch(`/api/places?lat=${lat}&lng=${lng}${city ? `&city=${city}` : ""}${isDistrict ? "&kind=district" : ""}`);
        const d = await res.json();
        if (!d.place || d.distanceKm > 30) {
          toast({ title: "You're outside the service area", body: "Choose your pickup from the list.", tone: "warn" });
          setGpsState("far");
          setUsingGps(false);
          return;
        }
        setGps({ lat, lng });
        setPickup({ ...d.place });
        setGpsState("idle");
      },
      () => {
        toast({ title: "Location blocked", body: "Allow location in your browser, or pick from the list.", tone: "warn", sound: false });
        setGpsState("denied");
        setUsingGps(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }, [usingGps, isDistrict, cfg.riyadhCityId, cfg.cityId]);

  const pickupPoint = usingGps && gps ? gps : null;
  const allSet = Boolean(pickup && dests.every((d) => d.place));
  const placeIds = useMemo(() => [pickup?.id, ...dests.map((d) => d.place?.id)].filter(Boolean) as string[], [pickup, dests]);
  const breaks = useMemo(() => [0, ...dests.map((d, i) => (i === dests.length - 1 ? 0 : d.breakMin))], [dests]);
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
          body: JSON.stringify({ placeIds, breaks, categoryId, at: pickupIso, pickupPoint }),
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
  }, [step, allSet, placeIds, breaks, categoryId, pickupIso, pickupPoint]);

  function switchType(t: TripType) {
    if (t === tripType) return;
    setTripType(t);
    setPickup(null);
    setUsingGps(true);
    setDests([{ key: keySeq++, place: null, breakMin: 0 }]);
    setQuote(null);
    setWhen({ kind: "in", minutes: t === "RIYADH_DISTRICT" ? quick[0] ?? cfg.riyadhMinLeadMin : cfg.minLeadMin });
  }
  const setDest = (i: number, patch: Partial<Dest>) => setDests((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  function chooseRecent(p: PlaceValue) {
    if (!pickup) {
      setUsingGps(false);
      setPickup(p);
      return;
    }
    const empty = dests.findIndex((d) => !d.place);
    setDest(empty >= 0 ? empty : dests.length - 1, { place: p });
  }

  const mapPoints: MapPoint[] = useMemo(() => {
    const pts: MapPoint[] = [];
    const pk = pickupPoint ?? (pickup?.lat != null ? { lat: pickup.lat, lng: pickup.lng! } : null);
    if (pk) pts.push({ ...pk, kind: "pickup", label: pickup?.nameEn ?? "Pickup" });
    dests.forEach((d, i) => {
      if (d.place?.lat != null) pts.push({ lat: d.place.lat, lng: d.place.lng!, kind: i === dests.length - 1 ? "drop" : "stop", label: d.place.nameEn });
    });
    return pts;
  }, [pickup, pickupPoint, dests]);

  const fail = (m: string) => {
    setError(m);
    toast({ title: "Can't book yet", body: m, tone: "error" });
  };

  async function book() {
    setError("");
    if (!quote || fare == null) return;
    if (when.kind === "at") {
      if (!when.value) return fail("Choose a pickup time.");
      if ((new Date(when.value).getTime() - Date.now()) / 60_000 < minLead - 1) return fail(`Pickup must be at least ${minLead} min from now.`);
    }
    const whenText = when.kind === "in" ? `in ${when.minutes >= 60 ? `${when.minutes / 60} hr` : `${when.minutes} min`}` : new Date(when.value).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
    const ok = await confirmSheet({
      title: `Book this ride for ${sar(fare)}?`,
      icon: "car",
      body: (
        <span className="block space-y-0.5">
          <span className="block truncate">{usingGps ? "Current location" : pickup?.nameEn} → {dests[dests.length - 1]?.place?.nameEn}</span>
          <span className="block">Pickup {whenText} · {seats} seat{seats > 1 ? "s" : ""} · cash</span>
          <span className="block pt-1 text-xs opacity-80">Our team will assign the best-rated driver and notify you.</span>
        </span>
      ),
      confirmLabel: "Book now",
      cancelLabel: "Edit",
    });
    if (!ok) return;
    start(async () => {
      const res = await createRide({
        tripType,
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
        pickupPoint,
      });
      if (res?.error) fail(res.error);
      else if (res?.data?.rideId) {
        toast({ title: "Ride booked!", body: "We'll notify you when a driver is assigned.", tone: "success" });
        router.push(`/ride/${res.data.rideId}`);
      }
    });
  }

  const districtIds = useMemo(() => new Set(cfg.districts.map((d) => d.id)), [cfg.districts]);
  const recent = cfg.recent.filter((p) => (isDistrict ? districtIds.has(p.id) : true)).slice(0, 6);
  const timeOptions = isDistrict
    ? quick.map((m) => ({ label: `${m} min`, minutes: m }))
    : [cfg.minLeadMin, Math.max(120, cfg.minLeadMin), Math.max(180, cfg.minLeadMin)]
        .filter((m, i, a) => a.indexOf(m) === i)
        .map((m) => ({ label: m >= 60 ? `${m / 60} hr` : `${m} min`, minutes: m }));
  const step5 = quote ? Math.max(1, Math.round((quote.max - quote.min) / 20)) : 1;

  const field = (children: React.ReactNode) => <div className="rounded-2xl bg-[#1c1c1e]">{children}</div>;

  return (
    <div className="otg-flow fixed inset-0 z-[1000] flex h-dvh flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Book a ride">
      <header className="flex shrink-0 items-center gap-3 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 sm:pt-4">
        <button onClick={() => (step === "review" ? setStep("where") : onClose())} className="flex size-11 items-center justify-center rounded-full transition hover:bg-white/10 active:scale-95" aria-label={step === "review" ? "Back to route" : "Close"}>
          <Icon name="arrowLeft" size={22} />
        </button>
        <div className="flex-1 text-center">
          <h1 className="text-lg font-semibold leading-tight">{step === "where" ? "Where to?" : "Review & book"}</h1>
          <div className="mx-auto mt-1.5 flex w-16 gap-1" aria-hidden="true">
            <span className="h-1 flex-1 rounded-full bg-white" />
            <span className={cn("h-1 flex-1 rounded-full transition-colors duration-300", step === "review" ? "bg-white" : "bg-white/20")} />
          </div>
        </div>
        <span className="size-11" />
      </header>

      {step === "where" ? (
        <div key="where" className="otg-step no-scrollbar mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-32">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <label className="relative">
              <span className="sr-only">Trip type</span>
              <select value={tripType} onChange={(e) => switchType(e.target.value as TripType)} className="h-11 appearance-none rounded-full bg-[#2c2c2e] pl-4 pr-9 text-sm font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-[#5fd3cf]">
                <option value="RIYADH_DISTRICT">Riyadh · from {cfg.riyadhMinLeadMin} min</option>
                <option value="STANDARD">Book ahead · {cfg.minLeadMin >= 60 ? `${cfg.minLeadMin / 60}h` : `${cfg.minLeadMin}m`}</option>
              </select>
              <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-3 top-3.5 text-white/70" />
            </label>
            <label className="relative">
              <span className="sr-only">Seats</span>
              <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="h-11 appearance-none rounded-full bg-[#2c2c2e] pl-4 pr-9 text-sm font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-[#5fd3cf]">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} seat{n > 1 ? "s" : ""}</option>)}
              </select>
              <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-3 top-3.5 text-white/70" />
            </label>
          </div>

          <div className="space-y-2.5">
            {usingGps && pickup ? (
              field(
                <div className="flex h-14 items-center gap-3 px-4">
                  <span className="size-3 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">Current location</p>
                    <p className="truncate text-xs text-white/55">near {pickup.nameEn}</p>
                  </div>
                  <button onClick={() => { setUsingGps(false); setPickup(null); }} aria-label="Change pickup" className="-mr-2 flex size-11 items-center justify-center rounded-full text-white/60 hover:bg-white/10"><Icon name="x" size={18} /></button>
                </div>,
              )
            ) : isDistrict ? (
              <DistrictSelect districts={cfg.districts} value={pickup} onChange={(p) => { setUsingGps(false); setPickup(p); }} dot="pickup" placeholder="Pickup district" ariaLabel="Pickup" />
            ) : (
              <PlaceInput value={pickup} onChange={(p) => { setUsingGps(false); setPickup(p); }} cityId={cfg.cityId} dot="pickup" placeholder="Pickup" ariaLabel="Pickup" />
            )}
            {!usingGps && (
              <button onClick={() => setUsingGps(true)} className="flex min-h-10 items-center gap-2 px-1 text-sm font-medium text-[#5fd3cf]">
                <Icon name="locate" size={14} />
                {gpsState === "locating" ? "Finding you…" : gpsState === "denied" ? "Location blocked: allow it in your browser" : gpsState === "far" ? "You're outside the service area" : "Use my current location"}
              </button>
            )}

            {dests.map((d, i) => {
              const last = i === dests.length - 1;
              const label = last ? "Destination" : `Stop ${i + 1}`;
              return (
                <div key={d.key}>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      {isDistrict ? (
                        <DistrictSelect districts={cfg.districts} value={d.place} onChange={(p) => setDest(i, { place: p })} dot={last ? "drop" : "stop"} placeholder={last ? "Where to?" : `Stop ${i + 1}`} ariaLabel={label} exclude={i === 0 ? pickup?.id : dests[i - 1].place?.id} />
                      ) : (
                        <PlaceInput value={d.place} onChange={(p) => setDest(i, { place: p })} cityId={pickup?.cityId ?? cfg.cityId} dot={last ? "drop" : "stop"} placeholder={last ? "Where to?" : `Stop ${i + 1}`} ariaLabel={label} />
                      )}
                    </div>
                    {dests.length > 1 && (
                      <button onClick={() => setDests(dests.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center rounded-full text-white/60 hover:bg-white/10" aria-label={`Remove ${label}`}>
                        <Icon name="x" size={18} />
                      </button>
                    )}
                  </div>
                  {!last && (
                    <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-6">
                      {BREAK_OPTIONS.map((b) => (
                        <button key={b} onClick={() => setDest(i, { breakMin: b })} className={cn("press h-9 shrink-0 rounded-full px-3.5 text-[13px]", d.breakMin === b ? "bg-amber-500 text-black" : "bg-[#2c2c2e] text-white/70")}>
                          {b === 0 ? "No break" : `☕ ${b}m`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {dests.length < cfg.maxDestinations && (
              <button onClick={() => { play("tap"); setDests([...dests, { key: keySeq++, place: null, breakMin: 0 }]); }} className="flex min-h-11 items-center gap-2 px-1 text-sm font-medium text-white/80">
                <Icon name="plus" size={16} /> Add stop
              </button>
            )}
          </div>

          {recent.length > 0 && (
            <>
              <p className="mb-1 mt-6 text-sm text-white/50">Recent locations</p>
              <ul>
                {recent.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => chooseRecent(p)} className="press flex min-h-12 w-full items-center gap-4 rounded-xl py-3 text-left transition hover:bg-white/5">
                      <Icon name="history" size={20} className="shrink-0 text-white/60" />
                      <span className="min-w-0 flex-1 truncate text-[15px]">{p.nameEn}{p.cityName ? <span className="text-white/45">, {p.cityName}</span> : null}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!isDistrict && <p className="mt-6 text-xs text-white/40">Book ahead trips: at least {cfg.minLeadMin >= 60 ? `${cfg.minLeadMin / 60} hour` : `${cfg.minLeadMin} min`} before pickup.</p>}
        </div>
      ) : (
        <div key="review" className="otg-step no-scrollbar mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-32">
          <MapView points={mapPoints} route stats live={!pickupPoint} theme="dark" className="relative h-[34dvh] min-h-52 shrink-0 overflow-hidden rounded-3xl sm:h-72" />

          <div className="mt-4 space-y-1 rounded-2xl bg-[#1c1c1e] px-4 py-3 text-sm">
            <p className="flex items-center gap-3"><span className="size-2.5 rounded-full bg-emerald-500" /><span className="truncate">{usingGps ? "Current location" : pickup?.nameEn}</span></p>
            {dests.map((d, i) => (
              <p key={d.key} className="flex items-center gap-3">
                <span className={cn("size-2.5 rounded-full", i === dests.length - 1 ? "bg-[#12807F]" : "bg-amber-500")} />
                <span className="truncate">{d.place?.nameEn}</span>
                {d.breakMin > 0 && i < dests.length - 1 && <span className="text-xs text-amber-400">☕ {d.breakMin}m</span>}
              </p>
            ))}
          </div>

          <p className="mb-2 mt-5 flex items-center gap-2 text-sm text-white/60"><Icon name="clock" size={16} /> Pickup</p>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {timeOptions.map((o) => (
              <button key={o.minutes} onClick={() => setWhen({ kind: "in", minutes: o.minutes })} className={cn("press h-11 shrink-0 rounded-full px-4 text-sm font-medium", when.kind === "in" && when.minutes === o.minutes ? "bg-[#fff] text-black" : "bg-[#2c2c2e] text-white")}>
                In {o.label}
              </button>
            ))}
            <button onClick={() => setWhen({ kind: "at", value: localInput(Date.now() + (minLead + 5) * 60_000) })} className={cn("press h-11 shrink-0 rounded-full px-4 text-sm font-medium", when.kind === "at" ? "bg-[#fff] text-black" : "bg-[#2c2c2e] text-white")}>
              Pick time
            </button>
          </div>
          {when.kind === "at" && (
            <input type="datetime-local" value={when.value} min={localInput(now + minLead * 60_000)} onChange={(e) => setWhen({ kind: "at", value: e.target.value })} className="mt-2 h-12 w-full rounded-2xl bg-[#1c1c1e] px-4 text-white outline-none" aria-label="Pickup time" />
          )}

          <button onClick={() => setShowOptions(!showOptions)} aria-expanded={showOptions} className="mt-5 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-[#1c1c1e] px-4 py-3 text-left text-sm">
            <span className="flex min-w-0 items-center gap-2"><Icon name="settings" size={16} className="shrink-0" /> {categoryId ? cfg.categories.find((c) => c.id === categoryId)?.name : "Any car"} · {acRequired ? "AC" : "No AC pref."}{svc.length ? ` · +${svc.length}` : ""}{womenOnly ? " · Women-only" : ""}</span>
            <Icon name={showOptions ? "chevronDown" : "chevronRight"} size={16} className="text-white/50" />
          </button>
          {showOptions && (
            <div className="mt-2 space-y-3 rounded-2xl bg-[#1c1c1e] p-4">
              <div className="flex flex-wrap gap-2">
                {[{ id: null as string | null, name: "Any car" }, ...cfg.categories].map((c) => (
                  <button key={c.id ?? "any"} onClick={() => setCategoryId(c.id)} className={cn("press h-10 rounded-full px-4 text-sm font-medium", categoryId === c.id ? "bg-[#fff] text-black" : "bg-[#2c2c2e]")}>{c.name}</button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Chip on={acRequired} onClick={() => setAcRequired(!acRequired)}>❄ AC</Chip>
                {cfg.isFemale && <Chip on={womenOnly} onClick={() => setWomenOnly(!womenOnly)}>Women-only</Chip>}
                {cfg.services.map((s) => <Chip key={s.key} on={svc.includes(s.key)} onClick={() => setSvc(svc.includes(s.key) ? svc.filter((x) => x !== s.key) : [...svc, s.key])}>{s.label}</Chip>)}
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note for driver" className="h-12 w-full rounded-xl bg-[#2c2c2e] px-3 text-white outline-none placeholder:text-white/40" />
            </div>
          )}

          <div className="mt-5 rounded-2xl bg-[#1c1c1e] p-4">
            {quoteErr ? (
              <p className="text-sm text-rose-400">{quoteErr}</p>
            ) : !quote || fare == null ? (
              <div className="flex justify-center py-4 text-white/60"><Spinner className="size-6" /></div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <button onClick={() => { play("tap"); setFare(Math.max(quote.min, fare - step5)); }} disabled={fare <= quote.min} className="press size-12 rounded-full bg-[#2c2c2e] text-2xl disabled:opacity-40" aria-label="Lower fare">−</button>
                  <div className="text-center">
                    <p className="text-3xl font-semibold tabular-nums" aria-live="polite">{sar(fare)}</p>
                    <p className="text-xs text-white/50">{sar(quote.min)} – {sar(quote.max)}{quote.trafficMult > 1 ? ` · 🚦×${quote.trafficMult}` : ""}</p>
                  </div>
                  <button onClick={() => { play("tap"); setFare(Math.min(quote.max, fare + step5)); }} disabled={fare >= quote.max} className="press size-12 rounded-full bg-[#2c2c2e] text-2xl disabled:opacity-40" aria-label="Raise fare">+</button>
                </div>
                <input type="range" min={quote.min} max={quote.max} value={fare} onChange={(e) => setFare(Number(e.target.value))} className="mt-4 h-8 w-full accent-white" aria-label="Fare" />
                <p className="mt-1 text-center text-xs text-white/40">{quote.km} km · cash</p>
              </>
            )}
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-500/15 px-4 py-3 text-sm text-rose-300">{error}</p>}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/95 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
        <div className="mx-auto max-w-xl">
          {step === "where" ? (
            <button disabled={!allSet || gpsState === "locating"} onClick={() => { play("tap"); setStep("review"); }} className="h-14 w-full rounded-2xl bg-[#fff] text-base font-semibold text-black transition active:scale-[0.98] disabled:bg-[#2c2c2e] disabled:text-white/40">
              Next
            </button>
          ) : (
            <button disabled={!quote || pending} onClick={book} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#fff] text-base font-semibold text-black transition active:scale-[0.98] disabled:bg-[#2c2c2e] disabled:text-white/40">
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
    <button onClick={onClick} aria-pressed={on} className={cn("press h-10 rounded-full px-4 text-sm font-medium", on ? "bg-[#fff] text-black" : "bg-[#2c2c2e] text-white")}>
      {children}
    </button>
  );
}
