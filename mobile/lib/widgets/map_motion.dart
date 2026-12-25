import 'dart:async';
import 'dart:math' as math;

import 'package:maplibre_gl/maplibre_gl.dart';

import 'map_base.dart';

/// Changes only the named settings of a layer. The plugin's own property classes also send null for every other
/// setting, which would reset them (see EnglishNames).
class Only implements LayerProperties {
  const Only(this.settings);
  final Map<String, Object> settings;
  @override
  Map<String, dynamic> toJson({bool skipNulls = true}) => settings;
}

typedef Rgb = (int, int, int);

class RouteLook {
  const RouteLook({required this.from, required this.to, required this.light, required this.width});
  final Rgb from, to, light;
  final double width;
}

/// The booked trip, and the road still ahead of the car.
const tripLook = RouteLook(from: (23, 160, 156), to: (6, 58, 59), light: (184, 255, 244), width: 5);
const aheadLook = RouteLook(from: (11, 100, 102), to: (25, 181, 174), light: (214, 255, 250), width: 6.5);

/// Half the length of the light that runs along a route, as a share of the route.
const _lightLen = 0.09;

String _css(Rgb c, [int alpha = 1]) => 'rgba(${c.$1},${c.$2},${c.$3},$alpha)';
Rgb _mix(Rgb a, Rgb b, double t) => (_lerp(a.$1, b.$1, t), _lerp(a.$2, b.$2, t), _lerp(a.$3, b.$3, t));
int _lerp(int a, int b, double t) => (a + (b - a) * t).round();

/// The line-gradient of a route of which the first [drawn] (0–1) shows, with the light at [light] (null = none).
List<Object> routeGradient(RouteLook look, {double drawn = 1, double? light}) {
  final stops = <double>{0, 0.25, 0.5, 0.75, 1};
  if (light != null) {
    for (final d in const [-1, -0.6, -0.3, 0, 0.3, 0.6, 1]) {
      stops.add((light + d * _lightLen).clamp(0.0, 1.0));
    }
  }
  final all = drawn < 1;
  final out = <Object>['interpolate', ['linear'], ['line-progress']];
  for (final p in stops.toList()..sort()) {
    if (all && p >= drawn) break;
    final near = light == null ? 0.0 : math.max(0.0, 1 - (p - light).abs() / _lightLen);
    out.addAll([p, _css(_mix(_mix(look.from, look.to, p), look.light, near))]);
  }
  if (all) {
    final end = _mix(look.from, look.to, drawn);
    out.addAll([drawn, _css(end, drawn > 0 ? 1 : 0), drawn + 0.0005, _css(end, 0)]);
  }
  return out;
}

/// One colour, for the first [drawn] of a route.
List<Object> _solid(Rgb c, double drawn) => ['step', ['line-progress'], _css(c, drawn > 0 ? 1 : 0), drawn.clamp(0.0001, 0.9999), _css(c, drawn < 1 ? 0 : 1)];

/// The routes of a ride map and what moves on them: a new route draws itself, then now and then a light runs along it
/// in the driving direction and a ring spreads where it ends. In between, and while nobody can see the map, nothing
/// is redrawn, to spare the battery.
class MapMotion {
  MapMotion(this._c, {required this.visible, required this.still});
  final MapLibreMapController _c;
  final bool Function() visible;

  /// The phone asks for less movement: routes just appear.
  final bool still;

  static const _frame = Duration(milliseconds: 50);
  static const _drawS = 1.3, _lightS = 1.9, _ringS = 1.1, _restS = 2.8;

  final _clock = Stopwatch()..start();
  Timer? _timer;
  bool _busy = false, _disposed = false, _trip = false, _ahead = false;
  List<double>? _tripEnd, _aheadEnd;
  double _began = 0;
  bool _drawing = false;
  int _seq = 0;

  double get _t => _clock.elapsedMicroseconds / 1e6;

  Future<void> addLayers() async {
    await _addRoute('route', tripLook);
    await _addRoute('car-line', aheadLook);
    await _c.addGeoJsonSource('route-end', emptyCollection);
    await _c.addCircleLayer(
      'route-end',
      'route-end',
      const CircleLayerProperties(circleRadius: 0, circleColor: '#19b5ae', circleOpacity: 0, circleStrokeColor: '#12807f', circleStrokeWidth: 2.5, circleStrokeOpacity: 0, circlePitchAlignment: 'map'),
      enableInteraction: false,
    );
  }

  Future<void> _addRoute(String id, RouteLook look) async {
    await _c.addSource(id, const GeojsonSourceProperties(data: emptyCollection, lineMetrics: true));
    List<Object> wide(double k) => ['interpolate', ['linear'], ['zoom'], 9, look.width * 0.75 * k, 13, look.width * k, 17, look.width * 1.7 * k];
    final glow = _solid(_mix(look.from, look.to, 0.4), 1);
    await _c.addLineLayer(id, '$id-glow', LineLayerProperties(lineGradient: glow, lineWidth: wide(3.4), lineBlur: wide(2.6), lineOpacity: 0.28, lineCap: 'round', lineJoin: 'round'), enableInteraction: false);
    await _c.addLineLayer(id, '$id-casing', LineLayerProperties(lineGradient: _solid((255, 255, 255), 1), lineWidth: wide(1.75), lineCap: 'round', lineJoin: 'round'), enableInteraction: false);
    await _c.addLineLayer(id, '$id-line', LineLayerProperties(lineGradient: routeGradient(look), lineWidth: wide(1), lineCap: 'round', lineJoin: 'round'), enableInteraction: false);
  }

