import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:maplibre_gl/maplibre_gl.dart';

import '../core/config.dart';

/// Shared map pieces: the website's "Uber-like" restyle and the ride pins drawn as images.

const emptyCollection = <String, dynamic>{'type': 'FeatureCollection', 'features': []};

List<Map<String, dynamic>>? _styleLayers;

/// Hides POI / transit / house-number / airport icons and shows English names, like the website's restyle().
Future<void> restyleMap(MapLibreMapController c) async {
  try {
    _styleLayers ??= await _loadStyleLayers();
  } catch (_) {
    return;
  }
  for (final layer in _styleLayers!) {
    final id = layer['id']?.toString() ?? '';
    if (layer['type'] != 'symbol') continue;
    try {
      if (RegExp('poi|transit|housenumber|aerodrome', caseSensitive: false).hasMatch(id)) {
        await c.setLayerVisibility(id, false);
        continue;
      }
      final layout = layer['layout'];
      if (layout is Map && isNameLabel(layout['text-field'])) {
        await c.setLayerProperties(id, const EnglishNames());
      }
    } catch (_) {}
  }
}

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
  final String kind; // pickup | stop | drop | car
  final String? label;
  const MapPoint(this.lat, this.lng, this.kind, [this.label]);
  String get key => '$kind:${lat.toStringAsFixed(5)},${lng.toStringAsFixed(5)}:${label ?? ''}';
}

const double _pr = 3; // pixel ratio of the pin images

/// Draws a pin like the website's CSS markers (light theme): tall pickup (round) / drop (square) pins with a
/// black label chip above, amber numbered stops, a white car disc.
Future<Uint8List> pinImage(MapPoint p, int stopNo) async {
  final rec = ui.PictureRecorder();
  final canvas = Canvas(rec);
  canvas.scale(_pr);
  late double w, h;

  if (p.kind == 'pickup' || p.kind == 'drop') {
    const head = 26.0, stem = 26.0, foot = 4.0;
    TextPainter? tp;
    double chipW = 0, chipH = 0;
    if (p.label != null && p.label!.isNotEmpty) {
      tp = TextPainter(
        text: TextSpan(text: p.label, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600, height: 1.2)),
        textDirection: TextDirection.ltr,
        maxLines: 1,
        ellipsis: '…',
      )..layout(maxWidth: 160);
      chipW = tp.width + 20;
      chipH = tp.height + 10;
    }
    final gap = tp == null ? 0.0 : 8.0;
    w = math.max(chipW, head) + 16; // room for the shadow
    h = chipH + gap + head + stem + foot;
    final cx = w / 2;
    if (tp != null) {
      final r = RRect.fromRectAndRadius(Rect.fromLTWH(cx - chipW / 2, 0, chipW, chipH), const Radius.circular(8));
      canvas.drawShadow(Path()..addRRect(r), Colors.black, 4, false);
      canvas.drawRRect(r, Paint()..color = Colors.black);
      tp.paint(canvas, Offset(cx - tp.width / 2, 5));
    }
    final top = chipH + gap;
    // head: 7px black ring, white centre
    final headRect = Rect.fromLTWH(cx - head / 2, top, head, head);
    final shadow = Path();
    if (p.kind == 'pickup') {
      shadow.addOval(headRect);
    } else {
      shadow.addRect(headRect);
    }
    canvas.drawShadow(shadow, Colors.black, 3, false);
    final black = Paint()..color = Colors.black;
    final white = Paint()..color = Colors.white;
    if (p.kind == 'pickup') {
      canvas.drawCircle(headRect.center, head / 2, black);
      canvas.drawCircle(headRect.center, head / 2 - 7, white);
    } else {
      canvas.drawRect(headRect, black);
      canvas.drawRect(headRect.deflate(7), white);
    }
    // stem and ground dot at the exact spot
    canvas.drawRRect(RRect.fromRectAndCorners(Rect.fromLTWH(cx - 1.5, top + head, 3, stem), bottomLeft: const Radius.circular(2), bottomRight: const Radius.circular(2)), black);
    canvas.drawOval(Rect.fromCenter(center: Offset(cx, top + head + stem + 1), width: 10, height: 4), Paint()..color = Colors.black.withValues(alpha: 0.35));
  } else if (p.kind == 'stop') {
    w = 28;
    h = 28;
    final r = RRect.fromRectAndRadius(Rect.fromLTWH(4, 4, 20, 20), const Radius.circular(6));
    canvas.drawShadow(Path()..addRRect(r), Colors.black, 3, false);
    canvas.drawRRect(r, Paint()..color = const Color(0xFFF59E0B));
    final tp = TextPainter(text: TextSpan(text: '$stopNo', style: const TextStyle(color: Colors.black, fontSize: 11, fontWeight: FontWeight.w700)), textDirection: TextDirection.ltr)..layout();
    tp.paint(canvas, Offset(14 - tp.width / 2, 14 - tp.height / 2));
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

/// The live car seen from above, nose up (website: carElement in MapLibreMap.tsx). Grey when its position is old.
Future<Uint8List> carImage({required bool stale}) async {
  const w = 28.0, h = 48.0;
  final rec = ui.PictureRecorder();
  final canvas = Canvas(rec);
  canvas.scale(_pr);
  final body = RRect.fromRectAndRadius(const Rect.fromLTWH(4, 3, 20, 41), const Radius.circular(7.5));
  canvas.drawShadow(Path()..addRRect(body), Colors.black, 3, false);
  canvas.drawRRect(body, Paint()..color = stale ? const Color(0xFFA8A29E) : const Color(0xFF12807F));
  canvas.drawRRect(
    body,
    Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2,
  );
  canvas.drawPath(Path()..addPolygon(const [Offset(7.5, 16), Offset(20.5, 16), Offset(19.1, 21.5), Offset(8.9, 21.5)], true), Paint()..color = Colors.white.withValues(alpha: 0.85));
  canvas.drawPath(Path()..addPolygon(const [Offset(8.6, 37), Offset(19.4, 37), Offset(20.4, 33), Offset(7.6, 33)], true), Paint()..color = Colors.white.withValues(alpha: 0.6));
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
Future<void> fitPoints(MapLibreMapController c, List<MapPoint> pts, {required double height, required bool stats, double cover = 0, bool animate = false}) async {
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
    u = CameraUpdate.newLatLngBounds(LatLngBounds(southwest: LatLng(s, w), northeast: LatLng(n, e)), left: 44, right: 44, top: top, bottom: bottom);
  }
  try {
    if (animate) {
      await c.animateCamera(u, duration: const Duration(milliseconds: 400));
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
