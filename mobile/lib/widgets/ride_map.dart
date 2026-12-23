import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:maplibre_gl/maplibre_gl.dart';

import '../core/api.dart';
import '../core/config.dart';
import '../core/location.dart';
import 'map_base.dart';

class RouteInfo {
  final num km;
  final num minutes;
  final bool approx;
  const RouteInfo(this.km, this.minutes, this.approx);
}

/// The assigned car, live. [heading] in degrees (0 = north).
class LiveCar {
  final double lat, lng;
  final double? heading;
  final bool stale;
  const LiveCar(this.lat, this.lng, {this.heading, this.stale = false});

  bool same(LiveCar? o) => o != null && o.lat == lat && o.lng == lng && o.heading == heading && o.stale == stale;
}

/// Ride map (components/map/MapLibreMap.tsx, light theme): pins, the road route with a dotted link to pins
/// off the road, a "⇅ 37 km · 37 min" chip and, when [live], the person's own position with a locate button.
class RideMap extends StatefulWidget {
  const RideMap({super.key, required this.points, this.route = false, this.live = false, this.stats = false, this.onRouteInfo, this.onLocate, this.car, this.carLine, this.height = 256, this.radius = 24});
  final List<MapPoint> points;
  final bool route;
  final bool live;
  final bool stats;
  final void Function(RouteInfo?)? onRouteInfo;
  final void Function(Spot)? onLocate;
  final LiveCar? car;

  /// Road still ahead of the car, [lng, lat].
  final List<List<double>>? carLine;
  final double height;
  final double radius;

  /// Points of a ride's stops: first = pickup, last = drop, the rest numbered stops.
  static List<MapPoint> stopsToPoints(List<Json> stops) => [
        for (var i = 0; i < stops.length; i++)
          MapPoint(
            stops[i].n('lat').toDouble(),
            stops[i].n('lng').toDouble(),
            i == 0 ? 'pickup' : (i == stops.length - 1 ? 'drop' : 'stop'),
            stops[i].s('name'),
          ),
      ];

  @override
  State<RideMap> createState() => _RideMapState();
}

class _RideMapState extends State<RideMap> {
  MapLibreMapController? _c;
  bool _ready = false;
  String _shownKey = '';
  String _routeKey = '';
  RouteInfo? _info;
  final Set<String> _images = {};
  StreamSubscription? _live;
  Spot? _me;
  bool _meCentered = false;
  bool _geoError = false;
  int _routeSeq = 0;
  Timer? _glide;
  ({double lat, double lng, double heading})? _carShown;

  String get _key => widget.points.map((p) => p.key).join('|');

  @override
  void didUpdateWidget(covariant RideMap old) {
    super.didUpdateWidget(old);
    if (_ready && _key != _shownKey) {
      _drawPins();
      _fit();
    }
    if (_ready && ('$_key${widget.route}' != _routeKey)) _loadRoute();
    if (_ready && (widget.car == null ? old.car != null : !widget.car!.same(old.car))) _drawCar();
    if (_ready && !identical(widget.carLine, old.carLine)) _drawCarLine();
  }

  @override
  void dispose() {
    _glide?.cancel();
    _live?.cancel();
    super.dispose();
  }

