import 'dart:math' as math;

// Moves one car on a live map between the phone's reports, on the road it is really on. The same as the website's
// lib/road-match.ts and lib/car-track.ts: change both together.

class Pt {
  const Pt(this.lat, this.lng);
  final double lat, lng;
  Pt operator +(Pt o) => Pt(lat + o.lat, lng + o.lng);
  Pt operator -(Pt o) => Pt(lat - o.lat, lng - o.lng);
  Pt toward(Pt o, double t) => Pt(lat + (o.lat - lat) * t, lng + (o.lng - lng) * t);
}

const _mPerDeg = 111320.0;
double _rad(double d) => d * math.pi / 180;
double _angle(double a, double b) => _turn(a, b).abs();
double _turn(double from, double to) => (to - from + 540) % 360 - 180;

double metresBetween(Pt a, Pt b) {
  final kx = _mPerDeg * math.cos(_rad((a.lat + b.lat) / 2));
  final dx = (b.lng - a.lng) * kx, dy = (b.lat - a.lat) * _mPerDeg;
  return math.sqrt(dx * dx + dy * dy);
}

/// Compass direction in degrees (0 = north).
double bearingOf(Pt a, Pt b) {
  final kx = math.cos(_rad((a.lat + b.lat) / 2));
  return (math.atan2((b.lng - a.lng) * kx, b.lat - a.lat) * 180 / math.pi + 360) % 360;
}

/// The point [metres] ahead of [p].
Pt aheadOf(Pt p, double heading, double metres) {
  final r = _rad(heading);
  return Pt(p.lat + math.cos(r) * metres / _mPerDeg, p.lng + math.sin(r) * metres / (_mPerDeg * math.cos(_rad(p.lat))));
}

/// A straight piece of road. [route]: part of the planned route, so more likely.
class Segment {
  Segment(this.a, this.b, {required this.oneway, this.route = false}) : heading = bearingOf(a, b);
  final Pt a, b;
  final double heading;
  final bool oneway, route;

  Pt at(double t) => a.toward(b, t);
  Pt endFor(double dir) => dir == heading ? b : a;

  /// The direction it is driven in by a car going [car].
  double directionFor(double? car) => car != null && !oneway && _angle(car, heading) > 90 ? (heading + 180) % 360 : heading;
}

/// A line of points as road pieces driven from start to end.
List<Segment> toSegments(List<Pt> line) => [for (var i = 1; i < line.length; i++) Segment(line[i - 1], line[i], oneway: true, route: true)];

/// Pieces around a point, so searching them on every step stays cheap.
List<Segment> segmentsNear(List<Segment> segments, Pt p, [double metres = _maxM * 2]) {
  final dLat = metres / _mPerDeg, dLng = dLat / math.cos(_rad(p.lat));
  return [
    for (final s in segments)
      if (math.min(s.a.lat, s.b.lat) < p.lat + dLat && math.max(s.a.lat, s.b.lat) > p.lat - dLat && math.min(s.a.lng, s.b.lng) < p.lng + dLng && math.max(s.a.lng, s.b.lng) > p.lng - dLng) s,
  ];
}

// Which road the car is on. The reasons for these values are in lib/road-match.ts.
const _maxM = 90.0;
const _mPerDegreeOff = 0.5;
const _wrongWayM = 60.0;
const _routeBonusM = 8.0;
const _jointM = 3.0;
const _maxBendDeg = 75.0;
const _maxTurnDeg = 130.0;
const _memoryS = 8.0;
const _apartM = 15.0;
const _margin = 15.0;
const _unconnected = 60.0;
const _matchEveryS = 0.1;
const _maxRoads = 12;

({double t, double metres, double length}) _nearest(Pt p, Segment s) {
  final kx = _mPerDeg * math.cos(_rad(p.lat));
  final ax = (s.a.lng - p.lng) * kx, ay = (s.a.lat - p.lat) * _mPerDeg;
  final dx = (s.b.lng - s.a.lng) * kx, dy = (s.b.lat - s.a.lat) * _mPerDeg;
  final len2 = dx * dx + dy * dy;
  final t = len2 > 0 ? (-(ax * dx + ay * dy) / len2).clamp(0.0, 1.0) : 0.0;
  final x = ax + dx * t, y = ay + dy * t;
  return (t: t, metres: math.sqrt(x * x + y * y), length: math.sqrt(len2));
}

