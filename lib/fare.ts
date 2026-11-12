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

export type FareQuote = {
  base: number;
  kmCost: number;
  stopCost: number;
  breakCost: number;
  subtotal: number;
  categoryMult: number;
  trafficMult: number;
  trafficLabel: string | null;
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

/** Hourly chauffeur: a rate per hour for the hours booked, then the same car type, VAT and allowed range as trips. */
export function computeHourly(rates: FareRates, input: { hours: number; ratePerHour: number; categoryMult: number }): FareQuote {
  const subtotal = input.hours * input.ratePerHour;
  const beforeVat = Math.max(rates.minFare, subtotal * input.categoryMult);
  const vat = rates.vatOn ? beforeVat * VAT_RATE : 0;
  const recommended = Math.round(beforeVat + vat);
  const floor = Math.round(rates.minFare * (rates.vatOn ? 1 + VAT_RATE : 1));
  const min = Math.max(floor, Math.round(recommended * (1 - rates.minPct / 100)));
  const max = Math.max(min, Math.round(recommended * (1 + rates.maxPct / 100)));
  return {
    base: 0,
    kmCost: 0,
    stopCost: 0,
    breakCost: 0,
    subtotal: r2(subtotal),
    categoryMult: input.categoryMult,
    trafficMult: 1,
    trafficLabel: null,
    beforeVat: r2(beforeVat),
    vat: r2(vat),
    recommended,
    min,
    max,
  };
}

export function splitFare(total: number, vatOn: boolean, commissionPct: number) {
  const vat = vatOn ? r2(total - total / (1 + VAT_RATE)) : 0;
  const net = total - vat;
  const commission = r2((net * commissionPct) / 100);
  return { vat, commission, driverEarning: r2(net - commission) };
}
