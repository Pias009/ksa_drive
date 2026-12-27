import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:maplibre_gl/maplibre_gl.dart';

import '../core/config.dart';
import '../ui/theme.dart';
import 'map_motion.dart';

/// Shared map pieces: the website's "Uber-like" restyle and the ride pins drawn as images.

const emptyCollection = <String, dynamic>{'type': 'FeatureCollection', 'features': []};

List<Map<String, dynamic>>? _styleLayers;

/// goti's own colours for the free base map.
String? _landColor(String id, String type) {
  bool has(String re) => RegExp(re, caseSensitive: false).hasMatch(id);
  if (type == 'background') return '#f4f1e8';
  if (type == 'fill') {
    if (has('^water')) return '#a6d8dd';
    if (has('park|wood|grass')) return '#d3e8cf';
    if (has('residential')) return '#efebdf';
    if (has('building')) return '#e6dfcf';
  }
  if (type == 'line') {
    if (has('^waterway')) return '#a6d8dd';
    final edge = has('casing|major_subtle|minor_subtle');
    if (has('motorway')) return edge ? '#e2c07a' : '#fbe3a6';
    if (has('highway_(major|minor)')) return edge ? '#e2dac8' : '#ffffff';
  }
  return null;
}

/// goti's colours, English names, named places (restaurants, hospitals, shops, buildings), and no house-number or airport icons.
Future<void> restyleMap(MapLibreMapController c) async {
  try {
    _styleLayers ??= await _loadStyleLayers();
  } catch (_) {
    return;
  }
  // together: one after the other, the old colours would be seen going one by one
  final changes = <Future<void>>[];
  void change(Future<void> f) => changes.add(f.catchError((Object _) {}));
  for (final layer in _styleLayers!) {
    final id = layer['id']?.toString() ?? '', type = layer['type']?.toString() ?? '';
    if (type != 'symbol') {
      final color = _landColor(id, type);
      if (color != null) change(c.setLayerProperties(id, Only({'$type-color': color})));
      continue;
    }
    if (RegExp('poi|transit|housenumber|aerodrome', caseSensitive: false).hasMatch(id)) {
      change(c.setLayerVisibility(id, false));
      continue;
    }
    final layout = layer['layout'];
    if (layout is Map && isNameLabel(layout['text-field'])) {
      change(c.setLayerProperties(id, const EnglishNames()));
      final color = id.contains('water') ? '#2d7f88' : (id.startsWith('label_') ? '#10292a' : '#5f7071');
      change(c.setLayerProperties(id, Only({'text-color': color, 'text-halo-color': '#fbfaf5'})));
    }
  }
  change(c.addSymbolLayer(
    'openmaptiles',
    'goti-places',
    _placeLabels,
    sourceLayer: 'poi',
    minzoom: 14,
    filter: ['has', 'name'],
    belowLayerId: 'label_other', // town and district names stay on top
    enableInteraction: false, // a tap on a place still moves the pin there
  ));
  await Future.wait(changes);
}

/// An icon with the name under it for every named place. Names that would overlap are left out until the map is
/// zoomed in far enough for them.
const _placeLabels = SymbolLayerProperties(
  iconImage: [
    'coalesce',
    ['image', ['get', 'subclass']],
    ['image', ['get', 'class']],
    ['image', 'dot'],
  ],
  textField: [
    'coalesce',
    ['get', 'name:en'],
    ['get', 'name:latin'],
    ['get', 'name'],
  ],
  textFont: ['Noto Sans Regular'], // the map server has no other default
  textSize: 11,
  textAnchor: 'top',
  textOffset: [0, 0.8],
  textMaxWidth: 8,
  textOptional: true,
  textColor: '#3f5354',
  textHaloColor: '#fbfaf5',
  textHaloWidth: 1.2,
  // hospitals, restaurants and other well-known places are placed first
  symbolSortKey: ['get', 'rank'],
);

/// True for labels that show a name; road-number shields ("65") keep their number.
bool isNameLabel(Object? textField) => textField != null && jsonEncode(textField).contains('name');

/// Changes a label's text and nothing else. SymbolLayerProperties would also send null for every other setting, which
/// resets the label's font to one the map server doesn't have; the map then draws no roads at all, only an empty box.
class EnglishNames implements LayerProperties {
  const EnglishNames();
  @override
  Map<String, dynamic> toJson({bool skipNulls = true}) => const {
        'text-field': [
          'coalesce',
          ['get', 'name:en'],
          ['get', 'name:latin'],
          ['get', 'name'],
        ],
      };
}

