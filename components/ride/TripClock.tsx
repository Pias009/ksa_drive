"use client";

import { useEffect, useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { Icon } from "@/components/icons";
import type { DriverView, PassengerView } from "@/components/ride/types";
import { metresText } from "@/lib/extra-distance";
import { passengerFinished } from "@/lib/actions/ride";
import { cn, fmtTime, sar } from "@/lib/utils";

/**
 * Booked time of a trip in progress, for both sides.
 * Before the end: "Booked until 3:45 PM · 20 min left". When it's up: the passenger is asked "Is your trip finished?"
 * (their confirm stops the clock), the chauffeur is told to end the trip; after the free minutes, overtime is counted.
 */
export function TripClock({ r, role, onChange }: { r: PassengerView | DriverView; role: "passenger" | "driver"; onChange: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, start] = useTransition();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const ot = r.overtime;
  if (r.status !== "STARTED" || !ot) return null;
  const end = new Date(ot.bookedEndAt).getTime();
  const leftMin = Math.ceil((end - now) / 60_000);
  const done = r.passengerDoneAt;
  const graceLeft = Math.max(0, ot.graceMin - ot.overMin);
  const rate = !ot.perMin ? "" : (ot.stepMin ?? 1) > 1 ? `${sar(ot.stepCharge ?? 0)} for every started ${ot.stepMin} min` : `${sar(ot.perMin)}/min`;

  const finish = async () => {
    const ok = await confirmSheet({
      title: "Is your trip finished?",
      body: "Your chauffeur will end the trip and you pay in cash. Nothing more is added from now.",
      confirmLabel: "Yes, trip finished",
      icon: "check",
    });
    if (!ok) return;
    start(async () => {
      const res = await passengerFinished(r.id);
      if (res?.error) toast.error(res.error);
      else toast({ title: res?.ok ?? "Thanks!", tone: "success" });
      onChange();
    });
  };

  // passenger confirmed: clock stopped
  if (done) {
    return (
      <div className={cn("flex items-start gap-3 rounded-2xl p-4 ring-1", role === "driver" ? "bg-emerald-50 ring-2 ring-emerald-400" : "bg-emerald-50 ring-emerald-200")} role="status">
        <Icon name="check" size={20} className="mt-0.5 shrink-0 text-emerald-700" />
        <div className="text-sm text-emerald-900">
          <p className="font-semibold">{role === "driver" ? "Passenger confirmed the trip is finished" : `You confirmed the trip finished at ${fmtTime(done)}`}</p>
          <p>{role === "driver" ? "Tap End Trip and collect the fare." : "Your chauffeur will end the trip."} Nothing more is added{ot.charge ? ` · overtime ${ot.chargedMin} min (+${sar(ot.charge)})` : ""}{r.extra ? ` · ${metresText(r.extra.meters)} past the drop-off (+${sar(r.extra.charge)})` : ""}.</p>
        </div>
      </div>
    );
  }

  const finishButton = (
    <button type="button" onClick={finish} disabled={busy} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60">
      {busy ? <Spinner className="size-4" /> : <Icon name="check" size={18} />} Yes, trip finished
    </button>
  );
  // driving on after the drop-off: what it costs so far
  const extraBox = (withButton: boolean) =>
    r.extra && (
      <div className="rounded-2xl bg-amber-50 p-4 ring-2 ring-amber-300" role="status">
        <p className="flex items-center gap-2 font-semibold text-amber-950">
          <Icon name="route" size={18} /> Past the drop-off
        </p>
        <p className="mt-1 text-sm text-amber-900">
          {metresText(r.extra.meters)} extra so far · +{sar(r.extra.charge)} ({sar(r.extra.perKm)}/km, the price of this trip).
          {role === "driver" ? " End the trip if it's finished." : ""}
        </p>
        {role === "passenger" && withButton && finishButton}
      </div>
    );
  // still inside the booked time
  if (leftMin > 0) {
    const clock = (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-black/10">
        <span className="flex items-center gap-2 text-black/70">
          <Icon name="clock" size={18} /> Booked until <b className="text-black">{fmtTime(ot.bookedEndAt)}</b>
        </span>
        <span className={cn("font-semibold tabular-nums", leftMin <= 10 ? "text-amber-700" : "text-black/70")}>{leftMin} min left</span>
      </div>
    );
    return r.extra ? <div className="space-y-3">{clock}{extraBox(true)}</div> : clock;
  }

  // booked time is up
  const up = (
    <div className="rounded-2xl bg-amber-50 p-4 ring-2 ring-amber-300" role="alert">
      <p className="flex items-center gap-2 font-semibold text-amber-950">
        <Icon name="clock" size={18} /> {role === "passenger" ? "Your booked time is up. Is your trip finished?" : "Booked time is up"}
      </p>
      <p className="mt-1 text-sm text-amber-900">
        {ot.chargedMin > 0
          ? `Overtime: ${ot.chargedMin} min so far · +${sar(ot.charge)}${rate ? ` (${rate})` : ""}.`
          : graceLeft > 0
            ? `${graceLeft} free minute${graceLeft > 1 ? "s" : ""} left, then overtime${rate ? ` at ${rate}` : ""}.`
            : `Overtime starts now${rate ? ` at ${rate}` : ""}.`}
        {role === "driver" ? " End the trip if it's finished." : ""}
      </p>
      {role === "passenger" && finishButton}
      {role === "passenger" && <p className="mt-2 text-center text-xs text-amber-900/80">Still going? Do nothing: the extra time is added to your fare.</p>}
    </div>
  );
  return r.extra ? <div className="space-y-3">{up}{extraBox(false)}</div> : up;
}
