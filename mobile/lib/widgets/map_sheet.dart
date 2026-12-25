import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import '../ui/theme.dart';

/// A map that fills the page with a white sheet over it. Drag the sheet down (or tap its handle) and only a strip of it
/// stays, so the map is full screen; drag it up to read the rest.
class MapSheet extends StatefulWidget {
  const MapSheet({super.key, required this.map, required this.mapHeight, required this.child, this.padding = const EdgeInsets.fromLTRB(16, 4, 16, 32)});

  /// Builds the map for the full [height]; [cover] is how many pixels of its lower part the sheet hides right now.
  final Widget Function(double height, ValueListenable<double> cover) map;

  /// How much of the map shows before anyone drags.
  final double mapHeight;
  final Widget child;
  final EdgeInsets padding;

  @override
  State<MapSheet> createState() => _MapSheetState();
}

class _MapSheetState extends State<MapSheet> {
  static const _handleH = 28.0;
  final _sheet = DraggableScrollableController();
  ValueNotifier<double>? _cover;
  double _h = 1, _min = 0.2, _rest = 0.6;
  List<double> _snaps = const [];

  @override
  void initState() {
    super.initState();
    _sheet.addListener(_sync);
  }

  @override
  void dispose() {
    _sheet.dispose();
    _cover?.dispose();
    super.dispose();
  }

  void _sync() {
    // the sheet can report a new size while the page is being laid out: tell the map after that
    if (SchedulerBinding.instance.schedulerPhase == SchedulerPhase.persistentCallbacks) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _sync());
      return;
    }
    if (mounted && _sheet.isAttached) _cover?.value = _sheet.size * _h;
  }

  void _to(double size) => _sheet.animateTo(size, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);

  bool get _down => _sheet.isAttached && _sheet.size < (_min + _rest) / 2;

  void _dragEnd(DragEndDetails d) {
    final v = d.primaryVelocity ?? 0;
    final size = _sheet.size;
    final stops = [_min, _rest, 1.0];
    if (v > 300) return _to(stops.lastWhere((s) => s < size, orElse: () => _min));
    if (v < -300) return _to(stops.firstWhere((s) => s > size, orElse: () => 1));
    _to(stops.reduce((a, b) => (a - size).abs() <= (b - size).abs() ? a : b));
  }

  @override
  Widget build(BuildContext context) => SizedBox.expand(
        child: LayoutBuilder(builder: (context, box) {
          _h = math.max(1, box.maxHeight);
          // the strip that stays when the map is full screen: the handle and the first lines
          _min = ((_handleH + MediaQuery.textScalerOf(context).scale(64)) / _h).clamp(0.05, 0.4);
          // with the keyboard open there is little room: the sheet keeps at least half
          _rest = (1 - (math.min(widget.mapHeight, _h * 0.45) - 24) / _h).clamp(_min + 0.05, 0.95);
          if (_snaps.isEmpty || _snaps.first != _rest) _snaps = [_rest];
          final cover = _cover ??= ValueNotifier(_rest * _h);
          WidgetsBinding.instance.addPostFrameCallback((_) => _sync());
          return Stack(children: [
            Positioned.fill(child: widget.map(_h, cover)),
            DraggableScrollableSheet(
              controller: _sheet,
              minChildSize: _min,
              initialChildSize: _rest,
              snap: true,
              snapSizes: _snaps,
              builder: (context, scroll) => Container(
                clipBehavior: Clip.antiAlias,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                  boxShadow: [BoxShadow(color: Color(0x1A10292A), blurRadius: 24, offset: Offset(0, -4))],
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  AnimatedBuilder(
                    animation: cover,
                    builder: (_, _) => SheetHandle(
                      label: _down ? 'Show details' : 'Show full map',
                      onTap: () => _to(_down ? _rest : _min),
                      onDrag: (d) => _sheet.jumpTo((_sheet.size - d.delta.dy / _h).clamp(_min, 1.0)),
                      onDragEnd: _dragEnd,
                    ),
                  ),
                  Expanded(
                    child: SingleChildScrollView(
                      controller: scroll,
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: widget.padding,
                      child: widget.child,
                    ),
                  ),
                ]),
              ),
            ),
          ]);
        }),
      );
}

/// The small grey bar on top of a sheet: drag it or tap it.
class SheetHandle extends StatelessWidget {
  const SheetHandle({super.key, required this.label, required this.onTap, this.onDrag, required this.onDragEnd});
  final String label;
  final VoidCallback onTap;
  final GestureDragUpdateCallback? onDrag;
  final GestureDragEndCallback onDragEnd;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          onVerticalDragUpdate: onDrag ?? (_) {},
          onVerticalDragEnd: onDragEnd,
          child: SizedBox(
            height: 28,
            child: Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: C.line, borderRadius: BorderRadius.circular(99)))),
          ),
        ),
      );
}
