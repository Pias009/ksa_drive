"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { confirmSheet } from "@/components/feedback/feedback";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { markFromHome } from "@/components/passenger/BookingFlow";
import { PinPicker, type PinResult } from "@/components/passenger/PinPicker";
import type { PlaceValue } from "@/components/PlaceInput";
import { fmtDateTime, leadLabel } from "@/lib/utils";

type Active = { id: string; label: string; scheduledAt: string | null; from: string; to: string } | null;

function greeting() {
  const h = new Date(Date.now() + 3 * 3600_000).getUTCHours(); // Riyadh time
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Passenger home: map backdrop, "Where to?" entry and shortcuts. Booking itself lives on /ride/book. */
export function RiderHome({
  firstName,
  active,
  recent,
  intercityMinLeadMin,
  riyadhMinLeadMin,
  hourly,
}: {
  firstName: string;
  active: Active;
  recent: PlaceValue[];
  minLeadMin: number;
  intercityMinLeadMin: number;
  riyadhMinLeadMin: number;
  hourly: { enabled: boolean; minHours: number; maxHours: number; leadMin: number };
}) {
  const [hello] = useState(greeting);
  const busy = Boolean(active);
  const router = useRouter();
  const [pinOpen, setPinOpen] = useState(false);

  /** Pin dropped: ask to use it as pickup, then go choose the destination on the booking page. */
  async function onPin(r: PinResult) {
    const ok = await confirmSheet({
      title: "Add this place as your pickup?",
      icon: "pin",
      body: (
        <span className="block">
          Near <b>{r.place.nameEn}</b>
          {r.place.cityName ? `, ${r.place.cityName}` : ""}. Next, choose where you&apos;re going.
        </span>
      ),
      confirmLabel: "Yes, choose destination",
      cancelLabel: "Move pin",
    });
    if (!ok) return; // picker stays open so they can move the pin
    setPinOpen(false);
    markFromHome();
    router.push(`/ride/book?pin=${r.lat.toFixed(6)},${r.lng.toFixed(6)}&from=${encodeURIComponent(r.place.id)}`);
  }

  return (
    <div className="-mx-4 -mt-5 sm:mx-0 sm:mt-0">
      <section className="relative isolate h-[60dvh] min-h-80 overflow-hidden sm:h-[62vh] sm:min-h-96 sm:rounded-3xl">
        <MapView points={[]} theme="light" className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[400] h-44 bg-gradient-to-t from-white via-white/75 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 z-[450] p-4">
          <p className="text-sm font-medium text-black/60">{hello},</p>
          <p className="mb-3 text-2xl font-semibold text-black drop-shadow">{firstName}</p>
          {busy ? (
            <div className="flex h-14 w-full items-center gap-3 rounded-2xl bg-stone-200/90 px-4 text-black/60 ring-1 ring-black/10" aria-disabled="true">
              <Icon name="pin" size={20} />
              <span className="flex-1 text-[15px]">Finish your current ride to book another</span>
            </div>
          ) : (
            <Link
              href="/ride/book"
              onClick={markFromHome}
              className="press group flex h-14 w-full items-center gap-3 rounded-2xl bg-black px-4 text-left text-white shadow-xl transition hover:bg-black/95 focus-visible:ring-4 focus-visible:ring-[#12807F]/60"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-white text-black"><Icon name="pin" size={16} /></span>
              <span className="flex-1 text-[17px] font-semibold">Where to?</span>
              <span className="flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white/80">
                <Icon name="clock" size={14} /> Schedule
              </span>
            </Link>
          )}
          {!busy && (
            <button
              onClick={() => setPinOpen(true)}
              className="press mt-2.5 flex h-12 w-full items-center gap-3 rounded-2xl bg-white px-4 text-left text-black shadow-lg ring-1 ring-black/10 transition hover:bg-stone-50 focus-visible:ring-4 focus-visible:ring-[#12807F]/60"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-[#12807F] text-white"><Icon name="pin" size={16} /></span>
              <span className="flex-1 text-[15px] font-semibold">Drop a pin for pickup</span>
              <Icon name="chevronRight" size={18} className="text-black/40" />
            </button>
          )}
        </div>
      </section>

      {pinOpen && (
        <PinPicker start={null} onConfirm={onPin} onClose={() => setPinOpen(false)} />
      )}

      <div className="space-y-7 px-4 pt-5 sm:px-0">
        {active && (
          <Link href={`/ride/${active.id}`} className="press flex items-center gap-3 rounded-2xl bg-[#12807F] px-4 py-3.5 text-white shadow-lg">
            <span className="relative flex size-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
              <span className="relative inline-flex size-3 rounded-full bg-white" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{active.from} → {active.to}</span>
              <span className="block text-xs text-white/80">{active.label} · {fmtDateTime(active.scheduledAt)}</span>
            </span>
            <span className="text-sm font-semibold">View</span>
            <Icon name="chevronRight" size={18} />
          </Link>
        )}

        <section aria-labelledby="svc">
          <h2 id="svc" className="mb-3 text-lg font-semibold">Ride options</h2>
          <div className={hourly.enabled ? "grid grid-cols-3 gap-2.5" : "grid grid-cols-2 gap-2.5"}>
            <ServiceTile href="/ride/book/district" icon="car" title="Riyadh" sub={`${leadLabel(riyadhMinLeadMin)}+ ahead`} disabled={busy} />
            {hourly.enabled && <ServiceTile href="/ride/book/hourly" icon="clock" title="Hourly" sub={`${leadLabel(hourly.leadMin)}+ ahead`} disabled={busy} />}
            <ServiceTile href="/ride/book" icon="route" title="City to city" sub={`${leadLabel(intercityMinLeadMin)}+ ahead`} disabled={busy} />
          </div>
        </section>

        {recent.length > 0 && !busy && (
          <section aria-labelledby="again">
            <h2 id="again" className="mb-1 text-lg font-semibold">Go again</h2>
            <ul className="divide-y divide-black/[0.06]">
              {recent.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <Link href={`/ride/book?to=${p.id}`} onClick={markFromHome} className="press flex min-h-14 items-center gap-4 py-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-stone-100 text-black/70"><Icon name="history" size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{p.nameEn}</span>
                      {p.cityName && <span className="block truncate text-xs text-black/45">{p.cityName}</span>}
                    </span>
                    <Icon name="chevronRight" size={18} className="text-black/30" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function ServiceTile({ href, icon, title, sub, disabled }: { href: string; icon: string; title: string; sub: string; disabled?: boolean }) {
  const body = (
    <>
      <span className="flex size-12 items-center justify-center rounded-xl bg-stone-200 text-black"><Icon name={icon} size={26} /></span>
      <span>
        <span className="block font-semibold text-black">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-black/50">{sub}</span>
      </span>
    </>
  );
  const cls = "flex h-full flex-col gap-3 rounded-2xl bg-stone-100 p-3.5 text-left";
  if (disabled) return <div className={`${cls} opacity-50`} aria-disabled="true">{body}</div>;
  return (
    <Link href={href} onClick={markFromHome} className={`press ${cls} transition hover:bg-stone-200`}>
      {body}
    </Link>
  );
}
