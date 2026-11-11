"use client";

import { ArrivalCard } from "@/components/ride/ArrivalCard";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { RateAndReport } from "@/components/ride/RateAndReport";
import { ContactButtons, Countdown, RouteList, TimelineList } from "@/components/ride/parts";
import type { DriverView } from "@/components/ride/types";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import type { SoundName } from "@/components/feedback/sound";
import { useStatusAlert } from "@/components/feedback/useStatusAlert";
import { usePoll } from "@/components/usePoll";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { Alert, Avatar, btn, ButtonLink, Card, Stars, StatusPill } from "@/components/ui";
import { cancelRide, completeRide, driverPickup, respondAssignment, verifyCode } from "@/lib/actions/ride";
import { RIDE_STATUS_TONE } from "@/lib/constants";
import { cn, fmtDateTime, sar } from "@/lib/utils";

export function DriverRide({ id }: { id: string }) {
  const { data: r, error, refresh } = usePoll<DriverView>(`/api/rides/${id}`, 3000);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [code, setCode] = useState("");
  const [releasing, setReleasing] = useState(false);
  // Only changes made by someone else; the driver's own taps get their own popup in act().
  useStatusAlert(r?.status, {
    CANCELLED: { title: "Ride cancelled", body: "The passenger or team cancelled this ride.", tone: "error" },
    EXPIRED: { title: "Ride expired", tone: "error" },
  });

  if (!r) return error ? <Alert>{error}</Alert> : <div className="flex justify-center py-20 text-brand-600"><Spinner className="size-8" /></div>;

  const act = (fn: () => Promise<{ ok?: string; error?: string } | null>, sound: SoundName = "success") =>
    start(async () => {
      const res = await fn();
      setMsg(res);
      if (res?.error) toast.error(res.error);
      if (res?.ok) {
        setCode("");
        toast({ title: res.ok, tone: "success", sound });
      }
      refresh();
    });

  if (!r.assigned) {
    return (
      <Card className="p-6 text-center">
        <p className="font-semibold">This ride is no longer assigned to you</p>
        {r.myAssignment && <p className="mt-1 text-sm text-muted">Your assignment: {r.myAssignment.toLowerCase()}</p>}
        <ButtonLink href="/driver" className="mt-4">Back to dashboard</ButtonLink>
      </Card>
    );
  }

  const earning = r.fare.final != null ? r.fare.final : r.fare.offered;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {r.status === "ASSIGNED" && "New ride assigned to you"}
            {r.status === "ACCEPTED" && "Go to pickup"}
            {r.status === "DRIVER_ARRIVED" && "Verify your passenger"}
            {r.status === "STARTED" && "Trip in progress"}
            {r.status === "COMPLETED" && "Trip completed"}
            {(r.status === "CANCELLED" || r.status === "EXPIRED" || r.status === "OPEN") && "Ride closed"}
          </h1>
          <StatusPill status={r.status} label={r.statusLabel} tone={RIDE_STATUS_TONE[r.status]} />
        </div>

        {msg?.error && <Alert>{msg.error}</Alert>}
        {msg?.ok && <Alert tone="success">{msg.ok}</Alert>}

        {["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status) && (
          <div className="overflow-hidden rounded-3xl ring-1 ring-line">
            <MapView
              points={r.stops.map((st, i) => ({ lat: st.lat, lng: st.lng, kind: i === 0 ? "pickup" : i === r.stops.length - 1 ? "drop" : "stop", label: st.name }))}
              route
              stats
              live={r.status !== "ASSIGNED"}
              theme="light"
              className="h-64 sm:h-80"
            />
            {r.status !== "ASSIGNED" && (
              <a href={navUrl(r.stops, r.status)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 bg-ink py-3 text-sm font-semibold text-white">
                <Icon name="navigation" size={16} /> {r.status === "STARTED" ? "Navigate to destination" : "Navigate to pickup"}
              </a>
            )}
          </div>
        )}

        {r.scheduledAt && ["ASSIGNED", "ACCEPTED"].includes(r.status) && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3 text-brand-900 ring-1 ring-brand-100">
            <span className="text-2xl">🕒</span>
            <div>
              <p className="text-xs uppercase tracking-wider text-brand-700">Pickup time</p>
              <p className="text-lg font-semibold">{fmtDateTime(r.scheduledAt)}</p>
            </div>
            {r.tripType === "RIYADH_DISTRICT" && <span className="ml-auto rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold">Riyadh district trip</span>}
          </div>
        )}

        {r.status === "ASSIGNED" && (
          <Card className="p-4 ring-2 ring-violet-300 sm:p-5">
            <p className="font-semibold">The team assigned this ride to you. Can you take it?</p>
            <p className="text-sm text-muted">
              Fare <b>{sar(r.fare.offered)}</b> cash · passenger {r.passenger.name.split(" ")[0]}
              {r.acceptBy && <> · <span className="font-medium text-rose-600"><Countdown to={r.acceptBy} prefix="respond in" /></span></>}
            </p>
            {releasing ? (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Reason (optional)" className="h-12 w-full rounded-xl border border-line bg-white px-3 text-base sm:h-11 sm:flex-1 sm:text-sm" />
                <button
                  disabled={pending}
                  onClick={async () => {
                    if (await confirmSheet({ title: "Decline this ride?", body: "The team will assign it to another shofer.", confirmLabel: "Decline", tone: "danger" })) act(() => respondAssignment(r.id, false, code), "tap");
                  }}
                  className={btn("danger")}
                >
                  Decline
                </button>
                <button onClick={() => setReleasing(false)} className={btn("ghost")}>Back</button>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button disabled={pending} onClick={() => act(() => respondAssignment(r.id, true))} className={btn("primary", "lg")}>✓ Accept ride</button>
                <button onClick={() => setReleasing(true)} className={btn("secondary", "lg")}>Decline</button>
              </div>
            )}
          </Card>
        )}

        {["ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status) && (
          <Card className="p-4 sm:p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Passenger</p>
            <div className="flex items-center gap-3">
              <Avatar name={r.passenger.name} src={r.passenger.photo} size={48} />
              <div>
                <p className="font-semibold">{r.passenger.name}</p>
                <Stars value={r.passenger.rating} count={r.passenger.ratingCount} />
              </div>
              <div className="ml-auto text-right">
                <p className="text-xl font-semibold text-brand-700">{sar(r.fare.final)}</p>
                <p className="text-xs text-muted">collect in cash</p>
              </div>
            </div>
            {r.passenger.phone && <div className="mt-4"><ContactButtons phone={r.passenger.phone} name={r.passenger.name} /></div>}
          </Card>
        )}

        {(r.status === "ACCEPTED" || r.status === "DRIVER_ARRIVED") && (
          <Card className="p-4 sm:p-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Pickup spot</p>
            <ArrivalCard arrival={r.arrival} className="mb-3" />
            <p className="text-lg font-semibold">{r.pickup.place}</p>
            {r.pickup.note ? <p className="mt-0.5 text-sm text-ink">“{r.pickup.note}”</p> : <p className="text-sm text-muted">Waiting for the passenger to add details (gate, landmark…)</p>}
            {r.pickup.mapsUrl && (
              <a href={r.pickup.mapsUrl} target="_blank" rel="noreferrer" className={cn(btn("secondary", "sm"), "mt-3")}>
                🗺 Open in Google Maps {r.pickup.lat != null ? "(passenger pin)" : ""}
              </a>
            )}
          </Card>
        )}

        {r.status === "ACCEPTED" && (
          <Card className="p-4 sm:p-5">
            <p className="text-sm text-muted">When you reach the passenger, tap <b>Pickup</b>. They&apos;ll receive a 4-digit code to tell you.</p>
            <button disabled={pending} onClick={() => act(() => driverPickup(r.id))} className={`${btn("primary", "lg")} mt-3 w-full`}>
              {pending ? <Spinner /> : "📍"} I&apos;ve arrived: Pickup
            </button>
          </Card>
        )}

        {r.status === "DRIVER_ARRIVED" && (
          <Card className="p-4 ring-2 ring-brand-400 sm:p-5">
            <p className="font-semibold">Ask the passenger for their code</p>
            <p className="text-sm text-muted">It was sent to their app. This confirms you picked up the right person.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(() => verifyCode(r.id, code));
              }}
              className="mt-4 grid gap-2 sm:flex sm:flex-wrap"
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="• • • •"
                aria-label="Pickup code"
                className="h-16 w-full rounded-xl border-2 sm:h-14 sm:w-44 border-brand-300 bg-white text-center font-mono text-3xl tracking-[0.4em] outline-none focus:border-brand-600"
              />
              <button disabled={pending || code.length !== 4} className={btn("primary", "lg")}>Verify & start ride</button>
            </form>
            <div className="mt-3 flex items-center justify-between text-xs text-muted">
              <span>{Math.max(0, r.codeMaxAttempts - r.codeAttempts)} tries left</span>
              <button disabled={pending} onClick={() => act(() => driverPickup(r.id), "pop")} className="min-h-10 rounded-lg px-2 font-medium text-brand-700 hover:bg-brand-50">Resend code</button>
            </div>
          </Card>
        )}

        {r.status === "STARTED" && (
          <Card className="p-4 sm:p-5">
            <p className="text-sm text-muted">Follow the stops in order. Breaks are part of the agreed fare.</p>
            <button
              disabled={pending}
              onClick={async () => {
                if (await confirmSheet({ title: "Complete this ride?", body: `Make sure you've reached the last stop and collected ${sar(r.fare.final)} in cash.`, confirmLabel: "Complete", icon: "check" })) act(() => completeRide(r.id), "complete");
              }}
              className={`${btn("primary", "lg")} mt-3 w-full`}
            >
              ✔ Complete ride · collect {sar(r.fare.final)}
            </button>
          </Card>
        )}

        {r.status === "COMPLETED" && (
          <Card className="p-5">
            <p className="text-lg font-semibold">Nice work! 🎉</p>
            <p className="mb-4 text-sm text-muted">Fare {sar(earning)} collected. Your earnings are updated.</p>
            <RateAndReport rideId={r.id} who={r.passenger.name.split(" ")[0]} rated={r.myRating?.stars ?? null} onDone={refresh} />
            <ButtonLink href="/driver" variant="secondary" className="mt-4">Back to dashboard</ButtonLink>
          </Card>
        )}

        {r.status === "CANCELLED" && (
          <Card className="p-5">
            <p className="font-semibold">The passenger cancelled this ride.</p>
            {r.cancelReason && <p className="text-sm text-muted">Reason: {r.cancelReason}</p>}
            <ButtonLink href="/driver" className="mt-4">Back to dashboard</ButtonLink>
          </Card>
        )}

        {(r.status === "ACCEPTED" || r.status === "DRIVER_ARRIVED") && (
          <div>
            {!releasing ? (
              <button onClick={() => setReleasing(true)} className="min-h-11 rounded-xl px-2 text-sm font-medium text-rose-600 hover:bg-rose-50">Can&apos;t make it? Release ride</button>
            ) : (
              <Card className="space-y-2 p-4">
                <p className="text-sm">The ride goes back to other shofers and the passenger is notified. Frequent releases affect your account.</p>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <button disabled={pending} onClick={() => act(() => cancelRide(r.id, "Shofer couldn't make it"), "tap")} className={btn("danger")}>Release ride</button>
                  <button onClick={() => setReleasing(false)} className={btn("ghost")}>Keep ride</button>
                </div>
              </Card>
            )}
          </div>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <Card className="p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Route · {r.km} km</p>
          <RouteList stops={r.stops} />
          {r.status !== "ACCEPTED" && r.status !== "DRIVER_ARRIVED" && <ArrivalCard arrival={r.arrival} className="mt-3" />}
          {r.note && <p className="mt-3 rounded-lg bg-cream px-3 py-2 text-xs text-muted">“{r.note}”</p>}
          <p className="mt-3 text-xs text-muted">
            {r.seats} seat{r.seats > 1 ? "s" : ""}
            {r.acRequired ? " · AC" : ""}
            {r.services.length ? ` · ${r.services.join(", ")}` : ""}
          </p>
        </Card>
        <Card className="p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Timeline</p>
          <TimelineList t={r.timeline} status={r.status} />
        </Card>
        <Link href="/driver" className="block text-center text-sm text-muted hover:text-ink">← Dashboard</Link>
      </aside>
    </div>
  );
}

/** Google Maps turn-by-turn link: to the pickup, or through the stops to the destination once the trip has started. */
function navUrl(stops: { lat: number; lng: number }[], status: string) {
  const ll = (p: { lat: number; lng: number }) => `${p.lat},${p.lng}`;
  if (status !== "STARTED") return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${ll(stops[0])}`;
  const rest = stops.slice(1);
  const dest = rest[rest.length - 1];
  const via = rest.slice(0, -1).map(ll).join("|");
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${ll(dest)}${via ? `&waypoints=${encodeURIComponent(via)}` : ""}`;
}