  /// The road route of the booked trip ([lng, lat]), null to clear it.
  Future<void> trip(List<List<double>>? line) async {
    final seq = ++_seq;
    _stop();
    _trip = line != null && line.length > 1;
    _tripEnd = _trip ? line!.last : null;
    final draw = _trip && !still && !_ahead;
    try {
      // hidden before the new line arrives, or it would flash at full length
      if (draw) await _paint('route', tripLook, drawn: 0);
      await _c.setGeoJsonSource('route', _trip ? {'type': 'Feature', 'properties': const {}, 'geometry': {'type': 'LineString', 'coordinates': line}} : emptyCollection);
      if (!draw) await _paint('route', tripLook);
    } catch (_) {}
    if (_disposed || seq != _seq) return;
    if (draw) {
      _start(drawing: true);
    } else {
      _rest(0.5);
    }
  }

  /// Whether the road still ahead of the car is on the map, and where it ends. The booked trip then steps back.
  void ahead(List<double>? end) {
    final on = end != null;
    _aheadEnd = end;
    if (on == _ahead) return;
    _ahead = on;
    _stop();
    _set('route-line', {'line-opacity': on ? 0.35 : 1});
    _set('route-glow', {'line-opacity': on ? 0 : 0.28});
    _paint(on ? 'route' : 'car-line', on ? tripLook : aheadLook).catchError((Object _) {});
    _rest(0.6);
  }

  void dispose() {
    _disposed = true;
    _timer?.cancel();
  }

  void _set(String layer, Map<String, Object> settings) => _c.setLayerProperties(layer, Only(settings)).catchError((Object _) {});

  void _stop() {
    _timer?.cancel();
    _timer = null;
    _drawing = false;
    _ring(null);
  }

  void _start({bool drawing = false}) {
    _timer?.cancel();
    if (_disposed) return;
    _drawing = drawing;
    _began = _t;
    final end = _ahead ? _aheadEnd : _tripEnd;
    if (end != null) _c.setGeoJsonSource('route-end', {'type': 'Feature', 'properties': const {}, 'geometry': {'type': 'Point', 'coordinates': end}}).catchError((Object _) {});
    _timer = Timer.periodic(_frame, (_) => _tick());
  }

  void _rest(double seconds) {
    _timer?.cancel();
    if (_disposed || still || !(_trip || _ahead)) return;
    _timer = Timer(Duration(milliseconds: (seconds * 1000).round()), () => visible() ? _start() : _rest(_restS));
  }

  Future<void> _tick() async {
    // one at a time: on a slow phone frames are left out instead of piling up
    if (_busy || _disposed) return;
    final id = _ahead ? 'car-line' : 'route', look = _ahead ? aheadLook : tripLook;
    final t = _t - _began;
    _busy = true;
    try {
      if (_drawing) {
        final p = math.min(1.0, t / _drawS);
        await _paint(id, look, drawn: 1 - math.pow(1 - p, 3).toDouble());
        if (p >= 1 && _drawing) {
          _drawing = false;
          _rest(0.4);
        }
      } else if (t < _lightS) {
        await _c.setLayerProperties('$id-line', Only({'line-gradient': routeGradient(look, light: -_lightLen + t / _lightS * (1 + 2 * _lightLen))}));
      } else if (t < _lightS + _ringS) {
        _ring((t - _lightS) / _ringS);
      } else {
        _ring(null);
        await _c.setLayerProperties('$id-line', Only({'line-gradient': routeGradient(look)}));
        if (_timer?.isActive ?? false) _rest(_restS);
      }
    } catch (_) {
      // the map is gone or its style is loading again
    } finally {
      _busy = false;
    }
  }

  bool _ringOn = false;
  void _ring(double? p) {
    if (p == null && !_ringOn) return;
    _ringOn = p != null;
    final fade = p == null ? 0.0 : 1 - p;
    _set('route-end', {'circle-radius': p == null ? 0 : 6 + 30 * (1 - math.pow(1 - p, 2)), 'circle-opacity': 0.25 * fade, 'circle-stroke-opacity': fade});
  }

  Future<void> _paint(String id, RouteLook look, {double drawn = 1}) async {
    // never a hair under 1: the two last stops would fall together
    if (drawn > 0.999) drawn = 1;
    await _c.setLayerProperties('$id-line', Only({'line-gradient': routeGradient(look, drawn: drawn)}));
    await _c.setLayerProperties('$id-casing', Only({'line-gradient': _solid((255, 255, 255), drawn)}));
    await _c.setLayerProperties('$id-glow', Only({'line-gradient': _solid(_mix(look.from, look.to, 0.4), drawn)}));
  }
}