/// A road the car may be on. [score]: how badly it fitted lately; [extra]: added to that for being unlikely.
class _Road {
  _Road(this.seg, this.pos, this.heading, {this.score = 0, this.extra = 0});
  Segment seg;
  Pt pos;
  double heading;
  double score, extra;
  double get total => score + extra;
}

/// How badly a road fits, in metres.
double _cost(Pt p, double? heading, Segment s, double dir) {
  final off = heading == null ? 0.0 : _angle(heading, dir);
  return _nearest(p, s).metres + off * _mPerDegreeOff + (off > 100 ? _wrongWayM : 0) - (s.route ? _routeBonusM : 0);
}

/// The road that fits best, wherever the car was before.
_Road? _best(Pt p, double? heading, List<Segment> segments) {
  _Road? found;
  var least = double.infinity;
  for (final s in segments) {
    final near = _nearest(p, s);
    if (near.metres > _maxM) continue;
    final dir = s.directionFor(heading);
    final cost = _cost(p, heading, s, dir);
    if (cost < least) {
      least = cost;
      found = _Road(s, s.at(near.t), dir);
    }
  }
  return found;
}

/// The piece of road that goes on from the end of another one, the straightest.
({Segment seg, double heading})? _onward(Pt end, double heading, List<Segment> segments, Set<Segment> seen) {
  ({Segment seg, double heading})? found;
  var least = _maxBendDeg;
  for (final s in segments) {
    if (seen.contains(s)) continue;
    final near = _nearest(end, s);
    if (near.metres > _jointM) continue;
    final dir = s.directionFor(heading);
    final left = (dir == s.heading ? 1 - near.t : near.t) * near.length;
    final bend = _angle(heading, dir);
    if (left > 0.5 && bend < least) {
      least = bend;
      found = (seg: s, heading: dir);
    }
  }
  return found;
}

/// Keeps one car on its road: every road it could be on is followed at the same time and scored over the last seconds,
/// and the car is drawn on another one only once that has clearly fitted better.
class RoadLock {
  _Road? _current;
  List<_Road> _others = [];
  double _waited = 0;
  bool _driven = false;

  Pt? get pos => _current?.pos;
  double? get heading => _current?.heading;

  /// Moves a road's place to the one nearest to [p], on along the road where that continues. False when it is gone from the map.
  bool _advance(_Road r, Pt p, List<Segment> segments) {
    var seg = r.seg, dir = r.heading;
    final seen = <Segment>{};
    if (!segments.contains(seg)) {
      // the map loaded its roads again: find the same road in the new ones
      final again = _onward(r.pos, dir, segments, seen);
      if (again == null) return false;
      (:seg, heading: dir) = again;
    }
    for (var i = 0; i < 20; i++) {
      final t = _nearest(p, seg).t;
      if ((dir == seg.heading ? t : 1 - t) < 1) break;
      seen.add(seg);
      final next = _onward(seg.endFor(dir), dir, segments, seen);
      if (next == null) break;
      (:seg, heading: dir) = next;
    }
    final near = _nearest(p, seg);
    r
      ..seg = seg
      ..heading = dir
      ..pos = seg.at(near.t);
    return near.metres <= _maxM;
  }

