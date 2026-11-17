"use client";

import { useState } from "react";
import { Spinner } from "@/components/forms";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { dayLabel, StopList, timeOnly } from "@/components/driver/OfferCard";
import { tripSize } from "@/lib/constants";
import { cn, sar, whatsappLink } from "@/lib/utils";

export type StartTripRide = {
  scheduledAt: string | null;
  tripType: string;
  km: number;
  minutes: number;
  fare: number;
  stops: { name: string; sub?: string | null; nameAr?: string | null; breakMinutes?: number; lat: number; lng: number }[];
  phone: string | null;
};

/**
 * An accepted ride, ready to set off: when, route, fare, a big "On the way" and the passenger's contacts.
 * Used on the driver home (upcoming rides) and on the ride page before the chauffeur sets off.
 */
export function StartTripCard({ ride, pending, onStart, label = "On the way" }: { ride: StartTripRide; pending: boolean; onStart: () => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const when = ride.scheduledAt ? `${dayLabel(ride.scheduledAt)} · ${timeOnly(ride.scheduledAt)}` : "Now";
  const contact = "flex min-h-11 items-center gap-2.5 rounded-xl px-1 text-[15px] font-medium text-black transition hover:bg-stone-100 active:scale-[0.98]";

  return (
    <article className="overflow-hidden rounded-3xl bg-white text-black shadow-[0_6px_24px_rgb(0_0_0/0.06)] ring-1 ring-black/10">
      <div className="p-5">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-3 text-left">
          <Icon name="clock" size={22} className="text-black/55" />
          <span className="flex-1 text-lg font-semibold">{when}</span>
          <Icon name="chevronDown" size={22} className={cn("text-black/45 transition-transform", open && "rotate-180")} />
          <span className="sr-only">{open ? "Hide map" : "Show map"}</span>
        </button>

        <div className="my-4 h-px bg-black/10" />

        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <StopList stops={ride.stops} />
          </div>
          {ride.phone && (
            <a href={`tel:${ride.phone}`} className={cn(contact, "shrink-0")}>
              <Icon name="phone" size={22} /> Call Passenger
            </a>
          )}
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <span className="text-sm text-black/55">{tripSize({ ...ride, breakMinutes: 0 }, "min est.")}</span>
          <span className="text-2xl font-bold tabular-nums">{sar(ride.fare)}</span>
        </div>

        {open && (
          <div className="otg-step -mx-5 mt-4 overflow-hidden">
            <MapView
              points={ride.stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: i === 0 ? "pickup" : i === ride.stops.length - 1 ? "drop" : "stop", label: s.name }))}
              route
              stats
              theme="light"
              className="h-56"
            />
          </div>
        )}

        <button
          disabled={pending}
          onClick={onStart}
          className="mt-5 flex h-24 w-full items-center justify-center rounded-2xl bg-[#2A6E6F] px-6 text-white shadow-md transition hover:bg-[#245f60] active:scale-[0.99] disabled:opacity-70"
        >
          <span className="flex-1 text-center text-2xl font-semibold">{pending ? <Spinner className="mx-auto size-7" /> : label}</span>
          <Icon name="arrowRight" size={30} />
        </button>

        {ride.phone && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <a href={whatsappLink(ride.phone)} target="_blank" rel="noreferrer" className={contact}>
              <Icon name="message" size={22} /> Message Passenger
            </a>
            <a href={`tel:${ride.phone}`} className={contact}>
              <Icon name="phone" size={22} /> Call Passenger
            </a>
          </div>
        )}
      </div>
    </article>
  );
}
