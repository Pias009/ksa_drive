import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/format.dart';
import '../../core/live.dart';
import '../../core/location.dart';
import '../../core/nav.dart';
import '../../core/sound.dart';
import '../../ui/feedback.dart';
import '../../ui/motion.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/live_trip_map.dart';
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

  /// Status → title, text, colour, notification type whose voice is played (null = the colour's chime), milliseconds shown.
  Map<String, (String, String?, ToastTone, String?, int?)> get statusAlerts;

  /// The page itself shows that the trip is now [status], so no message is needed on top.
  bool showsStatus(String status) => false;

  void startPolling() => _poller = Poller(loadRide, every);

  Future<void> loadRide() async {
    try {
      final d = await Api.I.get('/api/rides/$rideId');
      if (!mounted) return;
      final st = d.s('status');
      if (_prevStatus != null && st != null && st != _prevStatus) {
        final m = statusAlerts[st];
        if (m?.$4 != null) Sound.voice(m!.$4);
        if (m != null && !showsStatus(st)) toast(m.$1, body: m.$2, tone: m.$3, sound: m.$4 == null ? null : '', id: 'status-$st-${DateTime.now().millisecondsSinceEpoch}', duration: m.$5 != null ? Duration(milliseconds: m.$5!) : null);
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
        'ASSIGNED': ('Chauffeur assigned', 'Waiting for the chauffeur to confirm.', ToastTone.info, 'DRIVER_ASSIGNED', null),
        'ACCEPTED': ('Your chauffeur confirmed!', 'Contact details are now visible.', ToastTone.success, 'RIDE_CONFIRMED', null),
        'DRIVER_ARRIVED': ('Your chauffeur has arrived', 'Meet them at your pickup spot. Check the plate before you get in.', ToastTone.warn, 'DRIVER_ARRIVED', 10000),
        'STARTED': ('Trip started', 'Have a safe ride.', ToastTone.success, 'RIDE_STARTED', null),
        'COMPLETED': ("You've arrived!", 'Please rate your chauffeur.', ToastTone.success, 'RIDE_COMPLETED', null),
        'CANCELLED': ('Ride cancelled', null, ToastTone.error, null, null),
        'EXPIRED': ('No chauffeur confirmed in time', 'You can post the trip again.', ToastTone.error, 'RIDE_EXPIRED', null),
      };

  @override
  bool showsStatus(String status) => _activeStatuses.contains(status) && (ModalRoute.of(context)?.isCurrent ?? true);

  bool _pending = false;
  String _actionErr = '';

  /// The ride as last loaded, for the sheets opened from the panel: they keep up with the trip while open.
  final _now = ValueNotifier<Json>(const {});

  @override
  void initState() {
    super.initState();
    Live.I.path = '/ride/${widget.id}';
    startPolling();
  }

  @override
  void dispose() {
    stopPolling();
    _now.dispose();
    super.dispose();
  }

  @override
  Future<void> loadRide() async {
    await super.loadRide();
    final r = ride;
    if (mounted && r != null) _now.value = r;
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
    if (_activeStatuses.contains(status)) return _active(r, status);
    final driver = r.mOrNull('driver');
    final label = tripLabel(r.s('tripType'), r['minutes']);

    return RefreshIndicator(
      color: C.brand600,
      onRefresh: loadRide,
      child: Entrance(child: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 32), children: Entrance.items([
        Text(_headline(status), style: const TextStyle(fontSize: 24, height: 1.2, fontWeight: FontWeight.w600, letterSpacing: -0.4)),
        const SizedBox(height: 4),
        Text(
          '${label != null ? '$label · ' : ''}${r.s('tripType') == 'HOURLY' ? tripSize(r) : '${r.mOrNull('meter') != null ? '${kmText(r.m('meter')['km'])} km driven' : '${kmText(r['km'])} km'} · ~${r.n('minutes').round()} min'} · ${r.s('city') ?? ''}',
          style: const TextStyle(fontSize: 14, color: C.muted),
        ),
        if (loadError != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(loadError!, style: const TextStyle(fontSize: 12, color: C.muted))),
        if (_actionErr.isNotEmpty) ...[const SizedBox(height: 16), AlertBox(_actionErr)],
        if (status == 'COMPLETED' && driver != null) ...[
          const SizedBox(height: 16),
          AppCard(
            padding: const EdgeInsets.all(20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (r.mOrNull('myRating') == null)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(12)),
                  child: const Text("Please rate this ride. It's required before your next booking.", style: TextStyle(fontSize: 14, color: C.amber900)),
                ),
              Text(_paidText(r, driver), style: const TextStyle(fontSize: 14, height: 1.45, color: C.muted)),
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
                        Expanded(child: Text('Receipt for your company claim', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand800))),
                      ]),
                    ),
                    Row(children: [
                      Expanded(flex: 2, child: Btn('View', variant: BtnVariant.secondary, expand: true, onPressed: () => openReceipt(r.s('receiptUrl')!))),
                      const SizedBox(width: 8),
                      Expanded(flex: 3, child: Btn('Download PDF', icon: Icons.download_rounded, expand: true, onPressed: () => openReceipt(r.s('receiptUrl')!, download: true))),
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
        if (ExtraDrive.of(r) case final extra?) ...[
          const SizedBox(height: 16),
          RideMap(points: RideMap.stopsToPoints(r.l('stops')), route: true, extra: extra, height: 256, radius: 16),
        ],
        const SizedBox(height: 20),
        AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [const Eyebrow('Trip'), ..._tripFacts(r)])),
        const SizedBox(height: 16),
        AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [const Eyebrow('Timeline'), TimelineList(t: r.m('timeline'), status: status)])),
        const SizedBox(height: 16),
        Center(child: LinkBtn('All trips', icon: Icons.history_rounded, color: C.muted, onTap: () => context.go('/ride/history'))),
      ]))),
    );
  }

  static const _activeStatuses = {'OPEN', 'ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVED', 'STARTED'};

  /// While the trip is on: the map with the status in its corner, and the chauffeur with every button at the bottom.
  Widget _active(Json r, String status) => LayoutBuilder(
        builder: (context, box) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(child: LiveTripMap(rideId: widget.id, status: status, onTheWay: r.b('onTheWay'), points: RideMap.stopsToPoints(r.l('stops')), extra: ExtraDrive.of(r))),
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: box.maxHeight * 0.65),
            child: DecoratedBox(
              decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: C.line))),
              child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 12), child: Entrance(child: _panel(r, status))),
            ),
          ),
        ]),
      );

  Widget _panel(Json r, String status) {
    final driver = r.mOrNull('driver');
    final phone = driver?.s('phone') ?? '';
    final extra = r.n('extensionsTotal');
    final fare = r.m('fare');
    final meter = r.mOrNull('meter');
    final price = sar(meter?.n('fare') ?? fare.nOrNull('final') ?? fare.nOrNull('offered'));
    final asked = r.l('extensions').any((e) => e.s('status') == 'PENDING');
    final problem = _actionErr.isNotEmpty ? _actionErr : loadError;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: Entrance.items([
      if (problem != null) ...[AlertBox(problem), const SizedBox(height: 12)],
      if (driver != null) ...[DriverSummary(d: driver), const SizedBox(height: 12)],
      if (status == 'DRIVER_ARRIVED') ...[
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(color: C.brand700, borderRadius: BorderRadius.circular(12)),
          child: const FittedBox(fit: BoxFit.scaleDown, child: Text('Check the plate before you get in.', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Colors.white))),
        ),
        const SizedBox(height: 12),
      ],
      if (status == 'STARTED' && r.mOrNull('overtime') != null) ...[TripClock(r: r, role: 'passenger', onChange: refreshRide), const SizedBox(height: 12)],
      Row(children: [
        if (r.s('scheduledAt') != null && const ['OPEN', 'ASSIGNED', 'ACCEPTED'].contains(status)) ...[
          const Icon(Icons.schedule_rounded, size: 18, color: C.brand700),
          const SizedBox(width: 6),
          Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text('Pickup ${fmtDateTime(r.s('scheduledAt'))}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: C.ink)))),
          const SizedBox(width: 12),
        ] else
          Expanded(child: Text(meter != null ? 'Fare so far · ${kmText(meter['km'])} km' : (r.b('metered') ? 'Estimated cash fare' : 'Cash fare'), style: const TextStyle(fontSize: 15, color: C.muted))),
        Text(extra > 0 ? '$price + ${sar(extra)}' : price, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: C.ink)),
      ]),
      const SizedBox(height: 12),
      if (phone.isNotEmpty) ...[ContactButtons(phone: phone, name: driver!.s('name') ?? ''), const SizedBox(height: 12)],
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (const ['OPEN', 'ASSIGNED', 'ACCEPTED'].contains(status)) _control(Icons.add_location_alt_outlined, 'Pickup spot', _openPickup),
        if (status == 'STARTED' && r.mOrNull('extend') != null) _control(Icons.more_time_rounded, asked ? 'Extend (asked)' : 'Extend', _openExtend),
        _control(Icons.receipt_long_outlined, 'Trip details', _openDetails),
        _control(Icons.close_rounded, 'Cancel', _pending ? null : _cancel, danger: true),
      ]),
    ]));
  }

  Widget _control(IconData icon, String label, VoidCallback? onTap, {bool danger = false}) => Expanded(
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            child: Column(children: [
              IconDisc(icon, size: 44, color: danger ? C.rose600 : C.brand700, background: danger ? C.rose50 : C.brand50),
              const SizedBox(height: 4),
              FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: danger ? C.rose600 : C.ink))),
            ]),
          ),
        ),
      );

  /// Opens a sheet that closes by itself when the trip leaves [during].
  Future<T?> _sheet<T>(String title, Set<String> during, Widget Function(BuildContext context, Json r) body) => showModalBottomSheet<T>(
        context: context,
        useRootNavigator: true,
        backgroundColor: Colors.white,
        useSafeArea: true,
        isScrollControlled: true,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
        builder: (_) => _TripSheet(ride: _now, title: title, during: during, body: body),
      );

  void _openPickup() => _sheet<void>(
        'Where exactly are you waiting?',
        const {'OPEN', 'ASSIGNED', 'ACCEPTED'},
        (c, r) => PickupShare(rideId: widget.id, current: r.m('pickup'), onSaved: refreshRide),
      );

  void _openExtend() => _sheet<void>('Extend your trip', const {'STARTED'}, (c, r) => ExtendTrip(r: r, onChange: refreshRide));

  void _openDetails() => _sheet<void>('Trip details', _activeStatuses, (c, r) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: _tripFacts(r)));

  Future<void> _cancel() async {
    final reason = await _sheet<String>('Why are you cancelling?', _activeStatuses, (c, r) {
      final withDriver = r.s('status') != 'OPEN';
      final reasons = [if (withDriver) ...['Chauffeur is late', 'Chauffeur asked me to cancel'], 'Plans changed', 'Booked by mistake', 'Wrong pickup time', 'Found another ride', 'Other'];
      return Wrap(spacing: 8, runSpacing: 8, children: [
        for (final x in reasons) ChipButton(label: x, on: false, onColor: C.rose600, offColor: C.stone100, onTap: () => Navigator.of(c).pop(x)),
      ]);
    });
    if (reason == null || !mounted) return;
    final ok = await confirmSheet(title: 'Cancel this ride?', body: 'Reason: $reason', confirmLabel: 'Yes, cancel', cancelLabel: 'Keep ride', danger: true);
    if (ok && mounted) _act(() => Api.I.act('cancelRide', args: [widget.id, reason]));
  }

  /// Route, price, car type, extras and note.
  List<Widget> _tripFacts(Json r) {
    final fare = r.m('fare');
    return [
      RouteList(stops: r.l('stops')),
      const SizedBox(height: 16),
      const Divider(height: 1, color: C.line),
      const SizedBox(height: 12),
      Row(children: [
        _stat(sar(fare.nOrNull('final') ?? fare.nOrNull('offered')), r.s('tripType') == 'HOURLY' ? 'fixed price' : (r.s('status') == 'COMPLETED' ? 'final' : (r.b('metered') ? 'estimate' : (fare.nOrNull('final') == null ? 'your offer' : 'fare')))),
        _stat(r.s('category') ?? 'Any car', 'car type'),
        _stat('Cash', 'payment'),
      ]),
      if (r.b('metered') && r.s('status') != 'COMPLETED')
        const Padding(padding: EdgeInsets.only(top: 8), child: Text('You pay for the kilometres driven, never less than the minimum fare and booking fee.', style: TextStyle(fontSize: 13, color: C.muted))),
      if (r.ls('services').isNotEmpty || r.b('womenOnly'))
        Padding(padding: const EdgeInsets.only(top: 8), child: Text([if (r.b('womenOnly')) 'Women-only', ...r.ls('services')].join(' · '), style: const TextStyle(fontSize: 13, color: C.muted))),
      if (r.mOrNull('arrival') != null) Padding(padding: const EdgeInsets.only(top: 8), child: ArrivalCard(arrival: r.mOrNull('arrival'))),
      if ((r.s('note') ?? '').isNotEmpty)
        Container(
          margin: const EdgeInsets.only(top: 8),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(8)),
          child: Text('“${r.s('note')}”', style: const TextStyle(fontSize: 13, color: C.muted)),
        ),
    ];
  }

  String _paidText(Json r, Json driver) {
    final fare = r.m('fare');
    final w = r.mOrNull('waiting');
    final ot = r.mOrNull('overtime');
    final extra = r.mOrNull('extra');
    final extTotal = r.n('extensionsTotal');
    final acc = r.l('extensions').where((e) => e.s('status') == 'ACCEPTED').map((e) => e.s('label')).join(', ');
    final meter = r.mOrNull('meter');
    return 'Paid ${sar(fare.nOrNull('final'))} in cash to ${driver.s('name')}.'
        '${meter != null ? ' ${kmText(meter['km'])} km driven.' : ''}'
        '${w != null && w.n('charge') > 0 ? ' Includes ${sar(w.n('charge'))} waiting (${w.n('chargedMin').round()} min).' : ''}'
        '${extTotal > 0 ? ' Includes ${sar(extTotal)} for extending the trip ($acc).' : ''}'
        '${ot != null && ot.n('charge') > 0 ? ' Includes ${sar(ot.n('charge'))} overtime (${ot.n('chargedMin').round()} min after the booked time and ${ot.n('graceMin').round()} free minutes).' : ''}'
        '${extra != null ? ' Includes ${sar(extra.n('charge'))} for ${metresText(extra['meters'])} driven past the drop-off (${sar(extra.n('perKm'))} per km).' : ''}';
  }

  Widget _stat(String v, String l) => Expanded(
        child: Column(children: [
          Text(v, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15, height: 1.3, fontWeight: FontWeight.w600, color: C.ink)),
          const SizedBox(height: 2),
          Text(l, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted)),
        ]),
      );

}

