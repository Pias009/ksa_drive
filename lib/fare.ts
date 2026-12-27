// Fare engine shared by the fare quote API, ride creation and the admin simulator.

export type FareRates = {
  base: number;
  perKm: number;
  perStop: number;
  perBreakMin: number;
  minFare: number;
  minPct: number;
  maxPct: number;
  vatOn: boolean;
};

export type FareInput = {
  km: number;
  destinations: number; // number of drop points (1 = simple A→B)
  breakMinutes: number;
  categoryMult: number;
  trafficMult: number;
  trafficLabel?: string | null;
};

/** In-city price list for one car type. */
export type CategoryRates = { minFare: number; base: number; perKm: number; waitPerMin: number; trafficPerMin: number };

/** City to city: distance bands charged progressively. upToKm null = "and beyond". */
export type IntercityTier = { upToKm: number | null; perKm: number };
export type IntercityRates = { base: number; minFare: number; waitPerMin: number; tiers: IntercityTier[] };

export type FareKind = "in_city" | "intercity" | "hourly";

export type FareQuote = {
  kind?: FareKind;
  base: number;
  kmCost: number;
  stopCost: number;
  breakCost: number;
  /** In city: extra minutes caused by peak traffic × the car type's traffic charge. */
  trafficCost?: number;
  subtotal: number;
  categoryMult: number;
  trafficMult: number;
  trafficLabel: string | null;
  /** Flat fee per booking (before VAT), already inside beforeVat. Set by the admin per booking type. */
  bookingFee?: number;
  /** The rates the kilometres driven are charged with when the trip ends (lib/meter.ts). Not for hourly bookings. */
  meter?: { minFare: number; perKm: number; tiers: IntercityTier[] | null; perStop: number; waitPerMin: number };
  beforeVat: number;
  vat: number;
  recommended: number;
  min: number;
  max: number;
};

export const VAT_RATE = 0.15;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function computeFare(rates: FareRates, input: FareInput): FareQuote {
  const kmCost = input.km * rates.perKm;
  const stopCost = Math.max(0, input.destinations - 1) * rates.perStop;
  const breakCost = input.breakMinutes * rates.perBreakMin;
  const subtotal = rates.base + kmCost + stopCost + breakCost;
  const beforeVat = Math.max(rates.minFare, subtotal * input.categoryMult * input.trafficMult);
  const vat = rates.vatOn ? beforeVat * VAT_RATE : 0;
  const recommended = Math.round(beforeVat + vat);
  const floor = Math.round(rates.minFare * (rates.vatOn ? 1 + VAT_RATE : 1));
  const min = Math.max(floor, Math.round(recommended * (1 - rates.minPct / 100)));
  const max = Math.max(min, Math.round(recommended * (1 + rates.maxPct / 100)));
  return {
    base: r2(rates.base),
    kmCost: r2(kmCost),
    stopCost: r2(stopCost),
    breakCost: r2(breakCost),
    subtotal: r2(subtotal),
    categoryMult: input.categoryMult,
    trafficMult: input.trafficMult,
    trafficLabel: input.trafficLabel ?? null,
    beforeVat: r2(beforeVat),
    vat: r2(vat),
    recommended,
    min,
    max,
  };
}

/** VAT, rounding and the allowed min/max range around the recommended fare. */
function finish(rates: Pick<FareRates, "minPct" | "maxPct" | "vatOn">, minFare: number, service: number, bookingFee = 0) {
  // the fee is flat: car type and traffic never multiply it, and a low offer can't eat it
  const beforeVat = service + bookingFee;
  const vat = rates.vatOn ? beforeVat * VAT_RATE : 0;
  const recommended = Math.round(beforeVat + vat);
  const floor = Math.round((minFare + bookingFee) * (rates.vatOn ? 1 + VAT_RATE : 1));
  const min = Math.max(floor, Math.round(recommended * (1 - rates.minPct / 100)));
  const max = Math.max(min, Math.round(recommended * (1 + rates.maxPct / 100)));
  return { bookingFee: r2(bookingFee), beforeVat: r2(beforeVat), vat: r2(vat), recommended, min, max };
}

/**
 * Inside one city: each car type has its own minimum, base, per-km, waiting and traffic charges.
 * `trafficDelayMin` = how many minutes slower the trip is because of peak traffic.
 * `general` gives the per-extra-stop charge, VAT and the allowed range (city settings).
 */
