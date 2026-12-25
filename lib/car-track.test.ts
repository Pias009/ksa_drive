import assert from "node:assert/strict";
import { test } from "node:test";
import { CarTrack, type CarReport } from "@/lib/car-track";
import { bearing, type LatLng } from "@/lib/geo";
import type { Segment } from "@/lib/road-match";

// Simulated drives with realistic GPS errors (they drift, about 3.5 m) on a small map in metres around Riyadh.

const K = 111_320;
const LAT = 24.7;
const KX = K * Math.cos((LAT * Math.PI) / 180);
const pt = (x: number, y: number): LatLng => ({ lat: LAT + y / K, lng: 46.67 + x / KX });
const xy = (p: LatLng) => ({ x: (p.lng - 46.67) * KX, y: (p.lat - LAT) * K });
const seg = (x1: number, y1: number, x2: number, y2: number, oneway = true): Segment => ({ a: pt(x1, y1), b: pt(x2, y2), heading: bearing(pt(x1, y1), pt(x2, y2)), oneway });

type Drive = { segs: Segment[]; at: (s: number) => { x: number; y: number; kmh: number; heading: number }; seconds: number; seed: number; everyS?: number; noise?: number };

function drive({ segs, at, seconds, seed, everyS = 1, noise = 1.5 }: Drive) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  let nx = 0;
  let ny = 0;
  let car: CarTrack | null = null;
  const frames: { t: number; x: number; y: number; heading: number }[] = [];
  const FPS = 30;
  for (let f = 0; f < seconds * FPS; f++) {
    const t = f / FPS;
    if (f % (everyS * FPS) === 0) {
      const c = at(t);
      nx = nx * 0.9 + gauss() * noise;
      ny = ny * 0.9 + gauss() * noise;
      const r: CarReport = { pos: pt(c.x + nx, c.y + ny), speed: c.kmh, heading: c.kmh > 6 ? (c.heading + gauss() * 4 + 360) % 360 : c.heading, at: t * 1000 + 1, seconds: 0.5, stale: false, accuracy: 8 };
      if (car) car.update(r, t * 1000);
      else car = new CarTrack(r, segs, t * 1000);
    }
    car!.step(t * 1000, 1 / FPS);
    frames.push({ t, ...xy(car!.now), heading: car!.heading });
  }
  return frames;
}

const seeds = Array.from({ length: 25 }, (_, i) => (i + 1) * 7919);
const straight = (kmh: number) => (t: number) => ({ x: 0, y: (kmh / 3.6) * t, kmh, heading: 0 });

test("stays on the main road beside a service road", () => {
  const segs = [seg(0, -500, 0, 9000), seg(11, -500, 11, 9000)];
  let wrong = 0;
  let all = 0;
  let changes = 0;
  for (const seed of seeds) {
    const x = drive({ segs, at: straight(60), seconds: 120, seed }).map((f) => f.x > 5.5);
    wrong += x.filter(Boolean).length;
    all += x.length;
    changes += x.filter((v, i) => i > 0 && v !== x[i - 1]).length;
  }
  assert.ok(wrong / all < 0.03, `on the wrong road ${((wrong / all) * 100).toFixed(1)}% of the time`);
  assert.ok(changes / seeds.length < 0.5, `${changes / seeds.length} road changes per drive`);
});

test("stays on the main road past slip roads", () => {
  const segs = [seg(0, -500, 0, 9000), seg(18, -500, 18, 9000)];
  for (let y = 0; y < 4000; y += 400) segs.push(seg(0, y, 18, y + 90), seg(18, y + 200, 0, y + 290));
  let wrong = 0;
  let all = 0;
  for (const seed of seeds) {
    const x = drive({ segs, at: straight(60), seconds: 120, seed }).map((f) => f.x > 5);
    wrong += x.filter(Boolean).length;
    all += x.length;
  }
  assert.ok(wrong / all < 0.02, `off the main road ${((wrong / all) * 100).toFixed(1)}% of the time`);
});

test("doesn't cross to the other direction at red lights", () => {
  const segs = [seg(0, -500, 0, 9000), seg(-9, 9000, -9, -500)];
  const at = (t: number) => {
    const rounds = Math.floor(t / 40);
    const s = t % 40;
    return { x: 0, y: (rounds * 25 + Math.min(s, 25)) * (50 / 3.6), kmh: s < 25 ? 50 : 0, heading: 0 };
  };
  for (const seed of seeds) {
    const frames = drive({ segs, at, seconds: 160, seed });
    assert.ok(frames.every((f) => f.x > -4.5), `seed ${seed} crossed the median`);
  }
});

