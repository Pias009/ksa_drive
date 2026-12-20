import 'dart:async';

import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/nav.dart';
import '../core/sound.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'ride_map.dart';

const teal = Color(0xFF2A6E6F);
const tealNav = Color(0xFF367E7F);

/// Stops for the chauffeur: a pinned pickup / drop-off shows its road and landmark instead of the saved place.
List<Json> driverStops(List<Json> stops) => [
      for (final st in stops)
        st.mOrNull('spot') != null ? {...st, 'name': st.m('spot').s('name'), 'sub': st.m('spot').s('sub'), 'nameAr': null} : {...st, 'sub': st.s('sub') ?? st.s('nameAr')},
    ];

/// Pickup → stops → drop with a thin line between the dots (OfferCard.tsx StopList).
class StopList extends StatelessWidget {
  const StopList({super.key, required this.stops});
  final List<Json> stops;
  @override
  Widget build(BuildContext context) {
    return Stack(children: [
      if (stops.length > 1) Positioned(left: 5, top: 8, bottom: 16, child: Container(width: 2, color: Colors.black.withValues(alpha: 0.15))),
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
                  color: i == 0 ? Colors.black : Colors.white,
                  shape: BoxShape.circle,
                  border: i == 0 ? null : Border.all(color: Colors.black, width: 2),
                  boxShadow: const [BoxShadow(color: Colors.white, spreadRadius: 4)],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(stops[i].s('name') ?? '', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, height: 1.3)),
                  if ((stops[i].s('sub') ?? stops[i].s('nameAr') ?? '').isNotEmpty)
                    Text(stops[i].s('sub') ?? stops[i].s('nameAr')!, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.5))),
                  if (stops[i].n('breakMinutes') > 0) Text('${stops[i].n('breakMinutes').round()} min break', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.amber700)),
                ]),
              ),
            ]),
          ),
      ]),
    ]);
  }
}

/// "✈ SV 597 · Lands 6:00 PM" line when the passenger is coming off a flight/train/bus/boat.
class ArrivalLine extends StatelessWidget {
  const ArrivalLine({super.key, required this.arrival});
  final Json? arrival;
  @override
  Widget build(BuildContext context) {
    final a = arrival;
    final m = arrivalMode(a?.s('mode'));
    if (a == null || m == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(children: [
        Icon(m.icon, size: 18),
        const SizedBox(width: 8),
        Text((a.s('ref') ?? '').isNotEmpty ? a.s('ref')! : m.label, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
        const SizedBox(width: 8),
        Flexible(
          child: Text(a.s('at') != null ? '${m.key == 'FLIGHT' ? 'Lands' : 'Arrives'} ${fmtTime(a.s('at'))}' : m.label,
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.emerald600)),
        ),
      ]),
    );
  }
}

/// Drag the round handle to the end to accept. A short drag snaps back, so a stray tap never accepts a ride.
class SlideToAccept extends StatefulWidget {
  const SlideToAccept({super.key, required this.label, required this.pending, required this.onAccept});
  final String label;
  final bool pending;
  final Future<void> Function() onAccept;
  @override
  State<SlideToAccept> createState() => _SlideToAcceptState();
}

class _SlideToAcceptState extends State<SlideToAccept> {
  static const pad = 4.0, handle = 56.0;
  double _x = 0;
  bool _dragging = false, _firing = false;

