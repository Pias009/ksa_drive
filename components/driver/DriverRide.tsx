"use client";

import { StartTripCard } from "@/components/driver/StartTripCard";
import { EndTripCard } from "@/components/driver/EndTripCard";
import { ArrivalLine, OfferCard, StopList, dayLabel, timeOnly } from "@/components/driver/OfferCard";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { RateAndReport } from "@/components/ride/RateAndReport";
import { TimelineList } from "@/components/ride/parts";
import { TripClock } from "@/components/ride/TripClock";
import type { DriverView } from "@/components/ride/types";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import type { SoundName } from "@/components/feedback/sound";
import { useStatusAlert } from "@/components/feedback/useStatusAlert";
import { usePoll } from "@/components/usePoll";
import { Icon } from "@/components/icons";
import { MapView } from "@/components/map/MapView";
import { Alert, Avatar, ButtonLink, Card, StatusPill } from "@/components/ui";
import { cancelRide, completeRide, driverOnTheWay, driverPickup, respondAssignment, respondExtension, verifyCode } from "@/lib/actions/ride";
import { haversineKm } from "@/lib/geo";
import { RIDE_STATUS_TONE, tripLabel, tripSize } from "@/lib/constants";
import { cn, sar, whatsappLink } from "@/lib/utils";

