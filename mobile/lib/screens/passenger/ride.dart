import 'dart:async';

import 'package:flutter/material.dart';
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
import '../../widgets/place_input.dart';
import '../../widgets/ride_map.dart';
import '../../widgets/ride_parts.dart';

/// Polls a ride every [every] (GET /api/rides/[id]) and pops a message + sound when its status changes.
mixin RidePolling<T extends StatefulWidget> on State<T> {
  Json? ride;
  String? loadError;
  Poller? _poller;
  String? _prevStatus;

  String get rideId;
  Duration get every => const Duration(seconds: 3);
  Map<String, (String, String?, ToastTone, String?, int?)> get statusAlerts;

  void startPolling() => _poller = Poller(loadRide, every);

  Future<void> loadRide() async {
    try {
      final d = await Api.I.get('/api/rides/$rideId');
      if (!mounted) return;
      final st = d.s('status');
      if (_prevStatus != null && st != null && st != _prevStatus) {
        final m = statusAlerts[st];
        if (m != null) toast(m.$1, body: m.$2, tone: m.$3, sound: m.$4, id: 'status-$st-${DateTime.now().millisecondsSinceEpoch}', duration: m.$5 != null ? Duration(milliseconds: m.$5!) : null);
      }
      _prevStatus = st;
      setState(() {
        ride = d;
        loadError = null;
      });
    } catch (e) {
      if (mounted) setState(() => loadError = ride == null ? errorText(e) : 'Connection problem. Retrying…');
    }
  }

  void refreshRide() => _poller?.refresh();

  void stopPolling() => _poller?.stop();
}

String _headline(String s) => switch (s) {
      'OPEN' => 'Booking received',
      'ASSIGNED' => 'Chauffeur assigned',
      'ACCEPTED' => 'Chauffeur confirmed',
      'DRIVER_ARRIVED' => 'Your chauffeur has arrived',
      'STARTED' => 'On your way',
      'COMPLETED' => 'Trip completed',
      'CANCELLED' => 'Ride cancelled',
      _ => 'Request expired',
    };

/// The passenger's ride (components/passenger/PassengerRide.tsx).
class PassengerRideScreen extends StatefulWidget {
  const PassengerRideScreen({super.key, required this.id});
  final String id;
  @override
  State<PassengerRideScreen> createState() => _PassengerRideScreenState();
}

class _PassengerRideScreenState extends State<PassengerRideScreen> with RidePolling {
  @override
  String get rideId => widget.id;
  @override
  Map<String, (String, String?, ToastTone, String?, int?)> get statusAlerts => const {
        'ASSIGNED': ('Chauffeur assigned', 'Waiting for the chauffeur to confirm.', ToastTone.info, null, null),
        'ACCEPTED': ('Your chauffeur confirmed!', 'Contact details are now visible.', ToastTone.success, null, null),
        'DRIVER_ARRIVED': ('Your chauffeur has arrived', 'Meet them at your pickup spot. Check the plate before you get in.', ToastTone.warn, 'arrived', 10000),
        'STARTED': ('Trip started', 'Have a safe ride.', ToastTone.success, null, null),
        'COMPLETED': ("You've arrived!", 'Please rate your chauffeur.', ToastTone.success, 'complete', null),
        'CANCELLED': ('Ride cancelled', null, ToastTone.error, null, null),
        'EXPIRED': ('No chauffeur confirmed in time', 'You can post the trip again.', ToastTone.error, null, null),
      };

  bool _pending = false;
  String _actionErr = '';
  bool _cancelOpen = false;
  String _reason = '';
  bool _showPickup = false;

  @override
  void initState() {
    super.initState();
    Live.I.path = '/ride/${widget.id}';
    startPolling();
  }

  @override
  void dispose() {
    stopPolling();
    super.dispose();
  }

