"use client";

/**
 * Tiny synthesized sound kit (Web Audio, no audio files) + haptics.
 * One shared AudioContext, unlocked on the first user gesture (required by iOS/Android).
 * Mute preference is stored per device in localStorage.
 */

export type SoundName = "tap" | "success" | "error" | "notify" | "pop" | "ride" | "arrived" | "complete";

type Note = { f: number; at: number; dur: number; type?: OscillatorType; vol?: number; slideTo?: number };

const KIT: Record<SoundName, { notes: Note[]; vibrate?: number | number[] }> = {
  tap: { notes: [{ f: 1200, at: 0, dur: 0.04, type: "triangle", vol: 0.08 }], vibrate: 8 },
  pop: { notes: [{ f: 520, at: 0, dur: 0.09, type: "sine", vol: 0.18, slideTo: 880 }], vibrate: 12 },
  success: {
    notes: [
      { f: 660, at: 0, dur: 0.14, vol: 0.2 },
      { f: 880, at: 0.1, dur: 0.14, vol: 0.2 },
      { f: 1320, at: 0.2, dur: 0.28, vol: 0.18 },
    ],
    vibrate: [20, 40, 30],
  },
  error: {
    notes: [
      { f: 320, at: 0, dur: 0.16, type: "triangle", vol: 0.22 },
      { f: 220, at: 0.14, dur: 0.24, type: "triangle", vol: 0.22 },
    ],
    vibrate: [60, 40, 60],
  },
  notify: {
    notes: [
      { f: 880, at: 0, dur: 0.3, vol: 0.22 },
      { f: 1320, at: 0.16, dur: 0.34, vol: 0.2 },
    ],
    vibrate: [30, 50, 30],
  },
  // Driver: a new ride was assigned. Loud, repeating, hard to miss.
  ride: {
    notes: [0, 0.5, 1.0].flatMap((t) => [
      { f: 988, at: t, dur: 0.14, type: "square" as const, vol: 0.12 },
      { f: 1319, at: t + 0.15, dur: 0.14, type: "square" as const, vol: 0.12 },
      { f: 1568, at: t + 0.3, dur: 0.16, type: "square" as const, vol: 0.12 },
    ]),
    vibrate: [200, 100, 200, 100, 300],
  },
  // Passenger: driver is at pickup.
  arrived: {
    notes: [
      { f: 784, at: 0, dur: 0.2, vol: 0.24 },
      { f: 1047, at: 0.18, dur: 0.2, vol: 0.24 },
      { f: 784, at: 0.5, dur: 0.2, vol: 0.24 },
      { f: 1047, at: 0.68, dur: 0.3, vol: 0.24 },
    ],
    vibrate: [150, 80, 150],
  },
  complete: {
    notes: [
      { f: 523, at: 0, dur: 0.18, vol: 0.18 },
      { f: 659, at: 0.12, dur: 0.18, vol: 0.18 },
      { f: 784, at: 0.24, dur: 0.18, vol: 0.18 },
      { f: 1047, at: 0.36, dur: 0.45, vol: 0.18 },
    ],
    vibrate: [30, 30, 30, 30, 80],
  },
};

const KEY = "otg:sound";
let ctx: AudioContext | null = null;
let unlocked = false;
const listeners = new Set<(on: boolean) => void>();

export function soundEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {}
  listeners.forEach((l) => l(on));
  if (on) play("pop");
}

export function onSoundChange(fn: (on: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function getCtx() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

/** Call once on the client; resumes audio on the first touch/click/key so later alerts can play. */
export function installAudioUnlock() {
  if (unlocked || typeof window === "undefined") return;
  unlocked = true;
  const unlock = () => {
    const c = getCtx();
    if (c) {
      // A silent blip fully unlocks iOS Safari.
      const o = c.createOscillator();
      const g = c.createGain();
      g.gain.value = 0;
      o.connect(g).connect(c.destination);
      o.start();
      o.stop(c.currentTime + 0.01);
    }
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

export function vibrate(pattern: number | number[]) {
  try {
    if (soundEnabled() && "vibrate" in navigator) navigator.vibrate(pattern);
  } catch {}
}

export function play(name: SoundName) {
  if (typeof window === "undefined" || !soundEnabled()) return;
  const spec = KIT[name];
  if (spec.vibrate) vibrate(spec.vibrate);
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime + 0.01;
  for (const n of spec.notes) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = n.type ?? "sine";
    o.frequency.setValueAtTime(n.f, t0 + n.at);
    if (n.slideTo) o.frequency.exponentialRampToValueAtTime(n.slideTo, t0 + n.at + n.dur);
    const v = n.vol ?? 0.2;
    g.gain.setValueAtTime(0.0001, t0 + n.at);
    g.gain.exponentialRampToValueAtTime(v, t0 + n.at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
    o.connect(g).connect(c.destination);
    o.start(t0 + n.at);
    o.stop(t0 + n.at + n.dur + 0.02);
  }
}
