import "server-only";
import { db } from "@/lib/db";
import { ksaClock, inTimeWindow } from "@/lib/geo";
import type { FareRates } from "@/lib/fare";

export const DEFAULT_SETTINGS = {
  minLeadMin: 120, // other trips inside one city: at least this many minutes before pickup
  intercityMinLeadMin: 1440, // city to city: at least 1 day before pickup
  riyadhMinLeadMin: 120, // inside Riyadh: at least 2 hours before pickup
  hourlyMinLeadMin: 120, // hourly chauffeur: at least 2 hours before pickup
  hourlyRate: 80, // hourly chauffeur: SAR per hour before VAT and car type (admin sets the real rate)
  hourlyMinHours: 2, // hourly chauffeur: shortest booking
  hourlyMaxHours: 12, // hourly chauffeur: longest booking
  driverAcceptMin: 10, // driver must accept an assignment within this time, else it returns to the admin queue
  routeRadiusKm: 2, // used to suggest drivers whose route covers the trip
  nearKm: 5, // "near pickup" badge in admin suggestions
  maxDestinations: 5,
  codeMaxAttempts: 5,
  offlineAfterMin: 10,
};

export type DispatchSettings = typeof DEFAULT_SETTINGS;

export async function getSettings(): Promise<DispatchSettings> {
  const rows = await db.setting.findMany();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in out) {
      const n = Number(r.value);
      if (!Number.isNaN(n)) (out as Record<string, number>)[r.key] = n;
    }
  }
  return out;
}

export async function saveSettings(values: Partial<DispatchSettings>) {
  await db.$transaction(
    Object.entries(values).map(([key, value]) =>
      db.setting.upsert({
        where: { key },
        create: { key, value: String(value) },
        update: { value: String(value) },
      }),
    ),
  );
}

/** City fare config, falling back to the global default row. */
export async function getFareConfig(cityId: string) {
  const city = await db.fareConfig.findUnique({ where: { cityId } });
  if (city) return city;
  const global = await db.fareConfig.findFirst({ where: { cityId: null } });
  if (global) return global;
  return db.fareConfig.create({ data: {} });
}

export function ratesOf(cfg: Awaited<ReturnType<typeof getFareConfig>>): FareRates {
  return {
    base: cfg.base,
    perKm: cfg.perKm,
    perStop: cfg.perStop,
    perBreakMin: cfg.perBreakMin,
    minFare: cfg.minFare,
    minPct: cfg.minPct,
    maxPct: cfg.maxPct,
    vatOn: cfg.vatOn,
  };
}

/** Traffic multiplier for a city at a time: highest matching peak window, or manual "high traffic". */
export async function getTraffic(cityId: string, at: Date) {
  const cfg = await getFareConfig(cityId);
  const windows = await db.trafficWindow.findMany({ where: { cityId } });
  const { day, hhmm } = ksaClock(at);
  let mult = 1;
  let label: string | null = null;
  for (const w of windows) {
    const days: number[] = JSON.parse(w.days);
    if (days.includes(day) && inTimeWindow(hhmm, w.start, w.end) && w.multiplier > mult) {
      mult = w.multiplier;
      label = `${w.label} (${w.start}–${w.end})`;
    }
  }
  if (cfg.highTrafficNow && cfg.highTrafficMult > mult) {
    mult = cfg.highTrafficMult;
    label = "High traffic now";
  }
  return { mult, label };
}
