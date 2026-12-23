"use client";

import { useEffect, useState } from "react";

const EVERY_MS = 20_000;

/** Sends the chauffeur's position to the team while they're online. Works only while the page is open on screen. */
export function LocationShare() {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let latest: { lat: number; lng: number } | null = null;
    let sentAt = 0;
    const send = () => {
      if (!latest) return;
      sentAt = Date.now();
      fetch("/api/driver/location", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(latest) }).catch(() => {});
    };
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        latest = { lat: p.coords.latitude, lng: p.coords.longitude };
        setBlocked(false);
        if (Date.now() - sentAt >= EVERY_MS) send();
      },
      (e) => setBlocked(e.code === e.PERMISSION_DENIED),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    // a parked phone may report no new fix, so repeat the last one
    const timer = setInterval(() => {
      if (Date.now() - sentAt >= EVERY_MS) send();
    }, 5_000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, []);

  return (
    <p className={`mb-3 rounded-xl px-3 py-2 text-xs ${blocked ? "bg-rose-100 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
      {blocked ? "Location is blocked. Allow it for this site so the team can see where you are." : "Your live location is shared with the goti team while you're active."}
    </p>
  );
}
