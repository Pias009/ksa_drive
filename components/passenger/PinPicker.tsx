"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { play } from "@/components/feedback/sound";
import { Icon } from "@/components/icons";
import type { PlaceValue } from "@/components/PlaceInput";
import { cn } from "@/lib/utils";

const PinPickerMap = dynamic(() => import("@/components/map/PinPickerMap").then((m) => m.PinPickerMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-stone-100" />,
});

const RIYADH = { lat: 24.7136, lng: 46.6753 };

export type PinResult = { lat: number; lng: number; place: PlaceValue; distanceKm: number };

/**
 * Full-screen "set pickup pin": drag the map so the pin sits on the exact spot.
 * The nearest saved place becomes the pickup place; the exact point goes to the driver.
 * `kind`/`exclude`/`cityId` restrict the snap (e.g. Riyadh places, no district names).
 */
export function PinPicker({
  start,
  kind,
  exclude,
  area,
  cityId,
  maxKm = 25,
  onConfirm,
  onClose,
}: {
  start: { lat: number; lng: number } | null;
  kind?: string;
  exclude?: string;
  /** city name for the "outside" message, e.g. "Riyadh" */
  area?: string;
  cityId?: string | null;
  maxKm?: number;
  onConfirm: (r: PinResult) => void;
  onClose: () => void;
}) {
  const [center, setCenter] = useState(start ?? RIYADH);
  const [moving, setMoving] = useState(false);
  const [near, setNear] = useState<{ place: PlaceValue; distanceKm: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const reqId = useRef(0);

  useEffect(() => {
    if (moving) return;
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng) });
        if (kind) qs.set("kind", kind);
        if (exclude) qs.set("exclude", exclude);
        if (cityId) qs.set("city", cityId);
        const res = await fetch(`/api/places?${qs}`);
        const data = await res.json();
        if (id === reqId.current) setNear(data.place ? { place: data.place, distanceKm: data.distanceKm } : null);
      } catch {
        if (id === reqId.current) setNear(null);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [center, moving, kind, exclude, cityId]);

  // Esc closes, like the other sheets.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tooFar = near != null && near.distanceKm > maxKm;
  const canConfirm = !moving && !loading && near != null && !tooFar;

  return (
    <div className="otg-step fixed inset-0 z-[1100] bg-white text-black" role="dialog" aria-modal="true" aria-label="Set pickup pin">
      {/* map fills the whole screen; header and bottom panel float on top */}
      <div className="absolute inset-0">
        <PinPickerMap
          center={start ?? RIYADH}
          onMove={(p) => {
            setMoving(p.moving);
            if (!p.moving) setCenter({ lat: p.lat, lng: p.lng });
          }}
          className="otg-pinmap h-full w-full"
        />
        {/* tall fixed pin: the tip of the stem marks the map centre; it lifts while dragging */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-full" aria-hidden="true">
          <div className={cn("flex flex-col items-center transition-transform duration-150 ease-out", moving && "-translate-y-3")}>
            <span className="grid size-14 place-items-center rounded-full bg-black text-white shadow-xl ring-4 ring-white">
              <Icon name="user" size={24} />
            </span>
            <span className="h-14 w-1 rounded-b-full bg-black shadow" />
          </div>
        </div>
        <span
          className={cn("pointer-events-none absolute left-1/2 top-1/2 z-10 h-2 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 transition-all duration-150", moving && "h-1.5 w-6 bg-black/25")}
          aria-hidden="true"
        />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button onClick={onClose} className="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-white shadow-lg ring-1 ring-black/10 transition active:scale-95" aria-label="Close">
          <Icon name="arrowLeft" size={22} />
        </button>
        <p className="mx-auto rounded-full bg-white/95 px-4 py-2 text-sm font-medium shadow-lg ring-1 ring-black/10">Drag the map to your exact spot</p>
        <span className="size-11" />
      </header>

      <div className="absolute inset-x-0 bottom-0 z-20 space-y-3 rounded-t-3xl bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-8px_30px_rgb(0_0_0/0.15)] sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 sm:rounded-3xl">
        <div className="flex min-h-12 items-center gap-3" aria-live="polite">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-stone-100"><Icon name="pin" size={18} /></span>
          <div className="min-w-0 flex-1">
            {moving || loading ? (
              <p className="text-sm text-black/50">Finding the nearest area…</p>
            ) : tooFar || !near ? (
              <p className="text-sm text-rose-700">{area ? `This spot is outside ${area}. Move the pin into ${area}.` : "We don't serve this spot yet. Move the pin closer to a city."}</p>
            ) : (
              <>
                <p className="truncate font-semibold">Near {near.place.nameEn}</p>
                <p className="text-xs text-black/55">{near.place.cityName}{near.distanceKm > 0.2 ? ` · ${near.distanceKm} km from area centre` : ""}</p>
              </>
            )}
          </div>
        </div>
        <button
          disabled={!canConfirm}
          onClick={() => {
            if (!near) return;
            play("tap");
            onConfirm({ lat: center.lat, lng: center.lng, place: near.place, distanceKm: near.distanceKm });
          }}
          className="h-14 w-full rounded-2xl bg-black text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40"
        >
          Confirm pickup here
        </button>
      </div>
    </div>
  );
}
