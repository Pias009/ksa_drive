import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/nav.dart';
import '../ui/feedback.dart';
import '../ui/motion.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// Pickup → stops → drop-off with coloured dots (components/ride/parts.tsx RouteList).
class RouteList extends StatelessWidget {
  const RouteList({super.key, required this.stops, this.compact = false});
  final List<Json> stops;
  final bool compact;
  @override
  Widget build(BuildContext context) {
    return Stack(children: [
      if (stops.length > 1) Positioned(left: 5, top: 12, bottom: 24, child: Container(width: 2, color: C.line)),
      Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (var i = 0; i < stops.length; i++)
          Padding(
            padding: EdgeInsets.only(top: i == 0 ? 0 : 16),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                margin: const EdgeInsets.only(top: 6),
                width: 12,
                height: 12,
                decoration: BoxDecoration(
                  color: stops[i].s('type') == 'PICKUP' ? C.emerald500 : (stops[i].s('type') == 'DROPOFF' ? C.brand700 : C.amber500),
                  shape: BoxShape.circle,
                  boxShadow: const [BoxShadow(color: Colors.white, spreadRadius: 4)],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(stops[i].s('name') ?? '', maxLines: compact ? 1 : 2, overflow: TextOverflow.ellipsis, style: TextStyle(height: 1.3, fontWeight: FontWeight.w500, color: C.ink, fontSize: compact ? 14 : 15)),
                  if (!compact && (stops[i].s('nameAr') ?? '').isNotEmpty) Text(stops[i].s('nameAr')!, textDirection: TextDirection.rtl, style: const TextStyle(fontSize: 13, color: C.muted)),
                  if (stops[i].n('breakMinutes') > 0)
                    Row(children: [
                      const Icon(Icons.coffee_outlined, size: 13, color: C.amber700),
                      const SizedBox(width: 4),
                      Text('${stops[i].n('breakMinutes').round()} min break', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.amber700)),
                    ]),
                ]),
              ),
            ]),
          ),
      ]),
    ]);
  }
}

/// Call + WhatsApp buttons.
class ContactButtons extends StatelessWidget {
  const ContactButtons({super.key, required this.phone, required this.name});
  final String phone, name;
  @override
  Widget build(BuildContext context) => Row(children: [
        Expanded(child: Btn('Call ${firstName(name)}', icon: Icons.phone_outlined, onPressed: () => openExternal('tel:$phone'), expand: true)),
        const SizedBox(width: 8),
        Expanded(child: Btn('WhatsApp', icon: Icons.chat_bubble_outline_rounded, variant: BtnVariant.secondary, onPressed: () => openExternal(whatsappLink(phone)), expand: true)),
      ]);
}

/// Chauffeur photo, rating, car and plate in one row.
class DriverSummary extends StatelessWidget {
  const DriverSummary({super.key, required this.d});
  final Json d;
  @override
  Widget build(BuildContext context) => Row(children: [
        Avatar(name: d.s('name') ?? '', src: d.s('photo'), size: 60),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(d.s('name') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, color: C.ink, fontSize: 17, height: 1.3)),
            Row(children: [
              Stars(value: d.n('rating'), count: d.n('ratingCount')),
              const SizedBox(width: 12),
              if ((d.s('plate') ?? '').isNotEmpty) Expanded(child: Align(alignment: Alignment.centerRight, child: PlateTag(d.s('plate')!))),
            ]),
            Text([d.s('car'), d.s('year')].where((x) => (x ?? '').isNotEmpty).join(' '), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: C.muted)),
          ]),
        ),
      ]);
}

