"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { chime, usePoll } from "@/components/usePoll";
import { cn, timeAgo } from "@/lib/utils";

type N = { id: string; title: string; body: string; url: string | null; read: boolean; createdAt: string; type: string };

/**
 * Polls notifications. New ones show as an in-app toast, a browser notification
 * (if allowed) and a chime. Works on any device without push services.
 */
export function NotificationBell() {
  const router = useRouter();
  const { data, refresh } = usePoll<{ items: N[]; unread: number }>("/api/notifications", 5000);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<N[]>([]);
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
    setToasts((t) => [...fresh.slice(0, 3), ...t].slice(0, 4));
    chime();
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
    if (toasts.length === 0) return;
    const t = setTimeout(() => setToasts((x) => x.slice(0, -1)), 7000);
    return () => clearTimeout(t);
  }, [toasts]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function markAll() {
    await fetch("/api/notifications", { method: "POST", body: "{}" });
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
          className="relative flex size-10 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
        {open && (
          <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-line">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold">Notifications</p>
              {perm === "default" && (
                <button onClick={() => Notification.requestPermission().then(setPerm)} className="text-xs font-medium text-brand-700 hover:underline">
                  Enable alerts
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-auto">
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

      <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setToasts((x) => x.filter((y) => y.id !== t.id));
              if (t.url) router.push(t.url);
            }}
            className="animate-fade-up pointer-events-auto w-full max-w-md rounded-2xl bg-brand-800 px-4 py-3 text-left text-white shadow-2xl"
          >
            <p className="text-sm font-semibold">{t.title}</p>
            <p className="mt-0.5 text-xs text-white/80">{t.body}</p>
          </button>
        ))}
      </div>
    </>
  );
}
