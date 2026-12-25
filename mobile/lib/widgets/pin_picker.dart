import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:maplibre_gl/maplibre_gl.dart';

import '../core/api.dart';
import '../core/config.dart';
import '../core/location.dart';
import '../core/sound.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'map_base.dart';
import 'map_sheet.dart';
import 'place_input.dart';

/// What /api/route/nearest says is around a point (lib/spot-text.ts SpotAbout).
class SpotAbout {
  final String? road, roadAr, landmark, area;
  final num? landmarkM;
  const SpotAbout({this.road, this.roadAr, this.landmark, this.landmarkM, this.area});
  static SpotAbout? from(Json? r) {
    if (r == null || r['error'] != null) return null;
    return SpotAbout(road: r.s('road'), roadAr: r.s('roadAr'), landmark: r.s('landmark'), landmarkM: r.nOrNull('landmarkM'), area: r.s('area'));
  }
}

class SpotText {
  final String title;
  final String? sub, ar;
  const SpotText(this.title, this.sub, this.ar);
}

/// Headline = the road ("Al Olaya Street"), else a landmark, else the nearest saved place.
/// Details = "near VOX Cinemas (58 m) · Al Ulayya".
SpotText? spotText(SpotAbout? a, [String? fallbackPlace]) {
  final title = a?.road ?? (a?.landmark != null ? 'Near ${a!.landmark}' : (fallbackPlace != null ? 'Near $fallbackPlace' : null));
  if (title == null) return null;
  final sub = [
    a?.road != null && a?.landmark != null ? 'near ${a!.landmark}${a.landmarkM != null && a.landmarkM! >= 20 ? ' (${a.landmarkM!.round()} m)' : ''}' : null,
    a?.area,
  ].whereType<String>().where((x) => x.isNotEmpty).join(' · ');
  return SpotText(title, sub.isEmpty ? null : sub, a?.road != null ? a!.roadAr : null);
}

/// Ask the server what's at a point (road, landmark, area). Null if it can't tell.
Future<SpotAbout?> fetchSpot(double lat, double lng) async {
  try {
    return SpotAbout.from(await Api.I.get('/api/route/nearest', query: {'lat': '$lat', 'lng': '$lng'}));
  } catch (_) {
    return null;
  }
}

String pointKey(double lat, double lng) => '${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}';

/// Result of the pin picker. [road] = nearest drivable road point (where the chauffeur stops), null if not found.
class PinResult {
  final double lat, lng;
  final PlaceValue place;
  final num distanceKm;
  final ({double lat, double lng, String? name})? road;
  final SpotAbout? about;
  const PinResult(this.lat, this.lng, this.place, this.distanceKm, this.road, this.about);
}

/// Opens the full-screen "set pickup pin" screen; resolves with the pinned spot, or null when closed.
Future<PinResult?> openPinPicker(
  BuildContext context, {
  Spot? start,
  String mode = 'pickup',
  String? kind,
  String? exclude,
  String? area,
  String? cityId,
}) {
  return Navigator.of(context, rootNavigator: true).push<PinResult>(MaterialPageRoute(
    fullscreenDialog: true,
    builder: (_) => PinPicker(start: start, mode: mode, kind: kind, exclude: exclude, area: area, cityId: cityId),
  ));
}

/// Full-screen "set pickup pin" (components/passenger/PinPicker.tsx): drag the map so the pin sits on the exact spot.
/// The nearest saved place labels the pickup (and sets its city); the exact point goes to the chauffeur.
/// Off the road (inside a building, a compound…) a dotted line links the pin to the road point where the chauffeur stops.
class PinPicker extends StatefulWidget {
  const PinPicker({super.key, this.start, this.mode = 'pickup', this.kind, this.exclude, this.area, this.cityId});
  final Spot? start;
  final String mode; // pickup | drop
  final String? kind;
  final String? exclude;
  final String? area;
  final String? cityId;

