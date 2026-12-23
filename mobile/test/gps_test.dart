import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:goti/core/gps.dart';

Position at(double lat) => Position(
      latitude: lat, longitude: 46.6, timestamp: DateTime.now(), accuracy: 5, altitude: 0,
      altitudeAccuracy: 0, heading: 0, headingAccuracy: 0, speed: 0, speedAccuracy: 0);

/// Like geolocator: one stream at a time, the first caller's settings win.
class FakePhone {
  final opened = <LocationSettings>[];
  StreamController<Position>? now;
  Stream<Position> open(LocationSettings s) {
    if (now == null) {
      opened.add(s);
      now = StreamController<Position>.broadcast(onCancel: () => now = null);
    }
    return now!.stream;
  }
}

Future<void> settle() => Future<void>.delayed(const Duration(milliseconds: 5));

void main() {
  const bg = LocationSettings(accuracy: LocationAccuracy.high);
  late FakePhone phone;
  late Gps gps;
  setUp(() {
    phone = FakePhone();
    gps = Gps(open: phone.open);
  });

  test('tracking gets the background settings even if a map was reading first', () async {
    final got = <double>[];
    final map = gps.watch().listen((p) => got.add(p.latitude));
    await settle();
    await gps.background(bg);
    expect(phone.opened.last, bg);
    phone.now!.add(at(1));
    await settle();
    expect(got, [1], reason: 'the map keeps getting positions');
    await map.cancel();
    await settle();
    expect(phone.now, isNotNull, reason: 'closing the map must not stop tracking');
    await gps.background(null);
    expect(phone.now, isNull, reason: 'GPS is off when nobody needs it');
  });

  test('after GPS is switched off and on, tracking and open maps both resume', () async {
    final got = <double>[];
    gps.watch().listen((p) => got.add(p.latitude), onError: (_) {});
    await gps.background(bg);
    phone.now!.addError(const LocationServiceDisabledException());
    await settle();
    expect(phone.now, isNull);
    await gps.background(bg);
    phone.now!.add(at(2));
    await settle();
    expect(got, [2]);
    expect(phone.opened, [bg, bg]);
  });
}