  Future<void> _act(Future<Json> Function() fn) async {
    setState(() {
      _pending = true;
      _actionErr = '';
    });
    try {
      await fn();
    } catch (e) {
      final m = errorText(e);
      setState(() => _actionErr = m);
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
    final canCancel = const ['OPEN', 'ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVED', 'STARTED'].contains(status);
    final withDriver = status != 'OPEN';
    final live = const ['ACCEPTED', 'DRIVER_ARRIVED', 'STARTED'].contains(status);
    final driver = r.mOrNull('driver');
    final fare = r.m('fare');
    final stops = r.l('stops');
    final label = tripLabel(r.s('tripType'), r['minutes']);

    return RefreshIndicator(
      color: C.brand600,
      onRefresh: loadRide,
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 32), children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_headline(status), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, letterSpacing: -0.3)),
              Text(
                '${label != null ? '$label · ' : ''}${r.s('tripType') == 'HOURLY' ? tripSize(r) : '${kmText(r['km'])} km · ~${r.n('minutes').round()} min'} · ${r.s('city') ?? ''}',
                style: const TextStyle(fontSize: 14, color: C.muted),
              ),
            ]),
          ),
          const SizedBox(width: 8),
          StatusPill(status: status, label: r.s('statusLabel')),
        ]),
        if (loadError != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(loadError!, style: const TextStyle(fontSize: 12, color: C.muted))),
        if (_actionErr.isNotEmpty) ...[const SizedBox(height: 16), AlertBox(_actionErr)],
        if (!const ['COMPLETED', 'CANCELLED', 'EXPIRED'].contains(status)) ...[
          const SizedBox(height: 16),
          RideMap(points: RideMap.stopsToPoints(stops), route: true, stats: true, live: true, height: 256),
        ],
        if (r.s('scheduledAt') != null && const ['OPEN', 'ASSIGNED', 'ACCEPTED'].contains(status)) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.line)),
            child: Row(children: [
              const Icon(Icons.schedule_rounded, size: 26),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('PICKUP TIME', style: TextStyle(fontSize: 12, letterSpacing: 1, color: C.muted)),
                  Text(fmtDateTime(r.s('scheduledAt')), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                ]),
              ),
              Countdown(to: r.s('scheduledAt')!, prefix: 'in', style: const TextStyle(fontSize: 14, color: C.muted)),
            ]),
          ),
        ],
        if (status == 'OPEN') ...[
          const SizedBox(height: 16),
          AppCard(
            padding: EdgeInsets.zero,
            child: Container(
              color: C.brand50,
              padding: const EdgeInsets.all(20),
              child: Row(children: [
                Container(width: 48, height: 48, alignment: Alignment.center, decoration: const BoxDecoration(color: C.brand600, shape: BoxShape.circle), child: const Text('✓', style: TextStyle(fontSize: 20, color: Colors.white))),
                const SizedBox(width: 16),
                const Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Booking received', style: TextStyle(fontWeight: FontWeight.w600, color: C.brand800, fontSize: 15)),
                    Text("Our team is assigning the best-rated available chauffeur. You'll get a notification when your chauffeur confirms.", style: TextStyle(fontSize: 14, color: C.brand700)),
                  ]),
                ),
              ]),
            ),
          ),
        ],
        if (status == 'ASSIGNED' && driver != null) ...[
          const SizedBox(height: 16),
          AppCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Eyebrow('Chauffeur assigned · waiting for confirmation'),
              DriverSummary(d: driver),
              const SizedBox(height: 12),
              const Text("The chauffeur's contact will appear here as soon as they accept.", style: TextStyle(fontSize: 14, color: C.muted)),
            ]),
          ),
        ],
        if (live && driver != null) ...[
          const SizedBox(height: 16),
          AppCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Eyebrow('Your chauffeur'),
              DriverSummary(d: driver),
              if ((driver.s('phone') ?? '').isNotEmpty) ...[const SizedBox(height: 16), ContactButtons(phone: driver.s('phone')!, name: driver.s('name') ?? '')],
              const SizedBox(height: 12),
              Center(
                child: Text.rich(TextSpan(style: const TextStyle(fontSize: 14), children: [
                  const TextSpan(text: 'Fare: '),
                  TextSpan(text: sar(fare.nOrNull('final')), style: const TextStyle(fontWeight: FontWeight.w700)),
                  const TextSpan(text: ' · cash'),
                ])),
              ),
            ]),
          ),
        ],
        if (status == 'DRIVER_ARRIVED') ...[
          const SizedBox(height: 16),
          Container(
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: C.brand500, width: 2)),
            clipBehavior: Clip.antiAlias,
            child: Container(
              color: C.brand600,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
              child: Column(children: [
                const Text('Your chauffeur has arrived', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: Colors.white)),
                if ((driver?.s('plate') ?? '').isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(driver!.s('plate')!, style: const TextStyle(fontFamily: 'monospace', fontSize: 30, fontWeight: FontWeight.w700, letterSpacing: 4, color: Colors.white)),
                ],
                const SizedBox(height: 12),
                Text('Meet them at your pickup spot and check the plate before you get in.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.8))),
              ]),
            ),
          ),
        ],
        if (status == 'STARTED') ...[
          const SizedBox(height: 16),
          AppCard(
            color: C.emerald50,
            borderColor: C.emerald200,
            child: Row(children: [
              const Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Your ride has started', style: TextStyle(fontWeight: FontWeight.w600, color: C.emerald900, fontSize: 15)),
                  Text('Have a safe trip.', style: TextStyle(fontSize: 14, color: C.emerald800)),
                ]),
              ),
              Material(
                color: C.rose600,
                borderRadius: BorderRadius.circular(12),
                elevation: 2,
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => openExternal('tel:911'),
                  child: const Padding(padding: EdgeInsets.symmetric(horizontal: 16, vertical: 10), child: Text('SOS 911', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Colors.white))),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 16),
          TripClock(r: r, role: 'passenger', onChange: refreshRide),
          ExtendTrip(r: r, onChange: refreshRide),
        ],
        if (status == 'ACCEPTED' || (const ['OPEN', 'ASSIGNED'].contains(status) && _showPickup)) ...[
          const SizedBox(height: 16),
          AppCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Where exactly are you waiting?', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
              const SizedBox(height: 12),
              PickupShare(rideId: r.s('id')!, current: r.m('pickup'), onSaved: refreshRide),
            ]),
          ),
        ],
        if (const ['OPEN', 'ASSIGNED'].contains(status) && !_showPickup)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: GestureDetector(
              onTap: () => setState(() => _showPickup = true),
              child: const Text('+ Add pickup details now (gate, landmark…)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.brand700)),
            ),
          ),
        if (status == 'COMPLETED' && driver != null) ...[
          const SizedBox(height: 16),
          AppCard(
            padding: const EdgeInsets.all(20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text("You've arrived", style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
              if (r.mOrNull('myRating') == null)
                Container(
                  margin: const EdgeInsets.only(top: 4),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(8)),
                  child: const Text("Please rate this ride. It's required before your next booking.", style: TextStyle(fontSize: 14, color: C.amber900)),
                ),
              const SizedBox(height: 4),
              Text(_paidText(r, driver), style: const TextStyle(fontSize: 14, color: C.muted)),
              const SizedBox(height: 16),
              if (r.s('receiptUrl') != null) ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: C.brand50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.brand100)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    const Padding(
                      padding: EdgeInsets.only(left: 4, bottom: 8),
                      child: Row(children: [
                        Icon(Icons.receipt_long_outlined, size: 16, color: C.brand800),
                        SizedBox(width: 8),
                        Text('Receipt for your company claim', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand800)),
                      ]),
                    ),
                    Row(children: [
                      Expanded(child: Btn('View', variant: BtnVariant.secondary, expand: true, onPressed: () => openReceipt(r.s('receiptUrl')!))),
                      const SizedBox(width: 8),
                      Expanded(child: Btn('Download PDF', icon: Icons.download_rounded, expand: true, onPressed: () => openReceipt(r.s('receiptUrl')!, download: true))),
                    ]),
                  ]),
                ),
                const SizedBox(height: 20),
              ],
              RateAndReport(rideId: r.s('id')!, who: firstName(driver.s('name')), rated: r.mOrNull('myRating')?.n('stars').toInt(), onDone: refreshRide),
            ]),
          ),
        ],
        if (status == 'CANCELLED' || status == 'EXPIRED') ...[
          const SizedBox(height: 16),
          AppCard(
            padding: const EdgeInsets.all(20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(status == 'EXPIRED' ? 'No chauffeur was confirmed in time.' : 'This ride was cancelled.', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
              if ((r.s('cancelReason') ?? '').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Reason: ${r.s('cancelReason')}', style: const TextStyle(fontSize: 14, color: C.muted))),
              const SizedBox(height: 16),
              Btn('Post this trip again', expand: true, onPressed: () => context.push('/ride/book?rebook=${r.s('id')}')),
              const SizedBox(height: 8),
              Btn('New trip', variant: BtnVariant.secondary, expand: true, onPressed: () => context.push('/ride/book')),
            ]),
          ),
        ],
        if (canCancel) ...[const SizedBox(height: 16), _cancelSection(r, withDriver)],
        const SizedBox(height: 20),
        AppCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Eyebrow('Trip'),
            RouteList(stops: stops),
            const SizedBox(height: 16),
            const Divider(height: 1, color: C.line),
            const SizedBox(height: 12),
            Row(children: [
              _stat(sar(fare.nOrNull('final') ?? fare.nOrNull('offered')), r.s('tripType') == 'HOURLY' ? 'fixed price' : (fare.nOrNull('final') != null ? 'final' : 'your offer')),
              _stat(r.s('category') ?? 'Any car', 'car type'),
              _stat('Cash', 'payment'),
            ]),
            if (r.ls('services').isNotEmpty || r.b('womenOnly'))
              Padding(padding: const EdgeInsets.only(top: 8), child: Text([if (r.b('womenOnly')) 'Women-only', ...r.ls('services')].join(' · '), style: const TextStyle(fontSize: 12, color: C.muted))),
            if (r.mOrNull('arrival') != null) Padding(padding: const EdgeInsets.only(top: 8), child: ArrivalCard(arrival: r.mOrNull('arrival'))),
            if ((r.s('note') ?? '').isNotEmpty)
              Container(
                margin: const EdgeInsets.only(top: 8),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(8)),
                child: Text('“${r.s('note')}”', style: const TextStyle(fontSize: 12, color: C.muted)),
              ),
          ]),
        ),
        const SizedBox(height: 16),
        AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [const Eyebrow('Timeline'), TimelineList(t: r.m('timeline'), status: status)])),
        const SizedBox(height: 16),
        Center(child: TextButton(onPressed: () => context.go('/ride/history'), child: const Text('All trips →', style: TextStyle(fontSize: 14, color: C.muted)))),
      ]),
    );
  }

  String _paidText(Json r, Json driver) {
    final fare = r.m('fare');
    final w = r.mOrNull('waiting');
    final ot = r.mOrNull('overtime');
    final extTotal = r.n('extensionsTotal');
    final acc = r.l('extensions').where((e) => e.s('status') == 'ACCEPTED').map((e) => e.s('label')).join(', ');
    return 'Paid ${sar(fare.nOrNull('final'))} in cash to ${driver.s('name')}.'
        '${w != null && w.n('charge') > 0 ? ' Includes ${sar(w.n('charge'))} waiting (${w.n('chargedMin').round()} min).' : ''}'
        '${extTotal > 0 ? ' Includes ${sar(extTotal)} for extending the trip ($acc).' : ''}'
        '${ot != null && ot.n('charge') > 0 ? ' Includes ${sar(ot.n('charge'))} overtime (${ot.n('chargedMin').round()} min after the booked time and ${ot.n('graceMin').round()} free minutes).' : ''}';
  }

  Widget _stat(String v, String l) => Expanded(
        child: Column(children: [
          Text(v, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.ink)),
          Text(l, style: const TextStyle(fontSize: 12, color: C.muted)),
        ]),
      );

  Widget _cancelSection(Json r, bool withDriver) {
    final reasons = [if (withDriver) ...['Chauffeur is late', 'Chauffeur asked me to cancel'], 'Plans changed', 'Booked by mistake', 'Wrong pickup time', 'Found another ride', 'Other'];
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: C.rose50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.rose300, width: 2)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(width: 40, height: 40, decoration: const BoxDecoration(color: C.rose600, shape: BoxShape.circle), child: const Icon(Icons.warning_amber_rounded, size: 20, color: Colors.white)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Need to cancel?', style: TextStyle(fontWeight: FontWeight.w600, color: C.rose900, fontSize: 15)),
              const SizedBox(height: 2),
              Text(withDriver ? 'You can cancel at any time. Your chauffeur and our team are told straight away.' : 'You can cancel at any time. No chauffeur is assigned yet.', style: TextStyle(fontSize: 14, color: C.rose900.withValues(alpha: 0.8))),
            ]),
          ),
        ]),
        const SizedBox(height: 12),
        if (!_cancelOpen)
          Btn('Cancel this trip', variant: BtnVariant.danger, expand: true, onPressed: () => setState(() => _cancelOpen = true))
        else
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: C.rose200)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Why are you cancelling?', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final x in reasons) ChipButton(label: x, on: _reason == x, onColor: C.rose600, offColor: Colors.white, onTap: () => setState(() => _reason = x)),
              ]),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(
                  child: Btn(
                    'Cancel ride',
                    variant: BtnVariant.danger,
                    expand: true,
                    loading: _pending,
                    onPressed: _reason.isEmpty
                        ? null
                        : () async {
                            final ok = await confirmSheet(title: 'Cancel this ride?', body: 'Reason: $_reason', confirmLabel: 'Yes, cancel', cancelLabel: 'Keep ride', danger: true);
                            if (ok) _act(() => Api.I.act('cancelRide', args: [r.s('id'), _reason]));
                          },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(child: Btn('Keep ride', variant: BtnVariant.ghost, expand: true, onPressed: () => setState(() => _cancelOpen = false))),
              ]),
            ]),
          ),
      ]),
    );
  }
}

