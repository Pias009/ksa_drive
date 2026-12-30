import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../ui/theme.dart';
import 'ride_map.dart';
import 'ride_parts.dart';

/// A finished trip: the road that was driven on the map, and the fare from the confirmed price to the total, with
/// everything that was added or taken off.
class FareSummary extends StatelessWidget {
  const FareSummary({super.key, required this.r, required this.totalLabel});
  final Json r;
  final String totalLabel;

  @override
  Widget build(BuildContext context) {
    final line = drivenLineOf(r);
    final extra = ExtraDrive.of(r);
    final meter = r.mOrNull('meter');
    final hourly = r.s('tripType') == 'HOURLY';
    final t = r.m('timeline');
    final from = parseDate(t['startedAt']), to = parseDate(t['completedAt']);
    final mins = from != null && to != null ? (to.difference(from).inSeconds / 60).round().clamp(1, 1 << 30) : r.n('minutes').round();
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), border: Border.all(color: C.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        // older trips have no driven road: the booked route
        RideMap(points: RideMap.stopsToPoints(r.l('stops')), route: line == null, driven: line, extra: extra, height: 240, radius: 0),
        if (line != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: Wrap(spacing: 16, runSpacing: 6, children: [const _Key(C.brand700, 'Road driven'), if (extra != null) const _Key(C.rose600, 'Past the drop-off')]),
          ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (meter != null) ...[_Stat('${kmText(meter['km'])} km', 'Driven'), _Stat('${kmText(meter['bookedKm'])} km', 'Booked')] else if (!hourly) _Stat('${kmText(r['km'])} km', 'Distance'),
              _Stat('$mins min', 'Duration'),
            ]),
            const SizedBox(height: 16),
            const Divider(height: 1, color: C.line),
            const SizedBox(height: 8),
            for (final x in fareLines(r)) _Line(x),
            const SizedBox(height: 8),
            const Divider(height: 1, thickness: 1.5, color: C.ink),
            const SizedBox(height: 14),
            Row(children: [
              Expanded(child: Text(totalLabel, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: C.ink))),
              const SizedBox(width: 12),
              Text(sar(r.m('fare').nOrNull('final') ?? r.m('fare').nOrNull('offered')), style: const TextStyle(fontSize: 26, height: 1.1, fontWeight: FontWeight.w700, color: C.ink, fontFeatures: [FontFeature.tabularFigures()])),
            ]),
          ]),
        ),
      ]),
    );
  }
}

/// The driven road of a finished trip as [lng, lat], or null when it wasn't kept.
List<List<double>>? drivenLineOf(Json r) {
  final path = r['drivenPath'];
  if (path is! List || path.length < 2) return null;
  return [for (final p in path.whereType<List>()) [(p[1] as num).toDouble(), (p[0] as num).toDouble()]];
}

/// One line of the fare. [change]: added to (+) or taken off (−) the confirmed fare; null = [amount] is a price itself.
class FareLine {
  const FareLine(this.title, this.note, {this.amount, this.change});
  final String title;
  final String? note;
  final num? amount, change;
}

/// From the confirmed fare to the total; the lines add up to what was paid.
List<FareLine> fareLines(Json r) {
  final trip = r.nOrNull('tripFare') ?? 0;
  final agreed = r.nOrNull('agreedFare');
  final meter = r.mOrNull('meter'), extra = r.mOrNull('extra'), w = r.mOrNull('waiting'), ot = r.mOrNull('overtime');
  final ext = r.n('extensionsTotal');
  final diff = agreed == null ? 0 : ((trip - agreed) * 100).round() / 100;
  final toDrop = meter == null ? 0 : (meter.n('km') - (extra?.n('meters') ?? 0) / 1000).clamp(0, double.infinity);
  final longer = meter != null && toDrop > meter.n('bookedKm');
  String min(num n) => '${n.round()} min';
  return [
    agreed != null ? FareLine('Confirmed fare', meter != null ? 'For ${kmText(meter['bookedKm'])} km' : null, amount: agreed) : FareLine('Trip fare', null, amount: trip),
    if (diff != 0) FareLine(meter == null ? 'Price change' : (longer ? 'Longer drive' : 'Shorter drive'), meter == null ? null : '${kmText(toDrop)} km driven, ${kmText(meter['bookedKm'])} km booked', change: diff),
    if (extra != null) FareLine('Past the drop-off', '${metresText(extra['meters'])} × ${sar(extra.n('perKm'))}/km', change: extra.n('charge')),
    if (w != null && w.n('charge') > 0) FareLine('Waiting at pickup', '${min(w.n('chargedMin'))} × ${sar(w.n('perMin'))}, after the free minutes', change: w.n('charge')),
    if (ot != null && ot.n('charge') > 0) FareLine('Overtime', '${min(ot.n('chargedMin'))} after the booked time and ${min(ot.n('graceMin'))} free', change: ot.n('charge')),
    if (ext > 0) FareLine('Trip extended', r.l('extensions').where((e) => e.s('status') == 'ACCEPTED').map((e) => e.s('label')).join(', '), change: ext),
  ];
}

class _Line extends StatelessWidget {
  const _Line(this.x);
  final FareLine x;
  @override
  Widget build(BuildContext context) {
    final c = x.change;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(x.title, style: const TextStyle(fontSize: 16, height: 1.3, fontWeight: FontWeight.w600, color: C.ink)),
            if ((x.note ?? '').isNotEmpty) Text(x.note!, style: const TextStyle(fontSize: 14, height: 1.35, color: C.ink)),
          ]),
        ),
        const SizedBox(width: 12),
        Text(
          c == null ? sar(x.amount) : '${c < 0 ? '−' : '+'} ${sar(c.abs())}',
          style: TextStyle(fontSize: 16, height: 1.3, fontWeight: FontWeight.w700, color: c == null ? C.ink : (c < 0 ? C.emerald700 : C.rose600), fontFeatures: const [FontFeature.tabularFigures()]),
        ),
      ]),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.value, this.label);
  final String value, label;
  @override
  Widget build(BuildContext context) => Expanded(
        child: Column(children: [
          FittedBox(fit: BoxFit.scaleDown, child: Text(value, style: const TextStyle(fontSize: 18, height: 1.25, fontWeight: FontWeight.w700, color: C.ink))),
          FittedBox(fit: BoxFit.scaleDown, child: Text(label, style: const TextStyle(fontSize: 14, color: C.ink))),
        ]),
      );
}

class _Key extends StatelessWidget {
  const _Key(this.color, this.label);
  final Color color;
  final String label;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 20, height: 5, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(3))),
        const SizedBox(width: 8),
        Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink)),
      ]);
}
