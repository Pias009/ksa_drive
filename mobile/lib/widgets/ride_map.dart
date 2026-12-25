import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:maplibre_gl/maplibre_gl.dart';

import '../core/api.dart';
import '../core/car_track.dart';
import '../core/config.dart';
import '../core/location.dart';
import 'car_on_map.dart';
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

  /// km/h, metres, and when the position came in (ms) and how old it was then.
  final double? speedKmh, accuracy;
  final int? at, ageMs;
  const LiveCar(this.lat, this.lng, {this.heading, this.stale = false, this.speedKmh, this.accuracy, this.at, this.ageMs});

  bool same(LiveCar? o) => o != null && o.lat == lat && o.lng == lng && o.heading == heading && o.stale == stale && o.at == at && o.speedKmh == speedKmh;
}

/// Ride map (components/map/MapLibreMap.tsx, light theme): pins, the road route with a dotted link to pins
/// off the road, a "⇅ 37 km · 37 min" chip and the car with a locate button. The car is the assigned one ([car]) or,
/// on the chauffeur's own screens ([live]), this phone's position. No blue GPS dot: passengers only see the car.
class RideMap extends StatefulWidget {
  const RideMap({super.key, required this.points, this.route = false, this.live = false, this.stats = false, this.onRouteInfo, this.onLocate, this.car, this.carLine, this.carAlongKm = 0, this.height = 256, this.radius = 24, this.cover, this.topInset = 0, this.expandable = true, this.corner});
  final List<MapPoint> points;
  final bool route;

  /// Chauffeur screens only: this phone's position is drawn as the car.
  final bool live;
  final bool stats;
  final void Function(RouteInfo?)? onRouteInfo;
  final void Function(Spot)? onLocate;
  final LiveCar? car;

  /// Road route the car is driving, [lng, lat], and how much of it is behind the car. Only the part ahead is drawn.
  final List<List<double>>? carLine;
  final double carAlongKm;
  final double height;
  final double radius;

  /// Pixels at the bottom hidden by a sheet over the map (see MapSheet): the route stays in the part that shows.
  final ValueListenable<double>? cover;

  /// Height of the status bar when the map runs under it.
  final double topInset;

  /// Shows a button that opens this map full screen.
  final bool expandable;

  /// Shown in the top right corner, above the map's buttons.
  final Widget? corner;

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
  LiveCar? _mine;
  bool _meCentered = false;
  bool _geoError = false;
  int _routeSeq = 0;
  CarOnMap? _carOnMap;
  Timer? _coverT;
  double _fitCover = 0;
  bool _touched = false; // moved by hand: the sheet no longer moves the camera

  /// The same map while it is open full screen; it gets every update of this one.
  ValueNotifier<RideMap>? _full;

  LiveCar? get _car => widget.car ?? _mine;

  String get _key => widget.points.map((p) => p.key).join('|');

  @override
  void initState() {
    super.initState();
    _fitCover = _coverNow;
    widget.cover?.addListener(_onCover);
  }

  double get _coverNow => math.min(widget.cover?.value ?? 0, widget.height * 0.7);

  /// The sheet stopped somewhere else: show the route in the part of the map that is open now.
  void _onCover() {
    _coverT?.cancel();
    _coverT = Timer(const Duration(milliseconds: 180), () {
      if (!mounted || !_ready || _touched) return;
      // sheet (almost) fully up: nothing of the map to arrange
      if ((widget.cover?.value ?? 0) > widget.height * 0.75) return;
      if ((_coverNow - _fitCover).abs() > 24) _fit(animate: true);
    });
  }

  Future<void> _openFull() async {
    final full = _full = ValueNotifier(widget);
    await Navigator.of(context, rootNavigator: true).push<void>(MaterialPageRoute(fullscreenDialog: true, builder: (_) => _FullMap(full)));
    _full = null;
  }

