"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import { MapView, type MapPoint } from "@/components/map/MapView";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { DistrictSelect, type District } from "@/components/passenger/DistrictSelect";
import { CarPicker } from "@/components/passenger/CarPicker";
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
 * Full-screen booking page (/ride/book): step 1 "Where", step 2 "Review" (map + time + fare).
 * Pickup is always chosen from the place list; no live location is read here.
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
  const [tripType, setTripType] = useState<TripType>(init.tripType ?? "RIYADH_DISTRICT");
  const [pickup, setPickup] = useState<PlaceValue | null>(init.places?.[0] ?? null);
  const [dests, setDests] = useState<Dest[]>(
    init.places && init.places.length > 1
      ? init.places.slice(1).map((p, i) => ({ key: keySeq++, place: p, breakMin: init.breaks?.[i + 1] ?? 0 }))
      : [{ key: keySeq++, place: init.destination ?? null, breakMin: 0 }],
  );
  const [seats, setSeats] = useState(init.seats ?? 1);
  // Only Economy / SUV / Premium are offered; default to the first (Economy).
  const [categoryId, setCategoryId] = useState<string | null>(
    cfg.categories.some((c) => c.id === init.categoryId) ? init.categoryId! : cfg.categories[0]?.id ?? null,
  );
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
          body: JSON.stringify({ placeIds, breaks, categoryId, at: pickupIso }),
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
  }, [step, allSet, placeIds, breaks, categoryId, pickupIso]);

  function switchType(t: TripType) {
    if (t === tripType) return;
    setTripType(t);
    setPickup(null);
    setDests([{ key: keySeq++, place: null, breakMin: 0 }]);
    setQuote(null);
    setWhen({ kind: "in", minutes: t === "RIYADH_DISTRICT" ? quick[0] ?? cfg.riyadhMinLeadMin : cfg.minLeadMin });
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
    const pk = pickup?.lat != null ? { lat: pickup.lat, lng: pickup.lng! } : null;
    if (pk) pts.push({ ...pk, kind: "pickup", label: pickup?.nameEn ?? "Pickup" });
    dests.forEach((d, i) => {
      if (d.place?.lat != null) pts.push({ lat: d.place.lat, lng: d.place.lng!, kind: i === dests.length - 1 ? "drop" : "stop", label: d.place.nameEn });
    });
    return pts;
  }, [pickup, dests]);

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
          <span className="block truncate">{pickup?.nameEn} → {dests[dests.length - 1]?.place?.nameEn}</span>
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
        pickupPoint: null,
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

  return (
    <div className="otg-flow fixed inset-0 z-[1000] flex h-dvh flex-col bg-white text-black" role="dialog" aria-modal="true" aria-label="Book a ride">
      <header className="flex shrink-0 items-center gap-3 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 sm:pt-4">
        <button onClick={() => (step === "review" ? goWhere() : close())} className="flex size-11 items-center justify-center rounded-full transition hover:bg-black/10 active:scale-95" aria-label={step === "review" ? "Back to route" : "Close"}>
          <Icon name="arrowLeft" size={22} />
        </button>
        <div className="flex-1 text-center">
          <h1 className="text-lg font-semibold leading-tight">{step === "where" ? "Where to?" : "Review & book"}</h1>
          <div className="mx-auto mt-1.5 flex w-16 gap-1" aria-hidden="true">
            <span className="h-1 flex-1 rounded-full bg-black" />
            <span className={cn("h-1 flex-1 rounded-full transition-colors duration-300", step === "review" ? "bg-black" : "bg-black/20")} />
          </div>
        </div>
        <span className="size-11" />
      </header>

      {step === "where" ? (
        <div key="where" className="otg-step no-scrollbar mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-32">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <label className="relative">
              <span className="sr-only">Trip type</span>
              <select value={tripType} onChange={(e) => switchType(e.target.value as TripType)} className="h-11 appearance-none rounded-full bg-stone-200 pl-4 pr-9 text-sm font-medium text-black outline-none focus-visible:ring-2 focus-visible:ring-[#12807F]">
                <option value="RIYADH_DISTRICT">Riyadh · from {cfg.riyadhMinLeadMin} min</option>
                <option value="STANDARD">Book ahead · {cfg.minLeadMin >= 60 ? `${cfg.minLeadMin / 60}h` : `${cfg.minLeadMin}m`}</option>
              </select>
              <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-3 top-3.5 text-black/70" />
            </label>
            <label className="relative">
              <span className="sr-only">Seats</span>
              <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="h-11 appearance-none rounded-full bg-stone-200 pl-4 pr-9 text-sm font-medium text-black outline-none focus-visible:ring-2 focus-visible:ring-[#12807F]">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} seat{n > 1 ? "s" : ""}</option>)}
              </select>
              <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-3 top-3.5 text-black/70" />
            </label>
          </div>

          <div className="space-y-2.5">
            {isDistrict ? (
              <DistrictSelect districts={cfg.districts} value={pickup} onChange={setPickup} dot="pickup" placeholder="Pickup district" ariaLabel="Pickup" />
            ) : (
              <PlaceInput value={pickup} onChange={setPickup} cityId={cfg.cityId} dot="pickup" placeholder="Pickup" ariaLabel="Pickup" />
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
            {dests.length < cfg.maxDestinations && (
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
          {!isDistrict && <p className="mt-6 text-xs text-black/40">Book ahead trips: at least {cfg.minLeadMin >= 60 ? `${cfg.minLeadMin / 60} hour` : `${cfg.minLeadMin} min`} before pickup.</p>}
        </div>
      ) : (
        <div key="review" className="otg-step no-scrollbar mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-32">
          <MapView points={mapPoints} route stats theme="light" className="relative h-[34dvh] min-h-52 shrink-0 overflow-hidden rounded-3xl sm:h-72" />

          <div className="mt-4 space-y-1 rounded-2xl bg-stone-100 px-4 py-3 text-sm">
            <p className="flex items-center gap-3"><span className="size-2.5 rounded-full bg-emerald-500" /><span className="truncate">{pickup?.nameEn}</span></p>
            {dests.map((d, i) => (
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
            <span className="flex min-w-0 items-center gap-2"><Icon name="settings" size={16} className="shrink-0" /> {acRequired ? "AC" : "No AC pref."}{svc.length ? ` · +${svc.length}` : ""}{womenOnly ? " · Women-only" : ""}</span>
            <Icon name={showOptions ? "chevronDown" : "chevronRight"} size={16} className="text-black/50" />
          </button>
          {showOptions && (
            <div className="mt-2 space-y-3 rounded-2xl bg-stone-100 p-4">
              <div className="flex flex-wrap gap-2">
                <Chip on={acRequired} onClick={() => setAcRequired(!acRequired)}>❄ AC</Chip>
                {cfg.isFemale && <Chip on={womenOnly} onClick={() => setWomenOnly(!womenOnly)}>Women-only</Chip>}
                {cfg.services.map((s) => <Chip key={s.key} on={svc.includes(s.key)} onClick={() => setSvc(svc.includes(s.key) ? svc.filter((x) => x !== s.key) : [...svc, s.key])}>{s.label}</Chip>)}
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note for driver" className="h-12 w-full rounded-xl bg-stone-200 px-3 text-black outline-none placeholder:text-black/40" />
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
                <p className="mt-1 text-center text-xs text-black/40">{quote.km} km · cash</p>
              </>
            )}
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-500/15 px-4 py-3 text-sm text-rose-700">{error}</p>}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-white via-white/95 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
        <div className="mx-auto max-w-xl">
          {step === "where" ? (
            <button disabled={!allSet} onClick={goReview} className="h-14 w-full rounded-2xl bg-black text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40">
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
