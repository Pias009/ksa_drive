// Every delay the dev panel (/dev) controls. Shared by the server, the pages and the settings form.

type Timing = { def: number; min: number; max: number; unit: "s" | "ms" | "on/off"; label: string; hint: string };

export const TIMINGS = {
  gpsEverySec: { def: 20, min: 5, max: 120, unit: "s", label: "Send GPS position, standing still", hint: "While driving, phones report every second. Lower uses more battery." },
  tripGpsSec: { def: 5, min: 5, max: 60, unit: "s", label: "Send GPS position on a trip, standing still", hint: "During a trip and the 2 hours before pickup, while the passenger can watch the car." },
  mapRefreshSec: { def: 10, min: 3, max: 120, unit: "s", label: "Live map menu counts", hint: "The numbers in the menu. Cars on the live map always update every second." },
  ridePollSec: { def: 3, min: 1, max: 30, unit: "s", label: "Trip page updates", hint: "Passenger and chauffeur trip screens." },
  feedPollSec: { def: 4, min: 2, max: 30, unit: "s", label: "New offers for chauffeurs", hint: "How soon a new offer appears." },
  bellPollSec: { def: 5, min: 2, max: 60, unit: "s", label: "Notifications and alerts", hint: "How soon a popup appears, admin alerts included." },
  loadingOn: { def: 1, min: 0, max: 1, unit: "on/off", label: "Show a loading page between pages", hint: "" },
  loadingDelayMs: { def: 150, min: 0, max: 2000, unit: "ms", label: "Wait before showing it", hint: "Faster page changes never show it. 0 shows it every time." },
  loadingMinMs: { def: 0, min: 0, max: 3000, unit: "ms", label: "Keep it on screen at least", hint: "0 is fastest. Anything more makes customers wait." },
  introMs: { def: 3600, min: 0, max: 10000, unit: "ms", label: "Opening logo animation", hint: "First visit to the home page. 0 skips it." },
} as const satisfies Record<string, Timing>;

export type TimingKey = keyof typeof TIMINGS;
export type Timings = Record<TimingKey, number>;

export const TIMING_KEYS = Object.keys(TIMINGS) as TimingKey[];

export const DEFAULT_TIMINGS = Object.fromEntries(TIMING_KEYS.map((k) => [k, TIMINGS[k].def])) as Timings;

/** Any stored or received values → a complete, in-range set. Missing or broken values become the default. */
export function cleanTimings(raw: Partial<Record<string, unknown>> | null | undefined): Timings {
  const out = { ...DEFAULT_TIMINGS };
  for (const k of TIMING_KEYS) {
    const v = raw?.[k];
    if (v === undefined || v === null || v === "") continue;
    const n = Math.round(Number(v));
    if (Number.isFinite(n)) out[k] = Math.min(TIMINGS[k].max, Math.max(TIMINGS[k].min, n));
  }
  return out;
}