/// Booked → assigned → accepted → arrived → started → completed (or cancelled).
class TimelineList extends StatelessWidget {
  const TimelineList({super.key, required this.t, required this.status});
  final Json t;
  final String status;
  @override
  Widget build(BuildContext context) {
    final rows = <(String, String?)>[
      ('Booked', t.s('createdAt')),
      ('Chauffeur assigned by team', t.s('assignedAt') ?? t.s('acceptedAt')),
      ('Chauffeur accepted', t.s('acceptedAt')),
      ('Chauffeur arrived', t.s('arrivedAt')),
      ('Passenger verified, trip started', t.s('startedAt')),
      ('Completed', t.s('completedAt')),
      if (status == 'CANCELLED') ('Cancelled', t.s('cancelledAt')),
    ];
    return Column(children: [
      for (final (label, at) in rows)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(shape: BoxShape.circle, color: at != null ? (label == 'Cancelled' ? C.rose500 : C.emerald500) : C.line)),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: TextStyle(fontSize: 14, color: at != null ? C.ink : C.muted))),
            Text(at != null ? fmtDateTime(at) : '', style: const TextStyle(fontSize: 12, color: C.muted)),
          ]),
        ),
    ]);
  }
}

/// "Answer within 4:59" style countdown.
class Countdown extends StatefulWidget {
  const Countdown({super.key, required this.to, required this.prefix, this.style});
  final String to;
  final String prefix;
  final TextStyle? style;
  @override
  State<Countdown> createState() => _CountdownState();
}

class _CountdownState extends State<Countdown> {
  late final Timer _t = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  @override
  void dispose() {
    _t.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final to = parseDate(widget.to);
    final left = to == null ? Duration.zero : to.difference(DateTime.now());
    final ms = left.isNegative ? 0 : left.inMilliseconds;
    final m = ms ~/ 60000, s = (ms % 60000) ~/ 1000;
    final text = m >= 60 ? '${m ~/ 60}h ${m % 60}m' : '$m:${s.toString().padLeft(2, '0')}';
    return Text('${widget.prefix} $text', style: (widget.style ?? const TextStyle()).copyWith(fontFeatures: const [FontFeature.tabularFigures()]));
  }
}

class StarPicker extends StatelessWidget {
  const StarPicker({super.key, required this.value, required this.onChanged});
  final int value;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        for (var n = 1; n <= 5; n++)
          Semantics(
            selected: n == value,
            child: IconButton(
              onPressed: () => onChanged(n),
              tooltip: '$n star${n > 1 ? 's' : ''}',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              padding: EdgeInsets.zero,
              icon: MotionIcon(n <= value ? Icons.star_rounded : Icons.star_outline_rounded, onAppear: false, size: 38, color: n <= value ? C.amber500 : C.stone400),
            ),
          ),
      ]);
}

/// "Arriving by flight SV 1022 · 14:30 · T1 Gate 4" (components/ride/ArrivalCard.tsx).
class ArrivalCard extends StatelessWidget {
  const ArrivalCard({super.key, required this.arrival});
  final Json? arrival;
  @override
  Widget build(BuildContext context) {
    final a = arrival;
    final m = arrivalMode(a?.s('mode'));
    if (a == null || m == null) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(color: C.sky50, borderRadius: BorderRadius.circular(12), border: Border.all(color: C.sky200)),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(width: 36, height: 36, decoration: const BoxDecoration(color: C.sky600, shape: BoxShape.circle), child: MotionIcon(m.icon, size: 18, color: Colors.white)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(TextSpan(style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.sky950), children: [
              TextSpan(text: 'Arriving by ${m.label.toLowerCase()}'),
              if ((a.s('ref') ?? '').isNotEmpty) TextSpan(text: ' ${a.s('ref')}', style: const TextStyle(letterSpacing: 0.5)),
            ])),
            Text(
              '${a.s('at') != null ? 'Lands / arrives ${fmtDateTime(a.s('at'))}' : 'Arrival time not given'}${(a.s('info') ?? '').isNotEmpty ? ' · Meet at: ${a.s('info')}' : ''}',
              style: TextStyle(fontSize: 12, color: C.sky900.withValues(alpha: 0.8)),
            ),
          ]),
        ),
      ]),
    );
  }
}

/// Booked time of a trip in progress, for both sides (components/ride/TripClock.tsx).
class TripClock extends StatefulWidget {
  const TripClock({super.key, required this.r, required this.role, required this.onChange});
  final Json r;
  final String role; // passenger | driver
  final VoidCallback onChange;
  @override
  State<TripClock> createState() => _TripClockState();
}

