import 'dart:async';
import 'dart:math' as math;

import 'package:geolocator/geolocator.dart';

/// One-time device location (website: lib/current-location.ts). Read only when the person taps a button, or once
/// when a booking screen opens if they already allowed location. Nothing here is tracked in the background
/// (an online chauffeur's live position is separate: core/driver_location.dart).
///
/// A phone's FIRST fix usually comes from Wi-Fi / cell towers (often 100 m – 2 km off), so we listen for a few
/// seconds, never accept a cached fix, keep the most accurate reading and stop as soon as the GPS has locked on.

class Spot {
  final double lat, lng;
  final int accuracy;
  const Spot(this.lat, this.lng, this.accuracy);
}

class LocationError implements Exception {
  final String message;
  LocationError(this.message);
  @override
  String toString() => message;
}

/// accuracy (metres) we treat as "exact": stop listening at once
const goodM = 25;

/// above this the spot is only approximate: ask the person to check it on the map
const roughM = 100;

Spot? _last;
DateTime? _lastAt;

/// The last spot read, if less than 3 minutes old (used to rank search results near the passenger).
Spot? lastSpot() => _last != null && DateTime.now().difference(_lastAt!).inMinutes < 3 ? _last : null;

double _round6(double x) => (x * 1e6).roundToDouble() / 1e6;

/// True when location is already allowed for the app (reading it shows no prompt).
Future<bool> locationAllowed() async {
  try {
    final p = await Geolocator.checkPermission();
    return p == LocationPermission.whileInUse || p == LocationPermission.always;
  } catch (_) {
    return false;
  }
}

/// Asks for permission if needed. Throws [LocationError] with the website's wording when location can't be used.
Future<void> ensureLocation() async {
  if (!await Geolocator.isLocationServiceEnabled()) {
    throw LocationError("Couldn't find your location. Turn on location (GPS) and try again.");
  }
  var p = await Geolocator.checkPermission();
  if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
  if (p == LocationPermission.denied || p == LocationPermission.deniedForever) {
    throw LocationError('Location is blocked. Allow location for goti in your phone settings, or search a place.');
  }
}

LocationSettings _settings() => const LocationSettings(accuracy: LocationAccuracy.best, distanceFilter: 0);

/// Reads the device location as exactly as the phone can, in at most [maxWait].
/// [onFix] gets each better reading while waiting (e.g. to move the map right away and refine it).
Future<Spot> getCurrentSpot({Duration maxWait = const Duration(seconds: 12), void Function(Spot)? onFix}) async {
  await ensureLocation();
  final started = DateTime.now();
  final done = Completer<Spot>();
  Spot? best;
  StreamSubscription<Position>? sub;
  final timers = <Timer>[];

  void finish() {
    if (done.isCompleted) return;
    sub?.cancel();
    for (final t in timers) {
      t.cancel();
    }
    if (best != null) {
      _last = best;
      _lastAt = DateTime.now();
      done.complete(best);
    } else {
      done.completeError(LocationError('Getting your location took too long. Try again outside or near a window, or search a place.'));
    }
  }

  // good enough for the time spent: exact at once, ±60 m after 4 s, ±150 m after 8 s, anything at the end
  bool settled() {
    final b = best;
    if (b == null) return false;
    final t = DateTime.now().difference(started).inMilliseconds;
    return b.accuracy <= goodM || (t >= 4000 && b.accuracy <= 60) || (t >= 8000 && b.accuracy <= 150);
  }

  sub = Geolocator.getPositionStream(locationSettings: _settings()).listen(
    (p) {
      // never trust a cached fix from earlier
      if (DateTime.now().difference(p.timestamp).inSeconds > 15) return;
      final s = Spot(_round6(p.latitude), _round6(p.longitude), p.accuracy.round().clamp(1, 1 << 20));
      if (best == null || s.accuracy <= best!.accuracy) {
        best = s;
        onFix?.call(s);
      }
      if (settled()) finish();
    },
    onError: (Object e) {
      if (e is PermissionDeniedException) {
        if (!done.isCompleted) {
          sub?.cancel();
          done.completeError(LocationError('Location is blocked. Allow location for goti in your phone settings, or search a place.'));
        }
      }
    },
  );
  // a phone standing still may not send another reading: check again at the steps above
  for (final ms in [4000, 8000]) {
    timers.add(Timer(Duration(milliseconds: ms), () {
      if (settled()) finish();
    }));
  }
  timers.add(Timer(maxWait, finish));
  return done.future;
}

/// Watches the position while a screen needs it (the chauffeur heading to the pickup, to unlock "Arrived").
/// Used on screen only.
Stream<Position> watchPosition() => Geolocator.getPositionStream(locationSettings: _settings());

/// Distance in km between two points (haversine), as on the website (lib/geo.ts).
double haversineKm(double lat1, double lng1, double lat2, double lng2) {
  const r = 6371.0;
  double rad(double d) => d * math.pi / 180;
  final dLat = rad(lat2 - lat1);
  final dLng = rad(lng2 - lng1);
  final a = math.pow(math.sin(dLat / 2), 2) + math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(dLng / 2), 2);
  return 2 * r * math.asin(math.sqrt(a));
}
