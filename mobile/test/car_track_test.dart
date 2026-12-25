import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:goti/core/car_track.dart';

// The same simulated drives as the website's lib/car-track.test.ts, with realistic GPS errors (about 3.5 m, drifting).

const _k = 111320.0, _lat = 24.7;
final _kx = _k * math.cos(_lat * math.pi / 180);
Pt _pt(double x, double y) => Pt(_lat + y / _k, 46.67 + x / _kx);
double _x(Pt p) => (p.lng - 46.67) * _kx;
double _y(Pt p) => (p.lat - _lat) * _k;
Segment _seg(double x1, double y1, double x2, double y2, {bool oneway = true}) => Segment(_pt(x1, y1), _pt(x2, y2), oneway: oneway);

typedef _Car = ({double x, double y, double kmh, double heading});

List<({double t, double x, double y, double heading})> _drive(List<Segment> roads, _Car Function(double t) at, {required int seconds, required int seed, int every = 1}) {
  final rnd = math.Random(seed);
  double gauss() => math.sqrt(-2 * math.log(1 - rnd.nextDouble())) * math.cos(2 * math.pi * rnd.nextDouble());
  const fps = 20;
  var nx = 0.0, ny = 0.0;
  CarTrack? car;
  final out = <({double t, double x, double y, double heading})>[];
  for (var f = 0; f < seconds * fps; f++) {
    final t = f / fps;
    if (f % (every * fps) == 0) {
      final c = at(t);
      nx = nx * 0.9 + gauss() * 1.5;
      ny = ny * 0.9 + gauss() * 1.5;
      final r = CarReport(_pt(c.x + nx, c.y + ny), kmh: c.kmh, heading: (c.heading + (c.kmh > 6 ? gauss() * 4 : 0) + 360) % 360, at: f + 1, seconds: 0.5, accuracy: 8);
      car == null ? car = CarTrack(r, roads, t) : car.update(r, t);
    }
    car!.step(t, 1 / fps);
    out.add((t: t, x: _x(car.now), y: _y(car.now), heading: car.heading));
  }
  return out;
}

void main() {
  _Car Function(double) straight(double kmh) => (t) => (x: 0, y: kmh / 3.6 * t, kmh: kmh, heading: 0);

  test('stays on the main road beside a service road', () {
    final roads = [_seg(0, -500, 0, 9000), _seg(11, -500, 11, 9000)];
    var wrong = 0, all = 0;
    for (var seed = 1; seed <= 20; seed++) {
      final f = _drive(roads, straight(60), seconds: 100, seed: seed);
      wrong += f.where((f) => f.x > 5.5).length;
      all += f.length;
    }
    expect(wrong / all, lessThan(0.04));
  });

  test("doesn't cross to the other direction at red lights", () {
    final roads = [_seg(0, -500, 0, 9000), _seg(-9, 9000, -9, -500)];
    _Car at(double t) => (x: 0, y: ((t ~/ 40) * 25 + math.min(t % 40, 25)) * 50 / 3.6, kmh: t % 40 < 25 ? 50 : 0, heading: 0);
    for (var seed = 1; seed <= 20; seed++) {
      expect(_drive(roads, at, seconds: 120, seed: seed).every((f) => f.x > -4.5), isTrue, reason: 'seed $seed crossed the median');
    }
  });

  test('keeps moving between reports 3 seconds apart, without stops or jumps', () {
    final f = _drive([_seg(0, -500, 0, 9000)], straight(60), seconds: 60, seed: 11, every: 3).skip(100).toList();
    const step = 60 / 3.6 / 20;
    for (var i = 1; i < f.length; i++) {
      expect(f[i].y - f[i - 1].y, inInclusiveRange(step * 0.3, step * 1.8), reason: 'at ${f[i].t} s');
    }
  });

  test('follows a right-angle turn onto the crossing road', () {
    final roads = [_seg(0, -500, 0, 1000, oneway: false), _seg(-800, 300, 800, 300, oneway: false)];
    const v = 30 / 3.6;
    _Car at(double t) => v * t < 300 ? (x: 0, y: v * t, kmh: 30, heading: 0) : (x: v * t - 300, y: 300, kmh: 30, heading: 90);
    for (var seed = 1; seed <= 20; seed++) {
      final after = _drive(roads, at, seconds: 60, seed: seed).where((f) => f.t > 300 / v + 4);
      expect(after.every((f) => (f.y - 300).abs() < 5 && f.heading > 80 && f.heading < 100), isTrue, reason: 'seed $seed');
    }
  });

  test('takes the right branch where a road splits gently', () {
    final slope = math.tan(7 * math.pi / 180);
    final roads = [_seg(0, -500, 0, 300), _seg(0, 300, 0, 3000), _seg(0, 300, 2700 * slope, 3000)];
    const v = 55 / 3.6;
    _Car at(double t) => (x: math.max(0.0, v * t - 300) * slope, y: v * t, kmh: 55, heading: v * t > 300 ? 7 : 0);
    var late = 0;
    for (var seed = 1; seed <= 20; seed++) {
      if (_drive(roads, at, seconds: 50, seed: seed).any((f) => f.t > 300 / v + 11 && (f.x - at(f.t).x).abs() > 6)) late++;
    }
    expect(late, lessThanOrEqualTo(2));
  });
}