Future<List<Map<String, dynamic>>> _loadStyleLayers() async {
  final r = await http.get(Uri.parse(mapStyleLight)).timeout(const Duration(seconds: 15));
  final j = jsonDecode(r.body) as Map<String, dynamic>;
  return (j['layers'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}

/// A point on a ride map.
class MapPoint {
  final double lat, lng;
  final String kind; // pickup | stop | drop | car | extra (how far the car drove past the drop-off)
  final String? label;
  const MapPoint(this.lat, this.lng, this.kind, [this.label]);
  String get key => '$kind:${lat.toStringAsFixed(5)},${lng.toStringAsFixed(5)}:${label ?? ''}';
}

const double _pr = 3; // pixel ratio of the pin images

/// Tall pickup (round, teal) and drop-off (square, dark) pins with a white label above, amber numbered stops, a white car disc.
Future<Uint8List> pinImage(MapPoint p, int stopNo) async {
  final rec = ui.PictureRecorder();
  final canvas = Canvas(rec);
  canvas.scale(_pr);
  late double w, h;

  if (p.kind == 'pickup' || p.kind == 'drop' || p.kind == 'extra') {
    const head = 30.0, ring = 3.0, stem = 24.0, foot = 4.0;
    TextPainter? tp;
    double chipW = 0, chipH = 0;
    if (p.label != null && p.label!.isNotEmpty) {
      tp = TextPainter(
        text: TextSpan(text: p.label, style: const TextStyle(color: C.ink, fontSize: 12, fontWeight: FontWeight.w600, height: 1.2)),
        textDirection: TextDirection.ltr,
        maxLines: 1,
        ellipsis: '…',
      )..layout(maxWidth: 160);
      chipW = tp.width + 20;
      chipH = tp.height + 10;
    }
    final gap = tp == null ? ring : 8.0 + ring;
    w = math.max(chipW, head) + 16; // room for the shadow
    h = chipH + gap + head + stem + foot;
    final cx = w / 2;
    if (tp != null) {
      final r = RRect.fromRectAndRadius(Rect.fromLTWH(cx - chipW / 2, 0, chipW, chipH), const Radius.circular(8));
      canvas.drawShadow(Path()..addRRect(r), Colors.black, 4, false);
      canvas.drawRRect(r, Paint()..color = Colors.white);
      tp.paint(canvas, Offset(cx - tp.width / 2, 5));
    }
    final top = chipH + gap;
    // head: a white edge, the colour of the place, and a light centre
    final headRect = Rect.fromLTWH(cx - head / 2, top, head, head);
    final pickup = p.kind == 'pickup';
    RRect shape(double grow) => RRect.fromRectAndRadius(headRect.inflate(grow), Radius.circular((pickup ? head / 2 : 9) + grow));
    canvas.drawShadow(Path()..addRRect(shape(ring)), Colors.black, 4, false);
    canvas.drawRRect(shape(ring), Paint()..color = Colors.white);
    canvas.drawRRect(
      shape(0),
      Paint()..shader = ui.Gradient.linear(headRect.topLeft, headRect.bottomRight, pickup ? const [Color(0xFF19B5AE), C.brand600] : (p.kind == 'extra' ? const [Color(0xFFF43F5E), C.rose600] : const [Color(0xFF1F4A4B), C.ink])),
    );
    if (pickup) {
      canvas.drawCircle(headRect.center, 6, Paint()..color = Colors.white);
    } else {
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: headRect.center, width: 11, height: 11), const Radius.circular(2)), Paint()..color = C.sand);
    }
    // stem and ground dot at the exact spot
    canvas.drawRRect(RRect.fromRectAndCorners(Rect.fromLTWH(cx - 1.5, top + head + ring - 1, 3, stem - ring + 1), bottomLeft: const Radius.circular(2), bottomRight: const Radius.circular(2)), Paint()..color = C.ink);
    canvas.drawOval(Rect.fromCenter(center: Offset(cx, top + head + stem + 1), width: 10, height: 4), Paint()..color = Colors.black.withValues(alpha: 0.35));
  } else if (p.kind == 'stop') {
    w = 32;
    h = 32;
    final r = RRect.fromRectAndRadius(const Rect.fromLTWH(4, 4, 24, 24), const Radius.circular(8));
    canvas.drawShadow(Path()..addRRect(r), Colors.black, 3, false);
    canvas.drawRRect(r, Paint()..color = Colors.white);
    canvas.drawRRect(r.deflate(2.5), Paint()..color = C.amber500);
    final tp = TextPainter(text: TextSpan(text: '$stopNo', style: const TextStyle(color: C.ink, fontSize: 12, fontWeight: FontWeight.w700)), textDirection: TextDirection.ltr)..layout();
    tp.paint(canvas, Offset(16 - tp.width / 2, 16 - tp.height / 2));
  } else {
    w = 36;
    h = 36;
    canvas.drawShadow(Path()..addOval(const Rect.fromLTWH(3, 3, 30, 30)), Colors.black, 3, false);
    canvas.drawCircle(const Offset(18, 18), 15, Paint()..color = Colors.white);
    canvas.drawCircle(const Offset(18, 18), 14, Paint()
      ..color = Colors.black
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2);
    final tp = TextPainter(
      text: TextSpan(text: String.fromCharCode(Icons.directions_car_rounded.codePoint), style: TextStyle(fontFamily: Icons.directions_car_rounded.fontFamily, package: Icons.directions_car_rounded.fontPackage, fontSize: 16, color: Colors.black)),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset(18 - tp.width / 2, 18 - tp.height / 2));
  }

  final img = await rec.endRecording().toImage((w * _pr).ceil(), (h * _pr).ceil());
  final data = await img.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

