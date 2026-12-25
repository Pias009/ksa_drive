import assert from "node:assert/strict";
import { test } from "node:test";
import { extraCharge, extraOfRide, NO_EXTRA, trackExtra, type ExtraState } from "./extra-distance";

const drop = { lat: 24.7136, lng: 46.6753 };
const M = 1 / 111_195; // one metre of latitude
/** Drives through points this many metres north of the drop-off, 10 s apart. */
function drive(metres: number[], start: ExtraState = NO_EXTRA, accuracy: number | null = 10, everySec = 10) {
  let s = start;
  metres.forEach((m, i) => {
    s = trackExtra(s, { lat: drop.lat + m * M, lng: drop.lng, accuracy, at: new Date(1_000_000 + i * everySec * 1000) }, drop, 200) ?? s;
  });
  return s;
}
const near = (a: number | null, b: number) => assert.ok(Math.abs((a ?? 0) - b) < 2, `${a} is not about ${b}`);

test("on the way to the drop-off nothing counts", () => assert.deepEqual(drive([-3000, -2000, -1000, -400]), NO_EXTRA));
test("stopping at or near the drop-off is free", () => assert.equal(drive([-1000, -500, 0, 60, 150, 190]).extraM, null));
test("driving on counts every metre from the drop-off", () => near(drive([-500, 0, 150, 300, 600, 900]).extraM, 900));
test("the way there and part of the way back both count", () => near(drive([0, 300, 800, 500]).extraM, 1100));
test("coming back to the drop-off clears it", () => assert.equal(drive([0, 300, 600, 300, 50]).extraM, null));
test("passing by on the way to a U-turn is not charged", () => near(drive([0, 300, 600, 300, 50, 300]).extraM, 300));
test("a parked car's wandering position is not counted", () => near(drive([0, 500, 505, 497, 503, 499]).extraM, 500));
test("rough positions and impossible jumps are ignored", () => {
  assert.deepEqual(drive([0, 500], NO_EXTRA, 300), NO_EXTRA);
  near(drive([0, 500, 50_000, 700]).extraM, 700);
});

test("charge = metres × trip fee ÷ trip metres", () => {
  assert.deepEqual(extraCharge(1000, 85, 37.4), { meters: 1000, perKm: 2.27, charge: 2.27 });
  assert.deepEqual(extraCharge(640, 50, 20), { meters: 640, perKm: 2.5, charge: 1.6 });
  assert.equal(extraCharge(null, 85, 37.4), null);
  assert.equal(extraCharge(500, 85, 0), null);
});
test("added stops are part of the trip fee; hourly trips have no extra distance", () => {
  const ride = { tripType: "STANDARD", extraM: 1000, km: 30, roadKm: null, finalFare: 80, offeredFare: 70 };
  const ext = [{ kind: "STOP", status: "ACCEPTED", amount: 10 }, { kind: "WAIT", status: "ACCEPTED", amount: 99 }, { kind: "STOP", status: "DECLINED", amount: 99 }];
  assert.equal(extraOfRide(ride, ext)?.charge, 3);
  assert.equal(extraOfRide({ ...ride, tripType: "HOURLY" }, []), null);
});
test("the real road distance sets the price; the estimate only when it isn't known", () => {
  const ride = { tripType: "STANDARD", extraM: 1000, km: 7.4, roadKm: 9.3, finalFare: 50, offeredFare: 50 };
  assert.deepEqual(extraOfRide(ride, []), { meters: 1000, perKm: 5.38, charge: 5.38 });
  assert.equal(extraOfRide({ ...ride, roadKm: null }, [])?.charge, 6.76);
});
