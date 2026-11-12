"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { btn, inputCls } from "@/components/ui";
import { setRideFare } from "@/lib/actions/admin";
import { sar } from "@/lib/utils";

/**
 * Admin price control for one trip: shows the current price and, on "Edit price", a field to set any amount.
 * The passenger's allowed range is shown for reference only; admins aren't limited by it.
 */
export function FareEditor({
  rideId,
  fare,
  min,
  max,
  recommended,
  locked,
}: {
  rideId: string;
  fare: number;
  min: number;
  max: number;
  recommended: number;
  /** cancelled / expired trips can't be repriced */
  locked?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(fare));
  const n = Number(value);
  const outside = Number.isFinite(n) && n > 0 && (n < min || n > max);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-2xl font-semibold tabular-nums">{sar(fare)}</p>
        {!locked && !open && (
          <button type="button" onClick={() => setOpen(true)} className={btn("secondary", "sm")}>
            Edit price
          </button>
        )}
      </div>
      <p className="text-xs text-muted">
        Passenger range {sar(min)} – {sar(max)} · recommended {sar(recommended)}
      </p>

      {open && (
        <ActionForm action={setRideFare.bind(null, rideId)} onSuccess={() => setOpen(false)} className="space-y-2">
          <label className="block text-sm font-medium" htmlFor={`fare-${rideId}`}>
            New price (SAR)
          </label>
          <div className="flex gap-2">
            <input
              id={`fare-${rideId}`}
              name="fare"
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              step={1}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className={`${inputCls} flex-1 text-lg font-semibold tabular-nums`}
            />
            <button type="button" onClick={() => setValue(String(recommended))} className={btn("ghost", "sm")} title="Use the recommended price">
              Recommended
            </button>
          </div>
          {outside && <p className="text-xs text-amber-700">Outside the passenger range. That&apos;s allowed for admins.</p>}
          <input name="reason" maxLength={200} placeholder="Reason (optional, shown to passenger and chauffeur)" className={inputCls} />
          <div className="flex gap-2">
            <SubmitButton size="sm">Save price</SubmitButton>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setValue(String(fare));
              }}
              className={btn("ghost", "sm")}
            >
              Cancel
            </button>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