/// The live car seen from above, nose up. Grey when its position is old.
Future<Uint8List> carImage({required bool stale}) async {
  const w = 44.0, h = 72.0;
  final rec = ui.PictureRecorder();
  final canvas = Canvas(rec);
  canvas.scale(_pr);
  final dark = stale ? const Color(0xFF78716C) : C.brand700, mid = stale ? C.stone400 : const Color(0xFF17A09C), glass = stale ? const Color(0xFF57534E) : C.brand900;
  Path mirrored(Path p) => Path.combine(PathOperation.union, p, p.transform((Matrix4.identity()..translateByDouble(w, 0, 0, 1)..scaleByDouble(-1, 1, 1, 1)).storage));
  // soft shadow on the road
  canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(9, 8, 26, 58), const Radius.circular(11)), Paint()
    ..color = Colors.black45
    ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4));
  // wheels and mirrors stick out a little
  final black = Paint()..color = const Color(0xFF16191A);
  for (final y in const [15.0, 46.0]) {
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(9, y, 26, 10), const Radius.circular(3)), black);
  }
  canvas.drawPath(mirrored(Path()..addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(7, 26, 6, 3.5), const Radius.circular(1.7)))), Paint()..color = dark);
  // body: narrower nose and tail, lighter along the middle
  final body = mirrored(Path()
    ..moveTo(w / 2, 5)
    ..cubicTo(15, 5, 11.5, 8, 11, 15)
    ..lineTo(10.6, 54)
    ..cubicTo(10.8, 63, 14, 66, w / 2, 66)
    ..close());
  canvas.drawPath(body, Paint()
    ..color = Colors.white
    ..style = PaintingStyle.stroke
    ..strokeWidth = 2.5);
  canvas.drawPath(body, Paint()..shader = ui.Gradient.linear(const Offset(10, 0), const Offset(34, 0), [dark, mid, mid, dark], const [0, 0.35, 0.65, 1]));
  // windows around the roof
  final window = Paint()..color = glass;
  canvas.drawPath(mirrored(Path()..moveTo(w / 2, 21)..quadraticBezierTo(16, 21, 13, 24.5)..lineTo(15.4, 31)..quadraticBezierTo(18, 29.6, w / 2, 29.6)..close()), window);
  canvas.drawPath(mirrored(Path()..moveTo(w / 2, 58)..quadraticBezierTo(16, 58, 13.6, 55.5)..lineTo(15.6, 50)..quadraticBezierTo(18, 51, w / 2, 51)..close()), window);
  canvas.drawPath(mirrored(Path()..moveTo(12.4, 27)..lineTo(14.4, 32.4)..lineTo(14.4, 48.6)..lineTo(12.4, 53)..close()), window);
  // light falling on the roof
  canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(17, 32.5, 10, 15.5), const Radius.circular(4)), Paint()..color = Colors.white.withValues(alpha: 0.22));
  // lamps
  canvas.drawPath(mirrored(Path()..addOval(const Rect.fromLTWH(13, 7.6, 5.5, 3.4))), Paint()..color = const Color(0xFFFFF6D5));
  canvas.drawPath(mirrored(Path()..addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(12.6, 62, 5.5, 2.2), const Radius.circular(1)))), Paint()..color = stale ? C.stone300 : const Color(0xFFE5484D));
  final img = await rec.endRecording().toImage((w * _pr).ceil(), (h * _pr).ceil());
  final data = await img.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