test("keeps moving between reports 3 seconds apart, without stops or jumps", () => {
  const segs = [seg(0, -500, 0, 9000)];
  const frames = drive({ segs, at: straight(60), seconds: 60, seed: 11, everyS: 3 }).slice(150);
  const step = 60 / 3.6 / 30;
  for (let i = 1; i < frames.length; i++) {
    const d = frames[i].y - frames[i - 1].y;
    assert.ok(d > step * 0.3 && d < step * 1.8, `moved ${d.toFixed(2)} m in a frame at ${frames[i].t.toFixed(1)} s, expected about ${step.toFixed(2)}`);
  }
});

test("follows a right-angle turn onto the crossing road", () => {
  const segs = [seg(0, -500, 0, 1000, false), seg(-800, 300, 800, 300, false)];
  const v = 30 / 3.6;
  const at = (t: number) => (v * t < 300 ? { x: 0, y: v * t, kmh: 30, heading: 0 } : { x: v * t - 300, y: 300, kmh: 30, heading: 90 });
  for (const seed of seeds) {
    const frames = drive({ segs, at, seconds: 70, seed });
    const after = frames.filter((f) => f.t > 300 / v + 4);
    assert.ok(after.every((f) => Math.abs(f.y - 300) < 5 && f.heading > 80 && f.heading < 100), `seed ${seed} not on the new road 4 s after turning`);
  }
});

test("changes to the service road once the car really is on it", () => {
  const segs = [seg(0, -500, 0, 9000), seg(22, -500, 22, 9000), seg(0, 500, 22, 620)];
  const v = 50 / 3.6;
  const at = (t: number) => {
    const y = v * t;
    return { x: Math.max(0, Math.min(22, ((y - 500) / 120) * 22)), y, kmh: 50, heading: y > 500 && y < 620 ? 10 : 0 };
  };
  let late = 0;
  for (const seed of seeds) {
    const frames = drive({ segs, at, seconds: 90, seed });
    if (frames.some((f) => f.t > 620 / v + 12 && f.x < 11)) late++;
  }
  assert.ok(late <= 2, `${late} of ${seeds.length} drives still on the main road 12 s later`);
});

test("takes the right branch where a road splits gently, not the straightest one", () => {
  // the car leaves at 7 degrees, the other branch goes straight on
  const slope = Math.tan((7 * Math.PI) / 180);
  const segs = [seg(0, -500, 0, 300), seg(0, 300, 0, 3000), seg(0, 300, 2700 * slope, 3000)];
  const v = 55 / 3.6;
  const at = (t: number) => ({ x: Math.max(0, v * t - 300) * slope, y: v * t, kmh: 55, heading: v * t > 300 ? 7 : 0 });
  let late = 0;
  for (const seed of seeds) if (drive({ segs, at, seconds: 60, seed }).some((f) => f.t > 300 / v + 11 && Math.abs(f.x - at(f.t).x) > 6)) late++;
  assert.ok(late <= 2, `${late} of ${seeds.length} drives on the wrong branch 11 s after the split`);
});

test("follows a bend between reports instead of driving straight on", () => {
  // quarter circle, radius 80 m
  const arc = Array.from({ length: 19 }, (_, i) => (i * 5 * Math.PI) / 180).map((a) => [80 - 80 * Math.cos(a), 200 + 80 * Math.sin(a)]);
  const pts = [[0, -200], ...arc, [900, 280]];
  const segs = pts.slice(1).map((p, i) => seg(pts[i][0], pts[i][1], p[0], p[1]));
  const v = 40 / 3.6;
  const at = (t: number) => {
    const d = v * t - 200;
    if (d < 0) return { x: 0, y: v * t, kmh: 40, heading: 0 };
    const a = Math.min(Math.PI / 2, d / 80);
    const rest = Math.max(0, d - 80 * (Math.PI / 2));
    return { x: 80 - 80 * Math.cos(a) + rest, y: 200 + 80 * Math.sin(a), kmh: 40, heading: (a * 180) / Math.PI };
  };
  for (const f of drive({ segs, at, seconds: 50, seed: 5, everyS: 3 })) {
    const c = at(f.t);
    assert.ok(Math.hypot(f.x - c.x, f.y - c.y) < 25, `${Math.hypot(f.x - c.x, f.y - c.y).toFixed(0)} m off at ${f.t.toFixed(1)} s`);
  }
});