  @override
  State<PinPicker> createState() => _PinPickerState();
}

class _Near {
  final PlaceValue place;
  final num distanceKm;
  final bool served;
  _Near(this.place, this.distanceKm, this.served);
}

class _Road {
  final String? name;
  final double lat, lng;
  final num distanceM;
  _Road(this.name, this.lat, this.lng, this.distanceM);
}

class _PinPickerState extends State<PinPicker> {
  MapLibreMapController? _c;
  late LatLng _center = LatLng(widget.start?.lat ?? riyadhLat, widget.start?.lng ?? riyadhLng);
  bool _moving = false;
  bool _byHand = false; // a finger moves the map (not the zoom or location button)
  bool _small = false; // panel pulled down: only the address stays

  /// While the map is dragged, everything over it goes away: the map is full screen.
  bool get _clear => _moving && _byHand;
  _Near? _near;
  _Road? _road;
  SpotAbout? _about;
  bool _loading = true;
  int _req = 0;
  Timer? _t;
  bool _locating = false;
  String _geoErr = '';
  int? _geoAcc;
  bool _styled = false;

  @override
  void initState() {
    super.initState();
    _lookup();
    // pickup with no starting point: jump to where the passenger is, if they already allowed location
    if (widget.start == null && widget.mode == 'pickup') {
      locationAllowed().then((ok) {
        if (ok && mounted) _locate();
      });
    }
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  Future<void> _locate() async {
    setState(() {
      _locating = true;
      _geoErr = '';
      _geoAcc = null;
    });
    try {
      // move the map on the first reading, then again each time the GPS gets more exact
      final s = await getCurrentSpot(onFix: (f) {
        _flyTo(f.lat, f.lng);
        if (mounted) setState(() => _geoAcc = f.accuracy);
      });
      if (mounted) setState(() => _geoAcc = s.accuracy);
    } on LocationError catch (e) {
      if (mounted) setState(() => _geoErr = e.message);
    } catch (_) {
      if (mounted) setState(() => _geoErr = "Couldn't find your location.");
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  void _flyTo(double lat, double lng) {
    final z = math.max(_c?.cameraPosition?.zoom ?? 15, 17.0);
    _c?.animateCamera(CameraUpdate.newLatLngZoom(LatLng(lat, lng), z), duration: const Duration(milliseconds: 900));
  }

  void _lookup() {
    _t?.cancel();
    final id = ++_req;
    _t = Timer(const Duration(milliseconds: 250), () async {
      if (!mounted) return;
      setState(() => _loading = true);
      final lat = _center.latitude, lng = _center.longitude;
      try {
        // nearest saved place (label + city) and nearest road (where the chauffeur stops), together
        final res = await Future.wait<Json?>([
          Api.I.get('/api/places', query: {'lat': '$lat', 'lng': '$lng', 'kind': widget.kind, 'exclude': widget.exclude, 'city': widget.cityId}),
          Api.I.get('/api/route/nearest', query: {'lat': '$lat', 'lng': '$lng'}).then<Json?>((v) => v).catchError((_) => null),
        ]);
        if (id != _req || !mounted) return;
        final data = res[0]!, r = res[1];
        setState(() {
          final place = data.mOrNull('place');
          _near = place != null ? _Near(place, data.n('distanceKm'), data['served'] != false) : null;
          _road = r != null && r['lat'] is num ? _Road(r.s('road'), r.n('lat').toDouble(), r.n('lng').toDouble(), r.n('distanceM')) : null;
          _about = SpotAbout.from(r);
        });
      } catch (_) {
        if (id == _req && mounted) {
          setState(() {
            _near = null;
            _road = null;
            _about = null;
          });
        }
      } finally {
        if (id == _req && mounted) setState(() => _loading = false);
      }
    });
  }

  bool get _offRoad => !_moving && !_loading && _road != null && _road!.distanceM > 15;

  Future<void> _drawRoad() async {
    final c = _c;
    if (c == null || !_styled) return;
    final road = _road;
    try {
      if (!_offRoad || road == null) {
        await c.setGeoJsonSource('to-road', emptyCollection);
        return;
      }
      final from = [_center.longitude, _center.latitude];
      final to = [road.lng, road.lat];
      await c.setGeoJsonSource('to-road', {
        'type': 'FeatureCollection',
        'features': [
          {'type': 'Feature', 'properties': {}, 'geometry': {'type': 'LineString', 'coordinates': [from, to]}},
          {'type': 'Feature', 'properties': {}, 'geometry': {'type': 'Point', 'coordinates': to}},
        ],
      });
    } catch (_) {}
  }

  Future<void> _onStyle() async {
    final c = _c;
    if (c == null) return;
    await restyleMap(c);
    try {
      await c.addGeoJsonSource('to-road', emptyCollection);
      await c.addLineLayer('to-road', 'to-road', const LineLayerProperties(lineColor: '#0b6466', lineWidth: 3.5, lineDasharray: [0.1, 2], lineCap: 'round'), filter: [
        '==',
        r'$type',
        'LineString',
      ]);
      await c.addCircleLayer('to-road', 'road-dot', const CircleLayerProperties(circleRadius: 6, circleColor: '#12807F', circleStrokeColor: '#ffffff', circleStrokeWidth: 2.5), filter: [
        '==',
        r'$type',
        'Point',
      ]);
    } catch (_) {}
    _styled = true;
    _drawRoad();
  }

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.paddingOf(context);
    final drop = widget.mode == 'drop';
    final canConfirm = !_moving && !_loading && _near != null && _near!.served;
    final text = spotText(_about, _near?.place.s('nameEn'));
    final title = text?.title ?? '';
    final subtitle = [text?.sub, _near?.place.s('cityName')].whereType<String>().where((x) => x.isNotEmpty).join(' · ');
    final areaIn = widget.area != null ? ' in ${widget.area}' : '';
    // redraw the dotted road link whenever what it depends on changes
    WidgetsBinding.instance.addPostFrameCallback((_) => _drawRoad());

    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(children: [
        // map fills the whole screen; header and bottom panel float on top
        Positioned.fill(
          child: MapLibreMap(
            styleString: mapStyleLight,
            initialCameraPosition: CameraPosition(target: _center, zoom: 15),
            onMapCreated: (c) => _c = c,
            onStyleLoadedCallback: _onStyle,
            trackCameraPosition: true,
            rotateGesturesEnabled: false,
            tiltGesturesEnabled: false,
            compassEnabled: false,
            attributionButtonPosition: AttributionButtonPosition.bottomLeft,
            attributionButtonMargins: const math.Point(8, 190),
            onCameraMoveStarted: (reason) => setState(() {
              _moving = true;
              _byHand = reason == CameraMoveReason.gesture;
            }),
            onCameraIdle: () {
              final t = _c?.cameraPosition?.target;
              setState(() {
                _moving = false;
                _byHand = false;
                if (t != null) _center = t;
              });
              _lookup();
            },
          ),
        ),
        // tall fixed pin: the tip of the stem marks the map centre; it lifts while dragging
        Positioned.fill(
          child: IgnorePointer(
            child: LayoutBuilder(builder: (context, box) {
              final cx = box.maxWidth / 2, cy = box.maxHeight / 2;
              return Stack(children: [
                AnimatedPositioned(
                  duration: const Duration(milliseconds: 150),
                  curve: Curves.easeOut,
                  left: cx - 30,
                  top: cy - 112 - (_moving ? 12 : 0),
                  child: Column(children: [
                    Container(
                      width: 60,
                      height: 60,
                      decoration: BoxDecoration(
                        color: drop ? C.ink : C.brand600,
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white, width: 4),
                        boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 20, offset: Offset(0, 8))],
                      ),
                      child: const Icon(Icons.person_outline_rounded, color: Colors.white, size: 24),
                    ),
                    Container(
                      width: 4,
                      height: 52,
                      decoration: const BoxDecoration(color: C.ink, borderRadius: BorderRadius.vertical(bottom: Radius.circular(4)), boxShadow: [BoxShadow(color: Colors.black26, blurRadius: 2)]),
                    ),
                  ]),
                ),
                AnimatedPositioned(
                  duration: const Duration(milliseconds: 150),
                  left: cx - (_moving ? 12 : 8),
                  top: cy - (_moving ? 3 : 4),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 150),
                    width: _moving ? 24 : 16,
                    height: _moving ? 6 : 8,
                    decoration: BoxDecoration(color: Colors.black.withValues(alpha: _moving ? 0.25 : 0.45), borderRadius: BorderRadius.circular(99)),
                  ),
                ),
              ]);
            }),
          ),
        ),
        // header
        Positioned(
          left: 12,
          right: 12,
          top: math.max(12, pad.top),
          child: _fade(Row(children: [
            _roundBtn(Icons.arrow_back_rounded, () => Navigator.of(context).pop(), color: Colors.black),
            Expanded(
              child: Center(
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.95),
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: Colors.black.withValues(alpha: 0.1)),
                    boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 12, offset: Offset(0, 4))],
                  ),
                  child: Text(drop ? 'Drag the map to where you’re going' : 'Drag the map to your exact spot', textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Colors.black)),
                ),
              ),
            ),
            _roundBtn(Icons.my_location_rounded, _locating ? null : _locate, color: C.brand600, busy: _locating),
          ])),
        ),
        // zoom buttons
        Positioned(
          right: 12,
          top: math.max(12, pad.top) + 60 + (_geoErr.isNotEmpty || (_geoAcc != null && (_locating || _geoAcc! > roughM)) ? 64 : 0),
          child: _fade(Material(
            color: Colors.white,
            elevation: 4,
            borderRadius: BorderRadius.circular(12),
            clipBehavior: Clip.antiAlias,
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              InkWell(onTap: () => _c?.animateCamera(CameraUpdate.zoomIn()), child: const SizedBox(width: 44, height: 44, child: Icon(Icons.add_rounded, size: 22, semanticLabel: 'Zoom in'))),
              Container(width: 44, height: 1, color: C.line),
              InkWell(onTap: () => _c?.animateCamera(CameraUpdate.zoomOut()), child: const SizedBox(width: 44, height: 44, child: Icon(Icons.remove_rounded, size: 22, semanticLabel: 'Zoom out'))),
            ]),
          )),
        ),
        if (_geoErr.isEmpty && _geoAcc != null && (_locating || _geoAcc! > roughM))
          Positioned(
            left: 12,
            right: 12,
            top: math.max(12, pad.top) + 56,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(12), border: Border.all(color: C.amber200), boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 12)]),
              child: Text(
                _locating ? 'Finding your exact spot… (±$_geoAcc m)' : 'Your location is approximate (±$_geoAcc m). Drag the map so the pin is on your exact spot.',
                style: const TextStyle(fontSize: 14, color: C.amber900),
              ),
            ),
          ),
        if (_geoErr.isNotEmpty)
          Positioned(
            left: 12,
            right: 12,
            top: math.max(12, pad.top) + 56,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: C.rose600, borderRadius: BorderRadius.circular(12), boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 12)]),
              child: Text(_geoErr, style: const TextStyle(fontSize: 14, color: Colors.white)),
            ),
          ),
        // bottom panel
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: AnimatedSlide(
            offset: Offset(0, _clear ? 1.1 : 0),
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onVerticalDragUpdate: (_) {},
              onVerticalDragEnd: _panelDrag,
              child: Container(
                padding: EdgeInsets.fromLTRB(16, 0, 16, math.max(16, pad.bottom)),
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                  boxShadow: [BoxShadow(color: Color(0x26000000), blurRadius: 30, offset: Offset(0, -8))],
                ),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  SheetHandle(label: _small ? 'Show confirm button' : 'Show full map', onTap: () => setState(() => _small = !_small), onDragEnd: _panelDrag),
                  ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 48),
                    child: Row(children: [
                      const IconDisc(Icons.location_on_outlined, color: C.ink, background: C.stone100),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _moving || _loading
                            ? Text('Finding the road and landmarks…', style: const TextStyle(fontSize: 14, color: C.muted))
                            : _near == null
                                ? Text("Couldn't find a nearby area$areaIn. Move the pin a little and try again.", style: const TextStyle(fontSize: 14, color: C.rose700))
                                : !_near!.served
                                    ? Text('This spot is outside our service area$areaIn. Move the pin into the city.', style: const TextStyle(fontSize: 14, color: C.rose700))
                                    : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                        Row(children: [
                                          Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: Colors.black))),
                                          if (_about?.roadAr != null) ...[
                                            const SizedBox(width: 8),
                                            ConstrainedBox(
                                              constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.35),
                                              child: Text(_about!.roadAr!, textDirection: TextDirection.rtl, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: C.muted)),
                                            ),
                                          ],
                                        ]),
                                        if (subtitle.isNotEmpty) Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: C.muted)),
                                        if (_offRoad)
                                          Padding(
                                            padding: const EdgeInsets.only(top: 2),
                                            child: Text(
                                              '${_road!.distanceM < 1000 ? '${_road!.distanceM.round()} m' : '${(_road!.distanceM / 1000).toStringAsFixed(1)} km'} to the road · ${drop ? 'the ride ends at the dot' : 'your chauffeur stops at the dot'}',
                                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.brand600),
                                            ),
                                          ),
                                      ]),
                      ),
                    ]),
                  ),
                  AnimatedSize(
                    duration: const Duration(milliseconds: 220),
                    curve: Curves.easeOutCubic,
                    alignment: Alignment.topCenter,
                    child: _small ? const SizedBox(width: double.infinity) : Padding(padding: const EdgeInsets.only(top: 12), child: Btn(
                    drop ? 'Confirm drop-off here' : 'Confirm pickup here',
                    variant: BtnVariant.black,
                    size: BtnSize.lg,
                    expand: true,
                    onPressed: !canConfirm
                        ? null
                        : () {
                            final n = _near!;
                            Sound.play('tap');
                            final r = _road;
                            Navigator.of(context).pop(PinResult(
                              _center.latitude,
                              _center.longitude,
                              n.place,
                              n.distanceKm,
                              r != null ? (lat: r.lat, lng: r.lng, name: r.name) : null,
                              _about,
                            ));
                          },
                  )),
                  ),
                ]),
              ),
            ),
          ),
        ),
      ]),
    );
  }

  Widget _fade(Widget child) => IgnorePointer(
        ignoring: _clear,
        child: AnimatedOpacity(opacity: _clear ? 0 : 1, duration: const Duration(milliseconds: 180), child: child),
      );

  void _panelDrag(DragEndDetails d) {
    final v = d.primaryVelocity ?? 0;
    if (v != 0) setState(() => _small = v > 0);
  }

  Widget _roundBtn(IconData ic, VoidCallback? onTap, {required Color color, bool busy = false}) => Material(
        color: Colors.white,
        shape: CircleBorder(side: BorderSide(color: Colors.black.withValues(alpha: 0.1))),
        elevation: 6,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: SizedBox(
            width: 48,
            height: 48,
            child: busy ? _Pulse(child: Icon(ic, color: color, size: 22)) : Icon(ic, color: color, size: 22),
          ),
        ),
      );
}

class _Pulse extends StatefulWidget {
  const _Pulse({required this.child});
  final Widget child;
  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 1000))..repeat(reverse: true);
  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(opacity: Tween(begin: 1.0, end: 0.4).animate(_a), child: widget.child);
}