  Future<void> _fire() async {
    if (widget.pending || _firing) return;
    _firing = true;
    Sound.play('tap');
    try {
      await widget.onAccept();
    } finally {
      _firing = false;
      if (mounted) setState(() => _x = 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, c) {
      final max = (c.maxWidth - handle - pad * 2).clamp(1.0, double.infinity);
      final progress = (_x / max).clamp(0.0, 1.0);
      return Semantics(
        button: true,
        label: 'Slide to accept ride for ${widget.label}',
        onTap: _fire,
        child: Container(
          height: 64,
          decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(999), border: Border.all(color: Colors.black.withValues(alpha: 0.05))),
          clipBehavior: Clip.antiAlias,
          child: Stack(children: [
            Positioned(
              left: 0,
              top: 0,
              bottom: 0,
              width: _x + handle + pad * 2,
              child: Container(decoration: BoxDecoration(color: C.emerald500.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(999))),
            ),
            Positioned.fill(
              child: Padding(
                padding: const EdgeInsets.only(left: 48),
                child: Center(
                  child: Opacity(
                    opacity: 1 - progress * 0.8,
                    child: Text(widget.label, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, fontFeatures: [FontFeature.tabularFigures()])),
                  ),
                ),
              ),
            ),
            AnimatedPositioned(
              duration: _dragging ? Duration.zero : const Duration(milliseconds: 200),
              curve: Curves.easeOut,
              left: pad + _x,
              top: pad - 1,
              child: GestureDetector(
                onHorizontalDragStart: widget.pending || _firing ? null : (_) => setState(() => _dragging = true),
                onHorizontalDragUpdate: widget.pending || _firing ? null : (d) => setState(() => _x = (_x + d.delta.dx).clamp(0.0, max)),
                onHorizontalDragEnd: widget.pending || _firing
                    ? null
                    : (_) {
                        setState(() => _dragging = false);
                        if (_x >= max * 0.85) {
                          setState(() => _x = max);
                          _fire();
                        } else {
                          setState(() => _x = 0);
                        }
                      },
                onHorizontalDragCancel: () => setState(() {
                  _dragging = false;
                  _x = 0;
                }),
                child: Container(
                  width: handle,
                  height: handle,
                  decoration: const BoxDecoration(color: C.emerald500, shape: BoxShape.circle, boxShadow: [BoxShadow(color: Color(0x33000000), blurRadius: 6, offset: Offset(0, 2))]),
                  child: widget.pending ? const Center(child: Spinner(color: Colors.white)) : const Icon(Icons.chevron_right_rounded, size: 30, color: Colors.white),
                ),
              ),
            ),
          ]),
        ),
      );
    });
  }
}

class _Detail extends StatelessWidget {
  const _Detail(this.label, this.value);
  final String label, value;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.5))),
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
        ]),
      );
}

BoxDecoration get _cardDeco => BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(24),
      border: Border.all(color: Colors.black.withValues(alpha: 0.1)),
      boxShadow: const [BoxShadow(color: Color(0x0F000000), blurRadius: 24, offset: Offset(0, 6))],
    );

/// A ride offered / assigned to this chauffeur: when, route, fare and a slide-to-accept.
/// The thin bar at the bottom is the time left to answer.
class OfferCard extends StatefulWidget {
  const OfferCard({super.key, required this.it, required this.pending, required this.onAccept, required this.onDecline, this.quickDecline});
  final Json it;
  final bool pending;
  final Future<void> Function() onAccept;
  final void Function(String reason) onDecline;
  final String? quickDecline;
  @override
  State<OfferCard> createState() => _OfferCardState();
}

