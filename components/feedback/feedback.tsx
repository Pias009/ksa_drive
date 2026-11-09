"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { installAudioUnlock, play, type SoundName } from "@/components/feedback/sound";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/*  Store: callable from anywhere (no context needed)                  */
/* ------------------------------------------------------------------ */

export type Tone = "success" | "error" | "info" | "warn" | "ride";

export type ToastInput = {
  title: string;
  body?: string;
  tone?: Tone;
  url?: string | null;
  /** ms; 0 = stays until dismissed */
  duration?: number;
  /** false = silent; default picks a sound from the tone */
  sound?: SoundName | false;
  id?: string;
};
type ToastItem = Required<Pick<ToastInput, "title" | "tone" | "duration">> & ToastInput & { id: string };

export type ConfirmInput = {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  icon?: string;
};
type ConfirmItem = ConfirmInput & { resolve: (ok: boolean) => void };

type State = { toasts: ToastItem[]; confirm: ConfirmItem | null };
let state: State = { toasts: [], confirm: null };
const subs = new Set<() => void>();
const emit = (next: Partial<State>) => {
  state = { ...state, ...next };
  subs.forEach((s) => s());
};
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
const EMPTY: State = { toasts: [], confirm: null };

const TONE_SOUND: Record<Tone, SoundName> = { success: "success", error: "error", info: "notify", warn: "notify", ride: "ride" };
let seq = 0;

/** Show a popup toast at the top of the screen (with sound + vibration). */
export function toast(t: ToastInput | string) {
  const input = typeof t === "string" ? { title: t } : t;
  const tone = input.tone ?? "info";
  const item: ToastItem = { duration: tone === "ride" ? 12000 : tone === "error" ? 6000 : 4500, ...input, tone, id: input.id ?? `t${++seq}` };
  if (state.toasts.some((x) => x.id === item.id)) return item.id;
  if (input.sound !== false) play(input.sound ?? TONE_SOUND[tone]);
  emit({ toasts: [item, ...state.toasts].slice(0, 4) });
  return item.id;
}
toast.success = (title: string, body?: string) => toast({ title, body, tone: "success" });
toast.error = (title: string, body?: string) => toast({ title, body, tone: "error" });
toast.info = (title: string, body?: string) => toast({ title, body, tone: "info" });

export function dismissToast(id: string) {
  emit({ toasts: state.toasts.filter((t) => t.id !== id) });
}

/** Bottom-sheet confirm dialog (centered on desktop). Resolves true/false. */
export function confirmSheet(c: ConfirmInput): Promise<boolean> {
  state.confirm?.resolve(false);
  play("pop");
  return new Promise((resolve) => emit({ confirm: { ...c, resolve } }));
}

/* ------------------------------------------------------------------ */
/*  Host: mount once in the root layout                                */
/* ------------------------------------------------------------------ */

export function FeedbackHost() {
  const s = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  useEffect(() => installAudioUnlock(), []);
  return (
    <>
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[2000] flex flex-col items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:items-end sm:px-5"
        aria-live="polite"
        aria-atomic="false"
      >
        {s.toasts.map((t) => (
          <ToastCard key={t.id} t={t} />
        ))}
      </div>
      {s.confirm && <ConfirmDialog c={s.confirm} />}
    </>
  );
}

const TONE_STYLE: Record<Tone, { icon: string; dot: string }> = {
  success: { icon: "check", dot: "bg-emerald-500 text-white" },
  error: { icon: "alert", dot: "bg-rose-500 text-white" },
  info: { icon: "bell", dot: "bg-[#12807F] text-white" },
  warn: { icon: "alert", dot: "bg-amber-400 text-black" },
  ride: { icon: "car", dot: "bg-violet-500 text-white" },
};

