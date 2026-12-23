"use client";

import { useEffect, useState } from "react";
import { Signal } from "@/components/Signal";
import { bearingDeg, haversineKm } from "@/lib/geo";
import { PingMeter } from "@/lib/signal";
import { SpeedFilter } from "@/lib/speed-filter";

/** how often to report: every GPS reading while driving (phones give about one a second), rarely while parked */
const MOVING_MS = 900;
const PARKED_MS = 20_000;
/** km/h above which the phone counts as driving */
const MOVING_KMH = 4;

type Fix = { lat: number; lng: number; speed: number; heading: number | null; at: number };

/** Sends the chauffeur's position to the team while they're online. Works only while the page is open on screen. */
export function LocationShare() {
  const [blocked, setBlocked] = useState(false);
  const [ping, setPing] = useState<number | null | undefined>(undefined); // undefined = nothing sent yet

  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let latest: Fix | null = null;
    let anchor: Fix | null = null; // last point the phone clearly moved from
    let sentAt = 0;
    let sentSpeed = 0;
    let sending = false;
    const meter = new PingMeter();
    const filter = new SpeedFilter();
    let derived = { speed: 0, at: 0 };
    const send = () => {
      // one at a time: on a slow network the next report carries the newest position instead of queueing old ones
      if (!latest || sending) return;
      // no new reading for a while means the car is standing still
      const speed = Date.now() - latest.at > 5_000 ? 0 : latest.speed;
      // the report right after a drive counts as moving too, so the map shows the stop at once
      const moving = speed > MOVING_KMH || sentSpeed > MOVING_KMH;
      if (Date.now() - sentAt < (moving ? MOVING_MS : PARKED_MS)) return;
      sentAt = Date.now();
      sentSpeed = speed;
      sending = true;
      const body = JSON.stringify({ lat: latest.lat, lng: latest.lng, speed, heading: latest.heading, netMs: meter.value });
      const began = performance.now();
      fetch("/api/driver/location", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(6_000) })
        .then(async (res) => {
          const total = performance.now() - began;
          setPing(meter.add(total, (await res.json()).took));
        })
        .catch(() => setPing(null))
        .finally(() => {
          sending = false;
        });
    };
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const here = { lat: coords.latitude, lng: coords.longitude };
        // many browsers leave speed and heading empty: work them out from how far the phone moved
        const km = anchor ? haversineKm(anchor, here) : 0;
        const moved = km * 1000 > Math.max(10, coords.accuracy / 2);
        if (anchor && moved) derived = { speed: km / (Math.max(1000, timestamp - anchor.at) / 3_600_000), at: Date.now() };
        else if (Date.now() - derived.at > 5_000) derived.speed = 0; // hasn't covered 10 m in 5 s: standing
        const speed = filter.add(Math.min(coords.speed != null ? coords.speed * 3.6 : derived.speed, 250), timestamp);
        let heading = latest?.heading ?? null;
        if (coords.heading != null && !Number.isNaN(coords.heading) && speed > MOVING_KMH) heading = coords.heading;
        else if (anchor && moved) heading = bearingDeg(anchor, here);
        latest = { ...here, speed, heading, at: Date.now() };
        if (!anchor || moved) anchor = { ...latest, at: timestamp };
        setBlocked(false);
        send();
      },
      (e) => setBlocked(e.code === e.PERMISSION_DENIED),
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    // a parked phone may report no new fix, so keep checking
    const timer = setInterval(send, 1_000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, []);

  return (
    <p className={`mb-3 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs ${blocked ? "bg-rose-100 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
      {blocked ? "Location is blocked. Allow it for this site so the team can see where you are." : "Your live location, speed and signal are shared with the goti team while you're active."}
      {!blocked && ping !== undefined && <Signal ms={ping} className="font-semibold" />}
    </p>
  );
}