class _OfferCardState extends State<OfferCard> {
  bool _open = false, _declining = false;
  final _reason = TextEditingController();
  late Timer _t;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) => setState(() => _now = DateTime.now()));
  }

  @override
  void dispose() {
    _t.cancel();
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final it = widget.it;
    final hourly = it.s('tripType') == 'HOURLY';
    final all = it.l('stops');
    final stops = hourly ? all.take(1).toList() : all;
    final hours = (it.n('minutes') / 60).round().clamp(1, 1000);
    final end = parseDate(it['acceptBy']);
    final startT = parseDate(it['assignedAt']) ?? end?.subtract(const Duration(minutes: 10));
    final left = end != null && startT != null ? (end.difference(_now).inMilliseconds / end.difference(startT).inMilliseconds).clamp(0.0, 1.0) : null;
    final secs = end != null ? (end.difference(_now).inMilliseconds / 1000).round().clamp(0, 1 << 30) : null;
    final p = it.m('passenger');
    final muted = Colors.black.withValues(alpha: 0.55);

    return Container(
      decoration: _cardDeco,
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            InkWell(
              onTap: () => setState(() => _open = !_open),
              child: SizedBox(
                height: 44,
                child: Row(children: [
                  Icon(Icons.schedule_rounded, size: 18, color: Colors.black.withValues(alpha: 0.6)),
                  const SizedBox(width: 10),
                  Expanded(child: Text(whenLabel(it['scheduledAt'], _now), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
                  if (it.b('womenOnly'))
                    Container(
                      margin: const EdgeInsets.only(right: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: C.pink100, borderRadius: BorderRadius.circular(999)),
                      child: const Text('Women-only', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.pink800)),
                    ),
                  AnimatedRotation(turns: _open ? 0.5 : 0, duration: const Duration(milliseconds: 200), child: Icon(Icons.keyboard_arrow_down_rounded, color: Colors.black.withValues(alpha: 0.5))),
                ]),
              ),
            ),
            Divider(height: 24, color: Colors.black.withValues(alpha: 0.1)),
            ArrivalLine(arrival: it.mOrNull('arrival')),
            if (hourly) Padding(padding: const EdgeInsets.only(bottom: 4), child: Text('Pick up', style: TextStyle(fontSize: 14, color: muted))),
            StopList(stops: stops),
            const SizedBox(height: 16),
            if (hourly)
              Row(children: [
                Container(width: 40, height: 40, decoration: const BoxDecoration(color: C.stone100, shape: BoxShape.circle), child: const Icon(Icons.schedule_rounded, size: 20)),
                const SizedBox(width: 12),
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Hourly booking', style: TextStyle(fontSize: 14, color: muted)),
                  Text('$hours hour${hours > 1 ? 's' : ''}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                ]),
              ])
            else
              Text(tripSize(it, 'min est.'), style: TextStyle(fontSize: 14, color: muted)),
            if (_open) ...[
              const SizedBox(height: 16),
              RideMap(points: RideMap.stopsToPoints(all), route: true, stats: true, height: 208, radius: 16),
              const SizedBox(height: 12),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 8,
                crossAxisSpacing: 8,
                childAspectRatio: 3,
                children: [
                  _Detail('Passenger', '${p.s('name') ?? ''}${p.n('ratingCount') > 0 ? ' · ★ ${p.n('rating').toStringAsFixed(1)}' : ' · new'}'),
                  _Detail('Car type', it.s('category') ?? 'Any'),
                  const _Detail('Payment', 'Cash'),
                  if (it.ls('services').isNotEmpty) _Detail('Extras', it.ls('services').join(', ')),
                ],
              ),
              if ((it.mOrNull('arrival')?.s('info') ?? '').isNotEmpty)
                Container(
                  margin: const EdgeInsets.only(top: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: C.sky50, borderRadius: BorderRadius.circular(12)),
                  child: Text('Meet at: ${it.m('arrival').s('info')}', style: const TextStyle(fontSize: 14, color: C.sky950)),
                ),
              if ((it.s('note') ?? '').isNotEmpty)
                Container(
                  margin: const EdgeInsets.only(top: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(12)),
                  child: Text('“${it.s('note')}”', style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.7))),
                ),
            ],
            const SizedBox(height: 16),
            if (_declining) ...[
              TextField(controller: _reason, decoration: inputDeco(hint: 'Reason (e.g. too far, car issue)', fill: C.stone100)),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: _flatBtn('Decline ride', C.rose600, Colors.white, widget.pending ? null : () => widget.onDecline(_reason.text))),
                const SizedBox(width: 8),
                Expanded(child: _flatBtn('Back', C.stone100, Colors.black, () => setState(() => _declining = false))),
              ]),
            ] else
              SlideToAccept(label: sar(it.n('fare')), pending: widget.pending, onAccept: widget.onAccept),
            if (!_declining)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Row(children: [
                  Expanded(
                    child: Text(
                      secs != null ? 'Respond in ${secs ~/ 60}:${(secs % 60).toString().padLeft(2, '0')}' : 'Cash fare',
                      style: TextStyle(fontSize: 14, fontFeatures: const [FontFeature.tabularFigures()], fontWeight: secs != null && secs < 120 ? FontWeight.w500 : FontWeight.w400, color: secs != null && secs < 120 ? C.rose600 : muted),
                    ),
                  ),
                  TextButton(
                    onPressed: () => widget.quickDecline != null ? widget.onDecline('') : setState(() => _declining = true),
                    child: Text(widget.quickDecline ?? 'Decline', style: TextStyle(fontWeight: FontWeight.w500, color: Colors.black.withValues(alpha: 0.6))),
                  ),
                ]),
              ),
          ]),
        ),
        if (left != null)
          Container(
            height: 6,
            color: C.stone100,
            alignment: Alignment.centerLeft,
            child: AnimatedFractionallySizedBox(
              duration: const Duration(seconds: 1),
              widthFactor: left,
              child: Container(color: left < 0.2 ? C.rose500 : C.emerald500),
            ),
          ),
      ]),
    );
  }
}