class _TripClockState extends State<TripClock> {
  late final Timer _t = Timer.periodic(const Duration(seconds: 15), (_) => setState(() {}));
  bool _busy = false;

  @override
  void dispose() {
    _t.cancel();
    super.dispose();
  }

  Future<void> _finish() async {
    final ok = await confirmSheet(
      title: 'Is your trip finished?',
      body: 'Your chauffeur will end the trip and you pay in cash. Nothing more is added from now.',
      confirmLabel: 'Yes, trip finished',
      iconName: 'check',
    );
    if (!ok) return;
    setState(() => _busy = true);
    try {
      final res = await Api.I.act('passengerFinished', args: [widget.r.s('id')]);
      toast(res.s('ok') ?? 'Thanks!', tone: ToastTone.success);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
      widget.onChange();
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.r;
    final ot = r.mOrNull('overtime');
    if (r.s('status') != 'STARTED' || ot == null) return const SizedBox.shrink();
    final end = parseDate(ot.s('bookedEndAt'));
    final leftMin = end == null ? 0 : (end.difference(DateTime.now()).inSeconds / 60).ceil();
    final done = r.s('passengerDoneAt');
    final graceLeft = (ot.n('graceMin') - ot.n('overMin')).clamp(0, 1 << 30).toInt();
    final rate = ot.n('perMin') <= 0
        ? ''
        : ot.n('stepMin') > 1
            ? '${sar(ot.n('stepCharge'))} for every started ${ot.n('stepMin').round()} min'
            : '${sar(ot.n('perMin'))}/min';
    final driver = widget.role == 'driver';
    final extra = r.mOrNull('extra');

    if (done != null) {
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: C.emerald50, borderRadius: BorderRadius.circular(16), border: Border.all(color: driver ? C.emerald400 : C.emerald200, width: driver ? 2 : 1)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Padding(padding: EdgeInsets.only(top: 2), child: Icon(Icons.check_rounded, size: 20, color: C.emerald700)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(driver ? 'Passenger confirmed the trip is finished' : 'You confirmed the trip finished at ${fmtTime(done)}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.emerald900)),
              Text(
                '${driver ? 'Tap End Trip and collect the fare.' : 'Your chauffeur will end the trip.'} Nothing more is added${ot.n('charge') > 0 ? ' · overtime ${ot.n('chargedMin').round()} min (+${sar(ot.n('charge'))})' : ''}${extra != null ? ' · ${metresText(extra['meters'])} past the drop-off (+${sar(extra.n('charge'))})' : ''}.',
                style: const TextStyle(fontSize: 14, color: C.emerald900),
              ),
            ]),
          ),
        ]),
      );
    }

    if (leftMin > 0) {
      final clock = Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.black.withValues(alpha: 0.1))),
        child: Row(children: [
          Icon(Icons.schedule_rounded, size: 18, color: Colors.black.withValues(alpha: 0.7)),
          const SizedBox(width: 8),
          Expanded(
            child: Text.rich(TextSpan(style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.7)), children: [
              const TextSpan(text: 'Booked until '),
              TextSpan(text: fmtTime(ot.s('bookedEndAt')), style: const TextStyle(fontWeight: FontWeight.w700, color: Colors.black)),
            ])),
          ),
          Text('$leftMin min left', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: leftMin <= 10 ? C.amber700 : Colors.black.withValues(alpha: 0.7))),
        ]),
      );
      return extra == null ? clock : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [clock, const SizedBox(height: 12), _extraBox(extra, driver, button: true)]);
    }

    final charged = ot.n('chargedMin');
    final up = Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.amber300, width: 2)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const Icon(Icons.schedule_rounded, size: 18, color: C.amber950),
          const SizedBox(width: 8),
          Expanded(child: Text(driver ? 'Booked time is up' : 'Your booked time is up. Is your trip finished?', style: const TextStyle(fontWeight: FontWeight.w600, color: C.amber950))),
        ]),
        const SizedBox(height: 4),
        Text(
          '${charged > 0 ? 'Overtime: ${charged.round()} min so far · +${sar(ot.n('charge'))}${rate.isNotEmpty ? ' ($rate)' : ''}.' : graceLeft > 0 ? '$graceLeft free minute${graceLeft > 1 ? 's' : ''} left, then overtime${rate.isNotEmpty ? ' at $rate' : ''}.' : 'Overtime starts now${rate.isNotEmpty ? ' at $rate' : ''}.'}${driver ? " End the trip if it's finished." : ''}',
          style: const TextStyle(fontSize: 14, color: C.amber900),
        ),
        if (!driver) ...[
          const SizedBox(height: 12),
          Btn('Yes, trip finished', variant: BtnVariant.emerald, icon: Icons.check_rounded, loading: _busy, expand: true, onPressed: _finish),
          const SizedBox(height: 8),
          Text('Still going? Do nothing: the extra time is added to your fare.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: C.amber900.withValues(alpha: 0.8))),
        ],
      ]),
    );
    return extra == null ? up : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [up, const SizedBox(height: 12), _extraBox(extra, driver, button: false)]);
  }

  /// Driving on after the drop-off: what it costs so far.
  Widget _extraBox(Json extra, bool driver, {required bool button}) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.amber300, width: 2)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Row(children: [
            Icon(Icons.route_outlined, size: 18, color: C.amber950),
            SizedBox(width: 8),
            Expanded(child: Text('Past the drop-off', style: TextStyle(fontWeight: FontWeight.w600, color: C.amber950))),
          ]),
          const SizedBox(height: 4),
          Text(
            '${metresText(extra['meters'])} extra so far · +${sar(extra.n('charge'))} (${sar(extra.n('perKm'))}/km, the price of this trip).${driver ? " End the trip if it's finished." : ''}',
            style: const TextStyle(fontSize: 14, color: C.amber900),
          ),
          if (!driver && button) ...[
            const SizedBox(height: 12),
            Btn('Yes, trip finished', variant: BtnVariant.emerald, icon: Icons.check_rounded, loading: _busy, expand: true, onPressed: _finish),
          ],
        ]),
      );
}

