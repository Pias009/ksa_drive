import 'dart:async';

import 'package:flutter/widgets.dart';

/// Whether the app is on screen, a "something changed, reload" signal, and the screen shown now.
/// The website polls only while the tab is visible and re-renders the page when a notification arrives; the app
/// does the same. In the background only an active chauffeur's phone keeps going (see Notifications).
class Live with WidgetsBindingObserver {
  Live._();
  static final Live I = Live._();

  final ValueNotifier<bool> visible = ValueNotifier(true);

  /// Bumped when something new happened (a notification arrived): open screens reload their data.
  final ValueNotifier<int> tick = ValueNotifier(0);

  /// Path of the screen on top (e.g. /ride/abc), kept by the router.
  String path = '/';

  void init() => WidgetsBinding.instance.addObserver(this);

  void bump() => tick.value++;

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final v = state == AppLifecycleState.resumed;
    if (v != visible.value) visible.value = v;
  }
}

/// Runs [load] now and every [every] while the app is visible, again as soon as it comes back on screen, and when
/// [Live.tick] changes (components/usePoll.ts). Call [stop] in dispose.
class Poller {
  Poller(this.load, this.every, {this.onTick = true, this.background}) {
    Live.I.visible.addListener(_onVisible);
    if (onTick) Live.I.tick.addListener(_now);
    _running = _run();
  }

  final Future<void> Function() load;
  final Duration every;
  final bool onTick;

  /// Keep loading while the app isn't on screen, as long as this says so.
  final bool Function()? background;
  Timer? _t;
  bool _stopped = false;
  bool _busy = false;

  /// Asked to load again during a load: that answer may be from before the change.
  bool _again = false;
  Future<void> _running = Future.value();

  void _onVisible() {
    if (Live.I.visible.value) _now();
  }

  void _now() {
    if (_busy) {
      _again = true;
      return;
    }
    _t?.cancel();
    _running = _run();
  }

  Future<void> _run() async {
    if (_stopped) return;
    if ((Live.I.visible.value || (background?.call() ?? false)) && !_busy) {
      _busy = true;
      do {
        _again = false;
        try {
          await load();
        } catch (_) {}
      } while (_again && !_stopped);
      _busy = false;
    }
    if (_stopped) return;
    _t?.cancel();
    _t = Timer(every, _now);
  }

  /// Load again now (after an action). Done when an answer asked for after this call is in.
  Future<void> refresh() {
    _now();
    return _running;
  }

  void stop() {
    _stopped = true;
    _t?.cancel();
    Live.I.visible.removeListener(_onVisible);
    if (onTick) Live.I.tick.removeListener(_now);
  }
}
