import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/format.dart';
import '../../core/live.dart';
import '../../core/location.dart';
import '../../core/nav.dart';
import '../../ui/feedback.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/driver_parts.dart';
import '../../widgets/gps_warning.dart';
import '../../widgets/ride_map.dart';
import '../../widgets/ride_parts.dart';
import '../passenger/ride.dart' show RidePolling;

/// The chauffeur's ride (components/driver/DriverRide.tsx).
class DriverRideScreen extends StatefulWidget {
  const DriverRideScreen({super.key, required this.id});
  final String id;
  @override
  State<DriverRideScreen> createState() => _DriverRideScreenState();
}

class _DriverRideScreenState extends State<DriverRideScreen> with RidePolling {
  @override
  String get rideId => widget.id;
  // Only changes made by someone else; the chauffeur's own taps get their own popup.
  @override
  Map<String, (String, String?, ToastTone, String?, int?)> get statusAlerts => const {
        'CANCELLED': ('Ride cancelled', 'The passenger or team cancelled this ride.', ToastTone.error, null, null),
        'EXPIRED': ('Ride expired', null, ToastTone.error, null, null),
      };

  bool _pending = false;
  String? _err;
  bool _showMap = false;

  // the phone's position while heading to the pickup (only to unlock "Arrived"; never stored)
  StreamSubscription<Position>? _watch;
  Spot? _pos;
  String? _posError;

  @override
  void initState() {
    super.initState();
    Live.I.path = '/driver/ride/${widget.id}';
    startPolling();
  }

  @override
  void dispose() {
    stopPolling();
    _watch?.cancel();
    super.dispose();
  }

  void _syncWatch(bool on) {
    if (on && _watch == null) {
      _watch = const Stream<Position>.empty().listen(null); // placeholder until permission is checked
      ensureLocation().then((_) {
        if (!mounted) return;
        _watch?.cancel();
        _watch = watchPosition().listen(
          (p) => setState(() {
            _posError = null;
            _pos = Spot(p.latitude, p.longitude, p.accuracy.round());
          }),
          onError: (_) => setState(() => _posError = "Can't get your location. Move to open sky and try again."),
        );
      }).catchError((Object e) {
        if (mounted) setState(() => _posError = e is LocationError ? 'Allow location for goti to unlock Arrived.' : "Can't get your location. Move to open sky and try again.");
      });
    } else if (!on && _watch != null) {
      _watch?.cancel();
      _watch = null;
      _pos = null;
      _posError = null;
    }
  }

  Future<void> _act(String name, List<Object?> args, {String sound = 'success'}) async {
    setState(() => _pending = true);
    try {
      final res = await Api.I.act(name, args: args);
      setState(() => _err = null);
      final ok = res.s('ok');
      if (ok != null && ok.isNotEmpty) toast(ok, tone: ToastTone.success, sound: sound);
    } catch (e) {
      final m = errorText(e);
      setState(() => _err = m);
      toastError(m);
    } finally {
      if (mounted) setState(() => _pending = false);
      refreshRide();
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = ride;
    if (r == null) {
      return loadError != null
          ? Padding(padding: const EdgeInsets.all(16), child: Column(children: [AlertBox(loadError!), const SizedBox(height: 12), Btn('Try again', variant: BtnVariant.secondary, onPressed: loadRide)]))
          : const Center(child: Padding(padding: EdgeInsets.all(80), child: Spinner(size: 32)));
    }
    final status = r.s('status') ?? '';
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _syncWatch(status == 'ACCEPTED' && r.b('onTheWay'));
    });

