"use client";

import { useSyncExternalStore } from "react";
import { cleanTimings, DEFAULT_TIMINGS, TIMING_KEYS, type Timings } from "@/lib/timings";

// The dev panel's delays in the browser. One small request a minute for the whole page, however many parts use it.
// The last values are remembered, so a new visit starts with them instead of the defaults.

const KEY = "goti_timings";
const REFRESH_MS = 60_000;

let value: Timings = DEFAULT_TIMINGS;
let loadedAt = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function set(next: Timings) {
  if (TIMING_KEYS.every((k) => next[k] === value[k])) return; // same values: don't re-render anything
  value = next;
  listeners.forEach((fn) => fn());
}

async function load() {
  if (document.visibilityState !== "visible" || Date.now() - loadedAt < REFRESH_MS / 2) return;
  loadedAt = Date.now();
  try {
    const res = await fetch("/api/config");
    if (!res.ok) return;
    set(cleanTimings(await res.json()));
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {} // offline: keep the values we have
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (listeners.size === 1) {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) set(cleanTimings(JSON.parse(saved)));
    } catch {}
    void load();
    timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size > 0) return;
    if (timer) clearInterval(timer);
    document.removeEventListener("visibilitychange", load);
  };
}

export function useTimings(): Timings {
  return useSyncExternalStore(subscribe, () => value, () => DEFAULT_TIMINGS);
}
