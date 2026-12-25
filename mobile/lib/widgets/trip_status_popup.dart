import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../core/api.dart';
import '../ui/motion.dart';
import '../ui/theme.dart';

/// Where a trip is, as the passenger sees it.
enum TripStep {
  finding('Finding your chauffeur', "We'll tell you as soon as one is assigned."),
  confirming('Chauffeur assigned', 'Waiting for the chauffeur to confirm.'),
  confirmed('Your chauffeur confirmed', "We'll tell you when they set off."),
  onTheWay('On the way to your pickup', 'Your chauffeur has set off.'),
  arrived('Your chauffeur has arrived', 'Meet them at your pickup spot.'),
  started('Trip started', 'Have a safe ride.');

  const TripStep(this.title, this.text);
  final String title, text;

  static TripStep of(String status, {bool onTheWay = false, Json? live}) => switch (status) {
        'ASSIGNED' => confirming,
        'ACCEPTED' => onTheWay || (live != null && (live.b('onTheWay') || live.s('arriveAt') != null)) ? TripStep.onTheWay : confirmed,
        'DRIVER_ARRIVED' => arrived,
        'STARTED' => started,
        _ => finding,
      };
}

/// The trip's status as a card in the middle of the map. It stays until it is pushed up; the badge in the map's corner
/// brings it back ([open] is kept by LiveTripMap).
class TripStatusPopup extends StatefulWidget {
  const TripStatusPopup({super.key, required this.step, required this.open, required this.onHide, this.detail, required this.room});
  final TripStep step;
  final bool open;
  final VoidCallback onHide;

  /// Time and distance left, instead of the step's own text.
  final String? detail;

  /// The map's size.
  final Size room;

  @override
  State<TripStatusPopup> createState() => _TripStatusPopupState();
}

class _TripStatusPopupState extends State<TripStatusPopup> with SingleTickerProviderStateMixin {
  late final _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 420), reverseDuration: const Duration(milliseconds: 240));
  double _drag = 0;
  bool _dragging = false, _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (widget.open) still(context) ? _a.value = 1 : _a.forward();
  }

  @override
  void didUpdateWidget(covariant TripStatusPopup old) {
    super.didUpdateWidget(old);
    if (old.open == widget.open) return;
    if (widget.open) {
      _drag = 0;
      still(context) ? _a.value = 1 : _a.forward();
    } else {
      still(context) ? _a.value = 0 : _a.reverse();
    }
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  void _dragEnd(DragEndDetails e) {
    final up = _drag < -40 || (e.primaryVelocity ?? 0) < -350;
    setState(() {
      _dragging = false;
      if (!up) _drag = 0;
    });
    if (up) widget.onHide();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _a,
        builder: (context, card) {
          if (_a.isDismissed) return const SizedBox.shrink(); // nothing keeps moving while it is hidden
          final v = _a.value, soft = Curves.easeOutCubic.transform(v);
          return Opacity(
            opacity: soft,
            child: Transform.translate(
              offset: Offset(0, -90 * (1 - soft)),
              child: Transform.scale(scale: 0.86 + 0.14 * (_a.status == AnimationStatus.reverse ? soft : Curves.easeOutBack.transform(v)), child: card),
            ),
          );
        },
        child: IgnorePointer(
          ignoring: !widget.open,
          child: AnimatedContainer(
            duration: Duration(milliseconds: _dragging ? 0 : 220),
            curve: Curves.easeOut,
            transform: Matrix4.translationValues(0, _drag, 0),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: math.max(0, widget.room.width - 24), maxHeight: math.max(0, widget.room.height - 16)),
              // a small map or large text: the whole card gets smaller
              child: FittedBox(fit: BoxFit.scaleDown, child: _card(context)),
            ),
          ),
        ),
      );

  Widget _card(BuildContext context) {
    final step = widget.step;
    return GestureDetector(
      onVerticalDragStart: (_) => setState(() => _dragging = true),
      onVerticalDragUpdate: (e) => setState(() => _drag = math.min(18, _drag + e.delta.dy * (_drag + e.delta.dy > 0 ? 0.3 : 1))),
      onVerticalDragEnd: _dragEnd,
      onVerticalDragCancel: () => setState(() {
        _dragging = false;
        _drag = 0;
      }),
      child: Container(
        width: 312,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), boxShadow: const [BoxShadow(color: Color(0x3310292A), blurRadius: 32, offset: Offset(0, 12))]),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          ExcludeSemantics(child: TripScene(step: step, height: widget.room.height < 300 ? 84 : 132)),
          Padding(padding: const EdgeInsets.fromLTRB(20, 14, 20, 0), child: _Steps(step)),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: Semantics(
              liveRegion: true,
              child: AnimatedSwitcher(
                duration: Duration(milliseconds: still(context) ? 0 : 280),
                child: Column(key: ValueKey(step), children: [
                  Text(step.title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 19, height: 1.25, fontWeight: FontWeight.w600, letterSpacing: -0.2, color: C.ink)),
                  const SizedBox(height: 4),
                  Text(widget.detail ?? step.text, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15, height: 1.35, color: C.muted, fontFeatures: [FontFeature.tabularFigures()])),
                ]),
              ),
            ),
          ),
          Semantics(
            button: true,
            label: 'Hide',
            excludeSemantics: true,
            child: InkWell(
              onTap: widget.onHide,
              child: const SizedBox(
                height: 48,
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Icon(Icons.keyboard_arrow_up_rounded, size: 20, color: C.muted),
                  SizedBox(width: 4),
                  Text('Push up to hide', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: C.muted)),
                ]),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}