/// Metres as text: "640 m", "2.35 km" (lib/extra-distance.ts).
String metresText(Object? m) {
  final v = m is num ? m : 0;
  return v < 1000 ? '${v.round()} m' : '${(v / 1000).toStringAsFixed(2)} km';
}

/// Rate the other side and report a problem (components/ride/RateAndReport.tsx).
class RateAndReport extends StatefulWidget {
  const RateAndReport({super.key, required this.rideId, required this.who, this.rated, this.onDone});
  final String rideId, who;
  final int? rated;
  final VoidCallback? onDone;
  @override
  State<RateAndReport> createState() => _RateAndReportState();
}

class _RateAndReportState extends State<RateAndReport> {
  int _stars = 0;
  final _comment = TextEditingController(), _text = TextEditingController();
  String? _ok, _error;
  bool _reporting = false, _pending = false;
  String _cat = reportCategories.first;

  @override
  void dispose() {
    _comment.dispose();
    _text.dispose();
    super.dispose();
  }

  Future<void> _run(Future<Json> Function() f, {VoidCallback? after}) async {
    setState(() {
      _pending = true;
      _ok = null;
      _error = null;
    });
    try {
      final r = await f();
      if (!mounted) return;
      setState(() => _ok = r.s('ok'));
      after?.call();
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (widget.rated != null && widget.rated! > 0)
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
          Text('You rated ${widget.who}  ', style: const TextStyle(fontSize: 14, color: C.muted)),
          for (var i = 0; i < widget.rated!; i++) const Icon(Icons.star_rounded, size: 20, color: C.amber500),
        ])
      else ...[
        Text('How was your trip with ${widget.who}?', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
        const SizedBox(height: 8),
        Center(child: StarPicker(value: _stars, onChanged: (n) => setState(() => _stars = n))),
        const SizedBox(height: 12),
        TextField(controller: _comment, minLines: 2, maxLines: 4, decoration: inputDeco(hint: 'Add a comment (optional)')),
        const SizedBox(height: 12),
        Btn(
          'Submit rating',
          expand: true,
          loading: _pending,
          onPressed: _stars == 0
              ? null
              : () => _run(() => Api.I.act('rateRide', args: [widget.rideId, _stars, _comment.text]), after: () => widget.onDone?.call()),
        ),
      ],
      if (_error != null) Padding(padding: const EdgeInsets.only(top: 16), child: AlertBox(_error!)),
      if (_ok != null) Padding(padding: const EdgeInsets.only(top: 16), child: AlertBox(_ok!, tone: Tone.success)),
      const SizedBox(height: 8),
      if (!_reporting)
        Center(child: LinkBtn('Report a problem', icon: Icons.flag_outlined, color: C.rose600, onTap: () => setState(() => _reporting = true)))
      else
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: C.rose50.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(12), border: Border.all(color: C.rose100)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            DropdownButtonFormField<String>(
              initialValue: _cat,
              isExpanded: true,
              items: [for (final c in reportCategories) DropdownMenuItem(value: c, child: Text(c))],
              onChanged: (v) => setState(() => _cat = v ?? _cat),
              decoration: inputDeco(),
            ),
            const SizedBox(height: 8),
            TextField(controller: _text, minLines: 3, maxLines: 5, decoration: inputDeco(hint: 'What happened?')),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: Btn('Send report', variant: BtnVariant.danger, expand: true, loading: _pending, onPressed: () => _run(() => Api.I.act('reportIssue', args: [widget.rideId, _cat, _text.text]), after: () => setState(() => _reporting = false)))),
              const SizedBox(width: 8),
              Expanded(child: Btn('Cancel', variant: BtnVariant.ghost, expand: true, onPressed: () => setState(() => _reporting = false))),
            ]),
          ]),
        ),
    ]);
  }
}

