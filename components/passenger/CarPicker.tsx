"use client";

import { useEffect, useRef } from "react";
import { play } from "@/components/feedback/sound";
import { cn, sar } from "@/lib/utils";

export type CarOption = { id: string; key: string; name: string; seats: number; multiplier: number; photo?: string | null };

const BLURB: Record<string, string> = {
  economy: "Everyday rides, best price",
  business: "Executive sedans, top-rated chauffeurs",
  suv: "GMC, vans · 7+ seats, room for bags",
  premium: "Top cars, top-rated chauffeurs",
};

/**
 * Swipeable car-type cards (scroll-snap, left ↔ right). Tapping a card selects it.
 * `price` gives an approximate fare per card; null while the quote loads.
 * `free` gives how many cars of that type are free at the pickup time (null = not known yet);
 * a type with none free shows "Busy / Unavailable" and can't be selected.
 */
export function CarPicker({
  options,
  value,
  onChange,
  price,
  free,
}: {
  options: CarOption[];
  value: string | null;
  onChange: (id: string) => void;
  price: (c: CarOption) => number | null;
  free?: (c: CarOption) => number | null;
}) {
  const track = useRef<HTMLDivElement>(null);

  // Keep the selected card in view (e.g. on "book again").
  useEffect(() => {
    const t = track.current;
    const el = t?.querySelector<HTMLElement>(`[data-id="${value}"]`);
    if (t && el) t.scrollTo({ left: el.offsetLeft - (t.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, [value]);

  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label="Car type"
      className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2"
    >
      {options.map((c) => {
        const on = c.id === value;
        const p = price(c);
        const n = free?.(c) ?? null;
        const busy = n === 0;
        return (
          <button
            key={c.id}
            data-id={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-disabled={busy}
            disabled={busy}
            onClick={() => {
              if (busy) return;
              if (!on) play("tap");
              onChange(c.id);
            }}
            className={cn(
              "press relative w-[68%] max-w-64 shrink-0 snap-center overflow-hidden rounded-3xl p-3 text-left ring-2 transition-colors sm:w-56",
              busy ? "cursor-not-allowed bg-stone-100 opacity-55 ring-transparent grayscale" : on ? "bg-stone-200 ring-black" : "bg-stone-100 ring-transparent",
            )}
          >
            {busy ? (
              <span className="absolute left-3 top-3 z-10 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">Busy / Unavailable</span>
            ) : n != null ? (
              <span className="absolute left-3 top-3 z-10 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">{n} available</span>
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "absolute right-3 top-3 grid size-6 place-items-center rounded-full text-xs font-bold transition",
                on ? "bg-black text-white" : "bg-black/10 text-transparent",
              )}
            >
              ✓
            </span>
            {c.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.photo} alt={`${c.name} car`} loading="lazy" className="h-28 w-full rounded-2xl bg-stone-200 object-cover" />
            ) : (
              <div className="flex h-28 items-end justify-center rounded-2xl bg-[radial-gradient(ellipse_at_50%_80%,#e7e5e4,transparent_70%)]">
                <CarArt kind={c.key} className="h-full w-auto" />
              </div>
            )}
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-base font-semibold">{c.name}</span>
              <span className="text-sm font-semibold tabular-nums">{busy ? "—" : p == null ? "…" : `≈ ${sar(p)}`}</span>
            </div>
            <p className="mt-0.5 text-xs text-black/60">{BLURB[c.key] ?? "Comfortable ride"}</p>
          </button>
        );
      })}
    </div>
  );
}

function Wheel({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#0b0b0c" />
      <circle cx={x} cy={y} r={r * 0.58} fill="#a1a1aa" />
      <circle cx={x} cy={y} r={r * 0.22} fill="#3f3f46" />
    </g>
  );
}

/** Flat side-view illustrations, used only until a real photo is in public/cars/<key>.jpg (falls back to economy). */
export function CarArt({ kind, className }: { kind: string; className?: string }) {
  const glass = "#7dd3fc";
  if (kind === "suv") {
    return (
      <svg viewBox="0 0 240 108" className={className} aria-hidden="true">
        <ellipse cx="122" cy="102" rx="104" ry="5" fill="#000" opacity="0.18" />
        <rect x="70" y="11" width="80" height="4" rx="2" fill="#0a4f4f" />
        <path d="M18 84 L16 54 Q16 40 30 38 L56 22 Q62 17 74 17 L156 17 Q166 17 174 25 L190 43 L214 49 Q226 52 226 65 L226 80 Q226 86 220 86 L24 86 Q18 86 18 84 Z" fill="#12807F" />
        <path d="M38 42 L60 25 L98 25 L98 44 L36 44 Z M104 25 L154 25 Q162 25 168 31 L180 44 L104 44 Z" fill={glass} opacity="0.85" />
        <rect x="18" y="58" width="208" height="3" fill="#0a4f4f" opacity="0.6" />
        <rect x="218" y="56" width="8" height="6" rx="2" fill="#fef9c3" />
        <rect x="16" y="56" width="6" height="8" rx="2" fill="#ef4444" />
        <Wheel x={62} y={86} r={18} />
        <Wheel x={184} y={86} r={18} />
      </svg>
    );
  }
  if (kind === "premium" || kind === "business") {
    return (
      <svg viewBox="0 0 240 108" className={className} aria-hidden="true">
        <ellipse cx="122" cy="100" rx="110" ry="5" fill="#000" opacity="0.18" />
        <path d="M14 78 Q14 68 26 66 L56 62 Q80 38 110 36 L150 36 Q172 37 190 58 L218 62 Q230 64 230 74 L230 80 Q230 84 224 84 L20 84 Q14 84 14 78 Z" fill="#18181b" stroke="#52525b" strokeWidth="1.5" />
        <path d="M66 60 Q86 42 108 40 L124 40 L124 60 Z M130 40 L148 40 Q166 41 180 58 L180 60 L130 60 Z" fill={glass} opacity="0.7" />
        <path d="M24 70 L224 70" stroke="#d4af37" strokeWidth="1.5" />
        <rect x="222" y="65" width="8" height="4" rx="2" fill="#fef9c3" />
        <rect x="14" y="66" width="6" height="5" rx="2" fill="#ef4444" />
        <Wheel x={60} y={84} r={16} />
        <Wheel x={190} y={84} r={16} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 240 108" className={className} aria-hidden="true">
      <ellipse cx="122" cy="100" rx="100" ry="5" fill="#000" opacity="0.18" />
      <path d="M24 82 L22 60 Q22 50 34 47 L58 34 Q66 28 80 28 L136 28 Q150 28 160 38 L178 52 L208 57 Q222 60 222 72 L222 80 Q222 84 216 84 L30 84 Q24 84 24 82 Z" fill="#d4d4d8" stroke="#a1a1aa" strokeWidth="1.5" />
      <path d="M62 37 Q68 32 80 32 L104 32 L104 50 L48 50 Z M110 32 L134 32 Q146 32 154 40 L166 50 L110 50 Z" fill={glass} opacity="0.9" />
      <rect x="22" y="62" width="200" height="3" fill="#a1a1aa" opacity="0.6" />
      <rect x="214" y="62" width="8" height="5" rx="2" fill="#fde68a" />
      <rect x="22" y="58" width="5" height="8" rx="2" fill="#ef4444" />
      <Wheel x={64} y={84} r={16} />
      <Wheel x={182} y={84} r={16} />
    </svg>
  );
}
