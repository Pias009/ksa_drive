"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoStacked } from "@/components/Logo";
import { useTimings } from "@/components/useTimings";
import { NAV_START } from "@/lib/nav-event";

/** Never cover the screen longer than this, e.g. when a page sends the person back to where they were. */
const GIVE_UP_MS = 10_000;

const isStaffPage = (path: string) => /^\/(admin|dev)(\/|$)/.test(path);

/**
 * The loading page between page changes. The next page loads behind it at full speed. When it appears and how long it
 * stays are set in the dev panel. Not used inside the admin and dev panels, where it would only slow the team down.
 */
export function RouteLoader() {
  const pathname = usePathname();
  const t = useTimings();
  const [visible, setVisible] = useState(false);
  const latest = useRef({ pathname, t });
  const shownAt = useRef(0);
  const timers = useRef<{ show?: ReturnType<typeof setTimeout>; hide?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    latest.current = { pathname, t };
  }, [pathname, t]);

  useEffect(() => {
    const active = timers.current;
    function onStart(e: Event) {
      const { pathname: from, t } = latest.current;
      const to = new URL((e as CustomEvent<string>).detail, window.location.href).pathname;
      clearTimeout(active.show);
      if (!t.loadingOn || to === from || isStaffPage(to)) return;
      // Always through a timer: this event fires inside the router's transition, and an update made there would wait
      // for the new page instead of showing now.
      active.show = setTimeout(() => {
        clearTimeout(active.hide);
        shownAt.current = Date.now();
        setVisible(true);
        active.hide = setTimeout(() => setVisible(false), GIVE_UP_MS);
      }, t.loadingDelayMs);
    }
    window.addEventListener(NAV_START, onStart);
    return () => {
      window.removeEventListener(NAV_START, onStart);
      clearTimeout(active.show);
      clearTimeout(active.hide);
    };
  }, []);

  // the new page is on screen
  useEffect(() => {
    const active = timers.current;
    clearTimeout(active.show);
    if (!shownAt.current) return;
    clearTimeout(active.hide);
    const left = latest.current.t.loadingMinMs - (Date.now() - shownAt.current);
    shownAt.current = 0;
    active.hide = setTimeout(() => setVisible(false), Math.max(0, left));
  }, [pathname]);

  if (!visible) return null;
  return (
    <div role="status" className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-cream">
      <LogoStacked className="w-32" />
      <span className="h-1 w-32 overflow-hidden rounded-full bg-brand-100">
        <span className="route-bar block h-full w-1/2 rounded-full bg-brand-600" />
      </span>
      <span className="sr-only">Loading page</span>
    </div>
  );
}
