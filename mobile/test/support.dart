import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:goti/core/api.dart';
import 'package:goti/core/driver_location.dart';
import 'package:goti/core/session.dart';
import 'package:goti/core/sound.dart';
import 'package:goti/main.dart';
import 'package:goti/ui/feedback.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:maplibre_gl_platform_interface/maplibre_gl_platform_interface.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart' show WebViewPlatform;

import 'fake_web_view.dart';

/// The app's screens on made-up server answers: no network, no account, no real map.

/// Path (without the query) → answer. A test may replace entries.
final Map<String, Object> answers = {};

class _FakeMap extends MapLibrePlatform {
  @override
  Widget buildView(Map<String, dynamic> creationParams, OnPlatformViewCreatedCallback onPlatformViewCreated, Set<Factory<OneSequenceGestureRecognizer>>? gestureRecognizers) =>
      CustomPaint(painter: _Streets(), size: Size.infinite);
  @override
  void noSuchMethod(Invocation invocation) {}
}

class _Streets extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFFE9EBE6));
    final p = Paint()
      ..color = Colors.white
      ..strokeWidth = 7;
    for (double x = -size.height; x < size.width; x += 74) {
      canvas.drawLine(Offset(x, 0), Offset(x + size.height * 0.4, size.height), p);
    }
    for (double y = 20; y < size.height + 100; y += 86) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y - 60), p);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

bool _set = false;

Future<void> setUpApp() async {
  if (_set) return;
  _set = true;
  TestWidgetsFlutterBinding.ensureInitialized();
  MapLibrePlatform.createInstance = _FakeMap.new;
  Sound.enabled.value = false;
  http.runWithClient(() => Api.I, () => MockClient((req) async {
        var a = answers[req.url.path];
        if (a is Function) a = await a(); // an answer that takes time, or changes the others
        return http.Response.bytes(utf8.encode(jsonEncode(a ?? {'error': 'no answer for ${req.url.path}'})), a == null ? 404 : 200);
      }));
  final manifest = jsonDecode(await rootBundle.loadString('FontManifest.json')) as List;
  for (final f in manifest.cast<Map>()) {
    final loader = FontLoader(f['family'] as String);
    for (final x in (f['fonts'] as List).cast<Map>()) {
      loader.addFont(rootBundle.load(x['asset'] as String));
    }
    await loader.load();
  }
  // no GPS in tests: the phone answers "location is off"
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
    const MethodChannel('flutter.baseflow.com/geolocator'),
    (call) async => call.method == 'isLocationServiceEnabled' ? false : null,
  );
  WebViewPlatform.instance = FakeWebViews();
  Session.I.ready = true;
}

void logIn(String? role) {
  Session.I.user = role == null ? null : {'id': 'u1', 'name': role == 'DRIVER' ? 'Abdullah Al Qahtani' : 'Sara Al Otaibi', 'role': role, 'phone': '+966512345678'};
  Session.I.home = role == null ? '/welcome' : (role == 'DRIVER' ? '/driver' : '/ride');
}

class Device {
  final String name;
  final Size size;
  final double text;
  final double bottom;
  const Device(this.name, this.size, {this.text = 1, this.bottom = 24});
}

const phone = Device('phone', Size(393, 873));
const small = Device('small', Size(320, 640), text: 1.3, bottom: 48);

final _boundary = GlobalKey();
FlutterExceptionHandler? _onError;

/// Opens [path] in the real app and returns the layout errors seen (overflows…).
Future<List<String>> openScreen(WidgetTester t, String? role, String path, Device d) async {
  final errors = <String>[];
  debugDisableShadows = false;
  _onError = FlutterError.onError;
  FlutterError.onError = (e) => errors.add(e.exceptionAsString().split('\n').first);
  t.view.devicePixelRatio = 2;
  t.view.physicalSize = d.size * 2;
  t.view.padding = FakeViewPadding(top: 72, bottom: d.bottom * 2);
  t.view.viewPadding = FakeViewPadding(top: 72, bottom: d.bottom * 2);
  t.platformDispatcher.textScaleFactorTestValue = d.text;
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
  logIn(role);
  await t.pumpWidget(RepaintBoundary(key: _boundary, child: const GotiApp()));
  await t.pump();
  GoRouter.of(rootNavigatorKey.currentContext!).go(path);
  await settle(t);
  return errors;
}

Future<void> settle(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 300));
  }
  await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 40)));
  await t.pump(const Duration(milliseconds: 300));
}

/// Shows [w] on its own, ready for [shot].
Future<void> pumpForShot(WidgetTester t, Widget w) => t.pumpWidget(RepaintBoundary(key: _boundary, child: w));

/// Saves a picture when SHOTS_DIR is set.
Future<void> shot(WidgetTester t, String name) async {
  final dir = Platform.environment['SHOTS_DIR'];
  if (dir == null) return;
  final ro = _boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  await t.runAsync(() async {
    final img = await ro.toImage(pixelRatio: 1.4);
    final b = await img.toByteData(format: ui.ImageByteFormat.png);
    File('$dir/$name.png')
      ..createSync(recursive: true)
      ..writeAsBytesSync(b!.buffer.asUint8List());
  });
}

/// Takes the app down so its timers stop before the test ends.
Future<void> closeApp(WidgetTester t) async {
  await t.pumpWidget(const SizedBox());
  DriverLocation.I.stop();
  await t.pump(const Duration(seconds: 30));
  debugDisableShadows = true;
  FlutterError.onError = _onError;
}
