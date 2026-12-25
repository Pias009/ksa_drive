"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ActionButton } from "@/components/admin/ActionButton";
import type { MapZone } from "@/components/map/ZoneMap";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Alert, btn, Field, inputCls } from "@/components/ui";
import { addTrafficWindow, deleteZone, saveCategoryFares, saveFareConfig, saveIntercity, saveZone, toggleZone } from "@/lib/actions/admin";
import { DAY_NAMES } from "@/lib/constants";
import type { CategoryRates, FareQuote, IntercityRates, IntercityTier } from "@/lib/fare";
import { sar } from "@/lib/utils";

type Cfg = {
  base: number; perKm: number; perStop: number; perBreakMin: number; minFare: number; minPct: number; maxPct: number;
  roadFactor: number; avgSpeed: number; vatOn: boolean; commissionPct: number; highTrafficMult: number;
};

// base, per km, waiting and minimum now live per car type (in-city) and in the city-to-city form
const FIELDS: { k: keyof Cfg; label: string; hint: string; step: string }[] = [
  { k: "perStop", label: "Per extra destination (SAR)", hint: "Each destination after the first", step: "0.5" },
  { k: "minFare", label: "Hourly minimum fare (SAR)", hint: "Before VAT, hourly bookings", step: "1" },
  { k: "minPct", label: "Lowest offer (% below)", hint: "e.g. 10 → recommended −10%", step: "1" },
  { k: "roadFactor", label: "Road factor", hint: "Straight line → road km (1.3 typical)", step: "0.05" },
  { k: "avgSpeed", label: "Average speed (km/h)", hint: "For time estimates", step: "1" },
  { k: "commissionPct", label: "Platform commission (%)", hint: "Of fare before VAT", step: "0.5" },
  { k: "highTrafficMult", label: "“High traffic now” ×", hint: "Used when the switch is on", step: "0.05" },
];