  void follow(Pt p, double? heading, List<Segment> segments, {required bool driving, required double dt, double? accuracy}) {
    if (_current != null && !_advance(_current!, p, segments)) _current = null;
    // a road chosen while standing was a guess: choose again now that the direction is known
    if (driving && !_driven) {
      _driven = true;
      _current = null;
    }
    final own = _current;
    if (own == null) {
      // the first position may well be off: every road near starts equal
      final start = [
        for (final s in segments)
          if (_nearest(p, s) case final near when near.metres <= _maxM) _Road(s, s.at(near.t), s.directionFor(heading)),
      ];
      final costs = {for (final r in start) r: _cost(p, heading, r.seg, r.heading)};
      start.sort((a, b) => costs[a]!.compareTo(costs[b]!));
      _current = start.firstOrNull;
      _others = start.skip(1).take(_maxRoads).toList();
      return;
    }
    // standing still says nothing about the road: the position only wanders
    if (!driving) return;
    _waited += dt;
    if (_waited < _matchEveryS) return;
    final passed = _waited;
    _waited = 0;

    final roads = [own, ..._others.where((r) => _advance(r, p, segments))];
    final known = {for (final r in roads) r.seg};
    for (final r in [...roads]) {
      for (final s in segments) {
        if (known.contains(s)) continue;
        final from = _nearest(r.pos, s);
        if (from.metres > _jointM) continue; // only roads that leave from here
        final dir = s.directionFor(r.heading);
        if (_angle(r.heading, dir) > _maxTurnDeg || (dir == s.heading ? 1 - from.t : from.t) * from.length < 0.5) continue;
        known.add(s);
        roads.add(_Road(s, s.at(_nearest(p, s).t), dir, score: r.score, extra: r.extra));
      }
    }
    final nearby = _best(p, heading, segments);
    if (nearby != null && !roads.any((r) => r.seg == nearby.seg && r.heading == nearby.heading)) {
      nearby
        ..score = roads.map((r) => r.score).reduce(math.min)
        ..extra = _unconnected;
      roads.add(nearby);
    }

    final fade = math.exp(-passed / _memoryS);
    final ownCost = _cost(p, heading, own.seg, own.heading);
    for (final r in roads) {
      final cost = _cost(p, heading, r.seg, r.heading);
      r.score = r.score * fade + cost * passed;
      if (r != own) r.extra = (r.extra + (cost - ownCost) * passed).clamp(0.0, _unconnected);
    }
    // two that have come together on one road are the same from here on
    final kept = [own];
    for (final r in roads.where((r) => r != own).toList()..sort((a, b) => a.total.compareTo(b.total))) {
      if (kept.length < _maxRoads && !kept.any((k) => k.seg == r.seg && k.heading == r.heading)) kept.add(r);
    }
    final first = kept.reduce((a, b) => b.total < a.total ? b : a);
    final strict = ((accuracy ?? 0) / 10).clamp(1.0, 3.0);
    // right after a fork the branches are still side by side: changing over isn't visible yet
    final apart = math.min(1.0, metresBetween(first.pos, own.pos) / _apartM);
    if (first != own && first.score + (first.extra + _margin * apart) * strict < own.score) {
      for (final r in kept) {
        if (r != first) r.extra = math.max(r.extra, first.extra);
      }
      own.extra = _unconnected;
      first.extra = 0;
      _current = first;
    }
    _others = [for (final r in kept) if (r != _current) r];
  }
}

/// The way ahead along the road from a point, [metres] long. Follows bends; straight on where the map has no road.
List<Pt> walk(Pt p, double heading, double metres, List<Segment> segments) {
  final start = _best(p, heading, segments);
  if (start == null) return [p, aheadOf(p, heading, metres)];
  final out = [start.pos];
  var seg = start.seg, dir = start.heading, left = metres;
  final seen = <Segment>{};
  for (var i = 0; i < 200; i++) {
    final at = out.last, end = seg.endFor(dir), length = metresBetween(at, end);
    if (length >= left) return out..add(aheadOf(at, bearingOf(at, end), left));
    if (length > 0.1) out.add(end);
    left -= length;
    seen.add(seg);
    final next = _onward(end, dir, segments, seen);
    if (next == null) break;
    (:seg, heading: dir) = next;
  }
  return out..add(aheadOf(out.last, dir, left));
}

/// The point [metres] along a line.
Pt along(List<Pt> line, double metres) {
  var left = metres;
  for (var i = 1; i < line.length; i++) {
    final len = metresBetween(line[i - 1], line[i]);
    if (len > 0 && left <= len) return line[i - 1].toward(line[i], left / len);
    left -= len;
  }
  return line.last;
}

class CarReport {
  const CarReport(this.pos, {this.kmh, this.heading, this.at, this.seconds, this.stale = false, this.accuracy});
  final Pt pos;
  final double? kmh, heading;

  /// When the position was received (ms): tells a new report from a repeated one.
  final int? at;

  /// How old it was when it got here.
  final double? seconds;
  final bool stale;

  /// Metres.
  final double? accuracy;
}

const _driving = 6.0; // km/h above which the reported direction can be trusted
const _fullS = 5.0; // without a new report the car keeps its speed for this long ...
const _fadeS = 4.0; // ... and then rolls out over this long
const _correctS = 3.0;
const _overshootM = 7.0;
const _catchUpM = 30.0;
const _driftM = 12.0;
const _jumpM = 600.0;

/// Share of its speed a car still has [lead] seconds after its position was measured.
double _rate(double lead) => (1 - (lead - _fullS) / _fadeS).clamp(0.0, 1.0);

/// Seconds at full speed that cover the same distance as [lead] seconds with the roll-out.
double _drivenS(double lead) {
  final fade = (lead - _fullS).clamp(0.0, _fadeS);
  return math.min(lead, _fullS) + fade - fade * fade / (2 * _fadeS);
}

