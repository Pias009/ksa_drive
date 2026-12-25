import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../ui/motion.dart';
import '../ui/theme.dart';
import 'map_credit.dart';

/// The opening screen: the logo's road draws itself while the app starts ([boot]), then the app fades in.
/// Android shows the same road, still and faint, from the tap on the icon until this is on screen
/// (res/drawable/splash_road.xml: same place, same size, same colour).
class Splash extends StatefulWidget {
  const Splash({super.key, required this.boot, required this.child, this.onOpen});
  final Future<void> boot;
  final Widget child;

  /// Once, when the app behind the opening screen is built.
  final VoidCallback? onOpen;

  /// Long enough to see the logo finish, also when everything is ready at once.
  static const shortest = Duration(milliseconds: 1700);

  @override
  State<Splash> createState() => _SplashState();
}

class _SplashState extends State<Splash> with TickerProviderStateMixin {
  late final AnimationController _draw = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300));
  late final AnimationController _leave = AnimationController(vsync: this, duration: const Duration(milliseconds: 360));
  bool _booted = false, _gone = false;

  @override
  void initState() {
    super.initState();
    _run();
  }

  Future<void> _run() async {
    final seen = Future<void>.delayed(Splash.shortest);
    try {
      await widget.boot;
    } catch (e) {
      debugPrint('Start: $e');
    }
    if (!mounted) return;
    // the first page loads behind the logo
    setState(() => _booted = true);
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.onOpen?.call());
    await seen;
    if (!mounted) return;
    await _leave.forward();
    if (mounted) setState(() => _gone = true);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (still(context)) {
      _draw.value = 1;
    } else if (_draw.isDismissed) {
      _draw.forward();
    }
  }

  @override
  void dispose() {
    _draw.dispose();
    _leave.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(fit: StackFit.expand, children: [
        if (_booted) KeyedSubtree(key: const ValueKey('app'), child: widget.child),
        if (!_gone)
          FadeTransition(
            key: const ValueKey('splash'),
            opacity: _leave.drive(CurveTween(curve: Curves.easeIn)).drive(Tween(begin: 1, end: 0)),
            child: AbsorbPointer(child: _screen(context)),
          ),
      ]);

  Widget _screen(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent, systemNavigationBarColor: Colors.transparent),
        child: Semantics(
          label: 'goti is opening',
          excludeSemantics: true,
          child: Material(
            color: C.brand600,
            child: Stack(alignment: Alignment.center, children: [
              ScaleTransition(
                scale: _leave.drive(CurveTween(curve: Curves.easeIn)).drive(Tween(begin: 1, end: 1.12)),
                child: Loop(
                  duration: const Duration(milliseconds: 1500),
                  builder: (_, t, _) => AnimatedBuilder(
                    animation: _draw,
                    builder: (_, _) => CustomPaint(size: const Size.square(LogoRoad.size), painter: LogoRoad(drawn: _draw.value, light: t)),
                  ),
                ),
              ),
              // under the road, which stays exactly in the middle like Android's own picture
              Transform.translate(
                offset: const Offset(0, LogoRoad.size / 2 + 34),
                child: AnimatedBuilder(
                  animation: _draw,
                  builder: (_, child) {
                    final v = const Interval(0.5, 1, curve: Curves.easeOutCubic).transform(_draw.value);
                    return Opacity(opacity: v, child: Transform.translate(offset: Offset(0, 14 * (1 - v)), child: child));
                  },
                  child: const Text('goti', textScaler: TextScaler.noScaling, style: TextStyle(fontSize: 44, height: 1, fontWeight: FontWeight.w600, letterSpacing: -1.2, color: Colors.white)),
                ),
              ),
              Positioned(left: 24, right: 24, bottom: 20 + MediaQuery.paddingOf(context).bottom, child: const MapCredit(light: true)),
            ]),
          ),
        ),
      );
}

/// The road of the logo (assets/svg/logo_mark.svg). [drawn] 0 → 1: the road is drawn up to its arrow; after that a
/// [light] (0 → 1, again and again) drives along it for as long as the app is still loading.
class LogoRoad extends CustomPainter {
  const LogoRoad({required this.drawn, required this.light});
  final double drawn, light;
  static const size = 132.0;

  static final _road = Path()
    ..moveTo(14, 84)
    ..cubicTo(34, 78, 52, 70, 50, 60)
    ..cubicTo(48, 50, 30, 50, 32, 40)
    ..cubicTo(34, 28, 56, 26, 74, 26);
  static final _arrow = Path()
    ..moveTo(72, 18)
    ..lineTo(86, 26)
    ..lineTo(72, 34)
    ..close();
  static final _line = _road.computeMetrics().first;

  @override
  void paint(Canvas canvas, Size s) {
    canvas.scale(s.width / 100);
    Paint stroke(Color c, double w) => Paint()
      ..color = c
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    canvas.drawPath(_road, stroke(const Color(0xFF3C8385), 9));
    final road = Curves.easeInOutCubic.transform((drawn / 0.8).clamp(0.0, 1.0));
    final end = _line.length * road;
    if (road > 0) {
      final part = _line.extractPath(0, end);
      canvas.drawPath(part, stroke(Colors.white, 9));
      canvas.drawPath(part, stroke(C.brand600, 2.2));
    }
    // the arrow pops out at the end of the road
    final tip = Curves.easeOutBack.transform(((drawn - 0.74) / 0.26).clamp(0.0, 1.0));
    if (tip > 0) {
      canvas.save();
      canvas.translate(74, 26);
      canvas.scale(tip);
      canvas.translate(-74, -26);
      canvas.drawPath(_arrow, Paint()..color = Colors.white);
      canvas.drawPath(_arrow, stroke(Colors.white, 2));
      canvas.restore();
    }
    if (drawn < 1) {
      final at = _line.getTangentForOffset(end)?.position;
      if (at != null && road > 0 && road < 1) canvas.drawCircle(at, 3.4, Paint()..color = C.sand);
    } else {
      final head = _line.length * 1.3 * light;
      final from = math.max(0.0, head - _line.length * 0.3), to = math.min(_line.length, head);
      if (to > from) canvas.drawPath(_line.extractPath(from, to), stroke(C.sand, 3.4));
    }
  }

  @override
  bool shouldRepaint(covariant LogoRoad old) => old.drawn != drawn || old.light != light;
}