  Future<void> _onStyle() async {
    final c = _c;
    if (c == null) return;
    await restyleMap(c);
    try {
      await c.addGeoJsonSource('route-walk', emptyCollection);
      await c.addLineLayer('route-walk', 'route-walk', const LineLayerProperties(lineColor: '#52525b', lineWidth: 3, lineDasharray: [0.1, 2], lineCap: 'round'));
      await c.addGeoJsonSource('route', emptyCollection);
      await c.addLineLayer('route', 'route-casing', const LineLayerProperties(lineColor: '#ffffff', lineWidth: 9, lineCap: 'round', lineJoin: 'round'));
      await c.addLineLayer('route', 'route-line', const LineLayerProperties(lineColor: '#000000', lineWidth: 4.5, lineCap: 'round', lineJoin: 'round'));
      await c.addGeoJsonSource('car-line', emptyCollection);
      await c.addLineLayer('car-line', 'car-line', const LineLayerProperties(lineColor: '#12807f', lineWidth: 5.5, lineCap: 'round', lineJoin: 'round'));
      await c.addGeoJsonSource('me-acc', emptyCollection);
      await c.addFillLayer('me-acc', 'me-acc', const FillLayerProperties(fillColor: '#3b82f6', fillOpacity: 0.14));
      await c.addGeoJsonSource('me', emptyCollection);
      await c.addCircleLayer('me', 'me-dot', const CircleLayerProperties(circleRadius: 8, circleColor: '#3b82f6', circleStrokeColor: '#ffffff', circleStrokeWidth: 3));
      await c.addGeoJsonSource('pins', emptyCollection);
      await c.addSymbolLayer(
        'pins',
        'pins',
        const SymbolLayerProperties(
          iconImage: ['get', 'icon'],
          iconAnchor: ['get', 'anchor'],
          iconAllowOverlap: true,
          iconIgnorePlacement: true,
          symbolSortKey: ['get', 'order'],
        ),
        enableInteraction: false,
      );
      await addPinImage(c, 'car-live', await carImage(stale: false));
      await addPinImage(c, 'car-stale', await carImage(stale: true));
      await c.addGeoJsonSource('car', emptyCollection);
      await c.addSymbolLayer(
        'car',
        'car',
        const SymbolLayerProperties(iconImage: ['get', 'icon'], iconRotate: ['get', 'heading'], iconRotationAlignment: 'map', iconAllowOverlap: true, iconIgnorePlacement: true),
        enableInteraction: false,
      );
    } catch (_) {}
    if (!mounted) return;
    setState(() => _ready = true);
    await _drawPins();
    await _fit();
    _loadRoute();
    _drawCarLine();
    _drawCar();
    if (widget.live) _startLive();
  }

  Future<void> _drawCarLine() async {
    final line = widget.carLine;
    try {
      await _c?.setGeoJsonSource(
        'car-line',
        line != null && line.length > 1
            ? {
                'type': 'Feature',
                'properties': {},
                'geometry': {'type': 'LineString', 'coordinates': line},
              }
            : emptyCollection,
      );
    } catch (_) {}
  }

  /// Glides the car from where it is shown to its new position.
  void _drawCar() {
    _glide?.cancel();
    final car = widget.car;
    if (car == null) {
      _carShown = null;
      _c?.setGeoJsonSource('car', emptyCollection).catchError((Object _) {});
      return;
    }
    final from = _carShown;
    final moved = from == null ? double.infinity : metres(from.lat, from.lng, car.lat, car.lng);
    final heading = car.heading ?? from?.heading ?? 0;
    if (from == null) _fit(); // first time: the car joins the view
    // a long jump means the signal came back: no glide
    if (from == null || moved < 1 || moved > 2000) return _putCar(car.lat, car.lng, heading, car.stale);
    final turn = (heading - from.heading + 540) % 360 - 180; // the short way round
    const steps = 25;
    var i = 0;
    _glide = Timer.periodic(const Duration(milliseconds: 100), (t) {
      if (!mounted) return t.cancel();
      i++;
      final f = i / steps;
      _putCar(from.lat + (car.lat - from.lat) * f, from.lng + (car.lng - from.lng) * f, from.heading + turn * math.min(1, f * 3), car.stale);
      if (i >= steps) t.cancel();
    });
  }

  void _putCar(double lat, double lng, double heading, bool stale) {
    _carShown = (lat: lat, lng: lng, heading: heading);
    _c?.setGeoJsonSource('car', {
      'type': 'Feature',
      'properties': {'icon': stale ? 'car-stale' : 'car-live', 'heading': heading},
      'geometry': {
        'type': 'Point',
        'coordinates': [lng, lat],
      },
    }).catchError((Object _) {});
  }

  Future<void> _drawPins() async {
    final c = _c;
    if (c == null) return;
    final key = _key;
    _shownKey = key;
    final features = <Map<String, dynamic>>[];
    var stopNo = 0;
    var order = 0;
    for (final p in widget.points) {
      if (p.kind == 'stop') stopNo++;
      final name = 'pin-${p.kind}-${p.label ?? ''}-${p.kind == 'stop' ? stopNo : 0}';
      if (!_images.contains(name)) {
        try {
          await addPinImage(c, name, await pinImage(p, stopNo));
          _images.add(name);
        } catch (_) {}
      }
      final tall = p.kind == 'pickup' || p.kind == 'drop';
      features.add({
        'type': 'Feature',
        'properties': {'icon': name, 'anchor': tall ? 'bottom' : 'center', 'order': tall ? 10 + order : order},
        'geometry': {'type': 'Point', 'coordinates': [p.lng, p.lat]},
      });
      order++;
    }
    if (_shownKey != key) return;
    try {
      await c.setGeoJsonSource('pins', {'type': 'FeatureCollection', 'features': features});
    } catch (_) {}
  }

