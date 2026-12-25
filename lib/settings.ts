import "server-only";
import { db } from "@/lib/db";
import { ksaClock, inTimeWindow } from "@/lib/geo";
import type { CategoryRates, FareRates, IntercityRates, IntercityTier } from "@/lib/fare";

export const DEFAULT_SETTINGS = {
  minLeadMin: 120, // other trips inside one city: at least this many minutes before pickup
  intercityMinLeadMin: 1440, // city to city: at least 1 day before pickup
  riyadhMinLeadMin: 120, // inside Riyadh: at least 2 hours before pickup
  hourlyEnabled: 1, // 1 = passengers can book a chauffeur by the hour; 0 = hourly booking is switched off
  hourlyMinLeadMin: 120, // hourly chauffeur: at least 2 hours before pickup
  hourlyRate: 80, // hourly chauffeur: SAR per hour before VAT and car type (admin sets the real rate)
  hourlyMinHours: 2, // hourly chauffeur: shortest booking
  hourlyMaxHours: 12, // hourly chauffeur: longest booking
  hourlyMinCharge: 100, // hourly chauffeur: smallest charge in SAR before VAT, however short or cheap the booking
  hourlyOvertimeStepMin: 60, // hourly chauffeur: overtime is charged per started block of this many minutes (60 = by the hour)
  bookingFeeInCity: 0, // flat fee per booking in SAR before VAT, added on top of the price (one per booking type)
  bookingFeeIntercity: 30,
  bookingFeeHourly: 0,
  adminDispatch: 1, // 1 = every new booking waits in the admin panel; 0 = offered straight to chauffeurs of its car type
  waitFreeMin: 5, // free waiting at pickup (from the later of pickup time and arrival); after it the car type's waiting rate (Fares & traffic) applies
  overtimeGraceMin: 10, // free minutes after the booked time ends (hourly hours / trip estimate + extensions); then overtime is charged (hourly: by hourlyOvertimeStepMin, other trips: per minute)
  extraFreeM: 200, // around the drop-off nothing is charged; further on, every metre from the drop-off costs trip fee ÷ trip distance
  arriveRadiusM: 500, // "Arrived" unlocks when the chauffeur's phone is this close to an exact pickup pin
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

/**
 * In-city price list per car type for a city: the city's own row, else the default row, else today's
 * general rates × the car-type multiplier (so a new car type still has a price).
 */
export async function getCategoryRates(cityId: string | null): Promise<Map<string, CategoryRates>> {
  const [cats, rows, cfg] = await Promise.all([
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
    db.categoryFare.findMany({ where: { OR: [{ cityId: null }, ...(cityId ? [{ cityId }] : [])] } }),
    cityId ? getFareConfig(cityId) : db.fareConfig.findFirst({ where: { cityId: null } }).then((g) => g ?? db.fareConfig.create({ data: {} })),
  ]);
  const out = new Map<string, CategoryRates>();
  for (const c of cats) {
    const row = rows.find((r) => r.categoryId === c.id && r.cityId === cityId) ?? rows.find((r) => r.categoryId === c.id && r.cityId === null);
    out.set(
      c.id,
      row
        ? { minFare: row.minFare, base: row.base, perKm: row.perKm, waitPerMin: row.waitPerMin, trafficPerMin: row.trafficPerMin }
        : { minFare: cfg.minFare, base: cfg.base * c.multiplier, perKm: cfg.perKm * c.multiplier, waitPerMin: cfg.perBreakMin * c.multiplier, trafficPerMin: 0.5 * c.multiplier },
    );
  }
  return out;
}

export function parseTiers(json: string): IntercityTier[] {
  try {
    const t = JSON.parse(json) as IntercityTier[];
    return Array.isArray(t) && t.length ? t.filter((x) => Number.isFinite(x.perKm)) : [{ upToKm: null, perKm: 1.5 }];
  } catch {
    return [{ upToKm: null, perKm: 1.5 }];
  }
}

/** City-to-city price list (one row for the whole country). */
export async function getIntercityRates(): Promise<IntercityRates> {
  const row = (await db.intercityFare.findFirst()) ?? (await db.intercityFare.create({ data: {} }));
  return { base: row.base, minFare: row.minFare, waitPerMin: row.waitPerMin, tiers: parseTiers(row.tiers) };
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
