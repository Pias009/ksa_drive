import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/driver_location.dart';
import '../../core/format.dart';
import '../../core/live.dart';
import '../../core/location.dart';
import '../../core/nav.dart';
import '../../core/sound.dart';
import '../../ui/feedback.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/driver_parts.dart';
import '../../widgets/gps_warning.dart';
import '../../widgets/loaded.dart';
import '../../widgets/place_input.dart';

/// /driver — today's numbers and the live dashboard (app/driver/(app)/page.tsx).
class DriverHomeScreen extends StatelessWidget {
  const DriverHomeScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Loaded(
      path: '/api/v1/driver/home',
      builder: (context, d, reload) => SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            _Stat("Today's trips", '${d.n('todayTrips').round()}'),
            const SizedBox(width: 12),
            _Stat("Today's earnings", sar(d.n('todayEarned'))),
            const SizedBox(width: 12),
            _Stat('Rating', d.nOrNull('rating') != null ? '★ ${d.n('rating').toStringAsFixed(1)}' : 'New'),
          ]),
          const SizedBox(height: 20),
          DriverDashboard(home: d, reloadHome: reload),
        ]),
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value);
  final String label, value;
  @override
  Widget build(BuildContext context) => Expanded(
        child: AppCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted)),
            const SizedBox(height: 2),
            FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: C.ink))),
          ]),
        ),
      );
}

/// Live list of offers / assignments / upcoming rides (components/driver/DriverDashboard.tsx). Polls every 4 s.
class DriverDashboard extends StatefulWidget {
  const DriverDashboard({super.key, required this.home, required this.reloadHome});
  final Json home;
  final Future<void> Function() reloadHome;
  @override
  State<DriverDashboard> createState() => _DriverDashboardState();
}

class _DriverDashboardState extends State<DriverDashboard> {
  Json? _data;
  late Poller _poller;
  late PlaceValue? _area = widget.home.mOrNull('initialArea');
  bool _changing = false, _locating = false, _pending = false;
  String? _error;
  final _skipped = <String>{};
  String _seenOffers = '';
  Timer? _ring;

  @override
  void initState() {
    super.initState();
    _poller = Poller(_load, const Duration(seconds: 4));
  }

