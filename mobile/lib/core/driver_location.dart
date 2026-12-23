import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import 'api.dart';
import 'location.dart';

/// Sends the chauffeur's position and speed to the goti team (admin live map) and the passenger of their current
/// booking while they're online or on a trip
/// (website: components/driver/LocationShare.tsx). Keeps going in the background, e.g. while Google Maps is open.
class DriverLocation {
  DriverLocation._();
  static final I = DriverLocation._();

  /// A speed measured longer ago than this is left out: the server then sees the car hasn't moved.
  static const _speedOld = Duration(seconds: 10);

  /// How often to report; the server's answer carries the value set in the dev panel (faster around a trip).
  Duration _every = const Duration(seconds: 20);

  StreamSubscription<Position>? _sub;
  Timer? _timer;
  Position? _latest;
  DateTime _sentAt = DateTime(0), _problemAt = DateTime(0);
  bool _starting = false, _wanted = false;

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
        // permission or GPS switched off; the next sync tries again
        onError: (Object _) {
          stop();
          _reportProblem();
        },
      );
      // a parked phone may report no new fix, so repeat the last one
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => _send());
    } on LocationError catch (_) {
      await _reportProblem(); // blocked or GPS off: the next sync tries again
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
    if (p == null || DateTime.now().difference(_sentAt) < _every) return;
    _sentAt = DateTime.now();
    // geolocator gives 0 when the phone doesn't know its speed: leave it out, the server works it out from the positions
    final moving = p.speed > 0 && DateTime.now().difference(p.timestamp) <= _speedOld;
    try {
      final d = await Api.I.post('/api/driver/location', {
        'lat': p.latitude,
        'lng': p.longitude,
        'acc': p.accuracy,
        if (moving) 'speed': p.speed,
        if (moving && p.speed > 1) 'heading': p.heading,
        'src': 'app',
      });
      _setEvery(d);
      if (d['saved'] == false) stop(); // gone offline (e.g. set offline by the team)
    } on ApiException catch (e) {
      if (e.status == 401) stop();
    } catch (_) {/* no network: the next tick retries */}
  }

  /// Tells the dev panel why there is no position, at most once per [_every] (sync retries every few seconds).
  Future<void> _reportProblem() async {
    if (DateTime.now().difference(_problemAt) < _every) return;
    _problemAt = DateTime.now();
    try {
      final problem = !await Geolocator.isLocationServiceEnabled()
          ? 'GPS_OFF'
          : await locationAllowed()
              ? 'NO_SIGNAL'
              : 'BLOCKED';
      _setEvery(await Api.I.post('/api/driver/location', {'problem': problem, 'src': 'app'}));
    } catch (_) {/* no network: the next try reports it */}
  }

  void _setEvery(dynamic answer) {
    final s = answer['everySec'];
    if (s is num && s >= 5) _every = Duration(seconds: s.round());
  }

  LocationSettings _backgroundSettings() => switch (defaultTargetPlatform) {
        TargetPlatform.android => AndroidSettings(
            accuracy: LocationAccuracy.high,
            intervalDuration: const Duration(seconds: 5),
            foregroundNotificationConfig: const ForegroundNotificationConfig(
              notificationTitle: "You're active on goti",
              notificationText: 'Shared with the goti team, and your passenger from 2 hours before pickup.',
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