/// One bar per step, filled up to this one.
class _Steps extends StatelessWidget {
  const _Steps(this.step);
  final TripStep step;
  @override
  Widget build(BuildContext context) => Row(children: [
        for (final s in TripStep.values) ...[
          if (s.index > 0) const SizedBox(width: 4),
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(9),
              child: ColoredBox(
                color: C.brand100,
                child: TweenAnimationBuilder<double>(
                  tween: Tween(end: s.index <= step.index ? 1 : 0),
                  duration: Duration(milliseconds: still(context) ? 0 : 500),
                  curve: Curves.easeOutCubic,
                  builder: (_, v, _) => Align(alignment: Alignment.centerLeft, widthFactor: 1, child: FractionallySizedBox(widthFactor: v, child: const SizedBox(height: 4, child: ColoredBox(color: C.brand500, child: SizedBox.expand())))),
                ),
              ),
            ),
          ),
        ],
      ]);
}

/// The moving picture of a step: cars driving around the pickup while one is looked for, then the chauffeur's car.
class TripScene extends StatelessWidget {
  const TripScene({super.key, required this.step, required this.height});
  final TripStep step;
  final double height;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: height,
        child: AnimatedSwitcher(
          duration: Duration(milliseconds: still(context) ? 0 : 350),
          child: KeyedSubtree(key: ValueKey(step), child: step == TripStep.finding ? const _SearchScene() : _RoadScene(step)),
        ),
      );
}

// ---- looking for a chauffeur ----

class _SearchScene extends StatelessWidget {
  const _SearchScene();
  @override
  Widget build(BuildContext context) => Stack(fit: StackFit.expand, children: [
        Loop(duration: const Duration(seconds: 12), rest: 0.08, builder: (_, t, _) => CustomPaint(painter: _SearchPainter(t))),
        const Center(child: _Mark(Icons.person_pin_circle_rounded, size: 40)),
      ]);
}

/// Streets from above: cars on their rounds, and a beam from the pickup that lights up each car it passes.
class _SearchPainter extends CustomPainter {
  _SearchPainter(this.t);

  /// 0 → 1; everything ends where it began.
  final double t;

  static const _colors = [C.brand700, C.ink, C.amber500, C.brand500, C.stone400];

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height, mid = size.center(Offset.zero);
    canvas.clipRect(Offset.zero & size); // cars and rings leave at the edge, not over the text
    canvas.drawRect(Offset.zero & size, Paint()..color = C.brand100);
    final ring = Path()..addRRect(RRect.fromRectAndRadius(Rect.fromLTRB(w * 0.17, h * 0.17, w * 0.83, h * 0.83), const Radius.circular(18)));
    final across = Path()
      ..moveTo(-24, h * 0.62)
      ..cubicTo(w * 0.25, h * 0.62, w * 0.3, h * 0.36, w * 0.5, h * 0.36)
      ..cubicTo(w * 0.7, h * 0.36, w * 0.75, h * 0.5, w + 24, h * 0.5);
    final down = Path()
      ..moveTo(w * 0.34, -24)
      ..lineTo(w * 0.34, h + 24);
    final up = Path()
      ..moveTo(w * 0.67, h + 24)
      ..lineTo(w * 0.67, -24);
    final street = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 17;
    for (final p in [ring, across, down, up]) {
      canvas.drawPath(p, street);
    }

