"use client";

import { useEffect, useState } from "react";
import { DEFAULT_TIMINGS } from "@/lib/timings";
import type { GpsProblem } from "@/lib/gps-status";

/** No position and no error after this long: usually the "allow location?" question was never answered. */
const NO_ANSWER_MS = 8_000;

/** A speed measured longer ago than this is left out: the server then sees the car hasn't moved. */
const SPEED_OLD_MS = 10_000;

type Report = { lat: number; lng: number; acc: number; speed: number | null; heading: number | null } | { problem: GpsProblem };

/**
 * Sends the chauffeur's position to the team (and the passenger of their current booking) while they're online, or the
 * reason it can't be read, so the dev panel can show what is wrong. Works only while the page is open on screen.
 */
export function LocationShare() {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let everyMs = DEFAULT_TIMINGS.gpsEverySec * 1000; // the server's answer carries the dev panel's value
    let latest: Report | null = null;
    let sentAt = 0;
    let fixAt = 0;
    const startedAt = Date.now();
    const send = () => {
      if (!latest) return;
      sentAt = Date.now();
      const body = "problem" in latest || Date.now() - fixAt <= SPEED_OLD_MS ? latest : { ...latest, speed: null, heading: null };
      fetch("/api/driver/location", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, src: "web" }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (typeof d?.everySec === "number") everyMs = d.everySec * 1000;
        })
        .catch(() => {});
    };
    const report = (next: Report) => {
      // a new problem, or the end of one, is sent at once; the rest at the set pace
      const before = latest && "problem" in latest ? latest.problem : null;
      const after = "problem" in next ? next.problem : null;
      latest = next;
      if (before !== after || Date.now() - sentAt >= everyMs) send();
    };
    // a parked phone may report no new fix, so repeat the last report
    const timer = setInterval(() => {
      if (!latest && Date.now() - startedAt >= NO_ANSWER_MS) report({ problem: "NO_ANSWER" });
      else if (Date.now() - sentAt >= everyMs) send();
    }, 1_000);

    if (!("geolocation" in navigator)) {
      report({ problem: "UNSUPPORTED" });
      return () => clearInterval(timer);
    }
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        setBlocked(false);
        fixAt = Date.now();
        report({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed, heading: p.coords.heading });
      },
      (e) => {
        const denied = e.code === e.PERMISSION_DENIED;
        setBlocked(denied);
        report({ problem: denied ? "BLOCKED" : "NO_SIGNAL" });
      },
      { enableHighAccuracy: true, maximumAge: 2_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, []);

  return (
    <p className={`mb-3 rounded-xl px-3 py-2 text-xs ${blocked ? "bg-rose-100 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
      {blocked ? "Location is blocked. Allow it for this site so the team and your passenger can see where you are." : "Your live location is shared with the goti team while you're active, and with your passenger from 2 hours before pickup. Keep this page open."}
    </p>
  );
}
