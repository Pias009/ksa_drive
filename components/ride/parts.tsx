"use client";

import { useEffect, useState } from "react";
import { Avatar, Stars } from "@/components/ui";
import { cn, fmtDateTime, whatsappLink } from "@/lib/utils";

export type Stop = { order: number; type: string; name: string; nameAr?: string | null; breakMinutes: number };

export function RouteList({ stops, compact }: { stops: Stop[]; compact?: boolean }) {
  return (
    <ol className="relative space-y-3">
      <span className="absolute bottom-3 left-[5px] top-3 w-0.5 bg-line" aria-hidden />
      {stops.map((s) => (
        <li key={s.order} className="relative flex gap-3">
          <span
            className={cn(
              "relative z-10 mt-1.5 size-3 shrink-0 rounded-full ring-4 ring-white",
              s.type === "PICKUP" ? "bg-emerald-500" : s.type === "DROPOFF" ? "bg-brand-700" : "bg-amber-500",
            )}
          />
          <div className="min-w-0">
            <p className={cn("truncate font-medium text-ink", compact ? "text-sm" : "text-[15px]")}>{s.name}</p>
            {!compact && s.nameAr && <p className="text-xs text-muted" dir="rtl">{s.nameAr}</p>}
            {s.breakMinutes > 0 && <p className="text-xs font-medium text-amber-700">☕ {s.breakMinutes} min break</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ContactButtons({ phone, name }: { phone: string; name: string }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <a href={`tel:${phone}`} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">
        📞 Call {name.split(" ")[0]}
      </a>
      <a href={whatsappLink(phone)} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-sm font-semibold text-white hover:brightness-95">
        WhatsApp
      </a>
      <p className="col-span-2 text-center font-mono text-sm tracking-wider text-ink">{phone}</p>
    </div>
  );
}

export type DriverCardData = {
  name: string;
  photo: string | null;
  rating: number;
  ratingCount: number;
  car: string;
  year: number | null;
  plate: string;
  category: string;
  seats: number;
  hasAC: boolean;
  services: string[];
  currentArea?: string | null;
};

export function DriverSummary({ d }: { d: DriverCardData }) {
  return (
    <div className="flex items-start gap-3">
      <Avatar name={d.name} src={d.photo} size={52} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <p className="font-semibold text-ink">{d.name}</p>
          <Stars value={d.rating} count={d.ratingCount} />
        </div>
        <p className="text-sm text-muted">
          {d.car} {d.year ?? ""} · {d.category}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <span className="rounded-md bg-ink px-2 py-0.5 font-mono text-xs font-semibold tracking-widest text-white">{d.plate}</span>
          <span className="rounded-md bg-cream px-2 py-0.5 text-xs ring-1 ring-line">{d.seats} seats</span>
          <span className="rounded-md bg-cream px-2 py-0.5 text-xs ring-1 ring-line">{d.hasAC ? "❄ AC" : "Non-AC"}</span>
          {d.services.slice(0, 3).map((s) => (
            <span key={s} className="rounded-md bg-cream px-2 py-0.5 text-xs ring-1 ring-line">{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

type Timeline = { createdAt: string; assignedAt?: string | null; acceptedAt: string | null; arrivedAt: string | null; startedAt: string | null; completedAt: string | null; cancelledAt: string | null };

export function TimelineList({ t, status }: { t: Timeline; status: string }) {
  const rows: [string, string | null][] = [
    ["Booked", t.createdAt],
    ["Driver assigned by team", t.assignedAt ?? (t.acceptedAt ? t.acceptedAt : null)],
    ["Driver accepted", t.acceptedAt],
    ["Driver arrived (code sent)", t.arrivedAt],
    ["Passenger verified, trip started", t.startedAt],
    ["Completed", t.completedAt],
  ];
  if (status === "CANCELLED") rows.push(["Cancelled", t.cancelledAt]);
  return (
    <ol className="space-y-2 text-sm">
      {rows.map(([label, at]) => (
        <li key={label} className="flex items-center gap-3">
          <span className={cn("size-2.5 rounded-full", at ? (label === "Cancelled" ? "bg-rose-500" : "bg-emerald-500") : "bg-line")} />
          <span className={cn("flex-1", at ? "text-ink" : "text-muted")}>{label}</span>
          <span className="text-xs text-muted">{at ? fmtDateTime(at) : ""}</span>
        </li>
      ))}
    </ol>
  );
}

export function Countdown({ to, prefix }: { to: string; prefix: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, new Date(to).getTime() - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const text = m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s).padStart(2, "0")}`;
  return (
    <span className="tabular-nums">
      {prefix} {text}
    </span>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)} className={cn("text-3xl transition", n <= value ? "text-amber-400" : "text-line hover:text-amber-200")}>
          ★
        </button>
      ))}
    </div>
  );
}
