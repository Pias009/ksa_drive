import assert from "node:assert/strict";
import { test } from "node:test";
import { computeInCity, computeIntercity, type FareRates } from "./fare";
import { meterFare, meterOfRide, meterSawEnd, trackMeter, type MeterQuote, type MeterState } from "./meter";

const general: FareRates = { base: 10, perKm: 2, perStop: 5, perBreakMin: 0.5, minFare: 15, minPct: 10, maxPct: 30, vatOn: true };
const cat = { minFare: 20, base: 10, perKm: 2, waitPerMin: 1, trafficPerMin: 1 };
const inCity = (km: number, destinations = 1, breakMinutes = 0, bookingFee = 10) =>
  ({ ...computeInCity(general, cat, { km, destinations, breakMinutes, trafficDelayMin: 0, trafficMult: 1, bookingFee }), km, destinations }) as MeterQuote & { recommended: number };

const at = new Date("2026-12-27T10:00:00Z");
const ride = (q: MeterQuote & { recommended: number }, km: number, more = {}) => ({
  tripType: "STANDARD", fareBreakdown: JSON.stringify(q), finalFare: q.recommended, offeredFare: q.recommended,
  meterM: km * 1000, meterAt: at, extraM: null, stops: [{ type: "PICKUP", reachedAt: null, breakMinutes: 0 }, { type: "DROPOFF", reachedAt: null, breakMinutes: 0 }], ...more,
});

test("driving the booked kilometres costs the booked price", () => {
  const q = inCity(20);
  assert.equal(q.recommended, 69); // (10 + 40 + 10) × 1.15
  assert.equal(meterOfRide(ride(q, 20))?.fare, 69);
});
test("getting out early costs only the driven kilometres", () => assert.equal(meterOfRide(ride(inCity(20), 10))?.fare, 46)); // (10 + 20 + 10) × 1.15
test("the minimum fare and booking fee are always paid", () => {
  const m = meterOfRide(ride(inCity(20), 0.2));
  assert.equal(m?.fare, Math.round((20 + 10) * 1.15));
});
test("a longer way costs more", () => assert.equal(meterOfRide(ride(inCity(20), 30))?.fare, 92)); // (10 + 60 + 10) × 1.15
test("past the drop-off is part of the same meter, never charged twice", () => {
  const m = meterOfRide(ride(inCity(20), 30, { extraM: 10_000 }))!;
  assert.deepEqual(m.extra, { meters: 10_000, perKm: 2.3, charge: 23 });
  assert.equal(m.tripFare + m.extra!.charge, m.fare);
});
test("a price set by the team keeps its proportion; the booking fee doesn't change", () => {
  const q = inCity(20);
  const fee = 11.5;
  const half = meterFare(q, 20, fee + (69 - fee) / 2);
  assert.ok(Math.abs(half - (fee + (69 - fee) / 2)) < 0.01);
  assert.ok(meterFare(q, 10, 200) < 200);
});
test("stops the car never got to are not charged", () => {
  const q = inCity(20, 2, 15);
  const stop = (reachedAt: Date | null) => [{ type: "PICKUP", reachedAt: null, breakMinutes: 0 }, { type: "STOP", reachedAt, breakMinutes: 15 }, { type: "DROPOFF", reachedAt: null, breakMinutes: 0 }];
  assert.equal(meterOfRide(ride(q, 20, { stops: stop(at) }))?.fare, q.recommended);
  assert.equal(meterOfRide(ride(q, 20, { stops: stop(null) }))?.fare, 69);
});
test("city to city keeps its distance bands", () => {
  const ic = { base: 30, minFare: 100, waitPerMin: 0.5, tiers: [{ upToKm: 100, perKm: 2 }, { upToKm: null, perKm: 1 }] };
  const q = { ...computeIntercity(general, ic, { km: 200, destinations: 1, breakMinutes: 0, categoryMult: 1.5, bookingFee: 30 }), km: 200, destinations: 1 } as MeterQuote & { recommended: number };
  assert.equal(meterOfRide(ride(q, 200))?.fare, q.recommended);
  assert.equal(meterOfRide(ride(q, 120))?.fare, Math.round(((30 + 200 + 20) * 1.5 + 30) * 1.15));
});
test("without GPS at the end the agreed price stays; a longer drive still counts", () => {
  assert.equal(meterOfRide(ride(inCity(20), 5), false)?.fare, 69);
  assert.equal(meterOfRide(ride(inCity(20), 30), false)?.fare, 92);
});
test("hourly trips and old bookings have no meter", () => {
  assert.equal(meterOfRide(ride(inCity(20), 10, { tripType: "HOURLY" })), null);
  assert.equal(meterOfRide(ride(inCity(20), 10, { fareBreakdown: '{"km":20}' })), null);
  assert.equal(meterOfRide(ride(inCity(20), 10, { meterAt: null })), null);
});

const M = 1 / 111_195; // one metre of latitude
const zero: MeterState = { meterM: 0, meterLat: 24.7, meterLng: 46.7, meterAt: at };
function drive(metres: number[], everySec = 4, accuracy = 10) {
  let s = zero;
  metres.forEach((m, i) => (s = trackMeter(s, { lat: 24.7 + m * M, lng: 46.7, accuracy, at: new Date(at.getTime() + (i + 1) * everySec * 1000) }) ?? s));
  return Math.round(s.meterM ?? 0);
}
test("the meter adds up the way, there and back", () => assert.equal(drive([50, 100, 150, 100, 50]), 250));
test("a standing car doesn't run the meter", () => assert.equal(drive([5, -8, 12, 3, -9, 10]), 0));
test("slow driving is not lost", () => assert.equal(drive([10, 20, 30, 40, 50, 60]), 60));
test("rough positions and jumps are ignored", () => {
  assert.equal(drive([100, 200], 4, 300), 0);
  assert.equal(drive([50, 90_000, 100]), 100);
});
test("a gap without GPS is counted as road", () => assert.equal(drive([5000], 600), 6500));
test("the end was seen when the phone reported until then", () => {
  const car = (metres: number, ago: number) => ({ lat: 24.7 + metres * M, lng: 46.7, locAt: new Date(at.getTime() - ago * 60_000) });
  assert.equal(meterSawEnd(zero, car(10, 1), at), true);
  assert.equal(meterSawEnd(zero, car(10, 10), at), false);
  assert.equal(meterSawEnd({ ...zero, meterAt: new Date(at.getTime() - 20 * 60_000) }, car(4000, 0), at), false);
  assert.equal(meterSawEnd(zero, null, at), false);
});