export function computeInCity(
  general: FareRates,
  cat: CategoryRates,
  input: { km: number; destinations: number; breakMinutes: number; trafficDelayMin: number; trafficMult: number; trafficLabel?: string | null; bookingFee?: number },
): FareQuote {
  const kmCost = input.km * cat.perKm;
  const stopCost = Math.max(0, input.destinations - 1) * general.perStop;
  const breakCost = input.breakMinutes * cat.waitPerMin;
  const trafficCost = input.trafficDelayMin * cat.trafficPerMin;
  const subtotal = cat.base + kmCost + stopCost + breakCost + trafficCost;
  const beforeVat = Math.max(cat.minFare, subtotal);
  return {
    kind: "in_city",
    base: r2(cat.base),
    kmCost: r2(kmCost),
    stopCost: r2(stopCost),
    breakCost: r2(breakCost),
    trafficCost: r2(trafficCost),
    subtotal: r2(subtotal),
    categoryMult: 1,
    trafficMult: input.trafficMult,
    trafficLabel: input.trafficLabel ?? null,
    meter: { minFare: cat.minFare, perKm: cat.perKm, tiers: null, perStop: general.perStop, waitPerMin: cat.waitPerMin },
    ...finish(general, cat.minFare, beforeVat, input.bookingFee),
  };
}

/** Distance cost for city to city: the first band's km at its rate, the next band's km at the next rate, and so on. */
export function tieredKmCost(km: number, tiers: IntercityTier[]) {
  let cost = 0;
  let from = 0;
  const sorted = [...tiers].sort((a, b) => (a.upToKm ?? Infinity) - (b.upToKm ?? Infinity));
  for (const t of sorted) {
    if (km <= from) break;
    const to = Math.min(km, t.upToKm ?? Infinity);
    cost += (to - from) * t.perKm;
    from = to;
  }
  return cost;
}

/** Between cities: base + distance bands + stops + waiting, then the car-type multiplier. No traffic charge on highways. */
export function computeIntercity(
  general: FareRates,
  ic: IntercityRates,
  input: { km: number; destinations: number; breakMinutes: number; categoryMult: number; bookingFee?: number },
): FareQuote {
  const kmCost = tieredKmCost(input.km, ic.tiers);
  const stopCost = Math.max(0, input.destinations - 1) * general.perStop;
  const breakCost = input.breakMinutes * ic.waitPerMin;
  const subtotal = ic.base + kmCost + stopCost + breakCost;
  const beforeVat = Math.max(ic.minFare, subtotal * input.categoryMult);
  return {
    kind: "intercity",
    base: r2(ic.base),
    kmCost: r2(kmCost),
    stopCost: r2(stopCost),
    breakCost: r2(breakCost),
    trafficCost: 0,
    subtotal: r2(subtotal),
    categoryMult: input.categoryMult,
    trafficMult: 1,
    trafficLabel: null,
    meter: { minFare: ic.minFare, perKm: 0, tiers: ic.tiers, perStop: general.perStop, waitPerMin: ic.waitPerMin },
    ...finish(general, ic.minFare, beforeVat, input.bookingFee),
  };
}

/**
 * Hourly chauffeur: a rate per hour for the hours booked × car type, never less than the hourly minimum charge,
 * then the booking fee, VAT and the allowed range as for trips.
 */
export function computeHourly(rates: FareRates, input: { hours: number; ratePerHour: number; categoryMult: number; minCharge?: number; bookingFee?: number }): FareQuote {
  const subtotal = input.hours * input.ratePerHour;
  const minFare = Math.max(rates.minFare, input.minCharge ?? 0);
  return {
    kind: "hourly",
    base: 0,
    kmCost: 0,
    stopCost: 0,
    breakCost: 0,
    subtotal: r2(subtotal),
    categoryMult: input.categoryMult,
    trafficMult: 1,
    trafficLabel: null,
    ...finish(rates, minFare, Math.max(minFare, subtotal * input.categoryMult), input.bookingFee),
  };
}

export function splitFare(total: number, vatOn: boolean, commissionPct: number) {
  const vat = vatOn ? r2(total - total / (1 + VAT_RATE)) : 0;
  const net = total - vat;
  const commission = r2((net * commissionPct) / 100);
  return { vat, commission, driverEarning: r2(net - commission) };
}
