import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/live.dart';
import '../ui/theme.dart';
import 'map_base.dart';
import 'ride_map.dart';

/// Trip map with the assigned car on it, plus speed, km left and arrival time under the map
/// (components/ride/LiveTripMap.tsx). Before a chauffeur is assigned it is the plain route map.
class LiveTripMap extends StatefulWidget {
  const LiveTripMap({super.key, required this.rideId, required this.status, required this.points, this.height = 256});
  final String rideId;
  final String status;
  final List<MapPoint> points;
  final double height;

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
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      RideMap(
        points: widget.points,
        route: true,
        stats: car == null,
        live: true,
        height: widget.height,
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
      ),
      if (live != null) ...[const SizedBox(height: 12), if (car == null) _waiting(live) else _stats(live, car)],
    ]);
  }

  Widget _waiting(Json live) {
    final opensAt = live.s('opensAt');
    return Text(
      opensAt != null
          ? 'You can follow the car here from ${fmtDateTime(opensAt)}, 2 hours before pickup, or as soon as your chauffeur sets off.'
          : "The car appears here as soon as the chauffeur's phone shares its location.",
      style: const TextStyle(fontSize: 14, color: C.muted),
    );
  }

  Widget _stats(Json live, Json car) {
    final left = live.mOrNull('left');
    final arriveAt = live.s('arriveAt');
    final arrived = live.s('status') == 'DRIVER_ARRIVED';
    final stale = car.b('stale');
    final old = stale || _offline;
    final speed = car.nOrNull('speedKmh');
    final about = left != null && left.b('approx') ? '~' : '';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.line)),
        child: Row(children: [
          _stat('Speed', speed == null || old ? '–' : '${speed.round()}', 'km/h'),
          _stat(live.s('to') == 'drop' ? 'To drop-off' : 'To pickup', arrived ? '0' : (left == null ? '–' : '$about${kmText(left['km'])}'), 'km'),
          _stat(
            arriveAt != null ? 'Arrives' : 'Drive time',
            arrived ? 'Here' : (arriveAt != null ? fmtTime(arriveAt) : (left == null ? '–' : '$about${left.n('minutes')}')),
            left == null || arrived ? '' : (arriveAt != null ? 'in ${left.n('minutes')} min' : 'min'),
          ),
        ]),
      ),
      const SizedBox(height: 8),
      Row(children: [
        const SizedBox(width: 4),
        Container(width: 8, height: 8, decoration: BoxDecoration(color: old ? const Color(0xFFA8A29E) : const Color(0xFF10B981), shape: BoxShape.circle)),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            _offline
                ? 'Connection problem. Retrying…'
                : stale
                    ? 'No new position for ${(car.n('ageSec') / 60).round()} min. The car is shown where it was last.'
                    : live.b('busy')
                        ? 'Live. The chauffeur is finishing another trip first.'
                        : 'Live location of the car',
            style: const TextStyle(fontSize: 12, color: C.muted),
          ),
        ),
      ]),
    ]);
  }

  Widget _stat(String label, String value, String unit) => Expanded(
        child: Column(children: [
          Text(label, style: const TextStyle(fontSize: 12, color: C.muted)),
          const SizedBox(height: 2),
          Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, fontFeatures: [FontFeature.tabularFigures()])),
          Text(unit, style: const TextStyle(fontSize: 12, color: C.muted)),
        ]),
      );
}
