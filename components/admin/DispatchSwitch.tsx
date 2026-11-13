"use client";

import { useOptimistic, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { setAdminDispatch } from "@/lib/actions/admin";
import { cn } from "@/lib/utils";

/**
 * The bookings master switch. On: every new booking waits here for an admin to assign.
 * Off: bookings go straight to active chauffeurs of the same car type (Economy → Economy, Business → Business, SUV → SUV).
 */
export function DispatchSwitch({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(on);

  async function flip() {
    const next = !shown;
    const ok = await confirmSheet({
      title: next ? "Turn admin mode on?" : "Turn admin mode off?",
      body: next
        ? "New bookings will wait here for you to assign a chauffeur."
        : "New bookings go straight to active chauffeurs of the same car type. The first chauffeur to accept gets the ride.",
      confirmLabel: next ? "Turn on" : "Turn off",
      icon: "car",
    });
    if (!ok) return;
    start(async () => {
      setShown(next);
      const r = await setAdminDispatch(next);
      if (r?.error) toast.error(r.error);
      else if (r?.ok) toast({ title: r.ok, tone: "success" });
    });
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-4 rounded-2xl px-4 py-4 ring-1 sm:px-5", shown ? "bg-brand-50 ring-brand-200" : "bg-amber-50 ring-amber-200")}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">Admin mode · {shown ? "On" : "Off"}</p>
        <p className="text-sm text-muted">
          {shown ? "New bookings wait here, by car type, for you to assign." : "New bookings go straight to chauffeurs of each car type. You can still assign any waiting one."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-label="Admin mode"
        disabled={pending}
        onClick={flip}
        className={cn(
          "relative inline-flex h-9 w-16 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60",
          shown ? "bg-brand-600" : "bg-stone-300",
        )}
      >
        <span className={cn("inline-block size-7 rounded-full bg-white shadow transition-transform", shown ? "translate-x-8" : "translate-x-1")} />
      </button>
    </div>
  );
}