/// Drives a car on along its road at the reported speed, corrected gently towards each new position. Times in seconds.
class CarTrack {
  CarTrack(this._report, this.roads, this._start) {
    _known = _report.heading != null;
    heading = _report.heading ?? 0;
    _plan();
    _p = _goal(_start);
    _follow(0, _start);
    now = _lock.pos ?? _p;
    _off = now - _p;
    if (_lock.heading != null) {
      heading = _lock.heading!;
      _known = true;
    }
  }

  CarReport _report;
  double _start;

  /// Road pieces around the car; set again as the map loads more.
  List<Segment> roads;

  /// Where to draw the car.
  late Pt now;
  late double heading;

  /// Where it is before it is put on the road.
  Pt get position => _p;
  late Pt _p;
  Pt _off = const Pt(0, 0);
  bool _known = false;
  final _lock = RoadLock();
  List<Pt> _way = const [];
  double _wayM = 0;

  double get _speed => _report.stale ? 0 : _report.kmh ?? 0;
  double get _mps => _speed / 3.6;
  double _lead(double t) => (_report.seconds ?? 0) + t - _start;

  void _plan() {
    _wayM = _mps * _drivenS(1000);
    _way = _speed > _driving && _report.heading != null ? walk(_report.pos, _report.heading!, _wayM, roads) : const [];
  }

  /// Where the car should be by now.
  Pt _goal(double t) => _way.length < 2 ? _report.pos : _report.pos + along(_way, _mps * _drivenS(_lead(t))) - _way.first;

  /// The reported direction, turned along with the road since then.
  double? _course(double t) {
    final h = _report.heading;
    if (h == null || _way.length < 2) return h;
    double dir(double m) => bearingOf(along(_way, m), along(_way, m + 2));
    return (h + _turn(dir(0), dir(math.min(_mps * _drivenS(_lead(t)), _wayM - 2))) + 360) % 360;
  }

  void _follow(double dt, double t) {
    final driving = _speed > _driving;
    // a standing car keeps the direction it came from: that is what tells the two sides of a road apart
    final h = (driving ? _course(t) : null) ?? (_known ? heading : null);
    _lock.follow(_p, h, roads, driving: driving, dt: math.min(dt, 1), accuracy: _report.accuracy);
  }

  void update(CarReport r, double t) {
    final fresh = r.at == null || r.at != _report.at;
    final parked = (r.kmh ?? 0) < 1 && (_report.kmh ?? 0) < 1 && metresBetween(_report.pos, r.pos) < _driftM;
    _report = CarReport(fresh && !parked ? r.pos : _report.pos,
        kmh: r.kmh, heading: r.heading, at: r.at, seconds: fresh ? r.seconds : _report.seconds, stale: r.stale, accuracy: r.accuracy);
    if (!fresh) return;
    _start = t;
    if (r.heading != null && !_known) {
      heading = r.heading!;
      _known = true;
    }
    _plan();
    final goal = _goal(t);
    if (metresBetween(_p, goal) > _jumpM) _p = goal;
  }

  /// Advances the car by [dt] seconds. Returns whether it is still moving.
  bool step(double t, double dt) {
    final driving = _speed > _driving, pace = _rate(_lead(t)), rolling = driving && pace > 0;
    final goal = _goal(t), error = metresBetween(_p, goal);
    if (dt > 2) {
      _p = goal; // the app was in the background
    } else if (rolling) {
      // drawn ahead of the phone (it is braking): slow down instead of rolling back later
      final early = error > _overshootM && _turn(heading, bearingOf(_p, goal)).abs() > 90 ? error - _overshootM : 0.0;
      // in the phone's own direction: along the drawn road, a wrong road would seem right
      _p = aheadOf(_p, _course(t) ?? heading, _mps * dt * pace * math.max(0.1, 1 - early / 12));
    }
    final hold = !driving && error < _driftM;
    if (!hold) _p = _p.toward(goal, 1 - math.exp(-dt / (rolling && error < _catchUpM ? _correctS : 0.8)));

    _follow(dt, t);
    final ease = 1 - math.exp(-dt / 0.25);
    final want = (_lock.pos ?? _p) - _p;
    _off = _off.toward(want, ease);
    now = _p + _off;
    final left = _turn(heading, _lock.heading ?? _report.heading ?? heading);
    heading = (heading + left * ease + 360) % 360;
    return rolling || (!hold && metresBetween(_p, goal) > 0.3) || left.abs() > 0.5 || (want.lat - _off.lat).abs() + (want.lng - _off.lng).abs() > 1e-6;
  }
}
