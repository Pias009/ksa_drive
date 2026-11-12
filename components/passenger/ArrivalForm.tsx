"use client";

import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import { ARRIVAL_MODES, arrivalMode, type ArrivalMode } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** `at` is a datetime-local string ("2026-11-11T14:30"), empty when unknown. */
export type ArrivalValue = { mode: ArrivalMode; ref: string; at: string; info: string };

/**
 * Short "Arriving by flight / train / bus / boat?" form. Optional: tap a mode to open
 * the fields, tap it again to remove. Gives the driver what they need to meet you.
 */
export function ArrivalForm({ value, onChange, minAt }: { value: ArrivalValue | null; onChange: (v: ArrivalValue | null) => void; minAt?: string }) {
  const m = arrivalMode(value?.mode);
  const field = "h-12 w-full rounded-xl bg-white px-3 text-[15px] text-black outline-none ring-1 ring-black/10 placeholder:text-black/40 focus-visible:ring-2 focus-visible:ring-[#12807F]";

  return (
    <fieldset className="rounded-2xl bg-stone-100 p-4">
      <legend className="sr-only">Arriving by</legend>
      <p className="text-sm font-medium">Coming from a flight, train, bus or boat?</p>
      <p className="mt-0.5 text-xs text-black/55">Optional. Your chauffeur will meet you at arrivals.</p>

      <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Arriving by">
        {ARRIVAL_MODES.map((o) => {
          const on = value?.mode === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                play("tap");
                onChange(on ? null : { mode: o.key, ref: value?.ref ?? "", at: value?.at ?? "", info: value?.info ?? "" });
              }}
              className={cn(
                "press flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium ring-1 transition-colors",
                on ? "bg-black text-white ring-black" : "bg-white text-black ring-black/10 hover:bg-stone-50",
              )}
            >
              <Icon name={o.icon} size={22} />
              {o.label}
            </button>
          );
        })}
      </div>

      {value && m && (
        <div className="otg-step mt-3 grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-black/70">{m.refLabel} <span className="text-rose-600">*</span></span>
            <input
              value={value.ref}
              onChange={(e) => onChange({ ...value, ref: e.target.value.toUpperCase() })}
              maxLength={40}
              required
              autoCapitalize="characters"
              placeholder={m.refHint}
              className={field}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-black/70">Arrival time</span>
            <input type="datetime-local" value={value.at} min={minAt} onChange={(e) => onChange({ ...value, at: e.target.value })} className={field} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-black/70">Meeting point (optional)</span>
            <input value={value.info} onChange={(e) => onChange({ ...value, info: e.target.value })} maxLength={120} placeholder={m.infoHint} className={field} />
          </label>
          <p className="text-xs text-black/55 sm:col-span-2">
            We set pickup about {m.bufferMin} min after arrival, so you have time to {value.mode === "FLIGHT" ? "collect bags" : "get out"}. You can change it below.
          </p>
        </div>
      )}
    </fieldset>
  );
}