  @override
  void didUpdateWidget(covariant RideMap old) {
    super.didUpdateWidget(old);
    if (old.cover != widget.cover) {
      old.cover?.removeListener(_onCover);
      widget.cover?.addListener(_onCover);
    }
    if (_full != null) {
      final now = widget;
      WidgetsBinding.instance.addPostFrameCallback((_) => _full?.value = now);
    }
    if (_ready && _key != _shownKey) {
      _drawPins();
      _touched = false;
      _fit();
    }
    if (_ready && ('$_key${widget.route}' != _routeKey)) _loadRoute();
    if (_ready && (widget.car == null ? old.car != null : !widget.car!.same(old.car))) _drawCar();
    if (_ready && (!identical(widget.carLine, old.carLine) || widget.carAlongKm != old.carAlongKm)) _drawCarLine();
  }

  @override
  void dispose() {
    widget.cover?.removeListener(_onCover);
    _coverT?.cancel();
    _carOnMap?.dispose();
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
    _carOnMap?.dispose();
    _carOnMap = CarOnMap(c);
    setState(() => _ready = true);
    await _drawPins();
    await _fit();
    _loadRoute();
    _drawCarLine();
    _drawCar();
    if (widget.live) _startLive();
  }

  void _drawCarLine() => _carOnMap?.route(widget.carLine, widget.carAlongKm);