    Widget page(List<Widget> children) => RefreshIndicator(
          color: C.brand600,
          onRefresh: loadRide,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 32), children: [const GpsWarning(), ...children]),
        );

    if (!r.b('assigned')) {
      return page([
        AppCard(
          padding: const EdgeInsets.all(24),
          child: Column(children: [
            const Text('This ride is no longer assigned to you', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            if (r.s('myAssignment') != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Your assignment: ${r.s('myAssignment')!.toLowerCase()}', style: const TextStyle(fontSize: 14, color: C.muted))),
            const SizedBox(height: 16),
            Btn('Back to dashboard', onPressed: () => context.go('/driver')),
          ]),
        ),
      ]);
    }

    final fare = r.m('fare');
    final earning = fare.nOrNull('final') ?? fare.n('offered');
    final onTrip = const ['ACCEPTED', 'DRIVER_ARRIVED', 'STARTED'].contains(status);
    final readyToStart = status == 'ACCEPTED' && !r.b('onTheWay');
    final rawStops = r.l('stops');
    final stops = driverStops(rawStops);
    final passenger = r.m('passenger');
    final extTotal = r.n('extensionsTotal');
    final cardRide = {
      'scheduledAt': r['scheduledAt'],
      'tripType': r['tripType'],
      'km': r['km'],
      'minutes': r['minutes'],
      'fare': (fare.nOrNull('final') ?? fare.n('offered')) + extTotal,
      'stops': stops,
      'phone': passenger.s('phone'),
    };
    final fareNote = extTotal > 0 ? 'incl. ${sar(extTotal)} extensions · cash' : 'collect in cash';

    if (status == 'COMPLETED') {
      final t = r.m('timeline');
      final s0 = parseDate(t['startedAt']), s1 = parseDate(t['completedAt']);
      final mins = s0 != null && s1 != null ? (s1.difference(s0).inSeconds / 60).round().clamp(1, 1 << 30) : r.n('minutes').round();
      final w = r.mOrNull('waiting');
      final ot = r.mOrNull('overtime');
      return page([
        Center(
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0.4, end: 1),
            duration: const Duration(milliseconds: 400),
            curve: Curves.elasticOut,
            builder: (context, v, child) => Transform.scale(scale: v, child: child),
            child: Container(
              width: 80,
              height: 80,
              decoration: BoxDecoration(color: C.emerald500, shape: BoxShape.circle, boxShadow: [BoxShadow(color: C.emerald500.withValues(alpha: 0.3), blurRadius: 16, offset: const Offset(0, 6))]),
              child: const Icon(Icons.check_rounded, size: 44, color: Colors.white),
            ),
          ),
        ),
        const SizedBox(height: 16),
        const Text('Trip completed!', textAlign: TextAlign.center, style: TextStyle(fontSize: 30, fontWeight: FontWeight.w600, letterSpacing: -0.5)),
        const SizedBox(height: 24),
        _box(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Padding(padding: EdgeInsets.only(bottom: 4), child: Text('Trip summary', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
          _SummaryRow(Icons.schedule_rounded, 'Duration', '$mins minute${mins > 1 ? 's' : ''}'),
          if (r.s('tripType') != 'HOURLY') _SummaryRow(Icons.location_on_outlined, 'Distance', '${kmText(r['km'])} km'),
          _SummaryRow(Icons.directions_car_outlined, 'Trip fare', sar(r.nOrNull('tripFare'))),
          _SummaryRow(
            Icons.history_rounded,
            'Waiting${w != null ? ' · ${w.n('waitedMin').round()} min (${w.n('chargedMin').round()} charged × ${sar(w.n('perMin'))})' : ''}',
            w != null && w.n('charge') > 0 ? '+ ${sar(w.n('charge'))}' : 'No charge',
          ),
          if (ot != null && ot.n('charge') > 0)
            _SummaryRow(Icons.schedule_rounded, 'Overtime · ${ot.n('overMin').round()} min past booked time (${ot.n('chargedMin').round()} charged × ${sar(ot.n('perMin'))})', '+ ${sar(ot.n('charge'))}'),
          if (extTotal > 0)
            _SummaryRow(Icons.add_rounded, 'Extensions · ${r.l('extensions').where((e) => e.s('status') == 'ACCEPTED').map((e) => e.s('label')).join(', ')}', '+ ${sar(extTotal)}'),
          _SummaryRow(Icons.payments_outlined, 'Final fare (cash)', sar(earning), big: true, last: true),
        ])),
        if (r.s('receiptUrl') != null) ...[
          const SizedBox(height: 16),
          Row(children: [
            Expanded(child: _whiteBtn(Icons.receipt_long_outlined, 'View receipt', () => openReceipt(r.s('receiptUrl')!))),
            const SizedBox(width: 12),
            Expanded(child: _whiteBtn(Icons.download_rounded, 'Download PDF', () => openReceipt(r.s('receiptUrl')!, download: true))),
          ]),
        ],
        const SizedBox(height: 16),
        _box(RateAndReport(rideId: r.s('id')!, who: firstName(passenger.s('name')), rated: r.mOrNull('myRating')?.n('stars').toInt(), onDone: refreshRide)),
        const SizedBox(height: 32),
        SizedBox(
          height: 56,
          child: FilledButton(
            style: FilledButton.styleFrom(backgroundColor: C.emerald500, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
            onPressed: () => context.go('/driver'),
            child: const Text('Ready for next ride', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          ),
        ),
      ]);
    }

    if (status == 'ASSIGNED') {
      return page([
        const Text('New ride offer', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.4)),
        const SizedBox(height: 16),
        OfferCard(
          it: {
            ...r,
            'stops': stops,
            'assignedAt': r.m('timeline')['assignedAt'],
            'acceptBy': r['acceptBy'],
            'fare': fare.n('offered'),
            'passenger': {...passenger, 'name': firstName(passenger.s('name'))},
          },
          pending: _pending,
          onAccept: () => _act('respondAssignment', [r.s('id'), true]),
          onDecline: (reason) async {
            if (await confirmSheet(title: 'Decline this ride?', body: 'The team will assign it to another chauffeur.', confirmLabel: 'Decline', danger: true)) {
              _act('respondAssignment', [r.s('id'), false, reason], sound: 'tap');
            }
          },
        ),
        const SizedBox(height: 16),
        Center(child: TextButton(onPressed: () => context.go('/driver'), child: Text('← Back to offers', style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.55))))),
      ]);
    }

    final title = switch (status) {
      'ACCEPTED' => r.b('onTheWay') ? 'On the way to pickup' : 'Passenger pickup',
      'DRIVER_ARRIVED' => 'Verify your passenger',
      'STARTED' => 'Trip in progress',
      _ => 'Ride closed',
    };
    final pickupNote = r.m('pickup').s('note');
    final arrivalInfo = r.mOrNull('arrival')?.s('info');
    final phone = passenger.s('phone');

    return page([
      Row(children: [
        Expanded(child: Text(title, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.4))),
        StatusPill(status: status, label: r.s('statusLabel')),
      ]),
      if (_err != null) ...[const SizedBox(height: 16), AlertBox(_err!)],
      if (loadError != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(loadError!, style: const TextStyle(fontSize: 12, color: C.muted))),
      if (onTrip) ...[
        const SizedBox(height: 16),
        if (readyToStart)
          StartTripCard(ride: cardRide, pending: _pending, onStart: () => _act('driverOnTheWay', [r.s('id')], sound: 'pop'))
        else if (status == 'STARTED')
          EndTripCard(
            ride: cardRide,
            fareNote: fareNote,
            navHref: navUrl(rawStops, status),
            navLabel: rawStops.length > 2 ? 'Directions · ${rawStops.length - 2} stop(s), then drop-off' : 'Directions to drop-off',
            pending: _pending,
            onEnd: () async {
              if (await confirmSheet(title: 'End this trip?', body: "Make sure you've reached the drop-off. The final fare, including any waiting, extensions and overtime, is shown next.", confirmLabel: 'End trip', iconName: 'check')) {
                _act('completeRide', [r.s('id')], sound: 'complete');
              }
            },
            children: [
              TripClock(r: r, role: 'driver', onChange: refreshRide),
              ?_extensionRequest(r),
            ],
          )
        else
          _box(
            padding: const EdgeInsets.all(16),
            Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Avatar(name: passenger.s('name') ?? '', src: passenger.s('photo'), size: 44),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(passenger.s('name') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                    Row(children: [
                      Icon(Icons.schedule_rounded, size: 14, color: Colors.black.withValues(alpha: 0.55)),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          '${r['scheduledAt'] != null ? '${dayLabel(r['scheduledAt'])} · ${fmtTime(r['scheduledAt'])}' : 'Now'}${passenger.n('ratingCount') > 0 ? ' · ★ ${passenger.n('rating').toStringAsFixed(1)}' : ''}',
                          style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.55)),
                        ),
                      ),
                    ]),
                  ]),
                ),
              ]),
              Divider(height: 32, color: Colors.black.withValues(alpha: 0.1)),
              InkWell(
                onTap: () => setState(() => _showMap = !_showMap),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(
                    child: r.mOrNull('arrival') != null && arrivalMode(r.m('arrival').s('mode')) != null
                        ? ArrivalLine(arrival: r.mOrNull('arrival'))
                        : Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(tripLabel(r.s('tripType'), r['minutes']) ?? 'Route', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Colors.black.withValues(alpha: 0.55)))),
                  ),
                  Text(_showMap ? 'Hide map' : 'Map', style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.5))),
                  AnimatedRotation(turns: _showMap ? 0.5 : 0, duration: const Duration(milliseconds: 200), child: Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: Colors.black.withValues(alpha: 0.5))),
                ]),
              ),
              StopList(stops: stops),
              const SizedBox(height: 16),
              Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(child: Text(tripSize({...r, 'breakMinutes': 0}, 'min est.'), style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.55)))),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(sar(cardRide['fare'] as num), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
                  Text(fareNote, style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.5))),
                ]),
              ]),
              if (_showMap) ...[const SizedBox(height: 16), RideMap(points: RideMap.stopsToPoints(rawStops), route: true, stats: true, live: true, height: 256, radius: 16)],
            ]),
          ),
        if (status != 'STARTED' && ((arrivalInfo ?? '').isNotEmpty || (pickupNote ?? '').isNotEmpty))
          Container(
            margin: const EdgeInsets.only(top: 16),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(color: C.sky50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.sky200)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if ((arrivalInfo ?? '').isNotEmpty) _bold('Meet at:', arrivalInfo!),
              if ((pickupNote ?? '').isNotEmpty) _bold('Pickup spot:', pickupNote!),
            ]),
          ),
        if ((r.s('note') ?? '').isNotEmpty)
          Container(
            margin: const EdgeInsets.only(top: 16),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(16)),
            child: Text('“${r.s('note')}”', style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.7))),
          ),
        if (!readyToStart && status != 'STARTED') ...[
          const SizedBox(height: 16),
          Material(
            color: C.emerald50,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: C.emerald400, width: 2)),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => openExternal(navUrl(rawStops, status)),
              child: SizedBox(
                height: 64,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Row(children: [
                    Container(width: 36, height: 36, decoration: const BoxDecoration(color: C.emerald500, shape: BoxShape.circle), child: const Icon(Icons.navigation_rounded, size: 18, color: Colors.white)),
                    const SizedBox(width: 12),
                    const Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [Icon(Icons.location_on, size: 16, color: Color(0xFF34A853)), SizedBox(width: 6), Text('Google Maps', style: TextStyle(fontWeight: FontWeight.w600, color: C.emerald900))]),
                      Text('To the pickup point', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.emerald800)),
                    ]),
                    const Spacer(),
                    const Icon(Icons.chevron_right_rounded, color: C.emerald700),
                  ]),
                ),
              ),
            ),
          ),
          if (phone != null && phone.isNotEmpty) ...[
            const SizedBox(height: 16),
            _box(
              padding: const EdgeInsets.all(12),
              radius: 16,
              Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Text('Customer', style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.5)))),
                GestureDetector(
                  onTap: () => openExternal('tel:$phone'),
                  child: Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Text(phone, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, letterSpacing: 0.5, fontFeatures: [FontFeature.tabularFigures()]))),
                ),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: _contactTile(Icons.phone_outlined, 'Call', () => openExternal('tel:$phone'))),
                  const SizedBox(width: 8),
                  Expanded(child: _contactTile(Icons.sms_outlined, 'SMS', () => openExternal('sms:$phone'))),
                  const SizedBox(width: 8),
                  Expanded(child: _contactTile(Icons.chat_bubble_outline_rounded, 'WhatsApp', () => openExternal(whatsappLink(phone)))),
                ]),
              ]),
            ),
          ],
        ],
        if (status == 'DRIVER_ARRIVED') ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), border: Border.all(color: C.emerald400, width: 2)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text("You've arrived", style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
              Text("The passenger was told. Start the trip once they're in the car.", style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.55))),
              const SizedBox(height: 16),
              _bigBtn('Start Trip', C.emerald500, _pending ? null : () => _act('startRide', [r.s('id')]), loading: _pending),
            ]),
          ),
        ],
        const SizedBox(height: 16),
        if (status == 'ACCEPTED' && r.b('onTheWay')) ..._arrivedControls(r),
        if (readyToStart)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text('Tap “On the way” when you set off: the passenger is told and you get directions to the pickup.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.5))),
          ),
        if (status == 'STARTED')
          TextButton(
            onPressed: _pending ? null : () => _cancel(r, true),
            style: TextButton.styleFrom(foregroundColor: C.rose600, minimumSize: const Size.fromHeight(44)),
            child: const Text('Cancel trip', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
          )
        else
          _bigBtn('Cancel ride', C.rose500, _pending ? null : () => _cancel(r, false)),
      ],
      if (status == 'CANCELLED') ...[
        const SizedBox(height: 16),
        AppCard(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('This ride was cancelled.', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            if ((r.s('cancelReason') ?? '').isNotEmpty) Text('Reason: ${r.s('cancelReason')}', style: const TextStyle(fontSize: 14, color: C.muted)),
            const SizedBox(height: 16),
            Btn('Back to dashboard', onPressed: () => context.go('/driver')),
          ]),
        ),
      ],
      if (!onTrip) ...[
        const SizedBox(height: 16),
        AppCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Eyebrow(r.s('tripType') == 'HOURLY' ? 'Pickup · ${tripSize(r)}' : 'Route · ${kmText(r['km'])} km'),
            StopList(stops: stops),
          ]),
        ),
        const SizedBox(height: 16),
        AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [const Eyebrow('Timeline'), TimelineList(t: r.m('timeline'), status: status)])),
        const SizedBox(height: 8),
        Center(child: TextButton(onPressed: () => context.go('/driver'), child: const Text('← Dashboard', style: TextStyle(fontSize: 14, color: C.muted)))),
      ],
    ]);
  }

  Widget? _extensionRequest(Json r) {
    final req = r.l('extensions').where((e) => e.s('status') == 'PENDING').firstOrNull;
    if (req == null) return null;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.amber300, width: 2)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('PASSENGER WANTS TO EXTEND', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 1, color: C.amber800)),
        const SizedBox(height: 4),
        Text(req.s('label') ?? '', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        Text('${sar(req.n('amount'))} extra, added to the fare you collect at the end.', style: const TextStyle(fontSize: 14, color: C.amber900)),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(foregroundColor: C.rose700, backgroundColor: Colors.white, side: const BorderSide(color: C.rose200), minimumSize: const Size.fromHeight(48), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
              onPressed: _pending ? null : () => _act('respondExtension', [req.s('id'), false], sound: 'tap'),
              child: const Text('Decline', style: TextStyle(fontWeight: FontWeight.w600)),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: FilledButton(
              style: FilledButton.styleFrom(backgroundColor: C.emerald500, minimumSize: const Size.fromHeight(48), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
              onPressed: _pending ? null : () => _act('respondExtension', [req.s('id'), true]),
              child: const Text('Accept', style: TextStyle(fontWeight: FontWeight.w600)),
            ),
          ),
        ]),
      ]),
    );
  }

  List<Widget> _arrivedControls(Json r) {
    final target = r.l('stops').firstOrNull;
    final pos = _pos;
    final m = pos != null && target != null ? (haversineKm(pos.lat, pos.lng, target.n('lat').toDouble(), target.n('lng').toDouble()) * 1000).round() : null;
    final slack = pos == null ? 0 : (pos.accuracy < 150 ? pos.accuracy : 150);
    final radius = r.n('arriveRadiusM').round();
    final near = m != null && m <= radius + slack;
    final text = _posError ??
        (m == null
            ? 'Finding your location…'
            : near
                ? "You're at the pickup. Tap Arrived to tell the passenger."
                : '${m >= 1000 ? '${(m / 1000).toStringAsFixed(1)} km' : '$m m'} from the pickup · Arrived unlocks within ${radius >= 1000 ? '${radius / 1000} km' : '$radius m'}');
    return [
      _bigBtn('Arrived', C.emerald500, _pending || !near ? null : () => _act('driverPickup', [r.s('id'), {'lat': pos!.lat, 'lng': pos.lng, 'accuracy': pos.accuracy}]), loading: _pending),
      const SizedBox(height: 8),
      Text(text, textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: near ? C.emerald700 : Colors.black.withValues(alpha: 0.5))),
      const SizedBox(height: 12),
    ];
  }

  Future<void> _cancel(Json r, bool started) async {
    final ok = await confirmSheet(
      title: started ? 'Cancel this trip now?' : 'Cancel this ride?',
      body: started
          ? 'The passenger is already with you. The trip ends here and the passenger and team are told. Frequent cancellations affect your account.'
          : 'It goes back to the team for another chauffeur and the passenger is told. Frequent cancellations affect your account.',
      confirmLabel: 'Cancel ride',
      cancelLabel: 'Keep ride',
      danger: true,
    );
    if (ok) _act('cancelRide', [r.s('id'), started ? 'Chauffeur cancelled during the trip' : "Chauffeur couldn't make it"], sound: 'tap');
  }
}

