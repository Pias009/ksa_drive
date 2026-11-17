"use client";

import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/forms";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { play } from "@/components/feedback/sound";
import { arrivalMode, tripSize } from "@/lib/constants";
import { cn, sar } from "@/lib/utils";

export type OfferStop = { name: string; sub?: string | null; type: string; breakMinutes: number; lat: number; lng: number };
export type Offer = {
  id: string;
  tripType: string;
  scheduledAt: string | null;
  assignedAt?: string | null;
  acceptBy: string | null;
  stops: OfferStop[];
  km: number;
  minutes: number;
  breakMinutes: number;
  fare: number;
  womenOnly: boolean;
  category: string | null;
  services: string[];
  note: string | null;
  arrival?: { mode: string; ref: string | null; at: string | null; info: string | null } | null;
  passenger: { name: string; rating: number; ratingCount: number; phone?: string | null };
};

const TZ = "Asia/Riyadh";
export const timeOnly = (d: string | Date) => new Date(d).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
export const dayLabel = (d: string) => new Date(d).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** "Now" for rides due within 30 min, else "Mon, 24 Nov · 8:15 PM". */
export function whenLabel(scheduledAt: string | null, now: number) {
  if (!scheduledAt || new Date(scheduledAt).getTime() - now < 30 * 60_000) return "Now";
  return `${dayLabel(scheduledAt)} · ${timeOnly(scheduledAt)}`;
}

/**
 * A ride the team assigned to this chauffeur: when, route, fare and a slide-to-accept.
 * The thin bar at the bottom is the time left to answer.
 */
