"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { BookingFlow, type BookingConfig, type BookingInit, type TripType } from "@/components/passenger/BookingFlow";
import type { PlaceValue } from "@/components/PlaceInput";
import { cn, fmtDateTime } from "@/lib/utils";

type Active = { id: string; status: string; label: string; scheduledAt: string | null; from: string; to: string } | null;

function greeting() {
  const h = new Date(Date.now() + 3 * 3600_000).getUTCHours(); // Riyadh time
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function RiderHome({ firstName, cfg, active, prefill }: { firstName: string; cfg: BookingConfig; active: Active; prefill: BookingInit | null }) {
  const [open, setOpen] = useState<BookingInit | null>(prefill);
  const [hello] = useState(greeting);
  const start = (init: BookingInit = {}) => setOpen({ tripType: "RIYADH_DISTRICT", ...init });

  return (
    <div className="-mx-4 -mt-6 sm:mx-0 sm:mt-0">
      <section className="relative isolate h-[52dvh] min-h-72 sm:h-[56vh] sm:min-h-80 overflow-hidden sm:rounded-3xl">
        <MapView points={[]} live theme="dark" className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[400] h-40 bg-gradient-to-t from-black via-black/70 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 z-[450] p-4">
          <p className="mb-3 text-2xl font-semibold text-white drop-shadow">{hello}, {firstName}</p>
          <button
            onClick={() => start()}
            disabled={Boolean(active)}
            className="press flex h-14 w-full items-center gap-3 rounded-2xl bg-[#2c2c2e]/95 px-4 text-left text-white shadow-xl ring-1 ring-white/10 backdrop-blur disabled:opacity-60"
          >
            <span className="flex-1 text-[17px] font-medium">Where to?</span>
            <Icon name="pin" size={20} />
          </button>
        </div>
      </section>

      <div className="space-y-6 px-4 pt-5 sm:px-0">
        {active && (
          <Link href={`/ride/${active.id}`} className="flex items-center gap-3 rounded-2xl bg-[#12807F] px-4 py-3.5 text-white">
            <span className="relative flex size-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
              <span className="relative inline-flex size-3 rounded-full bg-[#fff]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{active.from} → {active.to}</span>
              <span className="block text-xs text-white/80">{active.label} · {fmtDateTime(active.scheduledAt)}</span>
            </span>
            <Icon name="chevronRight" size={18} />
          </Link>
        )}

        <section>
          <h2 className="mb-3 text-lg font-semibold">Our Services</h2>
          <div className="grid grid-cols-2 gap-3">
            <ServiceTile icon="car" title="Riyadh Ride" sub={`from ${cfg.riyadhMinLeadMin} min`} onClick={() => start({ tripType: "RIYADH_DISTRICT" })} disabled={Boolean(active)} />
            <ServiceTile icon="clock" title="Book Ahead" sub={`${cfg.minLeadMin >= 60 ? `${cfg.minLeadMin / 60} hr` : `${cfg.minLeadMin} min`} +`} onClick={() => start({ tripType: "STANDARD" })} disabled={Boolean(active)} />
          </div>
        </section>

        {cfg.recent.length > 0 && !active && (
          <section>
            <h2 className="mb-3 text-lg font-semibold">Go again</h2>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
              {cfg.recent.slice(0, 8).map((p: PlaceValue) => (
                <button
                  key={p.id}
                  onClick={() => start({ tripType: (p.kind === "district" ? "RIYADH_DISTRICT" : "STANDARD") as TripType, destination: p })}
                  className="press flex h-11 shrink-0 items-center gap-2 rounded-full bg-[#1c1c1e] px-4 text-sm"
                >
                  <Icon name="history" size={16} className="text-white/50" /> {p.nameEn}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {open && <BookingFlow cfg={cfg} init={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ServiceTile({ icon, title, sub, onClick, disabled }: { icon: string; title: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={cn("press flex flex-col items-center gap-3 rounded-2xl bg-[#1c1c1e] px-3 pb-4 pt-6 text-center transition hover:bg-[#2c2c2e] disabled:opacity-50")}>
      <span className="flex size-12 items-center justify-center rounded-xl bg-[#2c2c2e] text-white"><Icon name={icon} size={26} /></span>
      <span>
        <span className="block font-medium text-white">{title}</span>
        <span className="block text-xs text-white/50">{sub}</span>
      </span>
    </button>
  );
}