export function DriverRide({ id }: { id: string }) {
  const { data: r, error, refresh } = usePoll<DriverView>(`/api/rides/${id}`, 3000);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [code, setCode] = useState("");
  const [showMap, setShowMap] = useState(false);
  // the phone's position while heading to the pickup (only to unlock "Arrived"; never stored)
  const watching = r?.status === "ACCEPTED" && r.onTheWay;
  const pos = usePosition(Boolean(watching));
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
  // Driver steps: On the way (tells the passenger) → Arrived (near the pickup, sends the code) → Start Trip (code) → End Trip
  const readyToStart = r.status === "ACCEPTED" && !r.onTheWay;
  // pinned pickup / drop-off: the road and landmark the passenger pinned, not the saved place (can be far away)
  const stops = r.stops.map((st) => (st.spot ? { ...st, name: st.spot.name, sub: st.spot.sub, nameAr: null } : { ...st, sub: st.nameAr }));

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
          {r.tripType !== "HOURLY" && <SummaryRow icon="pin" label="Distance" value={`${r.km} km`} />}
          <SummaryRow icon="car" label="Trip fare" value={sar(r.tripFare)} />
          <SummaryRow
            icon="history"
            label={`Waiting${r.waiting ? ` · ${r.waiting.waitedMin} min (${r.waiting.chargedMin} charged × ${sar(r.waiting.perMin)})` : ""}`}
            value={r.waiting?.charge ? `+ ${sar(r.waiting.charge)}` : "No charge"}
          />
          {r.overtime && r.overtime.charge > 0 && (
            <SummaryRow icon="clock" label={`Overtime · ${r.overtime.overMin} min past booked time (${r.overtime.chargedMin} charged × ${sar(r.overtime.perMin)})`} value={`+ ${sar(r.overtime.charge)}`} />
          )}
          {r.extensionsTotal > 0 && (
            <SummaryRow
              icon="plus"
              label={`Extensions · ${r.extensions.filter((e) => e.status === "ACCEPTED").map((e) => e.label).join(", ")}`}
              value={`+ ${sar(r.extensionsTotal)}`}
            />
          )}
          <SummaryRow icon="cash" label="Final fare (cash)" value={sar(earning)} big last />
        </section>
        {r.receiptUrl && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white font-semibold ring-1 ring-black/10 hover:bg-stone-50"><Icon name="receipt" size={18} /> View receipt</a>
            <a href={`${r.receiptUrl}?download=1`} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white font-semibold ring-1 ring-black/10 hover:bg-stone-50"><Icon name="download" size={18} /> Download PDF</a>
          </div>
        )}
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
            {r.status === "ACCEPTED" && (r.onTheWay ? "On the way to pickup" : "Passenger pickup")}
            {r.status === "DRIVER_ARRIVED" && "Verify your passenger"}
            {r.status === "STARTED" && "Trip in progress"}
            {(r.status === "CANCELLED" || r.status === "EXPIRED" || r.status === "OPEN") && "Ride closed"}
          </h1>
          <StatusPill status={r.status} label={r.statusLabel} tone={RIDE_STATUS_TONE[r.status]} />
        </div>

        {msg?.error && <Alert>{msg.error}</Alert>}

        {onTrip && (
          <>
            {readyToStart ? (
              <StartTripCard
                ride={{ scheduledAt: r.scheduledAt, tripType: r.tripType, km: r.km, minutes: r.minutes, fare: (r.fare.final ?? r.fare.offered) + r.extensionsTotal, stops, phone: r.passenger.phone }}
                pending={pending}
                onStart={() => act(() => driverOnTheWay(r.id), "pop")}
              />
            ) : r.status === "STARTED" ? (
              <EndTripCard
                ride={{ scheduledAt: r.scheduledAt, tripType: r.tripType, km: r.km, minutes: r.minutes, fare: (r.fare.final ?? r.fare.offered) + r.extensionsTotal, stops, phone: r.passenger.phone }}
                fareNote={r.extensionsTotal ? `incl. ${sar(r.extensionsTotal)} extensions · cash` : "collect in cash"}
                navHref={navUrl(r.stops, r.status)}
                navLabel={r.stops.length > 2 ? `Directions · ${r.stops.length - 2} stop(s), then drop-off` : "Directions to drop-off"}
                pending={pending}
                onEnd={async () => {
                  if (await confirmSheet({ title: "End this trip?", body: "Make sure you've reached the drop-off. The final fare, including any waiting, extensions and overtime, is shown next.", confirmLabel: "End trip", icon: "check" })) act(() => completeRide(r.id), "complete");
                }}
              >
                <TripClock r={r} role="driver" onChange={refresh} />
                {(() => {
                  const req = r.extensions.find((e) => e.status === "PENDING");
                  if (!req) return null;
                  return (
                    <div className="rounded-2xl bg-amber-50 p-4 ring-2 ring-amber-300" role="alert">
                      <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">Passenger wants to extend</p>
                      <p className="mt-1 text-lg font-semibold">{req.label}</p>
                      <p className="text-sm text-amber-900">{sar(req.amount)} extra, added to the fare you collect at the end.</p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button type="button" disabled={pending} onClick={() => act(() => respondExtension(req.id, false), "tap")} className="h-12 rounded-xl bg-white font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50 disabled:opacity-60">Decline</button>
                        <button type="button" disabled={pending} onClick={() => act(() => respondExtension(req.id, true))} className="h-12 rounded-xl bg-emerald-500 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60">Accept</button>
                      </div>
                    </div>
                  );
                })()}
              </EndTripCard>
            ) : (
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
                <span className="text-sm text-black/55">{tripSize({ ...r, breakMinutes: 0 }, "min est.")}</span>
                <span className="text-right">
                  <span className="block text-xl font-semibold tabular-nums">{sar((r.fare.final ?? r.fare.offered) + r.extensionsTotal)}</span>
                  <span className="block text-xs text-black/50">{r.extensionsTotal ? `incl. ${sar(r.extensionsTotal)} extensions · cash` : "collect in cash"}</span>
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
            )}

            {r.status !== "STARTED" && (r.arrival?.info || r.pickup.note) && (
              <div className="space-y-1 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-sky-200">
                {r.arrival?.info && <p><b>Meet at:</b> {r.arrival.info}</p>}
                {r.pickup.note && <p><b>Pickup spot:</b> {r.pickup.note}</p>}
              </div>
            )}
            {r.note && <p className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-black/70">“{r.note}”</p>}

            {readyToStart || r.status === "STARTED" ? null : (
            <>
            <a
              href={navUrl(r.stops, r.status)}
              target="_blank"
              rel="noreferrer"
              className="flex h-16 items-center gap-3 rounded-2xl border-2 border-emerald-400 bg-emerald-50 px-4 font-semibold text-emerald-950 transition hover:bg-emerald-100 active:scale-[0.99]"
            >
              <span className="grid size-9 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="navigation" size={18} /></span>
              <span className="flex flex-col leading-tight">
                <span className="flex items-center gap-1.5"><GoogleMapsMark /> Google Maps</span>
                <span className="text-xs font-medium text-emerald-800/80">To the pickup point</span>
              </span>
              <Icon name="chevronRight" size={20} className="ml-auto text-emerald-700" />
            </a>

            {r.passenger.phone && (
              <div className="rounded-2xl bg-white p-3 ring-1 ring-black/10">
                <p className="px-1 text-xs text-black/50">Customer</p>
                <a href={`tel:${r.passenger.phone}`} className="block px-1 text-lg font-semibold tabular-nums tracking-wide">{r.passenger.phone}</a>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <a href={`tel:${r.passenger.phone}`} className="flex h-12 flex-col items-center justify-center rounded-xl bg-stone-100 text-xs font-semibold transition hover:bg-stone-200 active:scale-[0.98]">
                    <Icon name="phone" size={18} /> Call
                  </a>
                  <a href={`sms:${r.passenger.phone}`} className="flex h-12 flex-col items-center justify-center rounded-xl bg-stone-100 text-xs font-semibold transition hover:bg-stone-200 active:scale-[0.98]">
                    <Icon name="message" size={18} /> SMS
                  </a>
                  <a href={whatsappLink(r.passenger.phone)} target="_blank" rel="noreferrer" className="flex h-12 flex-col items-center justify-center rounded-xl bg-stone-100 text-xs font-semibold transition hover:bg-stone-200 active:scale-[0.98]">
                    <Icon name="message" size={18} /> WhatsApp
                  </a>
                </div>
              </div>
            )}
            </>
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
                    {pending ? <Spinner /> : "Start Trip"}
                  </button>
                </form>
                <div className="mt-3 flex items-center justify-between text-xs text-black/55">
                  <span>{Math.max(0, r.codeMaxAttempts - r.codeAttempts)} tries left</span>
                  <button disabled={pending} onClick={() => act(() => driverPickup(r.id), "pop")} className="min-h-10 rounded-lg px-2 font-medium text-emerald-700 hover:bg-emerald-50">Resend code</button>
                </div>
              </section>
            )}

            <div className="space-y-3 pt-4">
              {r.status === "ACCEPTED" && r.onTheWay && (() => {
                const target = r.stops[0];
                const m = pos.at && target ? Math.round(haversineKm(pos.at, target) * 1000) : null;
                const slack = Math.min(150, pos.at?.accuracy ?? 0);
                const near = m != null && m <= r.arriveRadiusM + slack;
                return (
                  <>
                    <button
                      disabled={pending || !near}
                      onClick={() => pos.at && act(() => driverPickup(r.id, pos.at))}
                      className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-600 active:scale-[0.98] disabled:bg-stone-200 disabled:text-black/40"
                    >
                      {pending && <Spinner />} Arrived
                    </button>
                    <p className={cn("text-center text-xs", near ? "text-emerald-700" : "text-black/50")} aria-live="polite">
                      {pos.error
                        ? pos.error
                        : m == null
                          ? "Finding your location…"
                          : near
                            ? "You're at the pickup. Tap Arrived to send the passenger their code."
                            : `${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`} from the pickup · Arrived unlocks within ${r.arriveRadiusM >= 1000 ? `${r.arriveRadiusM / 1000} km` : `${r.arriveRadiusM} m`}`}
                    </p>
                  </>
                );
              })()}
              {readyToStart && <p className="text-center text-xs text-black/50">Tap “On the way” when you set off: the passenger is told and you get directions to the pickup.</p>}
              {(r.status === "ACCEPTED" || r.status === "DRIVER_ARRIVED" || r.status === "STARTED") && (
                <button
                  disabled={pending}
                  onClick={async () => {
                    const started = r.status === "STARTED";
                    if (
                      await confirmSheet({
                        title: started ? "Cancel this trip now?" : "Cancel this ride?",
                        body: started
                          ? "The passenger is already with you. The trip ends here and the passenger and team are told. Frequent cancellations affect your account."
                          : "It goes back to the team for another chauffeur and the passenger is told. Frequent cancellations affect your account.",
                        confirmLabel: "Cancel ride",
                        cancelLabel: "Keep ride",
                        tone: "danger",
                      })
                    )
                      act(() => cancelRide(r.id, started ? "Chauffeur cancelled during the trip" : "Chauffeur couldn't make it"), "tap");
                  }}
                  className={cn(
                    "w-full transition active:scale-[0.98] disabled:opacity-60",
                    r.status === "STARTED"
                      ? "h-11 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50"
                      : "h-14 rounded-2xl bg-rose-500 text-base font-semibold text-white hover:bg-rose-600",
                  )}
                >
                  {r.status === "STARTED" ? "Cancel trip" : "Cancel ride"}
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
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{r.tripType === "HOURLY" ? `Pickup · ${tripSize(r)}` : `Route · ${r.km} km`}</p>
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

/**
 * The phone's position while the chauffeur heads to the pickup, only to unlock "Arrived".
 * Read on this device and sent once with the "Arrived" tap; never tracked or stored.
 */
function usePosition(enabled: boolean) {
  const [at, setAt] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setError("Location isn't available on this phone."));
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setError(null);
        setAt({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) });
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? "Allow location for this site to unlock Arrived." : "Can't get your location. Move to open sky and try again."),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);
  return { at: enabled ? at : null, error: enabled ? error : null };
}

/** The four-colour Google Maps pin, small, next to the navigation label. */
function GoogleMapsMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path d="M12 2a7 7 0 0 0-7 7c0 1.6.5 3 1.4 4.2L12 22l5.6-8.8A7 7 0 0 0 12 2z" fill="#34A853" />
      <path d="M12 2a7 7 0 0 0-5.6 2.8L12 9V2z" fill="#4285F4" />
      <path d="M17.6 4.8A7 7 0 0 0 12 2v7l5.6-4.2z" fill="#EA4335" />
      <path d="M6.4 4.8A7 7 0 0 0 5 9c0 1.6.5 3 1.4 4.2L12 9 6.4 4.8z" fill="#FBBC04" />
      <circle cx="12" cy="9" r="2.6" fill="#fff" />
    </svg>
  );
}
