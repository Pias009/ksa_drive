"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { StarPicker } from "@/components/ride/parts";
import { Alert, Avatar, btn, Card, inputCls } from "@/components/ui";
import { rateRide } from "@/lib/actions/ride";
import { sar } from "@/lib/utils";

/** Passengers must rate their last completed ride before booking another one. */
export function RateGate({ ride }: { ride: { id: string; route: string; fare: number | null; when: string; driver: { name: string; photo: string | null } } }) {
  const router = useRouter();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const labels = ["", "Very bad", "Bad", "OK", "Good", "Excellent"];

  return (
    <Card className="mx-auto max-w-lg overflow-hidden">
      <div className="bg-brand-700 px-5 py-4 text-white">
        <p className="text-xs uppercase tracking-wider text-white/70">Before your next booking</p>
        <p className="text-lg font-semibold">Please rate your last ride</p>
      </div>
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-3">
          <Avatar name={ride.driver.name} src={ride.driver.photo} size={48} />
          <div className="min-w-0">
            <p className="font-semibold">{ride.driver.name}</p>
            <p className="truncate text-sm text-muted">{ride.route}</p>
            <p className="text-xs text-muted">{ride.when} · {sar(ride.fare)}</p>
          </div>
        </div>
        <div className="flex flex-col items-center gap-1 py-2">
          <StarPicker value={stars} onChange={setStars} />
          <p className="h-5 text-sm font-medium text-brand-700">{labels[stars]}</p>
        </div>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={300} placeholder="Tell us about the chauffeur and the car (optional)" className={`${inputCls} h-auto py-2`} />
        <p className="text-xs text-muted">Your rating appears on the chauffeur&apos;s profile. Best-rated chauffeurs get priority for new bookings.</p>
        {error && <Alert>{error}</Alert>}
        <button
          disabled={!stars || pending}
          onClick={() =>
            start(async () => {
              const r = await rateRide(ride.id, stars, comment);
              if (r?.error) setError(r.error);
              else router.refresh();
            })
          }
          className={`${btn("primary", "lg")} w-full`}
        >
          {pending ? <Spinner /> : null} Submit rating & continue
        </button>
      </div>
    </Card>
  );
}