/// A sheet over the trip page. [body] is built again each time the trip changes.
class _TripSheet extends StatefulWidget {
  const _TripSheet({required this.ride, required this.title, required this.during, required this.body});
  final ValueNotifier<Json> ride;
  final String title;
  final Set<String> during;
  final Widget Function(BuildContext context, Json r) body;
  @override
  State<_TripSheet> createState() => _TripSheetState();
}

class _TripSheetState extends State<_TripSheet> {
  @override
  void initState() {
    super.initState();
    widget.ride.addListener(_check);
  }

  @override
  void dispose() {
    widget.ride.removeListener(_check);
    super.dispose();
  }

  void _check() {
    if (widget.during.contains(widget.ride.value.s('status'))) return;
    widget.ride.removeListener(_check);
    final route = ModalRoute.of(context);
    if (mounted && route != null && route.isActive) Navigator.of(context).removeRoute(route);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(20, 12, 20, 20 + MediaQuery.paddingOf(context).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: C.stone300, borderRadius: BorderRadius.circular(2)))),
            const SizedBox(height: 16),
            Text(widget.title, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600, color: C.ink)),
            const SizedBox(height: 16),
            ValueListenableBuilder<Json>(valueListenable: widget.ride, builder: (c, r, _) => widget.body(c, r)),
          ]),
        ),
      );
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
    if (input == null || _pendingReq != null || key == _quotedKey) return;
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

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(ext.b('hourly') ? 'Booked ${ext.n('hoursBooked').round()} h. Add hours at the same hourly rate.' : 'Add a stop or waiting time, at the same rates as your booking.', style: const TextStyle(fontSize: 14, color: C.muted)),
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
                LinkBtn('Cancel', color: C.amber900, onTap: _busy ? null : _takeBack),
              ]),
            ),
          if (pendingReq == null && kinds.isNotEmpty) ...[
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
                            const SizedBox(width: 8),
                            Icon(x.$3, size: 18, color: _kind == x.$1 ? Colors.white : C.ink),
                            const SizedBox(width: 6),
                            Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(x.$2, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: _kind == x.$1 ? Colors.white : C.ink)))),
                            const SizedBox(width: 8),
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
                  _round(Icons.remove_rounded, 'One hour less', _hours > 1 ? () => setState(() => _hours--) : null),
                  SizedBox(width: 52, child: Text('$_hours h', textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
                  _round(Icons.add_rounded, 'One hour more', _hours < maxMore ? () => setState(() => _hours++) : null),
                ]),
              ),
            if (_kind == 'STOP') ...[
              PlaceInput(value: _place, onChanged: (p) => setState(() => _place = p), cityId: ext.s('cityId'), dot: 'stop', placeholder: 'Where do you want to stop?', allowCreate: false),
              const SizedBox(height: 6),
              const Text('Added just before your drop-off.', style: TextStyle(fontSize: 13, color: C.muted)),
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
                        : Text(_priceErr != null ? '-' : '${sar(_price ?? 0)}${_input?['kind'] == 'STOP' && widget.r.b('metered') ? ' + km driven' : ''}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand900)),
              ]),
            ),
            if (_priceErr != null && _input != null && !_quoting) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_priceErr!, style: const TextStyle(fontSize: 14, color: C.rose700))),
            const SizedBox(height: 16),
            Btn('Ask chauffeur', expand: true, loading: _busy, onPressed: _input == null || _quoting || _busy || _priceErr != null ? null : _send),
          ],
        ]);
  }

  Widget _round(IconData icon, String tip, VoidCallback? onTap) => Opacity(
        opacity: onTap == null ? 0.4 : 1,
        child: Material(
          color: Colors.white,
          shape: const CircleBorder(side: BorderSide(color: C.line)),
          child: InkWell(customBorder: const CircleBorder(), onTap: onTap, child: Tooltip(message: tip, child: SizedBox(width: 44, height: 44, child: Icon(icon, size: 20)))),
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
      Btn(_locating ? 'Locating…' : (_pin != null ? 'Pin added. Update' : 'Share my current spot once'), icon: Icons.my_location_rounded, variant: BtnVariant.secondary, expand: true, onPressed: _locating ? null : _locateOnce),
      const SizedBox(height: 8),
      const Text("We don't track your live location. A pin is sent only when you tap the button.", style: TextStyle(fontSize: 13, color: C.muted)),
      if (_error != null) ...[const SizedBox(height: 12), AlertBox(_error!)],
      if (_ok != null) ...[const SizedBox(height: 12), AlertBox(_ok!, tone: Tone.success)],
      const SizedBox(height: 12),
      Btn('Send pickup spot to chauffeur', expand: true, loading: _pending, onPressed: _send),
    ]);
  }
}