/// One trip in the history of passengers and chauffeurs (components/RideTable.tsx).
class RideCard extends StatelessWidget {
  const RideCard({super.key, required this.ride, required this.hrefBase, this.otherLabel});
  final Json ride;
  final String hrefBase;
  final String? otherLabel;
  @override
  Widget build(BuildContext context) {
    final r = ride;
    return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Pressable(child: Material(
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: C.line)),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => context.push('$hrefBase/${r.s('id')}'),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Builder(builder: (context) {
                  final stops = r.ls('stops');
                  final hourly = r.s('tripType') == 'HOURLY';
                  return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 6, children: [
                      Text(fmtDateTime(r.s('createdAt')), style: const TextStyle(fontSize: 13, color: C.muted)),
                      StatusPill(status: r.s('status') ?? '', label: r.s('statusLabel')),
                    ]),
                    const SizedBox(height: 12),
                    RouteList(compact: true, stops: <Json>[
                      if (stops.isNotEmpty) {'type': 'PICKUP', 'name': stops.first},
                      if (stops.length > 2) {'type': 'STOP', 'name': '${stops.length - 2} stop${stops.length > 3 ? 's' : ''}'},
                      if (stops.length > 1) {'type': 'DROPOFF', 'name': stops.last},
                    ]),
                    const SizedBox(height: 12),
                    const Divider(height: 1, color: C.line),
                    const SizedBox(height: 12),
                    Row(children: [
                      Expanded(
                        child: Text(
                          '${hourly ? tripSize({'tripType': 'HOURLY', 'km': r['km'], 'minutes': r['minutes']}) : '${kmText(r['km'])} km'}${otherLabel != null && (r.s('other') ?? '').isNotEmpty ? ' · $otherLabel ${r.s('other')}' : ''}',
                          style: const TextStyle(fontSize: 13, color: C.muted),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Text(sar(r.nOrNull('finalFare') ?? r.n('offeredFare')), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
                    ]),
                  ]);
                }),
              ),
            ),
          )),
        );
  }
}

/// Grey label + value row used in trip cards.
class InfoRow extends StatelessWidget {
  const InfoRow(this.label, this.value, {super.key, this.bold = false});
  final String label, value;
  final bool bold;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: const TextStyle(fontSize: 14, color: C.muted)),
          const SizedBox(width: 16),
          Expanded(child: Text(value, textAlign: TextAlign.right, style: TextStyle(fontSize: 14, color: C.ink, fontWeight: bold ? FontWeight.w600 : FontWeight.w500))),
        ]),
      );
}
