import assert from "node:assert/strict";
import { test } from "node:test";
import { computeHourly, computeInCity, type FareRates } from "@/lib/fare";

const rates: FareRates = { base: 10, perKm: 2, perStop: 5, perBreakMin: 0.5, minFare: 15, minPct: 10, maxPct: 30, vatOn: true };

test("hourly: never below the minimum charge, not even as an offer", () => {
  const q = computeHourly(rates, { hours: 1, ratePerHour: 80, categoryMult: 1, minCharge: 100 });
  assert.equal(q.beforeVat, 100);
  assert.equal(q.recommended, 115);
  assert.equal(q.min, 115);
});

test("hourly above the minimum is rate × hours, plus the flat booking fee", () => {
  const q = computeHourly(rates, { hours: 2, ratePerHour: 80, categoryMult: 1.5, minCharge: 100, bookingFee: 30 });
  assert.equal(q.beforeVat, 270); // 240 + 30: the car type does not multiply the fee
  assert.equal(q.bookingFee, 30);
});

test("booking fee is added after the city minimum and a low offer can't remove it", () => {
  const cat = { minFare: 20, base: 1, perKm: 1, waitPerMin: 0, trafficPerMin: 0 };
  const q = computeInCity(rates, cat, { km: 1, destinations: 1, breakMinutes: 0, trafficDelayMin: 0, trafficMult: 1, bookingFee: 30 });
  assert.equal(q.beforeVat, 50);
  assert.equal(q.min, Math.round(50 * 1.15));
});
