"use client";

import { ArrivalLine, OfferCard, StopList, dayLabel, timeOnly } from "@/components/driver/OfferCard";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { RateAndReport } from "@/components/ride/RateAndReport";
import { TimelineList } from "@/components/ride/parts";
import type { DriverView } from "@/components/ride/types";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import type { SoundName } from "@/components/feedback/sound";
import { useStatusAlert } from "@/components/feedback/useStatusAlert";
import { usePoll } from "@/components/usePoll";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { Alert, Avatar, ButtonLink, Card, StatusPill } from "@/components/ui";
import { cancelRide, completeRide, driverPickup, respondAssignment, verifyCode } from "@/lib/actions/ride";
import { RIDE_STATUS_TONE, tripLabel } from "@/lib/constants";
import { cn, sar, whatsappLink } from "@/lib/utils";

export function DriverRide({ id }: { id: string }) {
  const { data: r, error, refresh } = usePoll<DriverView>(`/api/rides/${id}`, 3000);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [code, setCode] = useState("");
  const [showMap, setShowMap] = useState(false);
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
  const onTrip = ["ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status);
  const stops = r.stops.map((st) => ({ ...st, sub: st.nameAr }));

  if (r.status === "COMPLETED") {
    const t = r.timeline;
    const mins = t.startedAt && t.completedAt ? Math.max(1, Math.round((new Date(t.completedAt).getTime() - new Date(t.startedAt).getTime()) / 60_000)) : r.minutes;
    return (
      <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col">
        <div className="text-center">
          <span className="mx-auto grid size-20 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 motion-safe:animate-[pop-in_0.4s_cubic-bezier(0.34,1.56,0.64,1)_both]">
            <Icon name="check" size={40} strokeWidth={2.5} />
          </span>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight">Trip completed!</h1>
        </div>
        <section className="mt-6 rounded-3xl bg-white p-5 ring-1 ring-black/10">
          <h2 className="mb-1 text-lg font-semibold">Trip summary</h2>
          <SummaryRow icon="clock" label="Duration" value={`${mins} minute${mins > 1 ? "s" : ""}`} />
          <SummaryRow icon="pin" label="Distance" value={`${r.km} km`} />
          <SummaryRow icon="cash" label="Fare (cash)" value={sar(earning)} big last />
        </section>
        <section className="mt-4 rounded-3xl bg-white p-5 ring-1 ring-black/10">
          <RateAndReport rideId={r.id} who={r.passenger.name.split(" ")[0]} rated={r.myRating?.stars ?? null} onDone={refresh} />
        </section>
        <Link href="/driver" className="mt-auto flex h-14 items-center justify-center rounded-2xl bg-emerald-500 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-600 active:scale-[0.98] max-sm:mt-8 sm:mt-8">
          Ready for next ride
        </Link>
      </div>
    );
  }

  if (r.status === "ASSIGNED") {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">New ride offer</h1>
        <ul>
          <OfferCard
            it={{ ...r, stops, assignedAt: r.timeline.assignedAt, acceptBy: r.acceptBy, fare: r.fare.offered, passenger: { ...r.passenger, name: r.passenger.name.split(" ")[0] } }}
            pending={pending}
            onAccept={() => act(() => respondAssignment(r.id, true))}
            onDecline={async (reason) => {
              if (await confirmSheet({ title: "Decline this ride?", body: "The team will assign it to another chauffeur.", confirmLabel: "Decline", tone: "danger" })) act(() => respondAssignment(r.id, false, reason), "tap");
            }}
          />
        </ul>
        <Link href="/driver" className="block text-center text-sm text-black/55 hover:text-black">← Back to offers</Link>
      </div>
    );
  }

  return (
    <div className={cn("mx-auto grid gap-5", onTrip ? "max-w-lg" : "lg:grid-cols-[1fr_340px]")}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {r.status === "ACCEPTED" && "Passenger pickup"}
            {r.status === "DRIVER_ARRIVED" && "Verify your passenger"}
            {r.status === "STARTED" && "Trip in progress"}
            {(r.status === "CANCELLED" || r.status === "EXPIRED" || r.status === "OPEN") && "Ride closed"}
          </h1>
          <StatusPill status={r.status} label={r.statusLabel} tone={RIDE_STATUS_TONE[r.status]} />
        </div>

        {msg?.error && <Alert>{msg.error}</Alert>}

        {onTrip && (
          <>
            <section className="rounded-3xl bg-white p-4 ring-1 ring-black/10">
              <div className="flex items-center gap-3">
                <Avatar name={r.passenger.name} src={r.passenger.photo} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-semibold">{r.passenger.name}</p>
                  <p className="flex items-center gap-1.5 text-sm text-black/55">
                    <Icon name="clock" size={14} />
                    {r.scheduledAt ? `${dayLabel(r.scheduledAt)} · ${timeOnly(r.scheduledAt)}` : "Now"}
                    {r.passenger.ratingCount > 0 && <span className="ml-1">· ★ {r.passenger.rating.toFixed(1)}</span>}
                  </p>
                </div>
              </div>

              <div className="my-4 h-px bg-black/10" />

              <button type="button" onClick={() => setShowMap((v) => !v)} aria-expanded={showMap} className="mb-1 flex w-full items-start gap-2 text-left">
                <span className="min-w-0 flex-1">{r.arrival ? <ArrivalLine arrival={r.arrival} /> : <span className="mb-3 block text-sm font-medium text-black/55">{tripLabel(r.tripType, r.minutes) ?? "Route"}</span>}</span>
                <span className="flex items-center gap-1 text-xs text-black/50">{showMap ? "Hide map" : "Map"}<Icon name="chevronDown" size={18} className={cn("transition-transform", showMap && "rotate-180")} /></span>
              </button>
              <StopList stops={stops} />

              <div className="mt-4 flex items-end justify-between gap-3">
                <span className="text-sm text-black/55">{r.km} km · {r.minutes} min est.</span>
                <span className="text-right">
                  <span className="block text-xl font-semibold tabular-nums">{sar(r.fare.final ?? r.fare.offered)}</span>
                  <span className="block text-xs text-black/50">collect in cash</span>
                </span>
              </div>

              {showMap && (
                <div className="otg-step -mx-4 -mb-4 mt-4 overflow-hidden rounded-b-3xl">
                  <MapView
                    points={r.stops.map((st, i) => ({ lat: st.lat, lng: st.lng, kind: i === 0 ? "pickup" : i === r.stops.length - 1 ? "drop" : "stop", label: st.name }))}
                    route
                    stats
                    live
                    theme="light"
                    className="h-64"
                  />
                </div>
              )}
            </section>

            {r.status !== "STARTED" && (r.arrival?.info || r.pickup.note) && (
              <div className="space-y-1 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-sky-200">
                {r.arrival?.info && <p><b>Meet at:</b> {r.arrival.info}</p>}
                {r.pickup.note && <p><b>Pickup spot:</b> {r.pickup.note}</p>}
              </div>
            )}
            {r.note && <p className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-black/70">“{r.note}”</p>}

            <a
              href={navUrl(r.stops, r.status)}
              target="_blank"
              rel="noreferrer"
              className="flex h-16 items-center gap-3 rounded-2xl border-2 border-emerald-400 bg-emerald-50 px-4 font-semibold text-emerald-950 transition hover:bg-emerald-100 active:scale-[0.99]"
            >
              <span className="grid size-9 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="navigation" size={18} /></span>
              {r.status === "STARTED" ? "Navigate to destination" : "Start navigation"}
              <Icon name="chevronRight" size={20} className="ml-auto text-emerald-700" />
            </a>

            {r.passenger.phone && (
              <div className="grid grid-cols-2 gap-3">
                <a href={`tel:${r.passenger.phone}`} className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white font-semibold ring-1 ring-black/10 transition hover:bg-stone-50 active:scale-[0.98]">
                  <Icon name="phone" size={18} /> Call
                </a>
                <a href={whatsappLink(r.passenger.phone)} target="_blank" rel="noreferrer" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white font-semibold ring-1 ring-black/10 transition hover:bg-stone-50 active:scale-[0.98]">
                  <Icon name="message" size={18} /> Message
                </a>
              </div>
            )}

            {r.status === "DRIVER_ARRIVED" && (
              <section className="rounded-3xl bg-white p-4 ring-2 ring-emerald-400 sm:p-5">
                <p className="font-semibold">Ask the passenger for their code</p>
                <p className="text-sm text-black/55">It was sent to their app. This confirms you picked up the right person.</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(() => verifyCode(r.id, code));
                  }}
                  className="mt-4 grid gap-2"
                >
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="• • • •"
                    aria-label="Pickup code"
                    className="h-16 w-full rounded-2xl bg-stone-100 text-center font-mono text-3xl tracking-[0.4em] outline-none ring-1 ring-black/10 focus:ring-2 focus:ring-emerald-500"
                  />
                  <button disabled={pending || code.length !== 4} className="h-14 rounded-2xl bg-emerald-500 text-base font-semibold text-white transition active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40">
                    {pending ? <Spinner /> : "Verify & start ride"}
                  </button>
                </form>
                <div className="mt-3 flex items-center justify-between text-xs text-black/55">
                  <span>{Math.max(0, r.codeMaxAttempts - r.codeAttempts)} tries left</span>
                  <button disabled={pending} onClick={() => act(() => driverPickup(r.id), "pop")} className="min-h-10 rounded-lg px-2 font-medium text-emerald-700 hover:bg-emerald-50">Resend code</button>
                </div>
              </section>
            )}

            <div className="space-y-3 pt-4">
              {r.status === "ACCEPTED" && (
                <button disabled={pending} onClick={() => act(() => driverPickup(r.id))} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-600 active:scale-[0.98] disabled:opacity-60">
                  {pending && <Spinner />} Notify passenger · I&apos;ve arrived
                </button>
              )}
              {r.status === "STARTED" && (
                <button
                  disabled={pending}
                  onClick={async () => {
                    if (await confirmSheet({ title: "Complete this ride?", body: `Make sure you've reached the last stop and collected ${sar(r.fare.final)} in cash.`, confirmLabel: "Complete", icon: "check" })) act(() => completeRide(r.id), "complete");
                  }}
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-600 active:scale-[0.98] disabled:opacity-60"
                >
                  {pending && <Spinner />} Complete ride · collect {sar(r.fare.final)}
                </button>
              )}
              {r.status === "ACCEPTED" && <p className="text-center text-xs text-black/50">The passenger gets a 4-digit code to tell you when you arrive.</p>}
              {(r.status === "ACCEPTED" || r.status === "DRIVER_ARRIVED") && (
                <button
                  disabled={pending}
                  onClick={async () => {
                    if (await confirmSheet({ title: "Cancel this ride?", body: "It goes back to the team and the passenger is told. Frequent cancellations affect your account.", confirmLabel: "Cancel ride", cancelLabel: "Keep ride", tone: "danger" }))
                      act(() => cancelRide(r.id, "Chauffeur couldn't make it"), "tap");
                  }}
                  className="h-14 w-full rounded-2xl bg-rose-500 text-base font-semibold text-white transition hover:bg-rose-600 active:scale-[0.98] disabled:opacity-60"
                >
                  Cancel ride
                </button>
              )}
            </div>
          </>
        )}

        {r.status === "CANCELLED" && (
          <Card className="p-5">
            <p className="font-semibold">This ride was cancelled.</p>
            {r.cancelReason && <p className="text-sm text-muted">Reason: {r.cancelReason}</p>}
            <ButtonLink href="/driver" className="mt-4">Back to dashboard</ButtonLink>
          </Card>
        )}
      </div>

      {!onTrip && (
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Route · {r.km} km</p>
            <StopList stops={stops} />
          </Card>
          <Card className="p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Timeline</p>
            <TimelineList t={r.timeline} status={r.status} />
          </Card>
          <Link href="/driver" className="block text-center text-sm text-muted hover:text-ink">← Dashboard</Link>
        </aside>
      )}
    </div>
  );
}

function SummaryRow({ icon, label, value, big, last }: { icon: string; label: string; value: string; big?: boolean; last?: boolean }) {
  return (
    <div className={cn("flex items-start gap-3 py-3", !last && "border-b border-black/10")}>
      <Icon name={icon} size={20} className="mt-0.5 text-black/60" />
      <div>
        <p className="text-sm text-black/55">{label}</p>
        <p className={cn("font-medium", big ? "text-2xl font-semibold tabular-nums" : "text-base")}>{value}</p>
      </div>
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
