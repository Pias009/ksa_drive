import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/live.dart';
import '../ui/theme.dart';
import 'map_base.dart';
import 'ride_map.dart';

/// Trip map that fills its space, with the assigned car on it and the trip's status in the top right corner
/// ("On the way · 12 min"). Before a chauffeur is assigned it is the plain route map.
class LiveTripMap extends StatefulWidget {
  const LiveTripMap({super.key, required this.rideId, required this.status, required this.points});
  final String rideId;
  final String status;
  final List<MapPoint> points;

  @override
  State<LiveTripMap> createState() => _LiveTripMapState();
}

class _LiveTripMapState extends State<LiveTripMap> {
  static const _watched = {'ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVED', 'STARTED'};

  Poller? _poller;
  Json? _live;
  bool _offline = false;

  // the road line is only sent when it changed (about once a minute), so the last one is kept
  num _roadV = 0;
  List<List<double>> _road = const [];
  bool _roadOn = false;
  double _alongKm = 0;

  /// Length of the booked trip by road, from the route on the map.
  num? _tripKm;

  bool get _on => _watched.contains(widget.status);

  @override
  void initState() {
    super.initState();
    if (_on) _start();
  }

  @override
  void didUpdateWidget(covariant LiveTripMap old) {
    super.didUpdateWidget(old);
    if (_on && _poller == null) _start();
    if (!_on && _poller != null) {
      _poller!.stop();
      _poller = null;
      _live = null;
      _roadOn = false;
    }
  }

  @override
  void dispose() {
    _poller?.stop();
    super.dispose();
  }

  void _start() => _poller = Poller(_load, const Duration(seconds: 3));

  Future<void> _load() async {
    try {
      final d = await Api.I.get('/api/rides/${widget.rideId}/live', query: {'v': '$_roadV'});
      if (!mounted || !_on) return;
      final route = d.mOrNull('route');
      final line = route?['line'];
      if (route != null && line is List) {
        _roadV = route.n('v');
        _road = [
          for (final p in line.whereType<List>()) [(p[1] as num).toDouble(), (p[0] as num).toDouble()],
        ];
      }
      setState(() {
        _live = d;
        _offline = false;
        _roadOn = route != null && route.n('v') == _roadV;
        _alongKm = _roadOn ? route!.n('alongKm').toDouble() : 0;
      });
    } catch (_) {
      if (mounted) setState(() => _offline = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final live = _on ? _live : null;
    final car = live?.mOrNull('car');
    final (label, detail) = tripStatusText(widget.status, live, offline: _offline);
    final left = live?.mOrNull('left');
    final stale = car?.b('stale') ?? false;
    // how much of the trip is done, only with the passenger on board: where the car started towards the pickup isn't known
    final done = widget.status == 'STARTED' && car != null && left != null && (_tripKm ?? 0) > 0 ? (1 - left.n('km') / _tripKm!).clamp(0.03, 1.0).toDouble() : null;
    return LayoutBuilder(
      builder: (context, box) => RideMap(
        points: widget.points,
        route: true,
        stats: car == null,
        height: box.maxHeight,
        radius: 0,
        car: car == null ? null : LiveCar(
                car.n('lat').toDouble(),
                car.n('lng').toDouble(),
                heading: car.nOrNull('heading')?.toDouble(),
                stale: car.b('stale'),
                speedKmh: car.nOrNull('speedKmh')?.toDouble(),
                accuracy: car.nOrNull('accuracy')?.toDouble(),
                at: car.nOrNull('at')?.toInt(),
                ageMs: car.nOrNull('ageMs')?.toInt(),
              ),
        carLine: car == null || !_roadOn ? null : _road,
        carAlongKm: _alongKm,
        carNote: car == null || stale ? null : (widget.status == 'DRIVER_ARRIVED' ? 'Here' : (left == null ? null : '${left.b('approx') ? '~' : ''}${left.n('minutes').round()} min')),
        onRouteInfo: (r) => setState(() => _tripKm = r?.km),
        corner: TripStatusBadge(status: widget.status, label: label, detail: detail, done: done, faded: _offline || stale, maxWidth: box.maxWidth * 0.7),
      ),
    );
  }
}

/// What the badge on the map says: the step the trip is in, and the time or distance left when the car is live.
(String, String?) tripStatusText(String status, Json? live, {bool offline = false}) {
  final car = live?.mOrNull('car');
  final left = live?.mOrNull('left');
  final onTheWay = status == 'ACCEPTED' && live != null && (live.b('onTheWay') || live.s('arriveAt') != null);
  final label = switch (status) {
    'OPEN' => 'Finding chauffeur',
    'ASSIGNED' => 'Confirming',
    'ACCEPTED' => onTheWay ? 'On the way' : 'Confirmed',
    'DRIVER_ARRIVED' => 'Arrived',
    'STARTED' => 'Picked up',
    _ => rideStatusLabel[status] ?? status,
  };
  if (offline) return (label, 'Reconnecting…');
  if (car == null || status == 'DRIVER_ARRIVED') return (label, null);
  if (car.b('stale')) return (label, 'Seen ${(car.n('ageSec') / 60).ceil()} min ago');
  if (live!.b('busy')) return (label, 'Finishing another trip');
  if (left == null) return (label, null);
  final about = left.b('approx') ? '~' : '';
  final km = '$about${kmText(left['km'])} km';
  final min = '$about${left.n('minutes').round()} min';
  if (status == 'STARTED') return (label, '$min to drop-off');
  return (label, onTheWay ? '$min · $km' : '$km away');
}

class TripStatusBadge extends StatelessWidget {
  const TripStatusBadge({super.key, required this.status, required this.label, this.detail, this.done, this.faded = false, required this.maxWidth});
  final String status, label;
  final String? detail;

  /// Share of the trip that is done (0–1), null = don't show it.
  final double? done;

  /// The position is old: the dot turns grey.
  final bool faded;
  final double maxWidth;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: Material(
          color: Colors.white,
          elevation: 6,
          borderRadius: BorderRadius.circular(16),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
              Row(mainAxisSize: MainAxisSize.min, children: [
                _LiveDot(
                  color: faded
                      ? C.stone400
                      : switch (status) {
                          'OPEN' || 'ASSIGNED' => C.amber500,
                          _ => C.emerald500,
                        },
                  beat: !faded,
                ),
                const SizedBox(width: 8),
                Flexible(child: _Swap(label, const TextStyle(fontSize: 16, height: 1.25, fontWeight: FontWeight.w600, color: C.ink))),
              ]),
              if (detail != null) _Swap(detail!, const TextStyle(fontSize: 13, height: 1.35, color: C.muted, fontFeatures: [FontFeature.tabularFigures()])),
              if (done != null) Padding(padding: const EdgeInsets.only(top: 8, bottom: 2), child: _TripBar(done!, faded: faded)),
            ]),
          ),
        ),
      );
}