function ToastCard({ t }: { t: ToastItem }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [dy, setDy] = useState(0);
  const startY = useRef<number | null>(null);
  const style = TONE_STYLE[t.tone];

  const close = () => {
    setLeaving(true);
    setTimeout(() => dismissToast(t.id), 180);
  };

  useEffect(() => {
    if (!t.duration) return;
    const timer = setTimeout(close, t.duration);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.id, t.duration]);

  return (
    <div
      role={t.tone === "error" ? "alert" : "status"}
      onPointerDown={(e) => (startY.current = e.clientY)}
      onPointerMove={(e) => startY.current != null && setDy(Math.min(0, e.clientY - startY.current))}
      onPointerUp={() => {
        if (dy < -30) close();
        setDy(0);
        startY.current = null;
      }}
      onPointerCancel={() => {
        setDy(0);
        startY.current = null;
      }}
      style={dy ? { transform: `translateY(${dy}px)`, opacity: 1 + dy / 120 } : undefined}
      className={cn(
        "otg-toast pointer-events-auto flex w-full max-w-md touch-pan-x items-start gap-3 rounded-2xl bg-[#1c1c1e]/95 p-3 pr-2 text-white shadow-[0_12px_40px_rgb(0_0_0/0.35)] ring-1 ring-white/10 backdrop-blur-xl",
        t.tone === "ride" && "ring-2 ring-violet-400/70",
        leaving && "otg-toast-out",
      )}
    >
      <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full", style.dot, t.tone === "ride" && "animate-pulse")}>
        <Icon name={style.icon} size={18} />
      </span>
      <button
        type="button"
        className="min-w-0 flex-1 py-0.5 text-left"
        onClick={() => {
          if (t.url) router.push(t.url);
          close();
        }}
      >
        <p className="text-[15px] font-semibold leading-snug">{t.title}</p>
        {t.body && <p className="mt-0.5 text-[13px] leading-snug text-white/70">{t.body}</p>}
        {t.url && <p className="mt-1 text-xs font-medium text-[#5fd3cf]">Tap to open</p>}
      </button>
      <button type="button" onClick={close} aria-label="Dismiss" className="flex size-11 shrink-0 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white">
        <Icon name="x" size={18} />
      </button>
    </div>
  );
}

function ConfirmDialog({ c }: { c: ConfirmItem }) {
  const [leaving, setLeaving] = useState(false);
  const okRef = useRef<HTMLButtonElement>(null);
  const [dark] = useState(() => typeof document !== "undefined" && Boolean(document.querySelector(".theme-dark")));

  const done = (ok: boolean) => {
    if (leaving) return;
    setLeaving(true);
    play(ok ? "tap" : "tap");
    setTimeout(() => {
      c.resolve(ok);
      emit({ confirm: null });
    }, 180);
  };

  useEffect(() => {
    okRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && done(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const danger = c.tone === "danger";
  return (
    <div className={cn("fixed inset-0 z-[1900] flex items-end justify-center sm:items-center sm:p-6", leaving && "otg-sheet-leaving")}>
      <button type="button" aria-label="Close" onClick={() => done(false)} className="otg-backdrop absolute inset-0 bg-black/60 backdrop-blur-[2px]" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="otg-confirm-title"
        className={cn(
          "otg-sheet relative w-full max-w-md rounded-t-[28px] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl sm:pb-5 sm:pt-5",
          dark ? "bg-[#1c1c1e] text-white" : "bg-white text-ink",
        )}
      >
        <span className={cn("mx-auto mb-4 block h-1.5 w-10 rounded-full sm:hidden", dark ? "bg-white/20" : "bg-stone-300")} />
        <div className="flex items-start gap-4">
          <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl", danger ? "bg-rose-500/15 text-rose-500" : "bg-[#12807F]/15 text-[#12807F]", dark && !danger && "text-[#5fd3cf]")}>
            <Icon name={c.icon ?? (danger ? "alert" : "info")} size={24} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id="otg-confirm-title" className="text-lg font-semibold leading-snug">{c.title}</h2>
            {c.body && <div className={cn("mt-1 text-sm", dark ? "text-white/65" : "text-muted")}>{c.body}</div>}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => done(false)} className={cn("h-12 rounded-2xl text-[15px] font-semibold transition active:scale-[0.97]", dark ? "bg-white/10 text-white hover:bg-white/15" : "bg-stone-100 text-ink hover:bg-stone-200")}>
            {c.cancelLabel ?? "Cancel"}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => done(true)}
            className={cn("h-12 rounded-2xl text-[15px] font-semibold text-white transition active:scale-[0.97]", danger ? "bg-rose-600 hover:bg-rose-700" : "bg-[#0b6466] hover:bg-[#084a4c]")}
          >
            {c.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