  Future<void> _fit() async {
    final c = _c;
    if (c == null || widget.points.isEmpty) return;
    final car = widget.car;
    await fitPoints(c, [...widget.points, if (car != null) MapPoint(car.lat, car.lng, 'car')], height: widget.height, stats: widget.stats);
  }

  Future<void> _loadRoute() async {
    final c = _c;
    if (c == null) return;
    _routeKey = '$_key${widget.route}';
    final seq = ++_routeSeq;
    final stops = widget.points.where((p) => p.kind == 'pickup' || p.kind == 'stop' || p.kind == 'drop').toList();
    if (!widget.route || stops.length < 2) {
      await _setRoute(null, null);
      _setInfo(null);
      return;
    }
    final pts = stops.map((p) => '${p.lat},${p.lng}').join(';');
    Future<Json?> get() async {
      try {
        return await Api.I.get('/api/route', query: {'pts': pts});
      } catch (_) {
        return null;
      }
    }

    bool ok(Json? d) => d != null && d['coords'] is List && (d['coords'] as List).isNotEmpty && d['km'] != null && d['minutes'] != null;
    // the free routing servers fail now and then: try once more before giving up
    var d = await get();
    if (!ok(d)) {
      await Future<void>.delayed(const Duration(milliseconds: 1500));
      if (seq != _routeSeq || !mounted) return;
      d = await get();
    }
    if (seq != _routeSeq || !mounted) return;
    if (ok(d)) {
      final coords = (d!['coords'] as List).map((e) {
        final l = e as List;
        return [(l[1] as num).toDouble(), (l[0] as num).toDouble()];
      }).toList();
      // the road route starts/ends at the nearest road; link it to a pin inside a building with a short dotted line
      final first = stops.first, last = stops.last;
      final links = <List<List<double>>>[];
      bool far(MapPoint p, List<double> c) => metres(p.lat, p.lng, c[1], c[0]) > 15;
      if (far(first, coords.first)) {
        links.add([
          [first.lng, first.lat],
          coords.first,
        ]);
      }
      if (far(last, coords.last)) {
        links.add([
          coords.last,
          [last.lng, last.lat],
        ]);
      }
      await _setRoute(
        {'type': 'Feature', 'properties': {}, 'geometry': {'type': 'LineString', 'coordinates': coords}},
        links.isEmpty ? null : {'type': 'Feature', 'properties': {}, 'geometry': {'type': 'MultiLineString', 'coordinates': links}},
      );
      _setInfo(RouteInfo(d.n('km'), d.n('minutes'), false));
    } else {
      // no road route available: never draw a straight line through buildings, only estimate the distance
      await _setRoute(null, null);
      var km = 0.0;
      for (var i = 1; i < stops.length; i++) {
        km += haversineKm(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
      }
      km = (km * 1.3 * 10).round() / 10;
      _setInfo(RouteInfo(km, (km / 40 * 60).round(), true));
    }
  }

  Future<void> _setRoute(Map<String, dynamic>? line, Map<String, dynamic>? walk) async {
    final c = _c;
    if (c == null) return;
    try {
      await c.setGeoJsonSource('route', line ?? emptyCollection);
      await c.setGeoJsonSource('route-walk', walk ?? emptyCollection);
    } catch (_) {}
  }

  void _setInfo(RouteInfo? r) {
    if (!mounted) return;
    setState(() => _info = r);
    widget.onRouteInfo?.call(r);
  }

  // Live location (only while this map is open).
  Future<void> _startLive() async {
    _live?.cancel();
    try {
      await ensureLocation();
    } catch (_) {
      if (mounted) setState(() => _geoError = true);
      return;
    }
    // last reading shown: a much rougher one (Wi-Fi / cell fallback) right after a GPS fix would make the dot jump
    double? shownAcc;
    DateTime? shownAt;
    _live = watchPosition().listen((pos) async {
      final acc = pos.accuracy;
      if (shownAcc != null && acc > math.max(50, shownAcc! * 3) && pos.timestamp.difference(shownAt!).inSeconds < 20) return;
      shownAcc = acc;
      shownAt = pos.timestamp;
      final s = Spot(pos.latitude, pos.longitude, acc.round());
      final c = _c;
      if (c == null || !mounted) return;
      setState(() {
        _me = s;
        _geoError = false;
      });
      widget.onLocate?.call(s);
      try {
        await c.setGeoJsonSource('me', {
          'type': 'Feature',
          'properties': {},
          'geometry': {'type': 'Point', 'coordinates': [s.lng, s.lat]},
        });
        await c.setGeoJsonSource('me-acc', _circle(s.lng, s.lat, math.min(acc, 500)));
      } catch (_) {}
      if (!_meCentered && widget.points.isEmpty) {
        c.moveCamera(CameraUpdate.newLatLngZoom(LatLng(s.lat, s.lng), 15));
      }
      _meCentered = true;
    }, onError: (_) {
      if (mounted) setState(() => _geoError = true);
    });
  }

  Map<String, dynamic> _circle(double lng, double lat, double meters) {
    final coords = <List<double>>[];
    final dLat = meters / 111320;
    final dLng = meters / (111320 * math.cos(lat * math.pi / 180));
    for (var i = 0; i <= 48; i++) {
      final a = i / 48 * math.pi * 2;
      coords.add([lng + dLng * math.cos(a), lat + dLat * math.sin(a)]);
    }
    return {
      'type': 'Feature',
      'properties': {},
      'geometry': {
        'type': 'Polygon',
        'coordinates': [coords],
      },
    };
  }

  @override
  Widget build(BuildContext context) {
    final first = widget.points.isNotEmpty ? widget.points.first : null;
    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.radius),
      child: SizedBox(
        height: widget.height,
        child: Stack(children: [
          const Positioned.fill(child: ColoredBox(color: Color(0xFFF2F3F0))),
          Positioned.fill(
            child: MapLibreMap(
              styleString: mapStyleLight,
              initialCameraPosition: CameraPosition(target: LatLng(first?.lat ?? riyadhLat, first?.lng ?? riyadhLng), zoom: first != null ? 13 : 11),
              onMapCreated: (c) => _c = c,
              onStyleLoadedCallback: _onStyle,
              rotateGesturesEnabled: false,
              tiltGesturesEnabled: false,
              compassEnabled: false,
              myLocationEnabled: false,
              attributionButtonPosition: widget.stats ? AttributionButtonPosition.bottomLeft : AttributionButtonPosition.topLeft,
              gestureRecognizers: <Factory<OneSequenceGestureRecognizer>>{Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer())},
            ),
          ),
          if (widget.live)
            Positioned(
              right: 12,
              top: 12,
              child: Material(
                color: Colors.white,
                shape: const CircleBorder(),
                elevation: 6,
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: () {
                    final me = _me;
                    if (me != null) {
                      _c?.animateCamera(CameraUpdate.newLatLngZoom(LatLng(me.lat, me.lng), 16), duration: const Duration(milliseconds: 700));
                    } else if (_geoError) {
                      _startLive();
                    }
                  },
                  child: SizedBox(
                    width: 40,
                    height: 40,
                    child: Stack(clipBehavior: Clip.none, children: [
                      const Center(child: Icon(Icons.my_location_rounded, size: 20, color: Color(0xFF0B0B0C))),
                      if (_geoError)
                        Positioned(
                          right: -1,
                          top: -1,
                          child: Container(width: 12, height: 12, decoration: BoxDecoration(color: const Color(0xFFF43F5E), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2))),
                        ),
                    ]),
                  ),
                ),
              ),
            ),
          if (widget.stats && _info != null)
            Positioned(
              left: 0,
              right: 0,
              bottom: 16,
              child: IgnorePointer(
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.95),
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: Colors.black.withValues(alpha: 0.1)),
                      boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 12, offset: Offset(0, 4))],
                    ),
                    child: Text('⇅ ${_info!.approx ? '~' : ''}${_info!.km} km · ${_info!.minutes} min', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Colors.black)),
                  ),
                ),
              ),
            ),
        ]),
      ),
    );
  }
}