/// The bubble over the car, e.g. "8 min".
Future<Uint8List> noteImage(String text) async {
  final tp = TextPainter(text: TextSpan(text: text, style: const TextStyle(color: Colors.white, fontSize: 13, height: 1.2, fontWeight: FontWeight.w700)), textDirection: TextDirection.ltr)..layout();
  final w = tp.width + 34, h = tp.height + 24;
  final rec = ui.PictureRecorder();
  final canvas = Canvas(rec);
  canvas.scale(_pr);
  final box = RRect.fromRectAndRadius(Rect.fromLTWH(6, 4, w - 12, tp.height + 12), const Radius.circular(99));
  final tip = Path()..addPolygon([Offset(w / 2 - 6, box.bottom - 1), Offset(w / 2 + 6, box.bottom - 1), Offset(w / 2, box.bottom + 6)], true);
  final shape = Path.combine(PathOperation.union, Path()..addRRect(box), tip);
  canvas.drawShadow(shape, Colors.black, 4, false);
  canvas.drawPath(shape, Paint()..color = C.brand600);
  canvas.drawPath(shape, Paint()
    ..color = Colors.white
    ..style = PaintingStyle.stroke
    ..strokeWidth = 2);
  tp.paint(canvas, Offset((w - tp.width) / 2, 10));
  final img = await rec.endRecording().toImage((w * _pr).ceil(), (h * _pr).ceil());
  final data = await img.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

Future<void> addPinImage(MapLibreMapController c, String name, Uint8List bytes) => c.addImage(name, bytes, false, _pr);

/// Where to aim the camera so that the spot is in the middle of the part of the map not hidden by a sheet of [cover] pixels.
LatLng aimAbove(double lat, double lng, double zoom, double cover) {
  final metresPerPx = 40075016.7 * math.cos(lat * math.pi / 180) / (512 * math.pow(2, zoom));
  return LatLng(lat - cover / 2 * metresPerPx / 111320, lng);
}

/// Fits the camera to the points (website: fitBounds with padding, maxZoom 15). [cover]: pixels hidden at the bottom.
Future<void> fitPoints(MapLibreMapController c, List<MapPoint> pts, {required double height, required bool stats, double cover = 0, bool animate = false, Duration duration = const Duration(milliseconds: 400)}) async {
  if (pts.isEmpty) return;
  CameraUpdate u;
  if (pts.length == 1) {
    u = CameraUpdate.newLatLngZoom(aimAbove(pts[0].lat, pts[0].lng, 14, cover), 14);
  } else {
    var s = pts.map((p) => p.lat).reduce(math.min), n = pts.map((p) => p.lat).reduce(math.max);
    var w = pts.map((p) => p.lng).reduce(math.min), e = pts.map((p) => p.lng).reduce(math.max);
    // never closer than about zoom 15
    const minSpan = 0.006;
    if (n - s < minSpan) {
      final m = (n + s) / 2;
      s = m - minSpan / 2;
      n = m + minSpan / 2;
    }
    if (e - w < minSpan) {
      final m = (e + w) / 2;
      w = m - minSpan / 2;
      e = m + minSpan / 2;
    }
    final open = height - cover;
    // a pin's label stands above it, the distance chip sits at the bottom: a small map needs a larger share for them
    final top = math.min(110.0, open * 0.42);
    final bottom = cover + math.min(stats ? 80.0 : 50.0, open * 0.3);
    u = CameraUpdate.newLatLngBounds(LatLngBounds(southwest: LatLng(s, w), northeast: LatLng(n, e)), left: 64, right: 64, top: top, bottom: bottom);
  }
  try {
    if (animate) {
      await c.animateCamera(u, duration: duration);
    } else {
      await c.moveCamera(u);
    }
  } catch (_) {}
}

/// The part of a [lng, lat] line that starts [fromKm] from its beginning (website: cutLine in lib/geo.ts).
List<List<double>> cutLine(List<List<double>> line, double fromKm) {
  final out = <List<double>>[];
  var walked = 0.0;
  for (var i = 1; i < line.length; i++) {
    final a = line[i - 1], b = line[i];
    final len = metres(a[1], a[0], b[1], b[0]) / 1000;
    if (walked + len > fromKm) {
      if (out.isEmpty) {
        final t = fromKm > walked ? (fromKm - walked) / len : 0.0;
        out.add([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      out.add(b);
    }
    walked += len;
  }
  return out;
}

/// Distance in metres (for the dotted pin → road link).
double metres(double lat1, double lng1, double lat2, double lng2) {
  const r = 6371000.0;
  double rad(double d) => d * math.pi / 180;
  final a = math.pow(math.sin(rad(lat2 - lat1) / 2), 2) + math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(rad(lng2 - lng1) / 2), 2);
  return 2 * r * math.asin(math.sqrt(a));
}