  /// A new report: the car drives on along its road from where it is shown (see CarOnMap).
  void _drawCar() {
    final car = _car;
    final on = _carOnMap;
    if (on == null) return;
    final first = on.shown == null;
    on.update(car == null
        ? null
        : CarReport(Pt(car.lat, car.lng),
            kmh: car.speedKmh, heading: car.heading, at: car.at, seconds: car.ageMs == null ? null : car.ageMs! / 1000, stale: car.stale, accuracy: car.accuracy));
    if (car != null && first) _fit(); // the car joins the view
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

  Future<void> _fit({bool animate = false}) async {
    final c = _c;
    if (c == null) return;
    final cover = _fitCover = _coverNow;
    if (widget.points.isEmpty) {
      if (animate) {
        try {
          await c.animateCamera(CameraUpdate.newLatLngZoom(aimAbove(riyadhLat, riyadhLng, 11, cover), 11), duration: const Duration(milliseconds: 400));
        } catch (_) {}
      }
      return;
    }
    final car = _car;
    await fitPoints(c, [...widget.points, if (car != null) MapPoint(car.lat, car.lng, 'car')], height: widget.height, stats: widget.stats, cover: cover, animate: animate);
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
    // last reading shown: a much rougher one (Wi-Fi / cell fallback) right after a GPS fix would make the car jump
    double? shownAcc;
    DateTime? shownAt;
    _live = watchPosition().listen((pos) {
      final acc = pos.accuracy;
      if (shownAcc != null && acc > math.max(50, shownAcc! * 3) && pos.timestamp.difference(shownAt!).inSeconds < 20) return;
      shownAcc = acc;
      shownAt = pos.timestamp;
      final s = Spot(pos.latitude, pos.longitude, acc.round());
      final c = _c;
      if (c == null || !mounted) return;
      setState(() {
        // the direction is only right while moving; standing still the car keeps the last one
        _mine = LiveCar(s.lat, s.lng, heading: pos.speed > 1 ? pos.heading : _mine?.heading, speedKmh: pos.speed * 3.6, accuracy: acc, at: pos.timestamp.millisecondsSinceEpoch);
        _geoError = false;
      });
      widget.onLocate?.call(s);
      _drawCar();
      if (!_meCentered && widget.points.isEmpty) {
        c.moveCamera(CameraUpdate.newLatLngZoom(LatLng(s.lat, s.lng), 15));
      }
      _meCentered = true;
    }, onError: (_) {
      if (mounted) setState(() => _geoError = true);
    });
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
              initialCameraPosition: CameraPosition(target: aimAbove(first?.lat ?? riyadhLat, first?.lng ?? riyadhLng, first != null ? 13 : 11, _coverNow), zoom: first != null ? 13 : 11),
              onMapCreated: (c) => _c = c,
              onStyleLoadedCallback: _onStyle,
              onCameraMoveStarted: (reason) {
                if (reason == CameraMoveReason.gesture) _touched = true;
              },
              rotateGesturesEnabled: false,
              tiltGesturesEnabled: false,
              compassEnabled: false,
              myLocationEnabled: false,
              attributionButtonPosition: widget.cover == null && (widget.stats || widget.topInset > 0 || widget.corner != null) ? AttributionButtonPosition.bottomLeft : AttributionButtonPosition.topLeft,
              gestureRecognizers: <Factory<OneSequenceGestureRecognizer>>{Factory<OneSequenceGestureRecognizer>(() => EagerGestureRecognizer())},
            ),
          ),
          Positioned(
            right: 12,
            top: widget.topInset + 12,
            child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              ?widget.corner,
              if (widget.live || widget.car != null) ...[
                if (widget.corner != null) const SizedBox(height: 8),
                _locateButton(),
              ],
              if (widget.expandable && widget.corner == null) ...[
                if (widget.live || widget.car != null) const SizedBox(height: 8),
                _fullButton(),
              ],
            ]),
          ),
          // a small map has no room for it under the corner
          if (widget.expandable && widget.corner != null) Positioned(left: 12, top: widget.topInset + 12, child: _fullButton()),
          if (widget.stats && _info != null)
            ValueListenableBuilder<double>(
              valueListenable: widget.cover ?? const AlwaysStoppedAnimation(0),
              builder: (_, cover, chip) => Positioned(left: 0, right: 0, bottom: cover + 16, child: chip!),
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
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.route_outlined, size: 18, color: Colors.black),
                      const SizedBox(width: 8),
                      Text('${_info!.approx ? '~' : ''}${_info!.km} km · ${_info!.minutes} min', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Colors.black)),
                    ]),
                  ),
                ),
              ),
            ),
        ]),
      ),
    );
  }

  Widget _fullButton() => Material(
        color: Colors.white,
        shape: const CircleBorder(),
        elevation: 6,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: _openFull,
          child: const SizedBox(width: 44, height: 44, child: Icon(Icons.fullscreen_rounded, size: 24, color: Color(0xFF0B0B0C), semanticLabel: 'Full screen map')),
        ),
      );

  /// Moves the map to the car.
  Widget _locateButton() => Material(
        color: Colors.white,
        shape: const CircleBorder(),
        elevation: 6,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: () {
            final car = _car;
            if (car != null) {
              _c?.animateCamera(CameraUpdate.newLatLngZoom(LatLng(car.lat, car.lng), 16), duration: const Duration(milliseconds: 700));
            } else if (_geoError) {
              _startLive();
            }
          },
          child: SizedBox(
            width: 44,
            height: 44,
            child: Stack(clipBehavior: Clip.none, children: [
              const Center(child: Icon(Icons.my_location_rounded, size: 20, color: Color(0xFF0B0B0C), semanticLabel: 'Show the car')),
              if (_geoError)
                Positioned(
                  right: -1,
                  top: -1,
                  child: Container(width: 12, height: 12, decoration: BoxDecoration(color: const Color(0xFFF43F5E), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2))),
                ),
            ]),
          ),
        ),
      );
}

/// A ride map opened full screen from its small card.
class _FullMap extends StatelessWidget {
  const _FullMap(this.map);
  final ValueListenable<RideMap> map;

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.paddingOf(context);
    return Scaffold(
      backgroundColor: Colors.white,
      body: ValueListenableBuilder<RideMap>(
        valueListenable: map,
        builder: (context, m, _) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(
            child: Stack(children: [
              Positioned.fill(
                child: LayoutBuilder(
                  builder: (_, box) => RideMap(points: m.points, route: m.route, live: m.live, stats: m.stats, car: m.car, carLine: m.carLine, carAlongKm: m.carAlongKm, height: box.maxHeight, radius: 0, topInset: pad.top, expandable: false, corner: m.corner),
                ),
              ),
              Positioned(
                left: 12,
                top: pad.top + 12,
                child: Material(
                  color: Colors.white,
                  shape: const CircleBorder(),
                  elevation: 6,
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: () => Navigator.of(context).pop(),
                    child: const SizedBox(width: 44, height: 44, child: Icon(Icons.close_rounded, size: 22, color: Color(0xFF0B0B0C), semanticLabel: 'Close map')),
                  ),
                ),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}
