import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import 'api.dart';
import 'gps.dart';
import 'live.dart';
import 'location.dart';

/// Sends the chauffeur's position and speed to the goti team (admin live map) and the passenger of their current
/// booking while they're online or on a trip
/// (website: components/driver/LocationShare.tsx). Keeps going in the background, e.g. while Google Maps is open.
class DriverLocation {
  DriverLocation._();
  static final I = DriverLocation._();

  /// No new reading for this long means the car is standing still.
  static const _speedOld = Duration(seconds: 5);

  /// While driving, every GPS reading is reported (about one a second).
  static const _moving = Duration(milliseconds: 900);

  /// How often to report while standing still; the server's answer carries the value set in the dev panel (faster around a trip).
  Duration _every = const Duration(seconds: 20);

  StreamSubscription<Position>? _sub;
  Timer? _timer;
  Position? _latest;
  DateTime _sentAt = DateTime(0), _problemAt = DateTime(0);
  _SpeedFilter _filter = _SpeedFilter();
  double _speed = 0, _sentSpeed = 0;
  List<int> _pings = [];
  bool _starting = false, _wanted = false, _asked = false, _sending = false;

  /// Why the position isn't being shared (GPS_OFF, BLOCKED, NO_SIGNAL), or null when all is well. Screens show it.
  final ValueNotifier<String?> problem = ValueNotifier(null);

  /// While something is wrong: tries again every few seconds, as long as the app is on screen (Android doesn't let
  /// an app start location from the background).
  Timer? _retry;

  /// The phone has given a speed at least once (geolocator gives 0 when it doesn't know).
  bool _knowsSpeed = false;

  /// Reading the position now: Android keeps the app running, also in the background.
  bool get running => _sub != null;

  /// Call with each availability the server reports.
  void sync(String availability) => availability == 'ONLINE' || availability == 'ON_TRIP' ? _start() : stop();

  Future<void> _start() async {
    _wanted = true;
    if (_sub != null || _starting) return;
    _starting = true;
    try {
      // the phone's permission question comes up once; after that the warning on screen has a button for it
      if (_asked && !await locationAllowed()) throw LocationError('blocked');
      _asked = true;
      await ensureLocation();
      if (!_wanted) return;
      problem.value = null;
      Gps.I.background(_backgroundSettings());
      _sub = Gps.I.watch().listen(
        (p) {
          _latest = p;
          problem.value = null;
          if (p.speed > 0) _knowsSpeed = true;
          _speed = _filter.add(math.max(0, p.speed) * 3.6, p.timestamp);
          _send();
        },
        // permission or GPS switched off
        onError: (Object _) {
          _halt();
          _failed();
        },
      );
      // a parked phone may report no new fix, so repeat the last one
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => _send());
    } on LocationError catch (_) {
      await _failed();
    } finally {
      _starting = false;
    }
  }

  void stop() {
    _wanted = false;
    _retry?.cancel();
    _retry = null;
    problem.value = null;
    _halt();
  }

  void _halt() {
    Gps.I.background(null);
    _sub?.cancel();
    _sub = null;
    _timer?.cancel();
    _timer = null;
    _latest = null;
    _filter = _SpeedFilter();
    _speed = _sentSpeed = 0;
    _pings = [];
    _knowsSpeed = false;
    _sentAt = DateTime(0);
  }

  Future<void> _send() async {
    final p = _latest;
    // one at a time: on a slow network the next report carries the newest position instead of queueing old ones
    if (p == null || _sending) return;
    final kmh = DateTime.now().difference(p.timestamp) > _speedOld ? 0.0 : _speed;
    // the report right after a drive counts as moving too, so the map shows the stop at once
    final moving = kmh > 4 || _sentSpeed > 4;
    if (DateTime.now().difference(_sentAt) < (moving ? _moving : _every)) return;
    _sentAt = DateTime.now();
    _sentSpeed = kmh;
    _sending = true;
    final watch = Stopwatch()..start();
    try {
      final d = await Api.I.post('/api/driver/location', {
        'lat': p.latitude,
        'lng': p.longitude,
        'acc': p.accuracy,
        // left out when the phone doesn't know its speed: the server works it out from the positions
        if (_knowsSpeed) 'kmh': kmh,
        if (kmh > 4) 'heading': p.heading,
        'netMs': ?_ping,
        'src': 'app',
      });
      // network time only: without what the server says it spent working
      final took = d['took'];
      _pings.add(math.max(1, watch.elapsedMilliseconds - (took is num ? took.round() : 0)));
      if (_pings.length > 5) _pings.removeAt(0);
      _setEvery(d);
      if (d['saved'] == false) stop(); // gone offline (e.g. set offline by the team)
    } on ApiException catch (e) {
      if (e.status == 401) stop();
    } catch (_) {/* no network: the next tick retries */
    } finally {
      _sending = false;
    }
  }

  /// Typical network round trip over the last few reports.
  int? get _ping => _pings.isEmpty ? null : ([..._pings]..sort())[(_pings.length - 1) ~/ 2];

  /// Shows why there is no position, keeps trying, and tells the dev panel (at most once per [_every]).
  Future<void> _failed() async {
    if (!_wanted) return;
    _retry ??= Timer.periodic(const Duration(seconds: 3), (_) {
      if (_sub != null) {
        _retry?.cancel();
        _retry = null;
      } else if (Live.I.visible.value) {
        _start();
      }
    });
    try {
      final why = !await Geolocator.isLocationServiceEnabled()
          ? 'GPS_OFF'
          : await locationAllowed()
              ? 'NO_SIGNAL'
              : 'BLOCKED';
      if (!_wanted || _sub != null) return;
      problem.value = why;
      if (DateTime.now().difference(_problemAt) < _every) return;
      _problemAt = DateTime.now();
      _setEvery(await Api.I.post('/api/driver/location', {'problem': why, 'src': 'app'}));
    } catch (_) {/* no network: the next try reports it */}
  }

  /// The button on the warning: the phone's question if it can still be asked, else the right settings page.
  Future<void> fix() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      await Geolocator.openLocationSettings();
    } else if (!await locationAllowed()) {
      final p = await Geolocator.requestPermission();
      if (p == LocationPermission.deniedForever) await Geolocator.openAppSettings();
    }
    if (_wanted) await _start();
  }

  void _setEvery(dynamic answer) {
    final s = answer['everySec'];
    if (s is num && s >= 5) _every = Duration(seconds: s.round());
  }

  LocationSettings _backgroundSettings() => switch (defaultTargetPlatform) {
        TargetPlatform.android => AndroidSettings(
            accuracy: LocationAccuracy.high,
            intervalDuration: const Duration(seconds: 1),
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

/// Turns jumpy GPS speeds into a steady one (website: lib/speed-filter.ts). km/h in and out.
class _SpeedFilter {
  List<double> _recent = [];
  DateTime _at = DateTime(0);
  double value = 0;

  double add(double kmh, DateTime at) {
    final dt = at.difference(_at).inMilliseconds / 1000;
    if (dt > 5) _recent = [];
    _recent.add(kmh);
    if (_recent.length > 3) _recent.removeAt(0);
    final mid = ([..._recent]..sort())[(_recent.length - 1) ~/ 2];
    if (mid < 2.5) {
      value = 0;
    } else if (dt > 5) {
      value = mid;
    } else {
      value += (mid - value) * (1 - math.exp(-math.max(0, dt) / (mid < value * 0.8 ? 0.5 : 1.5)));
    }
    _at = at;
    return value;
  }
}
