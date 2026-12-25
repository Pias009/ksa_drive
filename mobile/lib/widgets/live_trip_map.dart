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
        corner: TripStatusBadge(status: widget.status, label: label, detail: detail, faded: _offline || (car?.b('stale') ?? false), maxWidth: box.maxWidth * 0.7),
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
  const TripStatusBadge({super.key, required this.status, required this.label, this.detail, this.faded = false, required this.maxWidth});
  final String status, label;
  final String? detail;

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
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: faded
                        ? C.stone400
                        : switch (status) {
                            'OPEN' || 'ASSIGNED' => C.amber500,
                            _ => C.emerald500,
                          },
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 8),
                Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, height: 1.25, fontWeight: FontWeight.w600, color: C.ink))),
              ]),
              if (detail != null) Text(detail!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.35, color: C.muted, fontFeatures: [FontFeature.tabularFigures()])),
            ]),
          ),
        ),
      );
}