    // rings and the beam
    final reach = w * 0.52;
    for (var i = 0; i < 3; i++) {
      final v = (t * 5 + i / 3) % 1;
      canvas.drawCircle(mid, 18 + (reach - 18) * v, Paint()
        ..color = C.brand500.withValues(alpha: 0.5 * (1 - v))
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5);
    }
    final beam = (t * 4 % 1) * 2 * math.pi;
    canvas.save();
    canvas.translate(mid.dx, mid.dy);
    canvas.rotate(beam);
    canvas.drawCircle(Offset.zero, reach, Paint()..shader = SweepGradient(colors: [C.brand500.withValues(alpha: 0), C.brand500.withValues(alpha: 0), C.brand500.withValues(alpha: 0.32)], stops: const [0, 0.78, 1]).createShader(Rect.fromCircle(center: Offset.zero, radius: reach)));
    canvas.restore();

    for (final (i, (path, at)) in [(ring, t * 2), (ring, t * 2 + 0.5), (across, t * 3 + 0.2), (down, t * 2 + 0.55), (up, t * 3 + 0.8)].indexed) {
      final m = path.computeMetrics().first;
      final pos = m.getTangentForOffset(m.length * (at % 1));
      if (pos == null) continue;
      final from = pos.position - mid;
      // just passed by the beam
      final since = (beam - from.direction) % (2 * math.pi);
      if (since < 1.1) {
        canvas.drawCircle(pos.position, 13 + 5 * since, Paint()..color = C.brand500.withValues(alpha: 0.35 * (1 - since / 1.1)));
      }
      _car(canvas, pos.position, math.atan2(pos.vector.dy, pos.vector.dx), _colors[i]);
    }
  }

  /// A small car from above, nose towards [angle].
  void _car(Canvas canvas, Offset at, double angle, Color color) {
    canvas.save();
    canvas.translate(at.dx, at.dy);
    canvas.rotate(angle);
    RRect box(double l, double t, double r, double b, double c) => RRect.fromRectAndRadius(Rect.fromLTRB(l, t, r, b), Radius.circular(c));
    canvas.drawRRect(box(-11, -4.5, 11.5, 7.5, 4), Paint()..color = const Color(0x2610292A));
    canvas.drawRRect(box(-11, -5.5, 11, 5.5, 4), Paint()..color = color);
    final glass = Paint()..color = const Color(0xCCEBF5F4);
    canvas.drawRRect(box(2.2, -4, 5.4, 4, 1.4), glass);
    canvas.drawRRect(box(-7.6, -3.8, -5.6, 3.8, 1), glass);
    final lamp = Paint()..color = const Color(0xFFFFF6D5);
    canvas.drawCircle(const Offset(10, -3.4), 1.2, lamp);
    canvas.drawCircle(const Offset(10, 3.4), 1.2, lamp);
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _SearchPainter old) => old.t != t;
}

// ---- the chauffeur's car ----

class _RoadScene extends StatelessWidget {
  const _RoadScene(this.step);
  final TripStep step;

  static const _carW = 104.0, _carH = _carW * 108 / 240;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final w = box.maxWidth, h = box.maxHeight, road = h * 0.26;
        final drives = step == TripStep.onTheWay || step == TripStep.started;
        final stopX = switch (step) {
          TripStep.arrived => w * 0.26,
          TripStep.onTheWay || TripStep.started => w * 0.2,
          _ => (w - _carW) / 2,
        };
        // the car comes in from the left once, then stays (and the street moves instead)
        return TweenAnimationBuilder<double>(
          tween: Tween(begin: still(context) ? 1 : 0, end: 1),
          duration: const Duration(milliseconds: 1300),
          builder: (context, a, _) {
            final come = Curves.easeOutCubic.transform(a), pop = Curves.easeOutBack.transform(((a - 0.6) / 0.4).clamp(0, 1));
            return Loop(
              duration: const Duration(seconds: 6),
              builder: (_, t, car) {
                final beat = math.sin(t * 2 * math.pi * 4);
                return Stack(clipBehavior: Clip.hardEdge, children: [
                  Positioned.fill(child: CustomPaint(painter: _RoadPainter(t: drives ? t : 0, road: road))),
                  if (step == TripStep.arrived) Positioned(left: w * 0.76 - 30, bottom: road - 12, width: 60, height: 20, child: CustomPaint(painter: _Ripple(t * 4 % 1))),
                  Positioned(left: -_carW + (stopX + _carW) * come, bottom: road * 0.42 + (drives ? 1.2 * math.sin(t * 2 * math.pi * 12).abs() : 0), width: _carW, height: _carH, child: car!),
                  if (drives) Positioned(right: w * 0.08, bottom: road + 3 * beat.abs(), child: Transform.scale(scale: pop, alignment: Alignment.bottomCenter, child: _Mark(step == TripStep.started ? Icons.flag_rounded : Icons.person_pin_circle_rounded, size: 34))),
                  if (step == TripStep.arrived) Positioned(left: w * 0.76 - 19, bottom: road + 5 * beat.abs(), child: Transform.scale(scale: pop, alignment: Alignment.bottomCenter, child: const _Mark(Icons.person_pin_circle_rounded, size: 38))),
                  if (step == TripStep.confirming) Positioned(left: 0, right: 0, top: h * 0.12, child: Center(child: Transform.scale(scale: pop, child: _Dots(t)))),
                  if (step == TripStep.confirmed) Positioned(left: 0, right: 0, top: h * 0.08, child: Center(child: Transform.scale(scale: pop, child: _Mark(Icons.check_rounded, size: math.min(34, h * 0.32), color: C.emerald600)))),
                ]);
              },
              child: SvgPicture.asset('assets/svg/car_business.svg', width: _carW),
            );
          },
        );
      });
}