/// Text that changes softly instead of jumping to the new words.
class _Swap extends StatelessWidget {
  const _Swap(this.text, this.style);
  final String text;
  final TextStyle style;

  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
        duration: const Duration(milliseconds: 250),
        layoutBuilder: (now, before) => Stack(alignment: Alignment.centerRight, children: [...before, ?now]),
        child: Text(text, key: ValueKey(text), maxLines: 1, overflow: TextOverflow.ellipsis, style: style),
      );
}

/// The status dot; a ring leaves it while the position is live.
class _LiveDot extends StatefulWidget {
  const _LiveDot({required this.color, required this.beat});
  final Color color;
  final bool beat;

  @override
  State<_LiveDot> createState() => _LiveDotState();
}

class _LiveDotState extends State<_LiveDot> with SingleTickerProviderStateMixin {
  late final _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 1800));

  void _run() {
    final on = widget.beat && !(MediaQuery.maybeDisableAnimationsOf(context) ?? false);
    if (on && !_a.isAnimating) _a.repeat();
    if (!on) _a.reset();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _run();
  }

  @override
  void didUpdateWidget(covariant _LiveDot old) {
    super.didUpdateWidget(old);
    _run();
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(
        child: SizedBox(
          width: 10,
          height: 10,
          child: CustomPaint(painter: _DotPainter(_a, widget.color)),
        ),
      );
}

class _DotPainter extends CustomPainter {
  _DotPainter(this.a, this.color) : super(repaint: a);
  final Animation<double> a;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final at = size.center(Offset.zero), r = size.width / 2;
    if (a.value > 0) canvas.drawCircle(at, r * (1 + a.value * 1.3), Paint()..color = color.withValues(alpha: 0.45 * (1 - a.value)));
    canvas.drawCircle(at, r, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _DotPainter old) => old.color != color;
}

/// How far the trip is: a little car on its way to the drop-off.
class _TripBar extends StatelessWidget {
  const _TripBar(this.done, {required this.faded});
  final double done;
  final bool faded;

  @override
  Widget build(BuildContext context) {
    const w = 150.0, car = 22.0;
    final color = faded ? C.stone400 : C.brand500;
    return Semantics(
      label: '${(done * 100).round()}% of the trip done',
      child: SizedBox(
        width: w,
        height: car,
        child: TweenAnimationBuilder<double>(
          tween: Tween(end: done),
          duration: const Duration(milliseconds: 900),
          curve: Curves.easeOut,
          builder: (_, v, child) => Stack(alignment: Alignment.centerLeft, children: [
            Container(height: 5, decoration: BoxDecoration(color: C.brand100, borderRadius: BorderRadius.circular(9))),
            Container(height: 5, width: car / 2 + (w - car) * v, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(9))),
            Positioned(left: (w - car) * v, child: child!),
          ]),
          child: Container(
            width: car,
            height: car,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
            child: const Icon(Icons.directions_car_rounded, size: 12, color: Colors.white),
          ),
        ),
      ),
    );
  }
}
