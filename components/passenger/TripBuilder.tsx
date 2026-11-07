"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { DistrictSelect, type District } from "@/components/passenger/DistrictSelect";
import { Spinner } from "@/components/forms";
import { Alert, btn, Card, inputCls } from "@/components/ui";
import { createRide } from "@/lib/actions/ride";
import { BREAK_OPTIONS, RIYADH_QUICK_MINUTES } from "@/lib/constants";
import type { FareQuote } from "@/lib/fare";
import { cn, sar } from "@/lib/utils";

type Cat = { id: string; name: string; multiplier: number; minSeats: number };
type Svc = { key: string; label: string };
type Saved = { label: string; place: PlaceValue };
type Quote = FareQuote & { km: number; minutes: number; breakMinutes: number; destinations: number; cityId: string };
type Drivers = { city: number; onRoute: number; near: number };
type Dest = { key: number; place: PlaceValue | null; breakMin: number };
type TripType = "RIYADH_DISTRICT" | "STANDARD";
type When = { kind: "in"; minutes: number } | { kind: "at"; value: string };

export type TripPrefill = {
  tripType: TripType;
  places: PlaceValue[];
  breaks: number[];
  seats: number;
  categoryId: string | null;
  acRequired: boolean;
  womenOnly: boolean;
  services: string[];
};

let keySeq = 1;

