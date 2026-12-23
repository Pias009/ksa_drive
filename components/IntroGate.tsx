"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LogoStacked } from "@/components/Logo";
import { Icon } from "@/components/icons";
import { useTimings } from "@/components/useTimings";

const KEY = "otg_intro_seen";

/**
 * Plays the branded intro once per session over the welcome screen.
 * The welcome screen is always in the server HTML (fast first paint, no blank page while JS loads); the intro is an
 * overlay. A tiny inline script hides it before the first paint when it was already seen this session.
 */
export function IntroGate({ children, videoSrc }: { children: ReactNode; videoSrc?: string | null }) {
  const { introMs } = useTimings();
  const isDev = process.env.NODE_ENV !== "production";
  const [phase, setPhase] = useState<"intro" | "leaving" | "done">(isDev ? "done" : "intro");

  useEffect(() => {
    if (isDev) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(KEY) === "1";
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (seen) setPhase("done");
  }, [isDev]);

  useEffect(() => {
    if (phase !== "intro" || videoSrc || isDev) return;
    const t = setTimeout(finish, introMs);
    return () => clearTimeout(t);
  }, [phase, videoSrc, isDev, introMs]);

  function finish() {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {}
    setPhase("leaving");
    setTimeout(() => setPhase("done"), 450);
  }

  return (
    <>
      {children}
      {phase !== "done" && (
        <div
          id="otg-intro"
          suppressHydrationWarning
          className={`fixed inset-0 z-50 overflow-hidden bg-cream transition-opacity duration-500 ${phase === "leaving" ? "opacity-0" : "opacity-100"}`}
          role="dialog"
          aria-label="goti intro"
        >
          {/* runs during HTML parsing, before paint: skip the overlay for a repeat visit in this session */}
          <script
            dangerouslySetInnerHTML={{
              __html: `try{if(sessionStorage.getItem("${KEY}")==="1")document.getElementById("otg-intro").style.display="none"}catch(e){}`,
            }}
          />
          <button
            onClick={finish}
            aria-label="Skip intro"
            className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-10 grid size-11 place-items-center rounded-full bg-white/80 text-brand-700 ring-1 ring-line backdrop-blur hover:bg-white"
          >
            <Icon name="x" size={20} />
          </button>

          {videoSrc ? (
            <video src={videoSrc} autoPlay muted playsInline onEnded={finish} className="h-full w-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center px-6">
              <LogoStacked animated className="w-44 sm:w-56" />
            </div>
          )}
        </div>
      )}
    </>
  );
}
