import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import 'api.dart';
import 'location.dart';

/// Sends the chauffeur's position to the admin live map while they're online or on a trip
/// (website: components/driver/LocationShare.tsx). Keeps going in the background, e.g. while Google Maps is open.
class DriverLocation {
  DriverLocation._();
  static final I = DriverLocation._();

  static const _moving = Duration(milliseconds: 900), _parked = Duration(seconds: 20);

  StreamSubscription<Position>? _sub;
  Timer? _timer;
  Position? _latest;
  DateTime _sentAt = DateTime(0);
  double _sentSpeed = 0;
  bool _starting = false, _wanted = false, _sending = false;

  /// Call with each availability the server reports.
  void sync(String availability) => availability == 'ONLINE' || availability == 'ON_TRIP' ? _start() : stop();

  Future<void> _start() async {
    _wanted = true;
    if (_sub != null || _starting) return;
    _starting = true;
    try {
      await ensureLocation();
      if (!_wanted) return;
      _sub = Geolocator.getPositionStream(locationSettings: _backgroundSettings()).listen(
        (p) {
          _latest = p;
          _send();
        },
        onError: (Object _) => stop(), // permission or GPS switched off; the next sync tries again
      );
      // a parked phone may report no new fix, so repeat the last one
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => _send());
    } on LocationError catch (_) {
      // blocked or GPS off: the next sync tries again
    } finally {
      _starting = false;
    }
  }

  void stop() {
    _wanted = false;
    _sub?.cancel();
    _sub = null;
    _timer?.cancel();
    _timer = null;
    _latest = null;
    _sentAt = DateTime(0);
  }

  Future<void> _send() async {
    final p = _latest;
    // one at a time: on a slow network the next report carries the newest position instead of queueing old ones
    if (p == null || _sending) return;
    // no new reading for a while means the car is standing still
    final speed = DateTime.now().difference(p.timestamp).inSeconds > 5 || p.speed < 0 ? 0.0 : p.speed * 3.6;
    // the report right after a drive counts as moving too, so the map shows the stop at once
    final moving = speed > 4 || _sentSpeed > 4;
    if (DateTime.now().difference(_sentAt) < (moving ? _moving : _parked)) return;
    _sentAt = DateTime.now();
    _sentSpeed = speed;
    _sending = true;
    try {
      final d = await Api.I.post('/api/driver/location', {'lat': p.latitude, 'lng': p.longitude, 'speed': speed, if (speed > 4) 'heading': p.heading});
      if (d['saved'] == false) stop(); // gone offline (e.g. set offline by the team)
    } on ApiException catch (e) {
      if (e.status == 401) stop();
    } catch (_) {/* no network: the next tick retries */
    } finally {
      _sending = false;
    }
  }

  LocationSettings _backgroundSettings() => switch (defaultTargetPlatform) {
        TargetPlatform.android => AndroidSettings(
            accuracy: LocationAccuracy.high,
            intervalDuration: const Duration(seconds: 1),
            foregroundNotificationConfig: const ForegroundNotificationConfig(
              notificationTitle: "You're active on goti",
              notificationText: 'Your location is shared with the goti team.',
              enableWakeLock: true,
              setOngoing: true,
            ),
          ),
        TargetPlatform.iOS => AppleSettings(
            accuracy: LocationAccuracy.high,
            activityType: ActivityType.automotiveNavigation,
            pauseLocationUpdatesAutomatically: false,
            allowBackgroundLocationUpdates: true,
            showBackgroundLocationIndicator: true,
          ),
        _ => const LocationSettings(accuracy: LocationAccuracy.high),
      };
}