  @override
  void dispose() {
    _poller.stop();
    _ring?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await Api.I.get('/api/driver/feed');
      DriverLocation.I.sync(d.s('availability') ?? '');
      if (!mounted) return;
      setState(() => _data = d);
      _afterLoad();
    } catch (_) {/* keep the last list; the next poll retries */}
  }

  List<Json> get _offers => (_data?.l('offers') ?? []).where((o) => !_skipped.contains(o.s('id'))).toList();

  void _afterLoad() {
    // ring once when a new offer shows up
    final key = _offers.map((o) => o.s('id')).join(',');
    final seen = _seenOffers.split(',');
    if (key.isNotEmpty && key.split(',').any((id) => !seen.contains(id)) && Live.I.visible.value) Sound.play('ride');
    _seenOffers = key;
    // keep ringing (every 20 s) while an assignment is waiting for an answer
    final pendingCount = _data?.l('assignments').length ?? 0;
    if (pendingCount > 0 && _ring == null) {
      _ring = Timer.periodic(const Duration(seconds: 20), (_) {
        if (Live.I.visible.value) Sound.play('ride');
      });
    } else if (pendingCount == 0) {
      _ring?.cancel();
      _ring = null;
    }
  }

  void _refreshAll() {
    _poller.refresh();
    widget.reloadHome();
  }

  Future<void> _offline() async {
    final ok = await confirmSheet(title: 'Go offline?', body: "The team won't be able to assign you new rides until you go active again.", confirmLabel: 'Go offline', danger: true, iconName: 'car');
    if (!ok) return;
    setState(() => _pending = true);
    try {
      await Api.I.act('goOffline');
      setState(() => _error = null);
      toast("You're offline", tone: ToastTone.info, sound: 'tap');
    } catch (e) {
      setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
      _refreshAll();
    }
  }

  Future<void> _online(PlaceValue? p) async {
    if (p == null) return setState(() => _error = "Choose the area you're in now.");
    setState(() => _pending = true);
    try {
      await Api.I.act('goOnline', args: [p.s('id')]);
      toast(_changing ? 'Area updated' : "You're active", body: 'Near ${p.s('nameEn')}. Keep this page open for new rides.', tone: ToastTone.success);
      setState(() {
        _error = null;
        _changing = false;
      });
    } catch (e) {
      final m = errorText(e);
      setState(() => _error = m);
      toastError(m);
    } finally {
      if (mounted) setState(() => _pending = false);
      _refreshAll();
    }
  }

  Future<void> _locateOnce() async {
    setState(() => _locating = true);
    try {
      final s = await getCurrentSpot();
      final cityId = widget.home.s('cityId');
      final d = await Api.I.get('/api/places', query: {'lat': '${s.lat}', 'lng': '${s.lng}', 'city': ?cityId});
      if (!mounted) return;
      if (d.mOrNull('place') != null) {
        setState(() => _area = d.m('place'));
      } else {
        setState(() => _error = 'No nearby place found. Choose from the list.');
        Sound.play('error');
      }
    } catch (_) {
      if (mounted) setState(() => _error = "Couldn't get location. Choose your area from the list.");
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    final availability = d?.s('availability');
    final routes = widget.home.ls('routes');
    final offers = _offers;

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const GpsWarning(),
      for (final r in d?.l('active') ?? <Json>[])
        Padding(
          padding: const EdgeInsets.only(bottom: 20),
          child: Material(
            color: C.sky600,
            borderRadius: BorderRadius.circular(16),
            elevation: 4,
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => context.push('/driver/ride/${r.s('id')}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                child: Row(children: [
                  const Icon(Icons.directions_car_outlined, size: 22, color: Colors.white),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text.rich(TextSpan(style: const TextStyle(fontSize: 14, color: Colors.white), children: [
                      const TextSpan(text: 'Ride in progress', style: TextStyle(fontWeight: FontWeight.w700)),
                      TextSpan(text: ' · ${r.l('stops').firstOrNull?.s('name') ?? ''} → ${r.l('stops').lastOrNull?.s('name') ?? ''}'),
                    ])),
                  ),
                  const Text('Open →', style: TextStyle(fontWeight: FontWeight.w600, color: Colors.white)),
                ]),
              ),
            ),
          ),
        ),
      AppCard(
        padding: EdgeInsets.zero,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (availability == null)
            const Padding(padding: EdgeInsets.all(32), child: Center(child: Spinner(size: 24)))
          else if (availability == 'ONLINE' && !_changing)
            Container(
              color: C.emerald50,
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  const _PulseDot(),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      const Text('Active · On drive now', style: TextStyle(fontWeight: FontWeight.w600, color: C.emerald900, fontSize: 15)),
                      Text.rich(TextSpan(style: TextStyle(fontSize: 14, color: C.emerald800.withValues(alpha: 0.8)), children: [
                        const TextSpan(text: 'Near '),
                        TextSpan(text: d?.s('currentArea') ?? _area?.s('nameEn') ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                        const TextSpan(text: ' · The team can see you and assign rides to you'),
                      ])),
                    ]),
                  ),
                ]),
                const SizedBox(height: 16),
                Row(children: [
                  Expanded(child: Btn('Change area', variant: BtnVariant.secondary, size: BtnSize.sm, expand: true, onPressed: () => setState(() => _changing = true))),
                  const SizedBox(width: 8),
                  Expanded(child: Btn('Go offline', variant: BtnVariant.ghost, size: BtnSize.sm, expand: true, onPressed: _pending ? null : _offline)),
                ]),
              ]),
            )
          else if (availability == 'ON_TRIP')
            Container(
              color: C.sky50,
              padding: const EdgeInsets.all(20),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('On a trip', style: TextStyle(fontWeight: FontWeight.w600, color: C.sky900, fontSize: 15)),
                Text("You'll be active again when you complete this ride.", style: TextStyle(fontSize: 14, color: C.sky800.withValues(alpha: 0.8))),
              ]),
            )
          else
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(_changing ? 'Where are you now?' : "You're offline, ${widget.home.s('name') ?? ''}", style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                const Text('Go active so the team can assign you rides. Best-rated active chauffeurs get priority.', style: TextStyle(fontSize: 14, color: C.muted)),
                const SizedBox(height: 12),
                PlaceInput(value: _area, onChanged: (p) => setState(() => _area = p), cityId: widget.home.s('cityId'), allowCreate: false, online: false, placeholder: 'Your current area, e.g. Olaya', dot: 'pickup'),
                const SizedBox(height: 12),
                Btn(_changing ? 'Update area' : 'Go active', size: BtnSize.lg, expand: true, loading: _pending, icon: _pending ? null : Icons.circle, onPressed: _pending || _area == null ? null : () => _online(_area)),
                const SizedBox(height: 8),
                Btn(_locating ? 'Locating…' : 'Use my location once', variant: BtnVariant.secondary, size: BtnSize.lg, expand: true, icon: Icons.my_location_rounded, onPressed: _locating ? null : _locateOnce),
                if (_changing) ...[const SizedBox(height: 8), Btn('Cancel', variant: BtnVariant.ghost, size: BtnSize.lg, expand: true, onPressed: () => setState(() => _changing = false))],
              ]),
            ),
          Container(
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.line))),
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            child: Wrap(spacing: 16, runSpacing: 4, children: [
              Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.directions_car_outlined, size: 14, color: C.muted),
                const SizedBox(width: 6),
                Text(widget.home.s('car') ?? '', style: const TextStyle(fontSize: 12, color: C.muted)),
              ]),
              if (routes.isNotEmpty)
                Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(padding: EdgeInsets.only(top: 2), child: Icon(Icons.route_outlined, size: 14, color: C.muted)),
                  const SizedBox(width: 6),
                  Flexible(child: Text(routes.join(' | '), style: const TextStyle(fontSize: 12, color: C.muted))),
                ])
              else
                GestureDetector(
                  onTap: () => context.push('/driver/routes'),
                  child: const Text('Add your routes', style: TextStyle(fontSize: 12, color: C.brand700, decoration: TextDecoration.underline)),
                ),
            ]),
          ),
        ]),
      ),
      if (_error != null) ...[const SizedBox(height: 20), AlertBox(_error!)],
      if (d != null && !d.b('adminMode')) ...[
        const SizedBox(height: 20),
        _SectionHead('Ride offers', count: offers.length, live: true),
        if (availability == 'OFFLINE')
          const DashedHint('Go active to see ride offers for your car type.')
        else if (offers.isEmpty)
          const DashedHint('No offers right now. New rides for your car type appear here with their fare.')
        else
          for (final it in offers)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _OfferItem(key: ValueKey('o${it.s('id')}'), it: it, onSkip: () => setState(() => _skipped.add(it.s('id')!)), onDone: _poller.refresh),
            ),
      ],
      const SizedBox(height: 20),
      const _SectionHead('New ride assignments', live: true),
      if (d == null)
        const SizedBox.shrink()
      else if (d.l('assignments').isEmpty)
        const EmptyState(
          title: 'No new assignments',
          icon: Icons.route_outlined,
          body: "The team assigns bookings to active chauffeurs. Keep this page open. You'll hear a ring and get a popup when a ride is assigned (turn sound on with the speaker button).",
        )
      else
        for (final it in d.l('assignments'))
          Padding(padding: const EdgeInsets.only(bottom: 12), child: _AssignmentCard(key: ValueKey('a${it.s('id')}'), it: it, onDone: _refreshAll)),
      const SizedBox(height: 20),
      _SectionHead('Upcoming rides', count: d?.l('upcoming').length ?? 0),
      if ((d?.l('upcoming') ?? []).isEmpty)
        const DashedHint('Rides you accept appear here with their pickup time.')
      else
        for (final it in d!.l('upcoming')) Padding(padding: const EdgeInsets.only(bottom: 12), child: _UpcomingCard(key: ValueKey('u${it.s('id')}'), it: it)),
    ]);
  }
}

