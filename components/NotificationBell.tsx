"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast, type Tone } from "@/components/feedback/feedback";
import type { SoundName } from "@/components/feedback/sound";
import { usePoll } from "@/components/usePoll";
import { useTimings } from "@/components/useTimings";
import { cn, timeAgo } from "@/lib/utils";

type N = { id: string; title: string; body: string; url: string | null; read: boolean; createdAt: string; type: string };

/** Pick popup colour + sound from the notification type. */
function feel(type: string): { tone: Tone; sound: SoundName } {
  if (type === "DEV_ALERT_CRITICAL") return { tone: "error", sound: "error" };
  if (type === "DEV_ALERT_WARN") return { tone: "warn", sound: "arrived" };
  if (type === "NEW_ASSIGNMENT") return { tone: "ride", sound: "ride" };
  if (type === "DRIVER_ARRIVED" || type === "PICKUP_CODE" || type === "CODE_ALERT") return { tone: "warn", sound: "arrived" };
  if (type === "RIDE_COMPLETED") return { tone: "success", sound: "complete" };
  if (/CANCELLED|EXPIRED|REJECTED|REMOVED/.test(type)) return { tone: "error", sound: "error" };
  if (/CONFIRMED|APPROVED|ASSIGNED|STARTED|RESOLVED/.test(type)) return { tone: "success", sound: "success" };
  return { tone: "info", sound: "notify" };
}

/**
 * Polls notifications. New ones show as an in-app toast, a browser notification
 * (if allowed) and a chime. Works on any device without push services.
 */
export function NotificationBell({ userId, scope }: { userId: string; scope: "admin" | "app" }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);
  const { bellPollSec } = useTimings();
  const { data: polled, refresh } = usePoll<{ userId: string; items: N[]; unread: number }>(`/api/notifications?scope=${scope}`, bellPollSec * 1000);
  // One browser holds one login. If another tab logged in as someone else, this page was opened for a different
  // account: never show that account's popups here; reload so the page matches who is logged in now.
  const otherAccount = Boolean(polled && polled.userId !== userId);
  const data = otherAccount ? undefined : polled;
  useEffect(() => {
    if (otherAccount) window.location.reload();
  }, [otherAccount]);
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const seen = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPerm("Notification" in window ? Notification.permission : "unsupported");
  }, []);

  useEffect(() => {
    if (!data) return;
    if (seen.current === null) {
      seen.current = new Set(data.items.map((n) => n.id));
      return;
    }
    const fresh = data.items.filter((n) => !seen.current!.has(n.id));
    if (fresh.length === 0) return;
    fresh.forEach((n) => seen.current!.add(n.id));
    // On the page the notification points to, that page shows its own popup.
    fresh.filter((n) => n.url !== pathRef.current).slice(0, 3).forEach((n, i) => {
      const f = feel(n.type);
      // Only the first popup plays a sound so a burst doesn't get noisy.
      toast({ id: n.id, title: n.title, body: n.body, url: n.url, tone: f.tone, sound: i === 0 ? f.sound : false });
    });
    if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
      for (const n of fresh.slice(0, 3)) {
        const bn = new Notification(n.title, { body: n.body, icon: "/brand/mark.svg", tag: n.id });
        bn.onclick = () => {
          window.focus();
          if (n.url) router.push(n.url);
        };
      }
    }
    router.refresh();
  }, [data, router]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, []);

  async function markAll() {
    await fetch(`/api/notifications?scope=${scope}`, { method: "POST", body: "{}" });
    refresh();
  }

  const unread = data?.unread ?? 0;

  return (
    <>
      <div ref={box} className="relative">
        <button
          onClick={() => {
            setOpen(!open);
            if (!open && unread) markAll();
          }}
          className="relative flex size-11 items-center justify-center rounded-full text-brand-700 transition hover:bg-brand-50 active:scale-95"
          aria-expanded={open}
          aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
        {open && (
          <div className="otg-toast fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-40 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-line sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[22rem]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold">Notifications</p>
              {perm === "default" && (
                <button onClick={() => Notification.requestPermission().then(setPerm)} className="min-h-9 rounded-lg px-2 text-xs font-medium text-brand-700 hover:bg-brand-50">
                  Enable alerts
                </button>
              )}
            </div>
            <div className="max-h-[min(24rem,65dvh)] overflow-auto overscroll-contain">
              {(data?.items ?? []).length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">No notifications yet.</p>}
              {(data?.items ?? []).map((n) => (
                <Link
                  key={n.id}
                  href={n.url ?? "#"}
                  onClick={() => setOpen(false)}
                  className={cn("block border-b border-line/60 px-4 py-3 last:border-0 hover:bg-cream", !n.read && "bg-brand-50/50")}
                >
                  <p className="text-sm font-medium text-ink">{n.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{n.body}</p>
                  <p className="mt-1 text-[11px] text-stone-400">{timeAgo(n.createdAt)}</p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

    </>
  );
}