Widget _flatBtn(String label, Color bg, Color fg, VoidCallback? onTap) => Opacity(
      opacity: onTap == null ? 0.6 : 1,
      child: Material(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(borderRadius: BorderRadius.circular(12), onTap: onTap, child: SizedBox(height: 48, child: Center(child: Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: fg))))),
      ),
    );

Widget _contact(IconData icon, String label, VoidCallback onTap) => InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(icon, size: 22), const SizedBox(width: 10), Text(label, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500))]),
        ),
      ),
    );

/// Shared look of StartTripCard / EndTripCard: when, route, call, size, fare and the map.
class _TripCardShell extends StatefulWidget {
  const _TripCardShell({required this.ride, this.fareNote, this.live = false, required this.bottom});
  final Json ride;
  final String? fareNote;
  final bool live;
  final List<Widget> bottom;
  @override
  State<_TripCardShell> createState() => _TripCardShellState();
}

class _TripCardShellState extends State<_TripCardShell> {
  bool _open = false;
  @override
  Widget build(BuildContext context) {
    final r = widget.ride;
    final phone = r.s('phone');
    final when = r['scheduledAt'] != null ? '${dayLabel(r['scheduledAt'])} · ${fmtTime(r['scheduledAt'])}' : 'Now';
    return Container(
      decoration: _cardDeco,
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        InkWell(
          onTap: () => setState(() => _open = !_open),
          child: SizedBox(
            height: 44,
            child: Row(children: [
              Icon(Icons.schedule_rounded, size: 22, color: Colors.black.withValues(alpha: 0.55)),
              const SizedBox(width: 12),
              Expanded(child: Text(when, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
              AnimatedRotation(turns: _open ? 0.5 : 0, duration: const Duration(milliseconds: 200), child: Icon(Icons.keyboard_arrow_down_rounded, size: 24, color: Colors.black.withValues(alpha: 0.45))),
            ]),
          ),
        ),
        Divider(height: 32, color: Colors.black.withValues(alpha: 0.1)),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: StopList(stops: r.l('stops'))),
          if (phone != null && phone.isNotEmpty) _contact(Icons.phone_outlined, 'Call Passenger', () => openExternal('tel:$phone')),
        ]),
        const SizedBox(height: 16),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(child: Text(tripSize({...r, 'breakMinutes': 0}, 'min est.'), style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.55)))),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(sar(r.n('fare')), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()])),
            if (widget.fareNote != null) Text(widget.fareNote!, style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.5))),
          ]),
        ]),
        if (_open) ...[const SizedBox(height: 16), RideMap(points: RideMap.stopsToPoints(r.l('stops')), route: true, stats: true, live: widget.live, height: 224, radius: 16)],
        ...widget.bottom,
        if (phone != null && phone.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Wrap(alignment: WrapAlignment.spaceBetween, spacing: 8, runSpacing: 8, children: [
              _contact(Icons.chat_bubble_outline_rounded, 'Message Passenger', () => openExternal(whatsappLink(phone))),
              _contact(Icons.phone_outlined, 'Call Passenger', () => openExternal('tel:$phone')),
            ]),
          ),
      ]),
    );
  }
}

