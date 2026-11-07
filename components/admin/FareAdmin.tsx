"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Alert, btn, Field, inputCls } from "@/components/ui";
import { addTrafficWindow, saveFareConfig } from "@/lib/actions/admin";
import { DAY_NAMES } from "@/lib/constants";
import type { FareQuote } from "@/lib/fare";
import { sar } from "@/lib/utils";

type Cfg = {
  base: number; perKm: number; perStop: number; perBreakMin: number; minFare: number; minPct: number; maxPct: number;
  roadFactor: number; avgSpeed: number; vatOn: boolean; commissionPct: number; highTrafficMult: number;
};

const FIELDS: { k: keyof Cfg; label: string; hint: string; step: string }[] = [
  { k: "base", label: "Base fare (SAR)", hint: "Charged on every trip", step: "0.5" },
  { k: "perKm", label: "Per km (SAR)", hint: "× road km", step: "0.05" },
  { k: "perStop", label: "Per extra destination (SAR)", hint: "Each destination after the first", step: "0.5" },
  { k: "perBreakMin", label: "Per break minute (SAR)", hint: "Waiting time at stops", step: "0.05" },
  { k: "minFare", label: "Minimum fare (SAR)", hint: "Before VAT", step: "1" },
  { k: "minPct", label: "Lowest offer (% below)", hint: "e.g. 10 → recommended −10%", step: "1" },
  { k: "maxPct", label: "Highest offer (% above)", hint: "e.g. 30 → recommended +30%", step: "1" },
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

type Quote = FareQuote & { km: number; minutes: number; breakMinutes: number };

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
      <PlaceInput value={from} onChange={setFrom} allowCreate={false} dot="pickup" placeholder="From" />
      <PlaceInput value={stop} onChange={setStop} cityId={from?.cityId} allowCreate={false} dot="stop" placeholder="Stop (optional)" />
      {stop && (
        <select value={brk} onChange={(e) => setBrk(Number(e.target.value))} className={inputCls} aria-label="Break minutes">
          {[0, 10, 15, 30, 60].map((b) => <option key={b} value={b}>{b ? `${b} min break` : "No break"}</option>)}
        </select>
      )}
      <PlaceInput value={to} onChange={setTo} cityId={from?.cityId} allowCreate={false} dot="drop" placeholder="To" />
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
          <p className="text-2xl font-semibold text-brand-700">{sar(q.recommended)}</p>
          <p className="text-xs text-muted">Allowed {sar(q.min)} – {sar(q.max)} · {q.km} km · ~{q.minutes} min</p>
          <dl className="mt-2 space-y-0.5 text-xs">
            <div className="flex justify-between"><dt>Base</dt><dd>{sar(q.base)}</dd></div>
            <div className="flex justify-between"><dt>Distance</dt><dd>{sar(q.kmCost)}</dd></div>
            <div className="flex justify-between"><dt>Stops</dt><dd>{sar(q.stopCost)}</dd></div>
            <div className="flex justify-between"><dt>Breaks</dt><dd>{sar(q.breakCost)}</dd></div>
            <div className="flex justify-between"><dt>Car ×</dt><dd>{q.categoryMult}</dd></div>
            <div className="flex justify-between"><dt>Traffic ×</dt><dd>{q.trafficMult}{q.trafficLabel ? ` (${q.trafficLabel})` : ""}</dd></div>
            <div className="flex justify-between"><dt>VAT</dt><dd>{sar(q.vat)}</dd></div>
          </dl>
        </div>
      )}
    </div>
  );
}
