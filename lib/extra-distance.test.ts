import assert from "node:assert/strict";
import { test } from "node:test";
import { drivenLine, extraCharge, extraLine, extraOfRide, nearPath, nextRoad, NO_EXTRA, trackExtra, type ExtraState } from "./extra-distance";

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

/** The line kept near the drop-off, for positions this many metres north of it. */
const line = (metres: number[]) =>
  metres.reduce<number[]>((p, m) => nearPath(p, { lat: drop.lat + m * M, lng: drop.lng, accuracy: 10, at: new Date() }, drop, 200) ?? p, []).filter((_, i) => i % 2 === 0).map((lat) => Math.round((lat - drop.lat) / M));

test("the line starts where the car passed the drop-off, not at the pin", () => {
  assert.deepEqual(line([-500, -180, -90, 20, 90, 170, 260]), [20, 90, 170]);
  assert.deepEqual(line([30, 35, 28, 33]), [28]); // parked
});

test("the map gets the roads, then the newest positions", () => {
  const path = [1, 1, 2, 2, 3, 3];
  assert.deepEqual(extraLine({ extraPath: path }), [[1, 1], [2, 2], [3, 3]]);
  assert.deepEqual(extraLine({ extraPath: path, extraRoad: [1, 1, 1, 2, 2, 2], extraRoadN: 2 }), [[1, 1], [1, 2], [2, 2], [3, 3]]);
  assert.deepEqual(extraLine({ extraPath: [1, 1], extraRoad: [9, 9, 8, 8], extraRoadN: 4 }), [[1, 1]]); // roads of an earlier drive
});

test("the road grows piece by piece", async () => {
  const path = Array.from({ length: 40 }, (_, i) => i); // 20 positions
  const asked: number[] = [];
  const found = async (p: number[]) => (asked.push(p.length / 2), [p[0], p[1], p[p.length - 2], p[p.length - 1]]);
  assert.equal(await nextRoad(path.slice(0, 4), [], 0, found), null); // wait for more
  assert.deepEqual(await nextRoad(path.slice(0, 6), [], 0, found), { road: [0, 1, 4, 5], n: 3 });
  assert.deepEqual(await nextRoad(path, [0, 1, 4, 5], 3, found), { road: [0, 1, 4, 5, 4, 5, 22, 23], n: 12 });
  assert.deepEqual(asked, [3, 10]);
  const none = async () => null;
  assert.equal(await nextRoad(path.slice(0, 8), [], 0, none), null); // try again with more
  assert.deepEqual(await nextRoad(path, [], 0, none), { road: path.slice(0, 20), n: 10 });
});

test("at the end of a trip the last positions get their road too, and a long line is thinned", async () => {
  const found = async (p: number[]) => [p[0], p[1], p[p.length - 2], p[p.length - 1]];
  assert.deepEqual(await nextRoad([0, 1, 2, 3, 4, 5], [0, 1, 2, 3], 2, found, 1), { road: [0, 1, 2, 3, 2, 3, 4, 5], n: 3 });
  assert.equal(await nextRoad([0, 1, 2, 3], [0, 1, 2, 3], 2, found, 1), null);
  assert.equal(await nextRoad([0, 1], [], 0, found, 1), null); // never moved
  const long = drivenLine({ drivenPath: Array.from({ length: 8000 }, (_, i) => i) });
  assert.equal(long.length, 1500);
  assert.deepEqual([long[0], long[1499]], [[0, 1], [7998, 7999]]);
});
