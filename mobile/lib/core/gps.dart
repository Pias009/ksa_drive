import 'dart:async';

import 'package:geolocator/geolocator.dart';

/// The one place that opens the phone's GPS. geolocator keeps a single position stream per app: whoever opens it
/// first decides its settings and a later caller silently gets that same stream. So a map that was already reading
/// the position would leave an online chauffeur without background tracking. Here every screen listens to [watch],
/// and the GPS is reopened with the background settings when tracking starts.
class Gps {
  Gps({Stream<Position> Function(LocationSettings)? open})
      : _open = open ?? ((s) => Geolocator.getPositionStream(locationSettings: s));
  static final I = Gps();

  static const _screen = LocationSettings(accuracy: LocationAccuracy.best, distanceFilter: 0);

  final Stream<Position> Function(LocationSettings) _open;
  late final _out = StreamController<Position>.broadcast(onListen: _update, onCancel: _update);
  StreamSubscription<Position>? _sub;
  LocationSettings? _background, _opened;
  Future<void> _busy = Future.value();

  /// Positions while someone listens. Errors (GPS or permission switched off) reach every listener.
  Stream<Position> watch() => _out.stream;

  /// Keeps reading in the background with [settings]; null goes back to reading only for the open screens.
  Future<void> background(LocationSettings? settings) {
    _background = settings;
    return _update();
  }

  /// One change at a time: the old stream must be fully closed before geolocator opens a new one.
  Future<void> _update() => _busy = _busy.then((_) async {
        final want = _background ?? (_out.hasListener ? _screen : null);
        if (identical(want, _opened)) return;
        await _close();
        if (want == null) return;
        _opened = want;
        _sub = _open(want).listen(_out.add, onError: (Object e) {
          // closed after an error, so the next [background] or listener opens it afresh
          _busy = _busy.then((_) => identical(_opened, want) ? _close() : null);
          if (_out.hasListener) _out.addError(e);
        });
      });

  Future<void> _close() async {
    final s = _sub;
    _sub = null;
    _opened = null;
    try {
      await s?.cancel();
    } catch (_) {/* already closed by the phone */}
  }
}
