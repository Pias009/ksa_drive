"use client";

import { useEffect, useState, useTransition } from "react";
import { Spinner } from "@/components/forms";
import { toast } from "@/components/feedback/feedback";
import { Icon } from "@/components/icons";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import type { PassengerView } from "@/components/ride/types";
import { btn, Card } from "@/components/ui";
import { cancelExtension, quoteExtension, requestExtension } from "@/lib/actions/ride";
import type { ExtensionInput } from "@/lib/ride-extension";
import { cn, sar } from "@/lib/utils";

type Kind = "HOURS" | "STOP" | "WAIT";

/**
 * "Extend trip" for the passenger while the trip is on: more hours (hourly bookings), or an extra stop / extra
 * waiting time (other trips). Shows the price first; the chauffeur accepts or declines on their screen.
 */
export function ExtendTrip({ r, onChange }: { r: PassengerView; onChange: () => void }) {
  const ext = r.extend;
  const pendingReq = r.extensions.find((e) => e.status === "PENDING") ?? null;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(ext?.hourly ? "HOURS" : "STOP");
  const [hours, setHours] = useState(1);
  const [minutes, setMinutes] = useState<number>(ext?.waitOptions[1] ?? 30);
  const [place, setPlace] = useState<PlaceValue | null>(null);
  const [price, setPrice] = useState<{ amount: number; error?: string } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [busy, start] = useTransition();

  const input: ExtensionInput | null = kind === "HOURS" ? { kind, hours } : kind === "WAIT" ? { kind, minutes } : place ? { kind, placeId: place.id } : null;
  const inputKey = JSON.stringify(input);

  // live price preview (same rates as the booking)
  useEffect(() => {
    if (!open || !input || pendingReq) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuoting(true);
    quoteExtension(r.id, input).then((res) => {
      if (!live) return;
      setPrice(res.error ? { amount: 0, error: res.error } : { amount: res.amount ?? 0 });
      setQuoting(false);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inputKey, r.id, Boolean(pendingReq)]);

  if (!ext) return null;
  const maxMore = Math.max(0, ext.maxHours - ext.hoursBooked);
  const accepted = r.extensions.filter((e) => e.status === "ACCEPTED");

  const send = () =>
    input &&
    start(async () => {
      const res = await requestExtension(r.id, input);
      if (res?.error) toast.error(res.error);
      else {
        toast({ title: res?.ok ?? "Request sent", tone: "success" });
        setOpen(false);
        setPlace(null);
      }
      onChange();
    });

  const takeBack = () =>
    start(async () => {
      const res = await cancelExtension(r.id);
      if (res?.error) toast.error(res.error);
      onChange();
    });

  const kinds: { k: Kind; label: string; icon: string; show: boolean }[] = [
    { k: "HOURS", label: "More hours", icon: "clock", show: ext.hourly && maxMore > 0 },
    { k: "STOP", label: "Extra stop", icon: "pin", show: !ext.hourly && ext.canAddStop },
    { k: "WAIT", label: "Extra waiting", icon: "history", show: !ext.hourly },
  ];
  const available = kinds.filter((x) => x.show);

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold">Extend your trip</p>
          <p className="text-xs text-muted">{ext.hourly ? `Booked ${ext.hoursBooked} h. Add hours at the same hourly rate.` : "Add a stop or waiting time, at the same rates as your booking."}</p>
        </div>
        {!open && !pendingReq && available.length > 0 && (
          <button type="button" onClick={() => setOpen(true)} className={btn("secondary", "sm")}>
            <Icon name="plus" size={16} /> Extend
          </button>
        )}
      </div>

      {accepted.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {accepted.map((e) => (
            <li key={e.id} className="flex justify-between gap-2">
              <span className="flex items-center gap-1"><Icon name="check" size={14} /> {e.label}</span>
              <span className="font-semibold tabular-nums">+{sar(e.amount)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-2 border-t border-emerald-200 pt-1 text-xs">
            <span>Added to your fare (cash at the end)</span>
            <span className="font-semibold tabular-nums">{sar(r.extensionsTotal)}</span>
          </li>
        </ul>
      )}

      {pendingReq && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="flex items-center gap-2">
            <Spinner className="size-4" /> {pendingReq.label} · {sar(pendingReq.amount)} · waiting for your chauffeur
          </span>
          <button type="button" onClick={takeBack} disabled={busy} className="shrink-0 text-xs font-semibold underline">
            Cancel
          </button>
        </div>
      )}

      {open && !pendingReq && (
        <div className="mt-4 space-y-4">
          {available.length > 1 && (
            <div className="grid grid-cols-2 gap-2" role="tablist">
              {available.map((x) => (
                <button
                  key={x.k}
                  type="button"
                  role="tab"
                  aria-selected={kind === x.k}
                  onClick={() => setKind(x.k)}
                  className={cn("flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold ring-1 transition", kind === x.k ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line hover:ring-brand-300")}
                >
                  <Icon name={x.icon as "clock"} size={16} /> {x.label}
                </button>
              ))}
            </div>
          )}

          {kind === "HOURS" && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-cream px-4 py-3">
              <span className="text-sm font-medium">Extra hours</span>
              <div className="flex items-center gap-3">
                <button type="button" aria-label="Fewer hours" onClick={() => setHours((h) => Math.max(1, h - 1))} disabled={hours <= 1} className="grid size-10 place-items-center rounded-full bg-white text-lg font-semibold ring-1 ring-line disabled:opacity-40">−</button>
                <span className="w-10 text-center text-lg font-semibold tabular-nums">{hours} h</span>
                <button type="button" aria-label="More hours" onClick={() => setHours((h) => Math.min(maxMore, h + 1))} disabled={hours >= maxMore} className="grid size-10 place-items-center rounded-full bg-white text-lg font-semibold ring-1 ring-line disabled:opacity-40">+</button>
              </div>
            </div>
          )}

          {kind === "STOP" && (
            <div>
              <PlaceInput value={place} onChange={setPlace} cityId={ext.cityId} dot="stop" placeholder="Where do you want to stop?" ariaLabel="Extra stop" allowCreate={false} />
              <p className="mt-1.5 text-xs text-muted">Added just before your drop-off.</p>
            </div>
          )}

          {kind === "WAIT" && (
            <div className="grid grid-cols-4 gap-2">
              {ext.waitOptions.map((m) => (
                <button key={m} type="button" onClick={() => setMinutes(m)} className={cn("h-11 rounded-xl text-sm font-semibold ring-1", minutes === m ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>
                  {m} min
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 text-sm">
            <span className="text-brand-800">Extra cost</span>
            <span className="font-semibold tabular-nums text-brand-900">
              {!input ? "Choose a place" : quoting ? <Spinner className="size-4" /> : price?.error ? "-" : `${sar(price?.amount ?? 0)}${r.metered && input.kind === "STOP" ? " + km driven" : ""}`}
            </span>
          </div>
          {price?.error && input && !quoting && <p className="text-sm text-rose-700">{price.error}</p>}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setOpen(false)} className={btn("ghost")}>Close</button>
            <button type="button" onClick={send} disabled={!input || quoting || busy || Boolean(price?.error)} className={btn("primary")}>
              {busy ? <Spinner className="size-4" /> : "Ask chauffeur"}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