/// "Extend trip" while the trip is on (components/passenger/ExtendTrip.tsx).
class ExtendTrip extends StatefulWidget {
  const ExtendTrip({super.key, required this.r, required this.onChange});
  final Json r;
  final VoidCallback onChange;
  @override
  State<ExtendTrip> createState() => _ExtendTripState();
}

class _ExtendTripState extends State<ExtendTrip> {
  bool _open = false;
  late String _kind = widget.r.m('extend').b('hourly') ? 'HOURS' : 'STOP';
  int _hours = 1;
  late int _minutes = () {
    final w = widget.r.m('extend')['waitOptions'];
    return w is List && w.length > 1 ? (w[1] as num).toInt() : 30;
  }();
  PlaceValue? _place;
  num? _price;
  String? _priceErr;
  bool _quoting = false, _busy = false;
  String _quotedKey = '';
  int _seq = 0;

  Json? get _input => _kind == 'HOURS'
      ? {'kind': 'HOURS', 'hours': _hours}
      : _kind == 'WAIT'
          ? {'kind': 'WAIT', 'minutes': _minutes}
          : (_place != null ? {'kind': 'STOP', 'placeId': _place!.s('id')} : null);

  Json? get _pendingReq => widget.r.l('extensions').where((e) => e.s('status') == 'PENDING').firstOrNull;