Widget _box(Widget child, {EdgeInsets padding = const EdgeInsets.all(20), double radius = 24}) => Container(
      padding: padding,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(radius), border: Border.all(color: Colors.black.withValues(alpha: 0.1))),
      child: child,
    );

Widget _bold(String label, String text) => Text.rich(TextSpan(style: const TextStyle(fontSize: 14, color: C.sky950), children: [
      TextSpan(text: '$label ', style: const TextStyle(fontWeight: FontWeight.w700)),
      TextSpan(text: text),
    ]));

Widget _bigBtn(String label, Color color, VoidCallback? onTap, {bool loading = false}) => SizedBox(
      height: 56,
      child: FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: color,
          disabledBackgroundColor: C.stone200,
          disabledForegroundColor: Colors.black.withValues(alpha: 0.4),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        ),
        onPressed: onTap,
        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          if (loading) const Padding(padding: EdgeInsets.only(right: 8), child: Spinner(color: Colors.white)),
          Text(label, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        ]),
      ),
    );

Widget _whiteBtn(IconData icon, String label, VoidCallback onTap) => Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: Colors.black.withValues(alpha: 0.1))),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: SizedBox(height: 48, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(icon, size: 18), const SizedBox(width: 8), Text(label, style: const TextStyle(fontWeight: FontWeight.w600))])),
      ),
    );

Widget _contactTile(IconData icon, String label, VoidCallback onTap) => Material(
      color: C.stone100,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: SizedBox(height: 48, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(icon, size: 18), Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600))])),
      ),
    );

class _SummaryRow extends StatelessWidget {
  const _SummaryRow(this.icon, this.label, this.value, {this.big = false, this.last = false});
  final IconData icon;
  final String label, value;
  final bool big, last;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(border: last ? null : Border(bottom: BorderSide(color: Colors.black.withValues(alpha: 0.1)))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 2), child: Icon(icon, size: 20, color: Colors.black.withValues(alpha: 0.6))),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.55))),
              Text(value, style: TextStyle(fontSize: big ? 24 : 16, fontWeight: big ? FontWeight.w600 : FontWeight.w500)),
            ]),
          ),
        ]),
      );
}
