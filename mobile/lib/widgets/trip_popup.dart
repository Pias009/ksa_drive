import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/api.dart';
import '../core/live.dart';
import '../core/sound.dart';
import '../ui/feedback.dart';
import '../ui/theme.dart';
import 'trip_offers.dart';

/// "New trip arrived" over whatever screen the chauffeur is on: accept, decline or close it. Offers go to every
/// matching chauffeur; an assignment only to the one the team chose, and its voice repeats until it is answered.
class TripPopup extends StatefulWidget {
  const TripPopup._(this.first);
  final Json first;

  /// Rides it shows, newest first.
  static final _rides = ValueNotifier<List<String>>(const []);
  static bool _loading = false;
  static bool isOpen = false;

  /// Shows [rideIds] that still wait for an answer; added to the popup when one is open already.
  static Future<void> show(Iterable<String> rideIds) async {
    _rides.value = {...rideIds, ..._rides.value}.toList();
    if (isOpen || _loading || _rides.value.isEmpty) return;
    _loading = true;
    try {
      final feed = await Api.I.get('/api/driver/feed');
      final context = rootNavigatorKey.currentContext;
      if (context == null || !context.mounted || waiting(feed, _rides.value).isEmpty) {
        _rides.value = const [];
        return;
      }
      isOpen = true;
      showGeneralDialog<void>(
        context: context,
        barrierColor: Colors.black54,
        transitionDuration: const Duration(milliseconds: 220),
        pageBuilder: (_, _, _) => TripPopup._(feed),
        transitionBuilder: (c, a, _, child) => FadeTransition(
          opacity: a,
          child: MediaQuery.disableAnimationsOf(c) ? child : SlideTransition(position: Tween(begin: const Offset(0, -0.06), end: Offset.zero).animate(CurvedAnimation(parent: a, curve: Curves.easeOutCubic)), child: child),
        ),
      );
    } catch (_) {
      _rides.value = const []; // no connection: the ride is on the home screen once it's back
    } finally {
      _loading = false;
    }
  }

  /// The rides of [ids] still in the chauffeur's feed, each with whether the team assigned it.
  static List<(Json, bool)> waiting(Json feed, List<String> ids) {
    final assigned = {for (final r in feed.l('assignments')) r.s('id'): r};
    final offers = {if (!feed.b('adminMode')) for (final r in feed.l('offers')) r.s('id'): r};
    return [
      for (final id in ids)
        if (assigned[id] != null) (assigned[id]!, true) else if (offers[id] != null) (offers[id]!, false),
    ];
  }

  @override
  State<TripPopup> createState() => _TripPopupState();
}

class _TripPopupState extends State<TripPopup> {
  late Json _feed = widget.first;
  late final Poller _poller = Poller(_load, const Duration(seconds: 4), onTick: false);
  late final Poller _voice = Poller(_say, const Duration(seconds: 20), onTick: false);
  bool _closed = false;

  @override
  void initState() {
    super.initState();
    TripPopup._rides.addListener(_changed);
    _poller;
    _voice;
  }

  @override
  void dispose() {
    _poller.stop();
    _voice.stop();
    TripPopup._rides.removeListener(_changed);
    TripPopup._rides.value = const [];
    TripPopup.isOpen = false;
    super.dispose();
  }

  void _changed() {
    if (!mounted) return;
    setState(() {});
    _poller.refresh();
  }

  Future<void> _load() async {
    final d = await Api.I.get('/api/driver/feed');
    if (!mounted) return;
    setState(() => _feed = d);
    if (TripPopup.waiting(d, TripPopup._rides.value).isEmpty) _close(); // answered, taken or expired
  }

  /// The first time the notification itself has just spoken: [Sound] doesn't say the same thing twice in a row.
  Future<void> _say() async {
    if (TripPopup.waiting(_feed, TripPopup._rides.value).any((r) => r.$2)) Sound.voice('NEW_ASSIGNMENT');
  }

  /// Takes away only the popup, also when a sheet or a page is on top of it.
  void _close() {
    if (_closed || !mounted) return;
    _closed = true;
    final route = ModalRoute.of(context)!;
    route.isCurrent ? Navigator.of(context).pop() : Navigator.of(context).removeRoute(route);
  }

  void _drop(String? id) {
    TripPopup._rides.value = TripPopup._rides.value.where((x) => x != id).toList();
    Live.I.bump(); // the screen behind shows the answer
  }

  void _openRide(String? id) {
    final router = GoRouter.of(context);
    _close();
    router.push('/driver/ride/$id');
  }

  @override
  Widget build(BuildContext context) {
    final rides = TripPopup.waiting(_feed, TripPopup._rides.value);
    return SafeArea(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Material(
              color: C.brand700,
              borderRadius: BorderRadius.circular(24),
              clipBehavior: Clip.antiAlias,
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                  child: Row(children: [
                    const Icon(Icons.notifications_active_rounded, size: 26, color: Colors.white),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Semantics(
                        liveRegion: true,
                        child: Text(rides.length > 1 ? '${rides.length} new trips' : 'New trip arrived', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: Colors.white)),
                      ),
                    ),
                    IconButton(onPressed: _close, tooltip: 'Close', constraints: const BoxConstraints(minWidth: 48, minHeight: 48), icon: const Icon(Icons.close_rounded, size: 24, color: Colors.white)),
                  ]),
                ),
                Flexible(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      for (final (it, assigned) in rides)
                        Padding(
                          key: ValueKey(it.s('id')),
                          padding: EdgeInsets.only(bottom: it == rides.last.$1 ? 0 : 8),
                          child: assigned
                              ? AssignmentCard(it: it, onAccepted: () => _openRide(it.s('id')), onDone: _done)
                              : OfferItem(it: it, skipLabel: 'Not now', onSkip: () => _drop(it.s('id')), onDone: _done),
                        ),
                    ]),
                  ),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  void _done() {
    Live.I.bump();
    if (mounted) _poller.refresh();
  }
}
