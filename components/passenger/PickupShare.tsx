"use client";

import { useState, useTransition } from "react";
import { getCurrentSpot, ROUGH_M } from "@/lib/current-location";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Alert, btn, inputCls } from "@/components/ui";
import { sharePickup } from "@/lib/actions/ride";
import { Icon } from "@/components/icons";

/** Passenger tells the driver exactly where they're waiting. One-time location only, never tracked. */
export function PickupShare({ rideId, current, onSaved }: { rideId: string; current: { place: string | null; note: string | null; lat: number | null; lng: number | null }; onSaved: () => void }) {
  const [place, setPlace] = useState<PlaceValue | null>(null);
  const [note, setNote] = useState(current.note ?? "");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(current.lat != null && current.lng != null ? { lat: current.lat, lng: current.lng } : null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  async function locateOnce() {
    setLocating(true);
    setMsg(null);
    try {
      const s = await getCurrentSpot();
      setPin({ lat: s.lat, lng: s.lng });
      if (s.accuracy > ROUGH_M) setMsg({ error: `Your location is only approximate (about ${s.accuracy} m). Add a note so the chauffeur finds you.` });
    } catch (e) {
      setMsg({ error: e instanceof Error ? e.message : "Couldn't get your location. Describe the spot instead." });
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Currently: <b className="text-ink">{current.place ?? "Pickup point"}</b>
        {current.note ? ` · ${current.note}` : ""}
      </p>
      <PlaceInput value={place} onChange={setPlace} placeholder="Different spot? Search a place (optional)" dot="pickup" />
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Gate 3, next to Starbucks, white abaya" className={inputCls} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={locateOnce} disabled={locating} className={btn("secondary", "sm")}>
          <Icon name="locate" size={16} /> {locating ? "Locating…" : pin ? "Pin added. Update" : "Share my current spot once"}
        </button>
      </div>
      <p className="text-[11px] text-muted">We don&apos;t track your live location. A pin is sent only when you tap the button.</p>
      {msg?.error && <Alert>{msg.error}</Alert>}
      {msg?.ok && <Alert tone="success">{msg.ok}</Alert>}
      <button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await sharePickup(rideId, { placeId: place?.id ?? null, note, lat: pin?.lat ?? null, lng: pin?.lng ?? null });
            setMsg(r);
            if (r?.ok) onSaved();
          })
        }
        className={`${btn("primary")} w-full`}
      >
        Send pickup spot to chauffeur
      </button>
    </div>
  );
}
