"use client";

import { ArrivalCard } from "@/components/ride/ArrivalCard";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { ExtendTrip } from "@/components/passenger/ExtendTrip";
import { LiveTripMap } from "@/components/ride/LiveTripMap";
import { TripClock } from "@/components/ride/TripClock";
import { metresText } from "@/lib/extra-distance";
import { PickupShare } from "@/components/passenger/PickupShare";
import { RateAndReport } from "@/components/ride/RateAndReport";
import { ContactButtons, Countdown, DriverSummary, RouteList, TimelineList } from "@/components/ride/parts";
import type { PassengerView } from "@/components/ride/types";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { useStatusAlert } from "@/components/feedback/useStatusAlert";
import { usePoll } from "@/components/usePoll";
import { useTimings } from "@/components/useTimings";
import { Alert, btn, ButtonLink, Card, StatusPill } from "@/components/ui";
import { cancelRide } from "@/lib/actions/ride";
import { RIDE_STATUS_TONE, tripLabel, tripSize } from "@/lib/constants";
import { Icon } from "@/components/icons";
import { cn, fmtDateTime, sar } from "@/lib/utils";

export function PassengerRide({ id }: { id: string }) {
  const { ridePollSec } = useTimings();
  const { data: r, error, refresh } = usePoll<PassengerView>(`/api/rides/${id}`, ridePollSec * 1000);
  const [pending, start] = useTransition();
  const [actionErr, setActionErr] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [showPickup, setShowPickup] = useState(false);
  useStatusAlert(r?.status, {
    ASSIGNED: { title: "Chauffeur assigned", body: "Waiting for the chauffeur to confirm.", tone: "info" },
    ACCEPTED: { title: "Your chauffeur confirmed!", body: "Contact details are now visible.", tone: "success" },
    DRIVER_ARRIVED: { title: "Your chauffeur has arrived", body: "Meet them at your pickup spot. Check the plate before you get in.", tone: "warn", sound: "arrived", duration: 10000 },
    STARTED: { title: "Trip started", body: "Have a safe ride.", tone: "success" },
    COMPLETED: { title: "You've arrived!", body: "Please rate your chauffeur.", tone: "success", sound: "complete" },
    CANCELLED: { title: "Ride cancelled", tone: "error" },
    EXPIRED: { title: "No chauffeur confirmed in time", body: "You can post the trip again.", tone: "error" },
  });

  if (!r) {
    return error ? <Alert>{error}</Alert> : <div className="flex justify-center py-20 text-brand-600"><Spinner className="size-8" /></div>;
  }

  const act = (fn: () => Promise<{ error?: string } | null>) =>
    start(async () => {
      setActionErr("");
      const res = await fn();
      if (res?.error) {
        setActionErr(res.error);
        toast.error(res.error);
      }
      refresh();
    });

  // the passenger can cancel at any stage until the trip is finished
  const canCancel = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status);
  const withDriver = r.status !== "OPEN";
  const live = ["ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{headline(r.status)}</h1>
            <p className="text-sm text-muted">
              {tripLabel(r.tripType, r.minutes) ? `${tripLabel(r.tripType, r.minutes)} · ` : ""}
              {r.tripType === "HOURLY" ? tripSize(r) : `${r.meter ? `${r.meter.km} km driven` : `${r.km} km`} · ~${r.minutes} min`} · {r.city}
            </p>
          </div>
          <StatusPill status={r.status} label={r.statusLabel} tone={RIDE_STATUS_TONE[r.status]} />
        </div>

        {actionErr && <Alert>{actionErr}</Alert>}

        {!["COMPLETED", "CANCELLED", "EXPIRED"].includes(r.status) && (
          <LiveTripMap
            rideId={r.id}
            status={r.status}
            points={r.stops.map((st, i) => ({ lat: st.lat, lng: st.lng, kind: i === 0 ? "pickup" : i === r.stops.length - 1 ? "drop" : "stop", label: st.name }))}
            showMe
            mapClass="h-64 overflow-hidden rounded-3xl sm:h-80"
          />
        )}

        {r.scheduledAt && ["OPEN", "ASSIGNED", "ACCEPTED"].includes(r.status) && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
            <Icon name="clock" size={26} className="shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted">Pickup time</p>
              <p className="text-lg font-semibold">{fmtDateTime(r.scheduledAt)}</p>
            </div>
            <span className="ml-auto text-sm text-muted"><Countdown to={r.scheduledAt} prefix="in" /></span>
          </div>
        )}

        {r.status === "OPEN" && (
          <Card className="overflow-hidden">
            <div className="flex items-center gap-4 bg-brand-50 px-5 py-5">
              <div className="relative flex size-14 shrink-0 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-brand-300/40" />
                <span className="animate-pulse-ring relative flex size-12 items-center justify-center rounded-full bg-brand-600 text-xl text-white">✓</span>
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-brand-800">Booking received</p>
                <p className="text-sm text-brand-700/80">Our team is assigning the best-rated available chauffeur. You&apos;ll get a notification when your chauffeur confirms.</p>
              </div>
            </div>
          </Card>
        )}

        {r.status === "ASSIGNED" && r.driver && (
          <Card className="p-4 sm:p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Chauffeur assigned · waiting for confirmation</p>
            <DriverSummary d={r.driver} />
            <p className="mt-3 text-sm text-muted">The chauffeur&apos;s contact will appear here as soon as they accept.</p>
          </Card>
        )}

        {live && r.driver && (
          <Card className="p-4 sm:p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Your chauffeur</p>
            <DriverSummary d={r.driver} />
            {r.driver.phone && <div className="mt-4"><ContactButtons phone={r.driver.phone} name={r.driver.name} /></div>}
            <p className="mt-3 text-center text-sm">
              {r.meter ? <>Fare so far: <b>{sar(r.meter.fare)}</b> · {r.meter.km} km · cash</> : <>{r.metered ? "Estimated fare" : "Fare"}: <b>{sar(r.fare.final)}</b> · cash</>}
            </p>
          </Card>
        )}

        {r.status === "DRIVER_ARRIVED" && (
          <Card className="overflow-hidden ring-2 ring-brand-500">
            <div className="bg-brand-600 px-5 py-6 text-center text-white">
              <p className="text-lg font-semibold">Your chauffeur has arrived</p>
              {r.driver?.plate && <p className="mt-2 font-mono text-3xl font-bold tracking-widest">{r.driver.plate}</p>}
              <p className="mt-3 text-xs text-white/80">Meet them at your pickup spot and check the plate before you get in.</p>
            </div>
          </Card>
        )}

        {r.status === "STARTED" && (
          <Card className="flex items-center justify-between gap-3 bg-emerald-50 p-4 ring-emerald-200">
            <div>
              <p className="font-semibold text-emerald-900">Your ride has started</p>
              <p className="text-sm text-emerald-800/80">Have a safe trip.</p>
            </div>
          </Card>
        )}

        {r.status === "STARTED" && <TripClock r={r} role="passenger" />}
        {r.status === "STARTED" && <ExtendTrip r={r} onChange={refresh} />}

        {(r.status === "ACCEPTED" || (["OPEN", "ASSIGNED"].includes(r.status) && showPickup)) && (
          <Card className="p-4 sm:p-5">
            <p className="mb-3 font-semibold">Where exactly are you waiting?</p>
            <PickupShare rideId={r.id} current={r.pickup} onSaved={refresh} />
          </Card>
        )}
        {["OPEN", "ASSIGNED"].includes(r.status) && !showPickup && (
          <button onClick={() => setShowPickup(true)} className="text-sm font-medium text-brand-700 hover:underline">
            + Add pickup details now (gate, landmark…)
          </button>
        )}

        {r.status === "COMPLETED" && r.driver && (
          <Card className="p-5">
            <p className="text-lg font-semibold">You&apos;ve arrived</p>
            {!r.myRating && <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Please rate this ride. It&apos;s required before your next booking.</p>}
            <p className="mb-4 text-sm text-muted">
              Paid {sar(r.fare.final)} in cash to {r.driver.name}.{r.meter ? ` ${r.meter.km} km driven.` : ""}{r.waiting?.charge ? ` Includes ${sar(r.waiting.charge)} waiting (${r.waiting.chargedMin} min).` : ""}
              {r.extensionsTotal ? ` Includes ${sar(r.extensionsTotal)} for extending the trip (${r.extensions.filter((e) => e.status === "ACCEPTED").map((e) => e.label).join(", ")}).` : ""}
              {r.overtime?.charge ? ` Includes ${sar(r.overtime.charge)} overtime (${r.overtime.chargedMin} min after the booked time and ${r.overtime.graceMin} free minutes).` : ""}
              {r.extra ? ` Includes ${sar(r.extra.charge)} for ${metresText(r.extra.meters)} driven past the drop-off (${sar(r.extra.perKm)} per km).` : ""}
            </p>
            {r.receiptUrl && (
              <div className="mb-5 rounded-2xl bg-brand-50 p-3 ring-1 ring-brand-100">
                <p className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-brand-800"><Icon name="receipt" size={16} /> Receipt for your company claim</p>
                <div className="grid grid-cols-2 gap-2">
                  <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-brand-700 ring-1 ring-line hover:ring-brand-300">View</a>
                  <a href={`${r.receiptUrl}?download=1`} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700"><Icon name="download" size={16} /> Download PDF</a>
                </div>
              </div>
            )}
            <RateAndReport rideId={r.id} who={r.driver.name.split(" ")[0]} rated={r.myRating?.stars ?? null} onDone={refresh} />
          </Card>
        )}

        {(r.status === "CANCELLED" || r.status === "EXPIRED") && (
          <Card className="p-5">
            <p className="font-semibold">{r.status === "EXPIRED" ? "No chauffeur was confirmed in time." : "This ride was cancelled."}</p>
            {r.cancelReason && <p className="mt-1 text-sm text-muted">Reason: {r.cancelReason}</p>}
            <div className="mt-4 grid gap-2 sm:flex">
              <ButtonLink href={`/ride/book?rebook=${r.id}`}>Post this trip again</ButtonLink>
              <ButtonLink href="/ride/book" variant="secondary">New trip</ButtonLink>
            </div>
          </Card>
        )}

        {canCancel && (
          <section className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4" aria-labelledby="cancel-title">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rose-600 text-white"><Icon name="alert" size={20} /></span>
              <div className="min-w-0 flex-1">
                <p id="cancel-title" className="font-semibold text-rose-900">Need to cancel?</p>
                <p className="mt-0.5 text-sm text-rose-900/80">{withDriver ? "You can cancel at any time. Your chauffeur and our team are told straight away." : "You can cancel at any time. No chauffeur is assigned yet."}</p>
              </div>
            </div>
            {!cancelOpen ? (
              <button onClick={() => setCancelOpen(true)} className="mt-3 h-12 w-full rounded-xl bg-rose-600 text-[15px] font-semibold text-white shadow-sm transition hover:bg-rose-700 active:scale-[0.98]">
                Cancel this trip
              </button>
            ) : (
              <div className="mt-3 space-y-3 rounded-xl bg-white p-3 ring-1 ring-rose-200">
                <p className="text-sm font-medium">Why are you cancelling?</p>
                <div className="flex flex-wrap gap-2">
                  {[...(withDriver ? ["Chauffeur is late", "Chauffeur asked me to cancel"] : []), "Plans changed", "Booked by mistake", "Wrong pickup time", "Found another ride", "Other"].map((x) => (
                    <button key={x} onClick={() => setReason(x)} className={cn("press h-10 rounded-full px-4 text-sm ring-1", reason === x ? "bg-rose-600 text-white ring-rose-600" : "bg-white ring-line")}>
                      {x}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <button
                    disabled={pending || !reason}
                    onClick={async () => {
                      const ok = await confirmSheet({ title: "Cancel this ride?", body: `Reason: ${reason}`, confirmLabel: "Yes, cancel", cancelLabel: "Keep ride", tone: "danger" });
                      if (ok) act(() => cancelRide(r.id, reason));
                    }}
                    className={btn("danger")}
                  >
                    Cancel ride
                  </button>
                  <button onClick={() => setCancelOpen(false)} className={btn("ghost")}>Keep ride</button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <Card className="p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Trip</p>
          <RouteList stops={r.stops} />
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center text-xs">
            <div><p className="font-semibold text-ink">{sar(r.fare.final ?? r.fare.offered)}</p><p className="text-muted">{r.tripType === "HOURLY" ? "fixed price" : r.status === "COMPLETED" ? "final" : r.metered ? "estimate" : r.fare.final ? "final" : "your offer"}</p></div>
            <div><p className="font-semibold text-ink">{r.category ?? "Any car"}</p><p className="text-muted">car type</p></div>
            <div><p className="font-semibold text-ink">Cash</p><p className="text-muted">payment</p></div>
          </div>
          {(r.services.length > 0 || r.womenOnly) && (
            <p className="mt-2 text-xs text-muted">{[r.womenOnly ? "Women-only" : null, ...r.services].filter(Boolean).join(" · ")}</p>
          )}
          <ArrivalCard arrival={r.arrival} className="mt-2" />
          {r.note && <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-xs text-muted">“{r.note}”</p>}
        </Card>
        <Card className="p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Timeline</p>
          <TimelineList t={r.timeline} status={r.status} />
        </Card>
        <Link href="/ride/history" className="block text-center text-sm text-muted hover:text-ink">All trips →</Link>
      </aside>
    </div>
  );
}

function headline(status: string) {
  switch (status) {
    case "OPEN": return "Booking received";
    case "ASSIGNED": return "Chauffeur assigned";
    case "ACCEPTED": return "Chauffeur confirmed";
    case "DRIVER_ARRIVED": return "Your chauffeur has arrived";
    case "STARTED": return "On your way";
    case "COMPLETED": return "Trip completed";
    case "CANCELLED": return "Ride cancelled";
    default: return "Request expired";
  }
}