/** yyyy-MM-ddTHH:mm in the browser's local time, for datetime-local min/default values. */
function localInput(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TripBuilder({
  cityId,
  cityName,
  isFemale,
  maxDestinations,
  minLeadMin,
  riyadhMinLeadMin,
  districts,
  categories,
  services,
  saved,
  prefill,
  hasActive,
}: {
  cityId: string | null;
  cityName: string;
  isFemale: boolean;
  maxDestinations: number;
  minLeadMin: number;
  riyadhMinLeadMin: number;
  districts: District[];
  categories: Cat[];
  services: Svc[];
  saved: Saved[];
  prefill: TripPrefill | null;
  hasActive: boolean;
}) {
  const router = useRouter();
  const defaultType: TripType = prefill?.tripType ?? (cityName === "Riyadh" ? "RIYADH_DISTRICT" : "STANDARD");
  const [tripType, setTripType] = useState<TripType>(defaultType);
  const [pickup, setPickup] = useState<PlaceValue | null>(prefill?.places[0] ?? null);
  const [dests, setDests] = useState<Dest[]>(
    prefill ? prefill.places.slice(1).map((p, i) => ({ key: keySeq++, place: p, breakMin: prefill.breaks[i + 1] ?? 0 })) : [{ key: keySeq++, place: null, breakMin: 0 }],
  );
  const quickOptions = useMemo(() => RIYADH_QUICK_MINUTES.filter((m) => m >= riyadhMinLeadMin), [riyadhMinLeadMin]);
  const [when, setWhen] = useState<When>(defaultType === "RIYADH_DISTRICT" ? { kind: "in", minutes: quickOptions[0] ?? riyadhMinLeadMin } : { kind: "in", minutes: minLeadMin });
  const [seats, setSeats] = useState(prefill?.seats ?? 1);
  const [categoryId, setCategoryId] = useState<string | null>(prefill?.categoryId ?? null);
  const [acRequired, setAcRequired] = useState(prefill?.acRequired ?? true);
  const [womenOnly, setWomenOnly] = useState(prefill?.womenOnly ?? false);
  const [svc, setSvc] = useState<string[]>(prefill?.services ?? []);
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [drivers, setDrivers] = useState<Drivers | null>(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [fare, setFare] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const isDistrict = tripType === "RIYADH_DISTRICT";
  const minLead = isDistrict ? riyadhMinLeadMin : minLeadMin;
  const tripCity = pickup?.cityId ?? cityId;
  const allSet = pickup && dests.every((d) => d.place);
  const placeIds = useMemo(() => [pickup?.id, ...dests.map((d) => d.place?.id)].filter(Boolean) as string[], [pickup, dests]);
  const breaks = useMemo(() => [0, ...dests.map((d, i) => (i === dests.length - 1 ? 0 : d.breakMin))], [dests]);
  const pickupIso = useMemo(() => {
    if (when.kind === "at") return when.value ? new Date(when.value).toISOString() : null;
    // rounded to the minute; `now` ticks every 30s so the quote stays current
    return new Date(Math.ceil((now + when.minutes * 60_000) / 60_000) * 60_000).toISOString();
  }, [when, now]);

  function switchType(t: TripType) {
    if (t === tripType) return;
    setTripType(t);
    setPickup(null);
    setDests([{ key: keySeq++, place: null, breakMin: 0 }]);
    setQuote(null);
    setWhen(t === "RIYADH_DISTRICT" ? { kind: "in", minutes: quickOptions[0] ?? riyadhMinLeadMin } : { kind: "in", minutes: minLeadMin });
  }

  useEffect(() => {
    if (!allSet) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQuote(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setQuoting(true);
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
          setDrivers(data.drivers);
          setFare((f) => (f == null || f < data.quote.min || f > data.quote.max ? data.quote.recommended : f));
        }
      } catch {}
      setQuoting(false);
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [allSet, placeIds, breaks, categoryId, pickupIso]);

  function setDest(i: number, patch: Partial<Dest>) {
    setDests((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  }
  function move(i: number, dir: -1 | 1) {
    setDests((ds) => {
      const j = i + dir;
      if (j < 0 || j >= ds.length) return ds;
      const copy = [...ds];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  }

  function submit() {
    setError("");
    if (!allSet || !quote || fare == null) return setError("Choose your pickup and destinations first.");
    if (when.kind === "at") {
      if (!when.value) return setError("Choose the pickup date and time.");
      const lead = (new Date(when.value).getTime() - Date.now()) / 60_000;
      if (lead < minLead - 1) return setError(`Pickup must be at least ${minLead} minutes from now.`);
    }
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
      });
      if (res?.error) setError(res.error);
      else if (res?.data?.rideId) router.push(`/ride/${res.data.rideId}`);
    });
  }

  const step = quote ? Math.max(1, Math.round((quote.max - quote.min) / 20)) : 1;
  const districtIds = useMemo(() => new Set(districts.map((d) => d.id)), [districts]);
  const usableSaved = saved.filter((s) => !isDistrict || districtIds.has(s.place.id));
  const timeOptions: { label: string; minutes: number }[] = isDistrict
    ? quickOptions.map((m) => ({ label: `In ${m} min`, minutes: m }))
    : [
        { label: minLeadMin >= 60 ? `In ${minLeadMin / 60} hour${minLeadMin > 60 ? "s" : ""}` : `In ${minLeadMin} min`, minutes: minLeadMin },
        { label: "In 2 hours", minutes: Math.max(120, minLeadMin) },
        { label: "In 3 hours", minutes: Math.max(180, minLeadMin) },
      ].filter((o, i, a) => a.findIndex((x) => x.minutes === o.minutes) === i);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-1.5 ring-1 ring-line" role="tablist" aria-label="Trip type">
          {(
            [
              ["RIYADH_DISTRICT", "Inside Riyadh", `District to district · from ${riyadhMinLeadMin} min`],
              ["STANDARD", "Other trips", `Any place · book ${minLeadMin >= 60 ? `${minLeadMin / 60}h` : `${minLeadMin} min`} ahead`],
            ] as const
          ).map(([t, title, sub]) => (
            <button key={t} role="tab" aria-selected={tripType === t} onClick={() => switchType(t)} className={cn("rounded-xl px-3 py-2.5 text-left transition", tripType === t ? "bg-brand-600 text-white shadow" : "hover:bg-cream")}>
              <span className="block text-sm font-semibold">{title}</span>
              <span className={cn("block text-xs", tripType === t ? "text-white/80" : "text-muted")}>{sub}</span>
            </button>
          ))}
        </div>

        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-semibold">{isDistrict ? "Choose districts" : "Route"}</p>
            <span className="text-xs text-muted">{isDistrict ? `${districts.length} Riyadh districts` : pickup?.cityName || cityName}</span>
          </div>
          {usableSaved.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {usableSaved.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    if (!pickup) setPickup(s.place);
                    else {
                      const empty = dests.findIndex((d) => !d.place);
                      if (empty >= 0) setDest(empty, { place: s.place });
                    }
                  }}
                  className="rounded-full bg-cream px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-line hover:bg-brand-50"
                >
                  {s.label === "Home" ? "🏠" : s.label === "Work" ? "💼" : "⭐"} {s.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative space-y-2.5">
            <span className="absolute bottom-6 left-[17px] top-6 w-0.5 bg-gradient-to-b from-emerald-300 via-amber-200 to-brand-300" aria-hidden />
            <div className="relative">
              {isDistrict ? (
                <DistrictSelect districts={districts} value={pickup} onChange={setPickup} dot="pickup" placeholder="Pickup district" ariaLabel="Pickup" />
              ) : (
                <PlaceInput value={pickup} onChange={setPickup} cityId={cityId} dot="pickup" placeholder="Pickup: where are you?" ariaLabel="Pickup" />
              )}
            </div>
            {dests.map((d, i) => {
              const last = i === dests.length - 1;
              const label = last ? "Destination" : `Stop ${i + 1}`;
              const prev = i === 0 ? pickup?.id : dests[i - 1].place?.id;
              return (
                <div key={d.key} className="relative">
                  <div className="flex gap-2">
                    <div className="flex-1">
                      {isDistrict ? (
                        <DistrictSelect districts={districts} value={d.place} onChange={(p) => setDest(i, { place: p })} dot={last ? "drop" : "stop"} placeholder={last ? "Drop-off district" : `Stop ${i + 1} district`} ariaLabel={label} exclude={prev} />
                      ) : (
                        <PlaceInput value={d.place} onChange={(p) => setDest(i, { place: p })} cityId={tripCity} dot={last ? "drop" : "stop"} placeholder={last ? (dests.length > 1 ? "Final destination" : "Where to?") : `Stop ${i + 1}`} ariaLabel={label} />
                      )}
                    </div>
                    {dests.length > 1 && (
                      <div className="flex shrink-0 items-center">
                        <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-md px-1.5 py-1 text-muted hover:bg-stone-100 disabled:opacity-30" aria-label="Move up">↑</button>
                        <button type="button" onClick={() => move(i, 1)} disabled={last} className="rounded-md px-1.5 py-1 text-muted hover:bg-stone-100 disabled:opacity-30" aria-label="Move down">↓</button>
                        <button type="button" onClick={() => setDests(dests.filter((_, j) => j !== i))} className="rounded-md px-1.5 py-1 text-rose-500 hover:bg-rose-50" aria-label="Remove stop">×</button>
                      </div>
                    )}
                  </div>
                  {!last && (
                    <div className="ml-9 mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted">Break here:</span>
                      {BREAK_OPTIONS.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setDest(i, { breakMin: b })}
                          className={cn("rounded-full px-2.5 py-0.5 text-xs ring-1", d.breakMin === b ? "bg-amber-500 text-white ring-amber-500" : "bg-white text-muted ring-line hover:ring-amber-300")}
                        >
                          {b === 0 ? "None" : `${b} min`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {dests.length < maxDestinations ? (
            <button type="button" onClick={() => setDests([...dests, { key: keySeq++, place: null, breakMin: 0 }])} className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">
              <span className="text-lg leading-none">+</span> Add destination ({dests.length}/{maxDestinations})
            </button>
          ) : (
            <p className="mt-3 text-xs text-muted">Maximum {maxDestinations} destinations.</p>
          )}
          <p className="mt-2 text-xs text-muted">
            {isDistrict
              ? "Pick from the list of Riyadh districts. Add exact pickup details (gate, building) after booking. For airports, malls or other cities, use “Other trips”."
              : "Can't find a place? Type its name and tap “Add as a new place”. It's saved for next time."}
          </p>
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <div>
            <p className="font-semibold">Pickup time</p>
            <p className="text-xs text-muted">
              {isDistrict ? `Riyadh district trips: at least ${riyadhMinLeadMin} minutes before pickup.` : `Book at least ${minLeadMin >= 60 ? `${minLeadMin / 60} hour${minLeadMin > 60 ? "s" : ""}` : `${minLeadMin} minutes`} before pickup.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {timeOptions.map((o) => (
              <button
                key={o.minutes}
                type="button"
                onClick={() => setWhen({ kind: "in", minutes: o.minutes })}
                className={cn("rounded-xl px-4 py-2.5 text-sm font-medium ring-1", when.kind === "in" && when.minutes === o.minutes ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line hover:ring-brand-300")}
              >
                {o.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setWhen({ kind: "at", value: localInput(Date.now() + (minLead + 5) * 60_000) })}
              className={cn("rounded-xl px-4 py-2.5 text-sm font-medium ring-1", when.kind === "at" ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line hover:ring-brand-300")}
            >
              Pick date & time
            </button>
          </div>
          {when.kind === "at" && (
            <input
              type="datetime-local"
              value={when.value}
              min={localInput(now + minLead * 60_000)}
              onChange={(e) => setWhen({ kind: "at", value: e.target.value })}
              className={inputCls}
              aria-label="Pickup date and time"
            />
          )}
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <p className="font-semibold">Trip details</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Seats</span>
              <div className="flex h-11 items-center justify-between rounded-xl border border-line bg-white px-1">
                <button type="button" onClick={() => setSeats(Math.max(1, seats - 1))} className="size-9 rounded-lg text-lg text-brand-700 hover:bg-brand-50" aria-label="Fewer seats">−</button>
                <span className="font-semibold">{seats}</span>
                <button type="button" onClick={() => setSeats(Math.min(7, seats + 1))} className="size-9 rounded-lg text-lg text-brand-700 hover:bg-brand-50" aria-label="More seats">+</button>
              </div>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Car type</span>
              <select value={categoryId ?? ""} onChange={(e) => setCategoryId(e.target.value || null)} className={inputCls}>
                <option value="">Any car</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.multiplier !== 1 ? ` (×${c.multiplier})` : ""}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Toggle on={acRequired} onClick={() => setAcRequired(!acRequired)}>❄ AC required</Toggle>
            {isFemale && <Toggle on={womenOnly} onClick={() => setWomenOnly(!womenOnly)}>👩 Women-only driver</Toggle>}
            {services.map((s) => (
              <Toggle key={s.key} on={svc.includes(s.key)} onClick={() => setSvc(svc.includes(s.key) ? svc.filter((x) => x !== s.key) : [...svc, s.key])}>
                {s.label}
              </Toggle>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="Note for driver (optional): e.g. 2 large bags" className={`${inputCls} h-auto py-2.5`} />
        </Card>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <Card className="overflow-hidden">
          <div className="bg-brand-700 px-5 py-4 text-white">
            <p className="text-xs uppercase tracking-wider text-white/70">Your fare</p>
            {quote ? (
              <div className="mt-1 flex items-end justify-between">
                <p className="text-3xl font-semibold">{sar(fare)}</p>
                <p className="text-right text-xs text-white/75">
                  {quote.km} km · ~{quote.minutes} min
                  {quote.breakMinutes > 0 && <><br />incl. {quote.breakMinutes} min breaks</>}
                </p>
              </div>
            ) : (
              <p className="mt-1 text-sm text-white/80">{quoting ? "Calculating…" : `Choose pickup and ${isDistrict ? "drop-off district" : "destination"} to see the fare range.`}</p>
            )}
          </div>

          {quoteErr && <div className="p-4"><Alert>{quoteErr}</Alert></div>}

          {quote && fare != null && (
            <div className="space-y-4 p-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setFare(Math.max(quote.min, fare - step))} className="size-10 rounded-xl bg-cream text-xl text-brand-700 ring-1 ring-line hover:bg-brand-50" aria-label="Lower fare">−</button>
                  <div className="text-center">
                    <p className="text-xs text-muted">Recommended {sar(quote.recommended)}</p>
                    {quote.trafficMult > 1 && <p className="text-xs font-medium text-amber-700">🚦 {quote.trafficLabel} ×{quote.trafficMult}</p>}
                  </div>
                  <button type="button" onClick={() => setFare(Math.min(quote.max, fare + step))} className="size-10 rounded-xl bg-cream text-xl text-brand-700 ring-1 ring-line hover:bg-brand-50" aria-label="Raise fare">+</button>
                </div>
                <input type="range" min={quote.min} max={quote.max} step={1} value={fare} onChange={(e) => setFare(Number(e.target.value))} className="w-full accent-brand-600" aria-label="Fare" />
                <div className="mt-1 flex justify-between text-xs text-muted">
                  <span>Min {sar(quote.min)}</span>
                  <span>Max {sar(quote.max)}</span>
                </div>
                <p className="mt-2 text-xs text-muted">The allowed range is set by On the go so fares stay fair for both sides. Paid in cash to the driver.</p>
              </div>

              <button type="button" onClick={() => setShowBreakdown(!showBreakdown)} className="text-xs font-medium text-brand-700 hover:underline">
                {showBreakdown ? "Hide" : "Show"} how it&apos;s calculated
              </button>
              {showBreakdown && (
                <dl className="space-y-1 rounded-xl bg-cream p-3 text-xs">
                  <Row k="Base fare" v={sar(quote.base)} />
                  <Row k={`Distance (${quote.km} km)`} v={sar(quote.kmCost)} />
                  {quote.stopCost > 0 && <Row k={`Extra destinations (${quote.destinations - 1})`} v={sar(quote.stopCost)} />}
                  {quote.breakCost > 0 && <Row k={`Breaks (${quote.breakMinutes} min)`} v={sar(quote.breakCost)} />}
                  {quote.categoryMult !== 1 && <Row k="Car type" v={`×${quote.categoryMult}`} />}
                  {quote.trafficMult !== 1 && <Row k="Traffic" v={`×${quote.trafficMult}`} />}
                  {quote.vat > 0 && <Row k="VAT 15%" v={sar(quote.vat)} />}
                  <div className="border-t border-line pt-1"><Row k="Recommended" v={sar(quote.recommended)} bold /></div>
                </dl>
              )}

              {drivers && (
                <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-xs text-brand-800">
                  <span className={cn("size-2 shrink-0 rounded-full", drivers.city ? "bg-emerald-500" : "bg-stone-400")} />
                  <span>
                    <b>{drivers.city}</b> drivers active in the city now{drivers.onRoute ? <> · <b>{drivers.onRoute}</b> drive this route</> : null}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="border-t border-line p-4">
            <p className="mb-3 text-xs text-muted">Our team assigns the best-rated available driver to your booking. You&apos;ll be notified when the driver confirms.</p>
            {error && <div className="mb-3"><Alert>{error}</Alert></div>}
            <button onClick={submit} disabled={!quote || pending || hasActive} className={`${btn("primary", "lg")} w-full`}>
              {pending ? <><Spinner /> Booking…</> : hasActive ? "You have an active booking" : quote ? `Book ride · ${sar(fare)}` : "Book ride"}
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cn("rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition", on ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-ink ring-line hover:ring-brand-300")}>
      {children}
    </button>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={cn("flex justify-between", bold && "font-semibold text-ink")}>
      <dt className="text-muted">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