class _SectionHead extends StatelessWidget {
  const _SectionHead(this.title, {this.count = 0, this.live = false});
  final String title;
  final int count;
  final bool live;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Row(children: [
          Expanded(
            child: Text.rich(TextSpan(style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600), children: [
              TextSpan(text: title),
              if (count > 0) TextSpan(text: ' ($count)', style: const TextStyle(color: C.muted)),
            ])),
          ),
          if (live)
            Row(children: [
              Container(width: 6, height: 6, decoration: const BoxDecoration(color: C.emerald500, shape: BoxShape.circle)),
              const SizedBox(width: 6),
              const Text('Live', style: TextStyle(fontSize: 12, color: C.muted)),
            ]),
        ]),
      );
}

class _PulseDot extends StatefulWidget {
  const _PulseDot();
  @override
  State<_PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends State<_PulseDot> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1600))..repeat();
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _c,
        builder: (context, child) => Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: C.emerald500,
            shape: BoxShape.circle,
            boxShadow: [BoxShadow(color: C.emerald500.withValues(alpha: 0.5 * (1 - _c.value)), spreadRadius: 12 * _c.value)],
          ),
          child: const Center(child: Text('●', style: TextStyle(fontSize: 20, color: Colors.white))),
        ),
      );
}

/// A ride the team assigned: slide to accept, or decline with a reason.
class _AssignmentCard extends StatefulWidget {
  const _AssignmentCard({super.key, required this.it, required this.onDone});
  final Json it;
  final VoidCallback onDone;
  @override
  State<_AssignmentCard> createState() => _AssignmentCardState();
}

