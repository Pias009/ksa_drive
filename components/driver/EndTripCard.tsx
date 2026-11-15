"use client";

import { useState, type ReactNode } from "react";
import { Spinner } from "@/components/forms";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { dayLabel, StopList, timeOnly } from "@/components/driver/OfferCard";
import type { StartTripRide } from "@/components/driver/StartTripCard";
import { tripSize } from "@/lib/constants";
import { cn, sar, whatsappLink } from "@/lib/utils";

/**
 * A trip in progress: when, route, fare, a big "End Trip", directions to the drop-off and the passenger's contacts.
 * Same look as StartTripCard. `children` (trip clock, extension requests) sit just above the End Trip button.
 */
export function EndTripCard({
  ride,
  fareNote,
  navHref,
  navLabel,
  pending,
  onEnd,
  children,
}: {
  ride: StartTripRide;
  fareNote?: string;
  navHref: string;
  navLabel: string;
  pending: boolean;
  onEnd: () => void;
  children?: ReactNode;
}) {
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
          <span className="text-right">
            <span className="block text-2xl font-bold tabular-nums">{sar(ride.fare)}</span>
            {fareNote && <span className="block text-xs text-black/50">{fareNote}</span>}
          </span>
        </div>

        {open && (
          <div className="otg-step -mx-5 mt-4 overflow-hidden">
            <MapView
              points={ride.stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: i === 0 ? "pickup" : i === ride.stops.length - 1 ? "drop" : "stop", label: s.name }))}
              route
              stats
              live
              theme="light"
              className="h-56"
            />
          </div>
        )}

        {children && <div className="mt-5 space-y-3">{children}</div>}

        <button
          disabled={pending}
          onClick={onEnd}
          className="relative mt-5 flex h-16 w-full items-center justify-center rounded-full bg-[#2A6E6F] px-14 text-white shadow-md transition hover:bg-[#245f60] active:scale-[0.99] disabled:opacity-70"
        >
          <span className="text-2xl font-semibold">{pending ? <Spinner className="size-7" /> : "End Trip"}</span>
          <Icon name="check" size={28} strokeWidth={2.5} className="absolute right-6 text-white/45" />
        </button>

        <a
          href={navHref}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex h-16 w-full items-center justify-center gap-2.5 rounded-2xl bg-[#367E7F] px-4 text-white transition hover:bg-[#2f7172] active:scale-[0.99]"
        >
          <Icon name="pin" size={28} />
          <span className="text-[15px] font-semibold">{navLabel}</span>
        </a>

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
