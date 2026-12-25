import 'dart:async';
import 'dart:math' as math;

import 'package:maplibre_gl/maplibre_gl.dart';

import '../core/car_track.dart';
import 'map_base.dart';

/// Draws the moving car (source 'car') and the road still ahead of it (source 'car-line') on a map, between the
/// reports of the chauffeur's phone. The movement itself is in core/car_track.dart.
class CarOnMap {
  CarOnMap(this._c, {this.onAhead});
  final MapLibreMapController _c;

  /// Called with the end of the road still ahead each time that is drawn, null when there is none.
  final void Function(List<double>? end)? onAhead;

  /// The road still ahead of the car as it was last drawn, [lng, lat].
  List<List<double>> get ahead => _left;
  List<List<double>> _left = const [];

  /// Image of the bubble over the car, '' = none.
  String _note = '';
  set note(String image) {
    if (image == _note) return;
    _note = image;
    _draw();
  }

  static const _step = Duration(milliseconds: 50);

  /// Further out, the map only has simplified roads and leaves small ones out: a car would be put on the wrong one.
  static const _minZoom = 14;
  static const _notForCars = {'path', 'track', 'pier', 'rail', 'transit', 'ferry', 'aerialway', 'cable_car', 'gondola'};

  final _clock = Stopwatch()..start();
  CarTrack? _track;
  bool _stale = false, _drawing = false, _reading = false, _disposed = false;
  Timer? _timer;
  double _last = 0, _lookedAt = -10, _readAt = -10, _lineAt = -10;
  Pt? _readFrom;
  List<Segment> _roads = const [], _route = const [];
  List<List<double>> _line = const [];
  double _alongKm = 0;

  double get _t => _clock.elapsedMicroseconds / 1e6;

  /// Where the car is drawn, null when there is none.
  Pt? get shown => _track?.now;

  /// A new report, or null to take the car off the map.
  void update(CarReport? report) {
    if (report == null) {
      _timer?.cancel();
      _timer = null;
      _track = null;
      _c.setGeoJsonSource('car', emptyCollection).catchError((Object _) {});
      return;
    }
    _stale = report.stale;
    final track = _track;
    if (track == null) {
      _track = CarTrack(report, _near(report.pos), _t);
    } else {
      track.update(report, _t);
    }
    _draw();
    if (_timer != null) return;
    _last = _t;
    _timer = Timer.periodic(_step, (_) => _tick());
  }

  /// The road route ([lng, lat]) the car is driving, and how much of it lies behind the car.
  void route(List<List<double>>? line, double alongKm) {
    if (!identical(line, _line)) {
      _line = line ?? const [];
      _route = toSegments([for (final p in _line) Pt(p[1], p[0])]);
    }
    _alongKm = alongKm;
    _drawLine();
  }

  void dispose() {
    _disposed = true;
    _timer?.cancel();
  }

  List<Segment> _near(Pt p) => [...segmentsNear(_roads, p), if (_roads.isNotEmpty) ...segmentsNear(_route, p)];

  void _tick() {
    final track = _track;
    if (track == null) return;
    final t = _t, dt = t - _last;
    _last = t;
    if (t - _lookedAt > 0.5) {
      _lookedAt = t;
      _readRoads(track.position);
      track.roads = _near(track.position);
    }
    final moving = track.step(t, dt);
    _draw();
    if (t - _lineAt > 1) _drawLine();
    if (!moving && _readFrom != null) {
      _timer?.cancel();
      _timer = null;
      _drawLine();
    }
  }

  void _draw() {
    final track = _track;
    // one at a time: on a slow phone frames are left out instead of piling up
    if (track == null || _drawing || _disposed) return;
    _drawing = true;
    _c
        .setGeoJsonSource('car', {
          'type': 'Feature',
          'properties': {'icon': _stale ? 'car-stale' : 'car-live', 'heading': track.heading, 'glow': _stale ? 0 : 1, 'note': _stale ? '' : _note},
          'geometry': {
            'type': 'Point',
            'coordinates': [track.now.lng, track.now.lat],
          },
        })
        .catchError((Object _) {})
        .whenComplete(() => _drawing = false);
  }

  void _drawLine() {
    if (_disposed) return;
    _lineAt = _t;
    var from = _alongKm;
    final car = _track?.now;
    if (car != null && _line.length > 1) {
      // the road ahead starts at the car as it is drawn, not at the last report
      final start = math.max(0.0, _alongKm - 0.1);
      final near = _along(car, start, _alongKm + 0.4);
      if (near != null) from = near;
    }
    final left = _left = cutLine(_line, from);
    onAhead?.call(left.length > 1 ? left.last : null);
    _c
        .setGeoJsonSource(
          'car-line',
          left.length > 1
              ? {
                  'type': 'Feature',
                  'properties': {},
                  'geometry': {'type': 'LineString', 'coordinates': left},
                }
              : emptyCollection,
        )
        .catchError((Object _) {});
  }

  /// How far along the route (km) the point nearest to [p] is, between two distances; null when the route isn't near.
  double? _along(Pt p, double fromKm, double toKm) {
    var walked = 0.0, best = 50.0;
    double? at;
    for (final s in _route) {
      final km = metresBetween(s.a, s.b) / 1000;
      if (walked > toKm) break;
      if (walked + km >= fromKm) {
        final kx = math.cos(p.lat * math.pi / 180);
        final dx = (s.b.lng - s.a.lng) * kx, dy = s.b.lat - s.a.lat, len2 = dx * dx + dy * dy;
        final t = len2 > 0 ? (((p.lng - s.a.lng) * kx * dx + (p.lat - s.a.lat) * dy) / len2).clamp(0.0, 1.0) : 0.0;
        final metres = metresBetween(p, s.at(t));
        if (metres < best) {
          best = metres;
          at = walked + km * t;
        }
      }
      walked += km;
    }
    return at;
  }

  /// Takes the roads around the car from the map tiles on screen, again after every 150 m.
  Future<void> _readRoads(Pt p) async {
    final from = _readFrom;
    if (_reading || _t - _readAt < 2 || (from != null && _roads.isNotEmpty && metresBetween(from, p) < 150)) return;
    _reading = true;
    _readAt = _t;
    try {
      final zoom = (await _c.queryCameraPosition())?.zoom ?? 0;
      final found = zoom < _minZoom ? const [] : await _c.querySourceFeatures('openmaptiles', 'transportation', null);
      if (_disposed) return;
      final near = <Segment>[];
      for (final f in found.whereType<Map>()) {
        final props = f['properties'] as Map? ?? const {};
        if (_notForCars.contains(props['class'])) continue;
        final g = f['geometry'] as Map? ?? const {};
        final lines = switch (g['type']) { 'LineString' => [g['coordinates']], 'MultiLineString' => g['coordinates'] as List, _ => const [] };
        final oneway = (props['oneway'] as num?) ?? 0;
        for (final line in lines.whereType<List>()) {
          final pts = [for (final q in line.whereType<List>()) Pt((q[1] as num).toDouble(), (q[0] as num).toDouble())];
          for (var i = 1; i < pts.length; i++) {
            near.add(oneway == -1 ? Segment(pts[i], pts[i - 1], oneway: true) : Segment(pts[i - 1], pts[i], oneway: oneway != 0));
          }
        }
      }
      _roads = segmentsNear(near, p, 500);
      _readFrom = p;
    } catch (_) {
      // no road shapes: the car follows its reported positions
      _readFrom = p;
    } finally {
      _reading = false;
      _lookedAt = -10; // put the car on them right away
    }
  }
}