class _AssignmentCardState extends State<_AssignmentCard> {
  bool _pending = false;

  Future<void> _respond(bool accept, [String reason = '']) async {
    setState(() => _pending = true);
    final id = widget.it.s('id');
    try {
      await Api.I.act('respondAssignment', args: [id, accept, reason]);
      if (accept) {
        toast('Ride accepted', body: 'Head to the pickup on time.', tone: ToastTone.success);
        if (mounted) context.push('/driver/ride/$id');
      } else {
        toast('Ride declined', tone: ToastTone.info, sound: 'tap');
      }
    } catch (e) {
      toastError(errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
      widget.onDone();
    }
  }

  Future<void> _decline(String reason) async {
    final ok = await confirmSheet(title: 'Decline this ride?', body: reason.isNotEmpty ? 'Reason: $reason' : 'The team will assign it to another chauffeur.', confirmLabel: 'Decline', danger: true);
    if (ok) _respond(false, reason);
  }

  @override
  Widget build(BuildContext context) => OfferCard(it: widget.it, pending: _pending, onAccept: () => _respond(true), onDecline: _decline);
}

/// An open offer (admin mode off): slide to accept; the other offers stay on screen.
class _OfferItem extends StatefulWidget {
  const _OfferItem({super.key, required this.it, required this.onSkip, required this.onDone});
  final Json it;
  final VoidCallback onSkip, onDone;
  @override
  State<_OfferItem> createState() => _OfferItemState();
}

class _OfferItemState extends State<_OfferItem> {
  bool _pending = false;
  Future<void> _accept() async {
    setState(() => _pending = true);
    try {
      await Api.I.act('acceptOffer', args: [widget.it.s('id')]);
      toast('Ride accepted', body: "It's in your upcoming rides. Your other offers are still here.", tone: ToastTone.success);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
      widget.onDone();
    }
  }

  @override
  Widget build(BuildContext context) => OfferCard(it: widget.it, pending: _pending, onAccept: _accept, onDecline: (_) => widget.onSkip(), quickDecline: 'Skip');
}

/// Accepted ride on the home screen: "On the way" tells the passenger and opens the ride.
class _UpcomingCard extends StatefulWidget {
  const _UpcomingCard({super.key, required this.it});
  final Json it;
  @override
  State<_UpcomingCard> createState() => _UpcomingCardState();
}

class _UpcomingCardState extends State<_UpcomingCard> {
  bool _pending = false;
  @override
  Widget build(BuildContext context) {
    final it = widget.it;
    return StartTripCard(
      ride: {
        'scheduledAt': it['scheduledAt'],
        'tripType': it['tripType'],
        'km': it['km'],
        'minutes': it['minutes'],
        'fare': it['fare'],
        'stops': it['stops'],
        'phone': it.m('passenger').s('phone'),
      },
      pending: _pending,
      onStart: () async {
        setState(() => _pending = true);
        try {
          await Api.I.act('driverOnTheWay', args: [it.s('id')]);
          toast("You're on the way", body: 'The passenger has been told.', tone: ToastTone.success, sound: 'pop');
          if (context.mounted) context.push('/driver/ride/${it.s('id')}');
        } catch (e) {
          toastError(errorText(e));
        } finally {
          if (mounted) setState(() => _pending = false);
        }
      },
    );
  }
}