/// An accepted ride, ready to set off: a big "On the way" and the passenger's contacts.
class StartTripCard extends StatelessWidget {
  const StartTripCard({super.key, required this.ride, required this.pending, required this.onStart, this.label = 'On the way'});
  final Json ride;
  final bool pending;
  final VoidCallback onStart;
  final String label;
  @override
  Widget build(BuildContext context) => _TripCardShell(ride: ride, bottom: [
        const SizedBox(height: 20),
        Opacity(
          opacity: pending ? 0.7 : 1,
          child: Material(
            color: teal,
            borderRadius: BorderRadius.circular(16),
            elevation: 2,
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: pending ? null : onStart,
              child: SizedBox(
                height: 96,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: Row(children: [
                    Expanded(child: Center(child: pending ? const Spinner(size: 28, color: Colors.white) : Text(label, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600, color: Colors.white)))),
                    const Icon(Icons.arrow_forward_rounded, size: 30, color: Colors.white),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ]);
}

/// A trip in progress: a big "End Trip", directions to the drop-off and the passenger's contacts.
class EndTripCard extends StatelessWidget {
  const EndTripCard({super.key, required this.ride, this.fareNote, required this.navHref, required this.navLabel, required this.pending, required this.onEnd, this.children = const []});
  final Json ride;
  final String? fareNote;
  final String navHref, navLabel;
  final bool pending;
  final VoidCallback onEnd;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => _TripCardShell(ride: ride, fareNote: fareNote, live: true, bottom: [
        if (children.isNotEmpty) ...[const SizedBox(height: 20), ...children.expand((w) => [w, const SizedBox(height: 12)]).toList()..removeLast()],
        const SizedBox(height: 20),
        Opacity(
          opacity: pending ? 0.7 : 1,
          child: Material(
            color: teal,
            shape: const StadiumBorder(),
            elevation: 2,
            child: InkWell(
              customBorder: const StadiumBorder(),
              onTap: pending ? null : onEnd,
              child: SizedBox(
                height: 64,
                child: Stack(alignment: Alignment.center, children: [
                  pending ? const Spinner(size: 28, color: Colors.white) : const Text('End Trip', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, color: Colors.white)),
                  Positioned(right: 24, child: Icon(Icons.check_rounded, size: 28, color: Colors.white.withValues(alpha: 0.45))),
                ]),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Material(
          color: tealNav,
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () => openExternal(navHref),
            child: SizedBox(
              height: 64,
              child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                const Icon(Icons.location_on_outlined, size: 28, color: Colors.white),
                const SizedBox(width: 10),
                Flexible(child: Text(navLabel, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.white))),
              ]),
            ),
          ),
        ),
      ]);
}

/// Google Maps turn-by-turn link: to the pickup, or through the stops to the destination once the trip has started.
String navUrl(List<Json> stops, String status) {
  String ll(Json p) => '${p['lat']},${p['lng']}';
  if (stops.isEmpty) return 'https://www.google.com/maps';
  if (status != 'STARTED') return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${ll(stops.first)}';
  final rest = stops.skip(1).toList();
  final dest = rest.isEmpty ? stops.first : rest.last;
  final via = rest.length > 1 ? rest.sublist(0, rest.length - 1).map(ll).join('|') : '';
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${ll(dest)}${via.isNotEmpty ? '&waypoints=${Uri.encodeComponent(via)}' : ''}';
}