export function FareConfigForm({ cityId, cfg }: { cityId: string | null; cfg: Cfg }) {
  return (
    <ActionForm action={saveFareConfig.bind(null, cityId)} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {FIELDS.map((f) => (
          <Field key={f.k} label={f.label} hint={f.hint}>
            <input name={f.k} type="number" step={f.step} min="0" required defaultValue={cfg[f.k] as number} className={inputCls} />
          </Field>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="vatOn" defaultChecked={cfg.vatOn} className="size-4 accent-brand-600" /> Include VAT 15% in fares
      </label>
      <SubmitButton>Save rates</SubmitButton>
    </ActionForm>
  );
}

export function TrafficWindowForm({ cityId }: { cityId: string }) {
  return (
    <ActionForm action={addTrafficWindow} className="space-y-3 rounded-xl bg-cream p-3" resetOnSuccess>
      <input type="hidden" name="cityId" value={cityId} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Field label="Label"><input name="label" defaultValue="Peak hours" className={inputCls} /></Field>
        <Field label="From"><input name="start" type="time" required defaultValue="07:00" className={inputCls} /></Field>
        <Field label="To"><input name="end" type="time" required defaultValue="09:00" className={inputCls} /></Field>
        <Field label="Multiplier"><input name="multiplier" type="number" step="0.05" min="1" max="3" defaultValue="1.2" className={inputCls} /></Field>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {DAY_NAMES.map((d, i) => (
          <label key={d} className="cursor-pointer rounded-lg bg-white px-3 py-1.5 text-sm ring-1 ring-line has-[:checked]:bg-brand-600 has-[:checked]:text-white">
            <input type="checkbox" name="days" value={i} defaultChecked={i <= 4} className="sr-only" />{d}
          </label>
        ))}
      </div>
      <SubmitButton size="sm" variant="secondary">Add traffic window</SubmitButton>
    </ActionForm>
  );
}

const ZoneMap = dynamic(() => import("@/components/map/ZoneMap").then((m) => m.ZoneMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-stone-100" />,
});

/**
 * A city's service zones: map + list. Each zone is a circle; only bookings inside an active zone are accepted.
 * Click the map to set a new zone's centre, or pick a place.
 */
export function ZoneManager({ city, zones }: { city: { id: string; nameEn: string; lat: number; lng: number; enabled: boolean }; zones: MapZone[] }) {
  const [draft, setDraft] = useState({ name: `${city.nameEn} zone ${zones.length + 1}`, lat: city.lat, lng: city.lng, radiusKm: 15 });
  const [adding, setAdding] = useState(zones.length === 0);
  const [place, setPlace] = useState<PlaceValue | null>(null);

  return (
    <div className="space-y-4">
      <div className="relative h-72 overflow-hidden rounded-2xl ring-1 ring-line sm:h-96">
        <ZoneMap
          key={city.id}
          center={city}
          zones={zones}
          draft={adding ? { id: "draft", name: draft.name, lat: draft.lat, lng: draft.lng, radiusKm: draft.radiusKm, enabled: true } : null}
          onPick={(p) => {
            setAdding(true);
            setDraft((d) => ({ ...d, ...p }));
          }}
          className="h-full w-full"
        />
        <p className="pointer-events-none absolute left-2 top-2 rounded-lg bg-white/90 px-2 py-1 text-[11px] text-muted shadow">
          <span className="text-emerald-700">■</span> active <span className="ml-1 text-stone-400">■</span> off <span className="ml-1 text-blue-600">▢</span> new · click the map to place a new zone
        </p>
      </div>

      {!city.enabled && <Alert tone="warn">{city.nameEn} is switched off, so none of its zones take bookings. Turn the city on above.</Alert>}

      <ul className="space-y-2">
        {zones.length === 0 && <li className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">No zones: {city.nameEn} can&apos;t take any bookings until you add one.</li>}
        {zones.map((z) => (
          <li key={z.id} className="rounded-xl bg-cream p-3">
            <ActionForm action={saveZone.bind(null, z.id)} className="grid items-end gap-2 sm:grid-cols-[1fr_7rem_7rem_7rem_auto]">
              <Field label="Zone name"><input name="name" defaultValue={z.name} className={inputCls} required /></Field>
              <Field label="Radius (km)"><input name="radiusKm" type="number" step="0.5" min="1" max="150" defaultValue={z.radiusKm} className={inputCls} required /></Field>
              <Field label="Centre lat"><input name="lat" type="number" step="0.00001" defaultValue={z.lat} className={inputCls} required /></Field>
              <Field label="Centre lng"><input name="lng" type="number" step="0.00001" defaultValue={z.lng} className={inputCls} required /></Field>
              <SubmitButton size="sm" variant="secondary">Save</SubmitButton>
            </ActionForm>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className={z.enabled ? "rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800" : "rounded-full bg-stone-200 px-2 py-0.5 font-semibold text-stone-600"}>{z.enabled ? "Active" : "Off"}</span>
              <ActionButton action={toggleZone.bind(null, z.id, !z.enabled)} variant={z.enabled ? "ghost" : "sand"}>{z.enabled ? "Turn off" : "Turn on"}</ActionButton>
              <ActionButton action={deleteZone.bind(null, z.id)} variant="ghost" confirm={`Delete “${z.name}”?`}>Delete</ActionButton>
            </div>
          </li>
        ))}
      </ul>

      {adding ? (
        <ActionForm
          action={saveZone.bind(null, null)}
          onSuccess={(r) => {
            if (r?.ok) {
              setAdding(false);
              setPlace(null);
            }
          }}
          className="space-y-3 rounded-xl bg-blue-50 p-3 ring-1 ring-blue-200"
        >
          <p className="text-sm font-semibold text-blue-950">New zone in {city.nameEn}</p>
          <input type="hidden" name="cityId" value={city.id} />
          <PlaceInput
            value={place}
            onChange={(p) => {
              setPlace(p);
              if (p?.lat != null && p.lng != null) setDraft((d) => ({ ...d, lat: p.lat!, lng: p.lng!, name: d.name.startsWith(city.nameEn) ? `${p.nameEn} area` : d.name }));
            }}
            cityId={city.id}
            allowCreate={false}
            online={false}
            placeholder="Centre on a place (or click the map)"
          />
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem_7rem_7rem]">
            <Field label="Zone name"><input name="name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputCls} required /></Field>
            <Field label="Radius (km)"><input name="radiusKm" type="number" step="0.5" min="1" max="150" value={draft.radiusKm} onChange={(e) => setDraft({ ...draft, radiusKm: Number(e.target.value) })} className={inputCls} required /></Field>
            <Field label="Centre lat"><input name="lat" type="number" step="0.00001" value={draft.lat} onChange={(e) => setDraft({ ...draft, lat: Number(e.target.value) })} className={inputCls} required /></Field>
            <Field label="Centre lng"><input name="lng" type="number" step="0.00001" value={draft.lng} onChange={(e) => setDraft({ ...draft, lng: Number(e.target.value) })} className={inputCls} required /></Field>
          </div>
          <div className="flex gap-2">
            <SubmitButton size="sm">Add zone</SubmitButton>
            <button type="button" onClick={() => setAdding(false)} className={btn("ghost", "sm")}>Cancel</button>
          </div>
        </ActionForm>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={btn("secondary", "sm")}>+ Add a zone</button>
      )}
    </div>
  );
}

const CAT_COLS: { k: keyof CategoryRates; label: string; hint: string; step: string }[] = [
  { k: "minFare", label: "Minimum fare", hint: "SAR, before VAT", step: "1" },
  { k: "base", label: "Base fare", hint: "SAR, every trip", step: "0.5" },
  { k: "perKm", label: "Per km", hint: "SAR × road km", step: "0.05" },
  { k: "waitPerMin", label: "Waiting charge", hint: "SAR per minute at stops", step: "0.05" },
  { k: "trafficPerMin", label: "Traffic charge", hint: "SAR per minute of peak delay", step: "0.05" },
];

/** In-city price list: one row per car type (Economy, Business, SUV…). */
export function CategoryFareForm({ cityId, cats, rates }: { cityId: string | null; cats: { id: string; name: string }[]; rates: Record<string, CategoryRates> }) {
  return (
    <ActionForm action={saveCategoryFares.bind(null, cityId)} className="space-y-4">
      <div className="sm:-mx-5 sm:overflow-x-auto sm:px-5">
        <table className="stack-sm w-full text-sm sm:min-w-[40rem]">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="pb-2 pr-3 font-medium">Car type</th>
              {CAT_COLS.map((c) => (
                <th key={c.k} className="pb-2 pr-2 font-medium">
                  {c.label}
                  <span className="block font-normal text-[11px] text-muted/80">{c.hint}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cats.map((cat) => (
              <tr key={cat.id} className="border-t border-line max-sm:my-3 max-sm:rounded-xl max-sm:border max-sm:bg-cream/50">
                <td data-label="" className="py-2 pr-3 font-semibold max-sm:text-base">{cat.name}</td>
                {CAT_COLS.map((c) => (
                  <td key={c.k} data-label={`${c.label} (${c.hint})`} className="py-2 pr-2 max-sm:items-center">
                    <input
                      name={`${cat.id}.${c.k}`}
                      type="number"
                      step={c.step}
                      min="0"
                      required
                      defaultValue={rates[cat.id]?.[c.k] ?? 0}
                      aria-label={`${cat.name} ${c.label}`}
                      className={`${inputCls} h-10 w-full min-w-20 max-sm:w-28 max-sm:shrink-0`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">
        Fare = base + km × per km + extra stops + waiting minutes × waiting charge + traffic delay minutes × traffic charge, at least the minimum fare, then VAT.
        Traffic delay comes from the peak-hour windows below (e.g. ×1.25 makes a 20-minute drive 5 minutes slower).
      </p>
      <SubmitButton>Save in-city fares</SubmitButton>
    </ActionForm>
  );
}

/** City to city: base, minimum, waiting and per-km distance bands (charged progressively), plus car-type multipliers. */
export function IntercityForm({ rates, cats }: { rates: IntercityRates; cats: { id: string; name: string; multiplier: number }[] }) {
  const [tiers, setTiers] = useState<IntercityTier[]>(rates.tiers);
  const set = (i: number, t: Partial<IntercityTier>) => setTiers(tiers.map((x, j) => (j === i ? { ...x, ...t } : x)));
  const example = (km: number) => {
    let cost = 0;
    let from = 0;
    for (const t of tiers) {
      if (km <= from) break;
      const to = Math.min(km, t.upToKm ?? Infinity);
      cost += (to - from) * (t.perKm || 0);
      from = to;
    }
    return Math.max(rates.minFare, rates.base + cost);
  };
  return (
    <ActionForm action={saveIntercity} className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Field label="Base fare (SAR)" hint="Every trip"><input name="base" type="number" step="0.5" min="0" required defaultValue={rates.base} className={inputCls} /></Field>
        <Field label="Minimum fare (SAR)" hint="Before VAT"><input name="minFare" type="number" step="1" min="0" required defaultValue={rates.minFare} className={inputCls} /></Field>
        <Field label="Waiting charge (SAR/min)" hint="Breaks at stops"><input name="waitPerMin" type="number" step="0.05" min="0" required defaultValue={rates.waitPerMin} className={inputCls} /></Field>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Price per km by distance</p>
        <p className="mb-3 text-xs text-muted">Charged in steps: the first band&apos;s km at its price, the next km at the next price, and so on. The last band covers everything beyond.</p>
        <ol className="space-y-2">
          {tiers.map((t, i) => {
            const last = i === tiers.length - 1;
            const from = i === 0 ? 0 : tiers[i - 1].upToKm ?? 0;
            return (
              <li key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl bg-cream p-2.5">
                <Field label={last ? `From ${from} km and beyond` : `From ${from} km up to (km)`}>
                  {last ? (
                    <input type="hidden" name="tierUpTo" value="" />
                  ) : (
                    <input name="tierUpTo" type="number" step="1" min={from + 1} required value={t.upToKm ?? ""} onChange={(e) => set(i, { upToKm: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
                  )}
                  {last && <p className="flex h-11 items-center text-sm text-muted">no upper limit</p>}
                </Field>
                <Field label="SAR per km"><input name="tierPerKm" type="number" step="0.05" min="0.05" required value={t.perKm} onChange={(e) => set(i, { perKm: Number(e.target.value) })} className={inputCls} /></Field>
                <button
                  type="button"
                  disabled={tiers.length === 1}
                  onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
                  className={`${btn("ghost", "sm")} mb-0.5`}
                  aria-label={`Remove band ${i + 1}`}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          onClick={() => {
            const prevEnd = tiers.length > 1 ? tiers[tiers.length - 2].upToKm ?? 0 : 0;
            const lastRate = tiers[tiers.length - 1]?.perKm ?? 1.5;
            setTiers([...tiers.slice(0, -1), { upToKm: prevEnd + 100, perKm: lastRate }, { upToKm: null, perKm: Math.max(0.05, Math.round((lastRate - 0.1) * 100) / 100) }]);
          }}
          className={`${btn("secondary", "sm")} mt-2`}
        >
          + Add a distance band
        </button>
        <p className="mt-2 text-xs text-muted">
          Example (Economy, before VAT): 100 km ≈ {sar(example(100))} · 400 km ≈ {sar(example(400))} · 900 km ≈ {sar(example(900))}
        </p>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Car type ×</p>
        <p className="mb-3 text-xs text-muted">City to city and hourly prices are multiplied by this (Economy 1.0).</p>
        <div className="grid grid-cols-3 gap-3">
          {cats.map((c) => (
            <Field key={c.id} label={c.name}><input name={`mult.${c.id}`} type="number" step="0.05" min="0.5" max="5" required defaultValue={c.multiplier} className={inputCls} /></Field>
          ))}
        </div>
      </div>
      <SubmitButton>Save city to city fares</SubmitButton>
    </ActionForm>
  );
}

type Quote = FareQuote & { km: number; minutes: number; breakMinutes: number; intercity?: boolean };

export function FareSimulator({ categories }: { categories: { id: string; name: string }[] }) {
  const [from, setFrom] = useState<PlaceValue | null>(null);
  const [to, setTo] = useState<PlaceValue | null>(null);
  const [stop, setStop] = useState<PlaceValue | null>(null);
  const [brk, setBrk] = useState(0);
  const [cat, setCat] = useState("");
  const [at, setAt] = useState("");
  const [q, setQ] = useState<Quote | null>(null);
  const [err, setErr] = useState("");

  async function run() {
    setErr("");
    const ids = [from?.id, stop?.id, to?.id].filter(Boolean);
    const res = await fetch("/api/fare/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placeIds: ids, breaks: stop ? [0, brk, 0] : [0, 0], categoryId: cat || null, at: at ? new Date(at).toISOString() : null }),
    });
    const d = await res.json();
    if (!res.ok) {
      setQ(null);
      setErr(d.error);
    } else setQ(d.quote);
  }

  return (
    <div className="space-y-2.5">
      <PlaceInput value={from} onChange={setFrom} allowCreate={false} online={false} dot="pickup" placeholder="From" />
      <PlaceInput value={stop} onChange={setStop} allowCreate={false} online={false} dot="stop" placeholder="Stop (optional)" />
      {stop && (
        <select value={brk} onChange={(e) => setBrk(Number(e.target.value))} className={inputCls} aria-label="Break minutes">
          {[0, 10, 15, 30, 60].map((b) => <option key={b} value={b}>{b ? `${b} min break` : "No break"}</option>)}
        </select>
      )}
      <PlaceInput value={to} onChange={setTo} allowCreate={false} online={false} dot="drop" placeholder="To (any city)" />
      <div className="grid grid-cols-2 gap-2">
        <select value={cat} onChange={(e) => setCat(e.target.value)} className={inputCls} aria-label="Car type">
          <option value="">Any car</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={inputCls} aria-label="Time" />
      </div>
      <button disabled={!from || !to} onClick={run} className={`${btn("primary", "sm")} w-full`}>Calculate</button>
      {err && <Alert>{err}</Alert>}
      {q && (
        <div className="rounded-xl bg-brand-50 p-3 text-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-muted">{q.intercity ? "City to city" : "In city"}</p>
          <p className="text-2xl font-semibold text-brand-700">{sar(q.recommended)}</p>
          <p className="text-xs text-muted">Minimum offer {sar(q.min)} · {q.km} km · ~{q.minutes} min</p>
          <dl className="mt-2 space-y-0.5 text-xs">
            <div className="flex justify-between"><dt>Base</dt><dd>{sar(q.base)}</dd></div>
            <div className="flex justify-between"><dt>Distance</dt><dd>{sar(q.kmCost)}</dd></div>
            <div className="flex justify-between"><dt>Stops</dt><dd>{sar(q.stopCost)}</dd></div>
            <div className="flex justify-between"><dt>Waiting</dt><dd>{sar(q.breakCost)}</dd></div>
            {q.intercity ? (
              <div className="flex justify-between"><dt>Car ×</dt><dd>{q.categoryMult}</dd></div>
            ) : (
              <div className="flex justify-between"><dt>Traffic{q.trafficLabel ? ` (${q.trafficLabel})` : ""}</dt><dd>{sar(q.trafficCost ?? 0)}</dd></div>
            )}
            {q.bookingFee ? <div className="flex justify-between"><dt>Booking fee</dt><dd>{sar(q.bookingFee)}</dd></div> : null}
            <div className="flex justify-between"><dt>VAT</dt><dd>{sar(q.vat)}</dd></div>
          </dl>
        </div>
      )}
    </div>
  );
}