  void _quote() {
    final input = _input;
    final key = '$input';
    if (!_open || input == null || _pendingReq != null || key == _quotedKey) return;
    _quotedKey = key;
    final seq = ++_seq;
    setState(() => _quoting = true);
    Api.I.rpc('quoteExtension', args: [widget.r.s('id'), input]).then((res) {
      if (seq != _seq || !mounted) return;
      setState(() {
        final e = res.s('error');
        _priceErr = e != null && e.isNotEmpty ? e : null;
        _price = _priceErr == null ? res.n('amount') : 0;
        _quoting = false;
      });
    }).catchError((Object e) {
      if (seq != _seq || !mounted) return;
      setState(() {
        _priceErr = errorText(e);
        _quoting = false;
      });
    });
  }

  Future<void> _send() async {
    final input = _input;
    if (input == null) return;
    setState(() => _busy = true);
    try {
      final res = await Api.I.act('requestExtension', args: [widget.r.s('id'), input]);
      toast(res.s('ok') ?? 'Request sent', tone: ToastTone.success);
      setState(() {
        _open = false;
        _place = null;
        _quotedKey = '';
      });
    } catch (e) {
      toastError(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
      widget.onChange();
    }
  }

  Future<void> _takeBack() async {
    setState(() => _busy = true);
    try {
      await Api.I.act('cancelExtension', args: [widget.r.s('id')]);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
      widget.onChange();
    }
  }

  @override
  Widget build(BuildContext context) {
    final ext = widget.r.mOrNull('extend');
    if (ext == null) return const SizedBox.shrink();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _quote();
    });
    final maxMore = (ext.n('maxHours') - ext.n('hoursBooked')).clamp(0, 1000).toInt();
    final accepted = widget.r.l('extensions').where((e) => e.s('status') == 'ACCEPTED').toList();
    final pendingReq = _pendingReq;
    final kinds = [
      ('HOURS', 'More hours', Icons.schedule_rounded, ext.b('hourly') && maxMore > 0),
      ('STOP', 'Extra stop', Icons.location_on_outlined, !ext.b('hourly') && ext.b('canAddStop')),
      ('WAIT', 'Extra waiting', Icons.history_rounded, !ext.b('hourly')),
    ].where((x) => x.$4).toList();
    final waitOptions = ext['waitOptions'] is List ? (ext['waitOptions'] as List).map((e) => (e as num).toInt()).toList() : <int>[];

    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Extend your trip', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                Text(ext.b('hourly') ? 'Booked ${ext.n('hoursBooked').round()} h. Add hours at the same hourly rate.' : 'Add a stop or waiting time, at the same rates as your booking.', style: const TextStyle(fontSize: 12, color: C.muted)),
              ]),
            ),
            if (!_open && pendingReq == null && kinds.isNotEmpty) Btn('Extend', icon: Icons.add_rounded, variant: BtnVariant.secondary, size: BtnSize.sm, onPressed: () => setState(() => _open = true)),
          ]),
          if (accepted.isNotEmpty)
            Container(
              margin: const EdgeInsets.only(top: 12),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: C.emerald50, borderRadius: BorderRadius.circular(12)),
              child: Column(children: [
                for (final e in accepted)
                  Row(children: [
                    const Icon(Icons.check_rounded, size: 14, color: C.emerald900),
                    const SizedBox(width: 4),
                    Expanded(child: Text(e.s('label') ?? '', style: const TextStyle(fontSize: 14, color: C.emerald900))),
                    Text('+${sar(e.n('amount'))}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.emerald900)),
                  ]),
                const Divider(color: C.emerald200, height: 12),
                Row(children: [
                  const Expanded(child: Text('Added to your fare (cash at the end)', style: TextStyle(fontSize: 12, color: C.emerald900))),
                  Text(sar(widget.r.n('extensionsTotal')), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.emerald900)),
                ]),
              ]),
            ),
          if (pendingReq != null)
            Container(
              margin: const EdgeInsets.only(top: 12),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(12), border: Border.all(color: C.amber200)),
              child: Row(children: [
                const Spinner(size: 16, color: C.amber900),
                const SizedBox(width: 8),
                Expanded(child: Text('${pendingReq.s('label')} · ${sar(pendingReq.n('amount'))} · waiting for your chauffeur', style: const TextStyle(fontSize: 14, color: C.amber900))),
                GestureDetector(onTap: _busy ? null : _takeBack, child: const Text('Cancel', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.amber900, decoration: TextDecoration.underline))),
              ]),
            ),
          if (_open && pendingReq == null) ...[
            const SizedBox(height: 16),
            if (kinds.length > 1)
              Row(children: [
                for (final x in kinds) ...[
                  if (x != kinds.first) const SizedBox(width: 8),
                  Expanded(
                    child: Material(
                      color: _kind == x.$1 ? C.brand600 : Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: _kind == x.$1 ? C.brand600 : C.line)),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => setState(() => _kind = x.$1),
                        child: SizedBox(
                          height: 44,
                          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                            Icon(x.$3, size: 16, color: _kind == x.$1 ? Colors.white : C.ink),
                            const SizedBox(width: 8),
                            Text(x.$2, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: _kind == x.$1 ? Colors.white : C.ink)),
                          ]),
                        ),
                      ),
                    ),
                  ),
                ],
              ]),
            if (kinds.length > 1) const SizedBox(height: 16),
            if (_kind == 'HOURS')
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(12)),
                child: Row(children: [
                  const Expanded(child: Text('Extra hours', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500))),
                  _round('−', _hours > 1 ? () => setState(() => _hours--) : null),
                  SizedBox(width: 52, child: Text('$_hours h', textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
                  _round('+', _hours < maxMore ? () => setState(() => _hours++) : null),
                ]),
              ),
            if (_kind == 'STOP') ...[
              PlaceInput(value: _place, onChanged: (p) => setState(() => _place = p), cityId: ext.s('cityId'), dot: 'stop', placeholder: 'Where do you want to stop?', allowCreate: false),
              const SizedBox(height: 6),
              const Text('Added just before your drop-off.', style: TextStyle(fontSize: 12, color: C.muted)),
            ],
            if (_kind == 'WAIT')
              Row(children: [
                for (final m in waitOptions) ...[
                  if (m != waitOptions.first) const SizedBox(width: 8),
                  Expanded(
                    child: Material(
                      color: _minutes == m ? C.brand600 : Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: _minutes == m ? C.brand600 : C.line)),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => setState(() => _minutes = m),
                        child: SizedBox(height: 44, child: Center(child: Text('$m min', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: _minutes == m ? Colors.white : C.ink)))),
                      ),
                    ),
                  ),
                ],
              ]),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(color: C.brand50, borderRadius: BorderRadius.circular(12)),
              child: Row(children: [
                const Expanded(child: Text('Extra cost', style: TextStyle(fontSize: 14, color: C.brand800))),
                _input == null
                    ? const Text('Choose a place', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand900))
                    : _quoting
                        ? const Spinner(size: 16)
                        : Text(_priceErr != null ? '-' : sar(_price ?? 0), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand900)),
              ]),
            ),
            if (_priceErr != null && _input != null && !_quoting) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_priceErr!, style: const TextStyle(fontSize: 14, color: C.rose700))),
            const SizedBox(height: 16),
            Row(children: [
              Expanded(child: Btn('Close', variant: BtnVariant.ghost, expand: true, onPressed: () => setState(() => _open = false))),
              const SizedBox(width: 8),
              Expanded(child: Btn('Ask chauffeur', expand: true, loading: _busy, onPressed: _input == null || _quoting || _busy || _priceErr != null ? null : _send)),
            ]),
          ],
        ]),
      ),
    );
  }

  Widget _round(String t, VoidCallback? onTap) => Opacity(
        opacity: onTap == null ? 0.4 : 1,
        child: Material(
          color: Colors.white,
          shape: const CircleBorder(side: BorderSide(color: C.line)),
          child: InkWell(customBorder: const CircleBorder(), onTap: onTap, child: SizedBox(width: 40, height: 40, child: Center(child: Text(t, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))))),
        ),
      );
}