export function OfferCard({
  it,
  pending,
  onAccept,
  onDecline,
  quickDecline,
}: {
  it: Offer;
  pending: boolean;
  onAccept: () => Promise<unknown> | void;
  onDecline: (reason: string) => void;
  /** Open offers: the decline button just hides the offer (no reason), with this label. */
  quickDecline?: string;
}) {
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  const hourly = it.tripType === "HOURLY";
  const stops = hourly ? it.stops.slice(0, 1) : it.stops;
  const hours = Math.max(1, Math.round(it.minutes / 60));

  // share of answer time left (1 → 0)
  const end = it.acceptBy ? new Date(it.acceptBy).getTime() : null;
  const startT = it.assignedAt ? new Date(it.assignedAt).getTime() : end ? end - 10 * 60_000 : null;
  const left = end && startT ? Math.max(0, Math.min(1, (end - now) / (end - startT))) : null;
  const secs = end ? Math.max(0, Math.round((end - now) / 1000)) : null;

  return (
    <li className="animate-fade-up overflow-hidden rounded-3xl bg-white text-black shadow-[0_6px_24px_rgb(0_0_0/0.06)] ring-1 ring-black/10">
      <div className="p-4">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-h-11 w-full items-center gap-2.5 text-left"
        >
          <Icon name="clock" size={18} className="text-black/60" />
          <span className="flex-1 font-semibold">{whenLabel(it.scheduledAt, now)}</span>
          {it.womenOnly && <span className="rounded-full bg-pink-100 px-2 py-0.5 text-xs font-semibold text-pink-800">Women-only</span>}
          <Icon name="chevronDown" size={20} className={cn("text-black/50 transition-transform", open && "rotate-180")} />
          <span className="sr-only">{open ? "Hide details" : "Show details"}</span>
        </button>

        <div className="my-3 h-px bg-black/10" />

        <ArrivalLine arrival={it.arrival} />

        {hourly && <p className="mb-1 text-sm text-black/55">Pick up</p>}
        <StopList stops={stops} />

        {hourly ? (
          <div className="mt-4 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-stone-100"><Icon name="clock" size={20} /></span>
            <div>
              <p className="text-sm text-black/55">Hourly booking</p>
              <p className="text-lg font-semibold">{hours} hour{hours > 1 ? "s" : ""}</p>
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-black/55">
            {tripSize(it, "min est.")}
          </p>
        )}

        {open && (
          <div className="otg-step mt-4 space-y-3">
            <div className="-mx-4 overflow-hidden">
              <MapView
                points={it.stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: i === 0 ? "pickup" : i === it.stops.length - 1 ? "drop" : "stop", label: s.name }))}
                route
                stats
                theme="light"
                className="h-52"
              />
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <Detail label="Passenger" value={`${it.passenger.name}${it.passenger.ratingCount ? ` · ★ ${it.passenger.rating.toFixed(1)}` : " · new"}`} />
              <Detail label="Car type" value={it.category ?? "Any"} />
              <Detail label="Payment" value="Cash" />
              {it.services.length > 0 && <Detail label="Extras" value={it.services.join(", ")} />}
            </dl>
            {it.arrival?.info && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-950">Meet at: {it.arrival.info}</p>}
            {it.note && <p className="rounded-xl bg-stone-100 px-3 py-2 text-sm text-black/70">“{it.note}”</p>}
          </div>
        )}

        <div className="mt-4">
          {declining ? (
            <div className="grid grid-cols-2 gap-2">
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (e.g. too far, car issue)"
                className="col-span-2 h-12 rounded-xl bg-stone-100 px-3 text-[15px] outline-none ring-1 ring-black/10 focus-visible:ring-2 focus-visible:ring-black"
              />
              <button disabled={pending} onClick={() => onDecline(reason)} className="h-12 rounded-xl bg-rose-600 font-semibold text-white disabled:opacity-60">Decline ride</button>
              <button onClick={() => setDeclining(false)} className="h-12 rounded-xl bg-stone-100 font-semibold">Back</button>
            </div>
          ) : (
            <SlideToAccept label={sar(it.fare)} pending={pending} onAccept={onAccept} />
          )}
        </div>

        {!declining && (
          <div className="mt-2 flex items-center justify-between text-sm">
            <span className={cn("tabular-nums", secs != null && secs < 120 ? "font-medium text-rose-600" : "text-black/55")}>
              {secs != null ? `Respond in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : "Cash fare"}
            </span>
            <button onClick={() => (quickDecline ? onDecline("") : setDeclining(true))} className="min-h-10 rounded-lg px-2 font-medium text-black/60 hover:bg-stone-100 hover:text-black">
              {quickDecline ?? "Decline"}
            </button>
          </div>
        )}
      </div>
      {left != null && (
        <div className="h-1.5 bg-stone-100" aria-hidden="true">
          <div className={cn("h-full transition-[width] duration-1000 ease-linear", left < 0.2 ? "bg-rose-500" : "bg-emerald-500")} style={{ width: `${left * 100}%` }} />
        </div>
      )}
    </li>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-100 px-3 py-2">
      <dt className="text-xs text-black/50">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
    </div>
  );
}

/** "✈ SV 597 · Lands 6:00 PM" line when the passenger is coming off a flight/train/bus/boat. */
export function ArrivalLine({ arrival }: { arrival: Offer["arrival"] }) {
  const m = arrivalMode(arrival?.mode);
  if (!arrival || !m) return null;
  return (
    <p className="mb-3 flex items-center gap-2 text-[15px]">
      <Icon name={m.icon} size={18} />
      <span className="font-semibold">{arrival.ref || m.label}</span>
      <span className="text-sm font-medium text-emerald-600">{arrival.at ? `${m.key === "FLIGHT" ? "Lands" : "Arrives"} ${timeOnly(arrival.at)}` : m.label}</span>
    </p>
  );
}

/** Pickup → stops → drop with a thin line between the dots. */
export function StopList({ stops }: { stops: { name: string; sub?: string | null; nameAr?: string | null; breakMinutes?: number; spot?: { name: string; sub: string | null } | null }[] }) {
  return (
    <ol className="relative space-y-4">
      {stops.length > 1 && <span className="absolute bottom-4 left-[5px] top-2 w-0.5 bg-black/15" aria-hidden="true" />}
      {stops.map((st, i) => {
        // pinned pickup / drop-off: road and landmark instead of the saved place name
        const s = st.spot ? { ...st, name: st.spot.name, sub: st.spot.sub, nameAr: null } : st;
        return (
        <li key={i} className="relative flex gap-3">
          <span className={cn("relative z-10 mt-1.5 size-3 shrink-0 rounded-full ring-4 ring-white", i === 0 ? "bg-black" : "border-2 border-black bg-white")} />
          <div className="min-w-0">
            <p className="font-semibold leading-snug">{s.name}</p>
            {(s.sub ?? s.nameAr) && <p className="line-clamp-2 text-sm text-black/50">{s.sub ?? s.nameAr}</p>}
            {!!s.breakMinutes && <p className="text-xs font-medium text-amber-700">{s.breakMinutes} min break</p>}
          </div>
        </li>
        );
      })}
    </ol>
  );
}

/**
 * Drag the round handle to the end to accept. Keyboard: focus the handle and press Enter.
 * A short drag snaps back, so a stray tap never accepts a ride.
 */
export function SlideToAccept({ label, pending, onAccept }: { label: string; pending: boolean; onAccept: () => Promise<unknown> | void }) {
  const track = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  // Live drag values in refs: pointer events can arrive faster than React re-renders, and stale state
  // used to drop the first moves or misjudge the release point.
  const drag = useRef<{ id: number; from: number; max: number } | null>(null);
  const xRef = useRef(0);
  const firing = useRef(false);
  const PAD = 4;
  const HANDLE = 56;
  const max = () => Math.max(1, (track.current?.clientWidth ?? 0) - HANDLE - PAD * 2);
  const progress = Math.min(1, x / max());

  const moveTo = (v: number) => {
    xRef.current = v;
    setX(v);
  };

  async function fire() {
    if (pending || firing.current) return;
    firing.current = true;
    play("tap");
    try {
      await onAccept();
    } finally {
      firing.current = false;
      moveTo(0); // back to the start if we're still on the page (e.g. it failed)
    }
  }

  function end(e: React.PointerEvent, cancelled: boolean) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (!cancelled && xRef.current >= d.max * 0.85) {
      moveTo(d.max);
      fire();
    } else moveTo(0);
  }

  return (
    <div ref={track} className="relative h-16 touch-none select-none overflow-hidden rounded-full bg-stone-100 ring-1 ring-black/5" style={{ touchAction: "none" }}>
      <div className="absolute inset-y-0 left-0 rounded-full bg-emerald-500/15" style={{ width: x + HANDLE + PAD * 2 }} aria-hidden="true" />
      <span className="pointer-events-none absolute inset-0 grid place-items-center pl-12 text-lg font-semibold tabular-nums" style={{ opacity: 1 - progress * 0.8 }}>
        {label}
      </span>
      <button
        type="button"
        aria-label={`Slide to accept ride for ${label}. Or press Enter.`}
        disabled={pending}
        onPointerDown={(e) => {
          if (pending || firing.current || (e.pointerType === "mouse" && e.button !== 0)) return;
          e.preventDefault(); // no text selection / native drag while sliding
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, from: e.clientX - xRef.current, max: max() };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          moveTo(Math.min(d.max, Math.max(0, e.clientX - d.from)));
        }}
        onPointerUp={(e) => end(e, false)}
        onPointerCancel={(e) => end(e, true)}
        onLostPointerCapture={(e) => end(e, false)}
        onContextMenu={(e) => e.preventDefault()} // long-press menu on Android would cancel the drag
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fire();
          }
        }}
        className={cn(
          "absolute top-1 grid size-14 cursor-grab touch-none place-items-center rounded-full bg-emerald-500 text-white shadow-md outline-none active:cursor-grabbing focus-visible:ring-4 focus-visible:ring-emerald-300",
          !dragging && "transition-[left] duration-200 ease-out",
        )}
        style={{ left: PAD + x, touchAction: "none" }}
      >
        {pending ? <Spinner /> : <Icon name="chevronRight" size={26} />}
      </button>
    </div>
  );
}
