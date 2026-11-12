"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { Alert, Avatar, btn, Card } from "@/components/ui";
import { assignDriver } from "@/lib/actions/admin";
import { cn } from "@/lib/utils";

type D = {
  userId: string;
  name: string;
  phone: string | null;
  photo: string | null;
  rating: number;
  ratingCount: number;
  availability: string;
  currentArea: string | null;
  car: string;
  plate: string | null;
  category: string | null;
  seats: number;
  hasAC: boolean;
  matchType: "ROUTE" | "NEAR" | "CITY";
  distanceKm: number | null;
  routes: string[];
  conflicts: { rideId: string; at: string; status: string }[];
  declinedThisRide: boolean;
  ineligible: string | null;
  completedRides: number;
};

const GROUPS = [
  { key: "ONLINE", title: "Active now", tone: "bg-emerald-500" },
  { key: "ON_TRIP", title: "On a trip", tone: "bg-sky-500" },
  { key: "OFFLINE", title: "Offline", tone: "bg-stone-400" },
] as const;

/** Drivers ranked for this booking: active first, then best rating. */
export function DriverPicker({ rideId, currentDriverId, drivers }: { rideId: string; currentDriverId: string | null; drivers: D[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showIneligible, setShowIneligible] = useState(false);
  const [, start] = useTransition();
  const eligible = drivers.filter((d) => !d.ineligible);
  const ineligible = drivers.filter((d) => d.ineligible);
  const best = eligible.find((d) => d.availability === "ONLINE" && d.conflicts.length === 0 && !d.declinedThisRide && d.userId !== currentDriverId);

  const assign = (d: D) =>
    start(async () => {
      setBusy(d.userId);
      const r = await assignDriver(rideId, d.userId);
      setBusy(null);
      setMsg(r);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Choose a chauffeur</p>
          <p className="text-xs text-muted">Sorted: active chauffeurs first, then best rating. Only cars that fit this booking are listed.</p>
        </div>
        {best && (
          <button onClick={() => assign(best)} disabled={busy !== null} className={btn("primary")}>
            {busy === best.userId ? <Spinner /> : "★"} Assign best: {best.name.split(" ")[0]} ({best.ratingCount ? best.rating.toFixed(1) : "new"})
          </button>
        )}
      </div>
      {msg?.error && <Alert>{msg.error}</Alert>}
      {msg?.ok && <Alert tone="success">{msg.ok}</Alert>}

      {eligible.length === 0 && <Card className="p-6 text-center text-sm text-muted">No chauffeur in this city has a car that fits this booking.</Card>}

      {GROUPS.map((g) => {
        const list = eligible.filter((d) => d.availability === g.key);
        if (list.length === 0) return null;
        return (
          <section key={g.key}>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className={cn("size-2 rounded-full", g.tone)} />{g.title} ({list.length})</p>
            <ul className="space-y-2">
              {list.map((d, i) => (
                <li key={d.userId}>
                  <Card className={cn("flex flex-wrap items-center gap-3 p-3", d.userId === currentDriverId && "ring-2 ring-violet-300", g.key === "ONLINE" && i === 0 && "ring-2 ring-emerald-300")}>
                    <Avatar name={d.name} src={d.photo} size={44} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {d.name}{" "}
                        <span className="text-sm font-medium text-amber-600">{d.ratingCount ? `★ ${d.rating.toFixed(1)}` : "New"}</span>
                        <span className="text-xs font-normal text-muted"> {d.ratingCount ? `(${d.ratingCount} ratings)` : ""} · {d.completedRides} trips</span>
                      </p>
                      <p className="truncate text-xs text-muted">
                        {d.car} · <span className="font-mono">{d.plate}</span> · {d.category} · {d.seats} seats · {d.hasAC ? "AC" : "Non-AC"}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                        <span className={cn("rounded-full px-2 py-0.5 font-semibold", d.matchType === "ROUTE" ? "bg-brand-600 text-white" : d.matchType === "NEAR" ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-700")}>
                          {d.matchType === "ROUTE" ? "🛣 Drives this route" : d.distanceKm != null ? `📍 ${d.distanceKm} km from pickup` : "City"}
                        </span>
                        {d.currentArea && <span className="rounded-full bg-cream px-2 py-0.5 ring-1 ring-line">near {d.currentArea}</span>}
                        {d.conflicts.map((c) => <span key={c.rideId} className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">⚠ busy {c.at}</span>)}
                        {d.declinedThisRide && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">declined before</span>}
                      </div>
                    </div>
                    {d.userId === currentDriverId ? (
                      <span className="text-xs font-semibold text-violet-700">Assigned</span>
                    ) : (
                      <button onClick={() => assign(d)} disabled={busy !== null} className={btn(g.key === "ONLINE" ? "primary" : "secondary", "sm")}>
                        {busy === d.userId ? <Spinner /> : null} Assign
                      </button>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {ineligible.length > 0 && (
        <div>
          <button onClick={() => setShowIneligible(!showIneligible)} className="text-xs font-medium text-muted hover:text-ink">
            {showIneligible ? "Hide" : "Show"} {ineligible.length} chauffeur(s) whose car doesn&apos;t fit
          </button>
          {showIneligible && (
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {ineligible.map((d) => <li key={d.userId}>{d.name} · {d.ineligible}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
