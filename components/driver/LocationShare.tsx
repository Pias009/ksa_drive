"use client";

import { useEffect, useState } from "react";
import { Signal } from "@/components/Signal";
import { bearing, haversineKm } from "@/lib/geo";
import type { GpsProblem } from "@/lib/gps-status";
import { inApp } from "@/lib/in-app";
import { PingMeter } from "@/lib/signal";
import { SpeedFilter } from "@/lib/speed-filter";
import { DEFAULT_TIMINGS } from "@/lib/timings";

/** while driving, every GPS reading is reported (phones give about one a second); standing still, at the dev panel's pace */
const MOVING_MS = 900;
/** km/h above which the phone counts as driving */
const MOVING_KMH = 4;
/** No position and no error after this long: usually the "allow location?" question was never answered. */
const NO_ANSWER_MS = 8_000;

type Fix = { lat: number; lng: number; acc: number; kmh: number; heading: number | null; at: number };

/**
 * Sends the chauffeur's position to the team (and the passenger of their current booking) while they're online, or the
 * reason it can't be read, so the dev panel can show what is wrong. Works only while the page is open on screen.
 */
export function LocationShare() {
  const [blocked, setBlocked] = useState(false);
  const [ping, setPing] = useState<number | null | undefined>(undefined); // undefined = nothing sent yet

  useEffect(() => {
    if (inApp()) return; // the app sends the position itself, also in the background
    let everyMs = DEFAULT_TIMINGS.gpsEverySec * 1000; // the server's answer carries the dev panel's value
    let latest: Fix | null = null;
    let problem: GpsProblem | null = null;
    let anchor: { lat: number; lng: number; at: number } | null = null; // last point the phone clearly moved from
    let derived = { kmh: 0, at: 0 };
    let sentAt = 0;
    let sentKmh = 0;
    let sentProblem: GpsProblem | null = null;
    let sending = false;
    const startedAt = Date.now();
    const meter = new PingMeter();
    const filter = new SpeedFilter();

    const send = () => {
      // one at a time: on a slow network the next report carries the newest position instead of queueing old ones
      if (sending || (!latest && !problem)) return;
      // no new reading for a while means the car is standing still
      const kmh = !latest || problem || Date.now() - latest.at > 5_000 ? 0 : latest.kmh;
      // the report right after a drive counts as moving too, so the map shows the stop at once
      const moving = kmh > MOVING_KMH || sentKmh > MOVING_KMH;
      // a new problem, or the end of one, is sent at once
      if (problem === sentProblem && Date.now() - sentAt < (moving ? MOVING_MS : everyMs)) return;
      const body = problem ? { problem } : { lat: latest!.lat, lng: latest!.lng, acc: latest!.acc, kmh, heading: latest!.heading, netMs: meter.value };
      sentAt = Date.now();
      sentKmh = kmh;
      sentProblem = problem;
      sending = true;
      const began = performance.now();
      fetch("/api/driver/location", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, src: "web" }), signal: AbortSignal.timeout(6_000) })
        .then(async (res) => {
          const total = performance.now() - began;
          const answer = await res.json();
          setPing(meter.add(total, answer.took));
          if (typeof answer.everySec === "number") everyMs = answer.everySec * 1000;
        })
        .catch(() => setPing(null))
        .finally(() => {
          sending = false;
        });
    };
    const timer = setInterval(() => {
      if (!latest && !problem && Date.now() - startedAt >= NO_ANSWER_MS) problem = "NO_ANSWER";
      send();
    }, 1_000);

    if (!("geolocation" in navigator)) {
      problem = "UNSUPPORTED";
      send();
      return () => clearInterval(timer);
    }
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const here = { lat: coords.latitude, lng: coords.longitude };
        // many browsers leave speed and heading empty: work them out from how far the phone moved
        const km = anchor ? haversineKm(anchor, here) : 0;
        const moved = km * 1000 > Math.max(10, coords.accuracy / 2);
        if (anchor && moved) derived = { kmh: km / (Math.max(1000, timestamp - anchor.at) / 3_600_000), at: Date.now() };
        else if (Date.now() - derived.at > 5_000) derived.kmh = 0; // hasn't covered 10 m in 5 s: standing
        const kmh = filter.add(Math.min(coords.speed != null ? coords.speed * 3.6 : derived.kmh, 200), timestamp);
        let heading = latest?.heading ?? null;
        if (coords.heading != null && !Number.isNaN(coords.heading) && kmh > MOVING_KMH) heading = coords.heading;
        else if (anchor && moved) heading = bearing(anchor, here);
        latest = { ...here, acc: coords.accuracy, kmh, heading, at: Date.now() };
        if (!anchor || moved) anchor = { ...here, at: timestamp };
        problem = null;
        setBlocked(false);
        send();
      },
      (e) => {
        const denied = e.code === e.PERMISSION_DENIED;
        setBlocked(denied);
        problem = denied ? "BLOCKED" : "NO_SIGNAL";
        send();
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, []);

  return (
    <p className={`app-hide mb-3 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs ${blocked ? "bg-rose-100 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
      {blocked
        ? "Location is blocked. Allow it for this site so the team and your passenger can see where you are."
        : "Your live location, speed and signal are shared with the goti team while you're active, and your location with your passenger from 2 hours before pickup. Keep this page open."}
      {!blocked && ping !== undefined && <Signal ms={ping} className="font-semibold" />}
    </p>
  );
}
