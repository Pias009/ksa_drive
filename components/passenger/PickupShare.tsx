"use client";

import { useState, useTransition } from "react";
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

  function locateOnce() {
    if (!("geolocation" in navigator)) return setMsg({ error: "Location isn't available on this device." });
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5 });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setMsg({ error: "Couldn't get your location. Describe the spot instead." });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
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
        {pin && (
          <a href={`https://www.google.com/maps?q=${pin.lat},${pin.lng}`} target="_blank" rel="noreferrer" className="text-xs text-brand-700 underline">
            Check on map
          </a>
        )}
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