/// Passenger tells the chauffeur exactly where they're waiting. One-time location only, never tracked.
class PickupShare extends StatefulWidget {
  const PickupShare({super.key, required this.rideId, required this.current, required this.onSaved});
  final String rideId;
  final Json current;
  final VoidCallback onSaved;
  @override
  State<PickupShare> createState() => _PickupShareState();
}

class _PickupShareState extends State<PickupShare> {
  PlaceValue? _place;
  late final _note = TextEditingController(text: widget.current.s('note') ?? '');
  late ({double lat, double lng})? _pin = widget.current.nOrNull('lat') != null && widget.current.nOrNull('lng') != null ? (lat: widget.current.n('lat').toDouble(), lng: widget.current.n('lng').toDouble()) : null;
  bool _locating = false, _pending = false;
  String? _ok, _error;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _locateOnce() async {
    setState(() {
      _locating = true;
      _ok = _error = null;
    });
    try {
      final s = await getCurrentSpot();
      setState(() {
        _pin = (lat: s.lat, lng: s.lng);
        if (s.accuracy > roughM) _error = 'Your location is only approximate (about ${s.accuracy} m). Add a note so the chauffeur finds you.';
      });
    } on LocationError catch (e) {
      setState(() => _error = e.message);
    } catch (_) {
      setState(() => _error = "Couldn't get your location. Describe the spot instead.");
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _send() async {
    setState(() {
      _pending = true;
      _ok = _error = null;
    });
    try {
      final r = await Api.I.act('sharePickup', args: [
        widget.rideId,
        {'placeId': _place?.s('id'), 'note': _note.text, 'lat': _pin?.lat, 'lng': _pin?.lng},
      ]);
      setState(() => _ok = r.s('ok'));
      widget.onSaved();
    } catch (e) {
      setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.current;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text.rich(TextSpan(style: const TextStyle(fontSize: 14, color: C.muted), children: [
        const TextSpan(text: 'Currently: '),
        TextSpan(text: c.s('place') ?? 'Pickup point', style: const TextStyle(fontWeight: FontWeight.w700, color: C.ink)),
        if ((c.s('note') ?? '').isNotEmpty) TextSpan(text: ' · ${c.s('note')}'),
      ])),
      const SizedBox(height: 12),
      PlaceInput(value: _place, onChanged: (p) => setState(() => _place = p), placeholder: 'Different spot? Search a place (optional)', dot: 'pickup'),
      const SizedBox(height: 12),
      TextField(controller: _note, maxLength: 200, decoration: inputDeco(hint: 'e.g. Gate 3, next to Starbucks, white abaya').copyWith(counterText: '')),
      const SizedBox(height: 12),
      Align(
        alignment: Alignment.centerLeft,
        child: Btn(_locating ? 'Locating…' : (_pin != null ? 'Pin added. Update' : 'Share my current spot once'), icon: Icons.my_location_rounded, variant: BtnVariant.secondary, size: BtnSize.sm, onPressed: _locating ? null : _locateOnce),
      ),
      const SizedBox(height: 8),
      const Text("We don't track your live location. A pin is sent only when you tap the button.", style: TextStyle(fontSize: 11, color: C.muted)),
      if (_error != null) ...[const SizedBox(height: 12), AlertBox(_error!)],
      if (_ok != null) ...[const SizedBox(height: 12), AlertBox(_ok!, tone: Tone.success)],
      const SizedBox(height: 12),
      Btn('Send pickup spot to chauffeur', expand: true, loading: _pending, onPressed: _send),
    ]);
  }
}
