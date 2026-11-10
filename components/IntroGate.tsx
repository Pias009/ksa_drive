"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LogoStacked } from "@/components/Logo";
import { Car, Skyline } from "@/components/Skyline";
import { BRAND } from "@/lib/constants";

const INTRO_MS = 5200;
const KEY = "otg_intro_seen";

/** Plays the branded intro once per session, then reveals the welcome screen. */
export function IntroGate({ children, videoSrc }: { children: ReactNode; videoSrc?: string | null }) {
  const isDev = process.env.NODE_ENV !== "production";
  const [phase, setPhase] = useState<"check" | "intro" | "leaving" | "done">(isDev ? "done" : "check");

  useEffect(() => {
    if (isDev) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(KEY) === "1";
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase(seen ? "done" : "intro");
  }, [isDev]);

  useEffect(() => {
    if (phase !== "intro" || videoSrc) return;
    const t = setTimeout(finish, INTRO_MS);
    return () => clearTimeout(t);
  }, [phase, videoSrc]);

  function finish() {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {}
    setPhase("leaving");
    setTimeout(() => setPhase("done"), 450);
  }

  if (phase === "check") return <div className="fixed inset-0 bg-cream" />;
  if (phase === "done") return <>{children}</>;

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden bg-cream transition-opacity duration-500 ${phase === "leaving" ? "opacity-0" : "opacity-100"}`}
      role="dialog"
      aria-label="goti.site intro"
    >
      <button
        onClick={finish}
        className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-10 rounded-full bg-white/80 px-4 py-2 text-sm font-medium text-brand-700 ring-1 ring-line backdrop-blur hover:bg-white"
      >
        Skip intro →
      </button>

      {videoSrc ? (
        <video src={videoSrc} autoPlay muted playsInline onEnded={finish} className="h-full w-full object-cover" />
      ) : (
        <>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-28">
            <LogoStacked animated className="w-40 sm:w-52" />
            <p className="intro-word mt-8 text-center text-lg font-medium text-brand-700 sm:text-xl" style={{ animationDelay: "2.9s" }}>
              {BRAND.tagline}
            </p>
            <p className="intro-word mt-2 text-center text-sm text-muted" style={{ animationDelay: "3.3s" }}>
              Riyadh · Jeddah · Makkah · Madinah · Dammam · and beyond
            </p>
          </div>
          <div className="intro-skyline absolute inset-x-0 bottom-0 h-40 sm:h-52">
            <Skyline className="h-full w-full" />
          </div>
          <div className="absolute inset-x-0 bottom-3 h-10 sm:bottom-4 sm:h-12">
            <div className="intro-car absolute bottom-0 left-0 h-full">
              <Car className="h-full w-auto drop-shadow" />
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-1 bg-brand-100">
            <div className="intro-progress h-full bg-brand-600" />
          </div>
        </>
      )}
    </div>
  );
}
