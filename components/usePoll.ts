"use client";

import { play } from "@/components/feedback/sound";
import { useCallback, useEffect, useRef, useState } from "react";

/** Fetch JSON now and every `ms` while the tab is visible. No websockets, no GPS. */
export function usePoll<T>(url: string | null, ms = 4000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!url) return;
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      if (!alive.current) return;
      if (!res.ok) setError(json.error ?? "Error");
      else {
        setData(json);
        setError(null);
      }
    } catch {
      if (alive.current) setError("Connection problem. Retrying…");
    }
  }, [url]);

  useEffect(() => {
    alive.current = true;
    let stopped = false;
    async function tick() {
      if (document.visibilityState === "visible") await load();
      if (!stopped) timer.current = setTimeout(tick, ms);
    }
    tick();
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, ms]);

  return { data, error, refresh: load };
}

/** Kept for older call sites; plays the shared notification sound. */
export function chime() {
  play("notify");
}