/// Houses going by behind a road.
class _RoadPainter extends CustomPainter {
  _RoadPainter({required this.t, required this.road});
  final double t, road;

  static const _houses = [(0.0, 26.0, 0.34), (30.0, 20.0, 0.52), (54.0, 34.0, 0.26), (96.0, 18.0, 0.6), (118.0, 30.0, 0.4)];
  static const _every = 156.0;

  @override
  void paint(Canvas canvas, Size size) {
    final ground = size.height - road;
    canvas.drawRect(Offset.zero & size, Paint()..shader = const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [C.brand50, C.sandLight]).createShader(Offset.zero & size));
    final house = Paint()..color = C.brand200.withValues(alpha: 0.7);
    for (double x = -_every * (t * 2 % 1); x < size.width; x += _every) {
      for (final (dx, w, tall) in _houses) {
        canvas.drawRRect(RRect.fromRectAndCorners(Rect.fromLTRB(x + dx, ground - ground * tall, x + dx + w, ground), topLeft: const Radius.circular(3), topRight: const Radius.circular(3)), house);
      }
    }
    canvas.drawRect(Rect.fromLTRB(0, ground, size.width, size.height), Paint()..color = C.brand800);
    final dash = Paint()
      ..color = C.sand
      ..strokeWidth = 2;
    for (double x = -36 * (t * 24 % 1); x < size.width; x += 36) {
      canvas.drawLine(Offset(x, size.height - road * 0.3), Offset(x + 20, size.height - road * 0.3), dash);
    }
  }

  @override
  bool shouldRepaint(covariant _RoadPainter old) => old.t != t || old.road != road;
}

/// Flat rings on the ground under the pickup.
class _Ripple extends CustomPainter {
  _Ripple(this.t);
  final double t;
  @override
  void paint(Canvas canvas, Size size) {
    for (final p in const [0.0, 0.5]) {
      final v = (t + p) % 1;
      canvas.drawOval(Rect.fromCenter(center: size.center(Offset.zero), width: size.width * v, height: size.height * v), Paint()..color = C.brand500.withValues(alpha: 0.55 * (1 - v)));
    }
  }

  @override
  bool shouldRepaint(covariant _Ripple old) => old.t != t;
}

/// Three dots that hop one after the other: waiting for an answer.
class _Dots extends StatelessWidget {
  const _Dots(this.t);
  final double t;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99), boxShadow: const [BoxShadow(color: Color(0x2210292A), blurRadius: 8, offset: Offset(0, 2))]),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          for (var i = 0; i < 3; i++)
            Transform.translate(
              offset: Offset(0, -4 * math.max(0, math.sin((t * 5 - i * 0.15) * 2 * math.pi))),
              child: Container(width: 7, height: 7, margin: EdgeInsets.only(left: i == 0 ? 0 : 5), decoration: const BoxDecoration(color: C.brand500, shape: BoxShape.circle)),
            ),
        ]),
      );
}

/// A white icon on a round coloured disc with a white edge.
class _Mark extends StatelessWidget {
  const _Mark(this.icon, {required this.size, this.color = C.brand600});
  final IconData icon;
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: color, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2.5), boxShadow: const [BoxShadow(color: Color(0x3310292A), blurRadius: 8, offset: Offset(0, 3))]),
        child: Icon(icon, size: size * 0.55, color: Colors.white),
      );
}
