"use client";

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
 * Car types as a list: photo, name and a short blurb on the left, the price on the right; the selected one has a dark
 * border. `price` comes from the quote (null while it loads). `free` = cars of that type free at the pickup
 * time (null = not known yet); a type with none free shows "Busy" and can't be selected: tapping it calls `onBusy`
 * so the booking screen can say so. Hourly shows "Fixed price".
 */
export function CarPicker({
  options,
  value,
  onChange,
  onBusy,
  price,
  free,
  fixed = false,
}: {
  options: CarOption[];
  value: string | null;
  onChange: (id: string) => void;
  /** a fully booked car type was tapped */
  onBusy?: (c: CarOption) => void;
  price: (c: CarOption) => number | null;
  free?: (c: CarOption) => number | null;
  /** hourly bookings: one fixed price */
  fixed?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Car type" className="space-y-3">
      {options.map((c) => {
        const on = c.id === value;
        const p = price(c);
        const n = free?.(c) ?? null;
        const busy = n === 0;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-disabled={busy}
            onClick={() => {
              if (busy) {
                play("error");
                onBusy?.(c);
                return;
              }
              if (!on) play("tap");
              onChange(c.id);
            }}
            className={cn(
              "press flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-3 text-left transition-colors",
              busy ? "cursor-not-allowed border-stone-200 bg-white opacity-50 grayscale" : on ? "border-black bg-stone-100" : "border-stone-200 bg-white hover:border-stone-300",
            )}
          >
            <span className="flex h-14 w-24 shrink-0 items-center justify-center sm:w-28">
              {c.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.photo} alt={`${c.name} car`} loading="lazy" className="max-h-14 w-full object-contain" />
              ) : (
                <CarArt kind={c.key} className="h-full w-auto" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold leading-tight">{c.name}</span>
              <span className="block text-sm text-black/60 tabular-nums">
                {busy ? "All busy now · try another" : fixed ? "Fixed price" : BLURB[c.key] ?? "Comfortable ride"}
              </span>
            </span>
            <span className="shrink-0 text-xl font-semibold tabular-nums">{busy ? "Busy" : p == null ? "…" : sar(p)}</span>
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
