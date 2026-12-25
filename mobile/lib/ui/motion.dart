import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'theme.dart';

/// All movement in the app: how pages change, how a page's content comes in, how icons move, how buttons press.
/// Everything here stands still when the phone asks for less motion (Android "Remove animations", iOS "Reduce Motion").
bool still(BuildContext context) => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// Quick start, soft landing.
const _ease = Cubic(0.2, 0.8, 0.2, 1);

// ---- pages ----

enum PageMove {
  /// Between the tabs: the bars stay where they are, only the content between them changes (see [TabMove]).
  tab,

  /// A task that opens over the page (booking): comes up from below.
  up,

  /// Welcome, log in and join share one background: they fade into each other.
  fade,
}

/// A page that comes in with [move]. Pages without one slide in from the right ([SlideTransitions]).
Page<void> motionPage(GoRouterState state, PageMove move, Widget child) {
  final name = state.name ?? state.path;
  // keeps the swipe from the left edge that goes back
  if (move != PageMove.tab && defaultTargetPlatform == TargetPlatform.iOS) return MaterialPage(key: state.pageKey, name: name, child: child);
  return CustomTransitionPage(
    key: state.pageKey,
    name: name,
    transitionDuration: Duration(milliseconds: move == PageMove.up ? 360 : 300),
    reverseTransitionDuration: const Duration(milliseconds: 240),
    transitionsBuilder: (context, animation, secondary, child) => _Behind(
      cover: secondary,
      child: still(context)
          ? FadeTransition(opacity: animation, child: child)
          : switch (move) {
              PageMove.tab => TabMove(animation: animation, child: child),
              PageMove.fade => FadeTransition(opacity: animation.drive(CurveTween(curve: Curves.easeInOut)), child: child),
              PageMove.up => _Enter(animation: animation, from: const Offset(0, 0.12), child: child),
            },
    ),
    child: child,
  );
}

/// Opening something: it slides in from the right while the page behind steps back a little.
class SlideTransitions extends PageTransitionsBuilder {
  const SlideTransitions();

  @override
  Duration get transitionDuration => const Duration(milliseconds: 340);
  @override
  Duration get reverseTransitionDuration => const Duration(milliseconds: 260);

  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) => _Behind(
        cover: secondaryAnimation,
        child: still(context) ? FadeTransition(opacity: animation, child: child) : _Enter(animation: animation, from: const Offset(0.24, 0), child: child),
      );
}

/// Slides in from [from] (a part of the page's size) and is fully visible halfway.
class _Enter extends StatelessWidget {
  const _Enter({required this.animation, required this.from, required this.child});
  final Animation<double> animation;
  final Offset from;
  final Widget child;
  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: animation.drive(CurveTween(curve: const Interval(0, 0.5, curve: Curves.easeOut))),
        child: SlideTransition(position: animation.drive(CurveTween(curve: _ease)).drive(Tween(begin: from, end: Offset.zero)), child: child),
      );
}

/// The page that is being covered: a little smaller, on the app's background colour.
class _Behind extends StatelessWidget {
  const _Behind({required this.cover, required this.child});
  final Animation<double> cover;
  final Widget child;
  @override
  Widget build(BuildContext context) => still(context)
      ? child
      : ColoredBox(
          color: C.cream,
          child: ScaleTransition(scale: cover.drive(CurveTween(curve: _ease)).drive(Tween(begin: 1, end: 0.96)), child: child),
        );
}

/// Hands the tab change to the frame around the tabs (AppShell), which moves only its content.
class TabMove extends InheritedWidget {
  const TabMove({super.key, required this.animation, required super.child});
  final Animation<double> animation;
  static Animation<double>? of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<TabMove>()?.animation;
  @override
  bool updateShouldNotify(TabMove old) => old.animation != animation;
}

// ---- content of a page ----

/// Brings a page's blocks in one after the other, once. Put it around the list and pass the blocks through [items].
/// Blocks that are built later (scrolled to, or new after a reload) are simply there.
class Entrance extends StatefulWidget {
  const Entrance({super.key, required this.child});
  final Widget child;

  static List<Widget> items(List<Widget> children, {int from = 0}) {
    var i = from;
    return [
      for (final w in children)
        if (w is SizedBox && w.child == null) w else _EntranceItem(key: w.key is LocalKey ? w.key : null, index: i++, child: w),
    ];
  }

  @override
  State<Entrance> createState() => _EntranceState();
}

class _EntranceState extends State<Entrance> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 700));
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (still(context)) {
      _a.value = 1;
    } else if (!_started) {
      _a.forward();
    }
    _started = true;
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _EntranceScope(animation: _a, child: widget.child);
}

class _EntranceScope extends InheritedWidget {
  const _EntranceScope({required this.animation, required super.child});
  final Animation<double> animation;
  static Animation<double>? of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<_EntranceScope>()?.animation;
  @override
  bool updateShouldNotify(_EntranceScope old) => old.animation != animation;
}

class _EntranceItem extends StatelessWidget {
  const _EntranceItem({super.key, required this.index, required this.child});
  final int index;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final a = _EntranceScope.of(context);
    if (a == null) return child;
    final start = math.min(index, 7) * 0.07;
    final v = a.drive(CurveTween(curve: Interval(start, start + 0.5, curve: _ease)));
    return FadeTransition(
      opacity: v,
      child: AnimatedBuilder(animation: v, builder: (_, child) => Transform.translate(offset: Offset(0, 18 * (1 - v.value)), child: child), child: child),
    );
  }
}

// ---- icons ----

/// What an icon does when it appears: a car drives in, a pin drops, a clock turns…
enum IconMove { pop, drive, drop, turn, ring, fly, tilt }

IconMove iconMove(IconData i) {
  if (i == Icons.directions_car_outlined || i == Icons.directions_car_rounded || i == Icons.directions_bus_outlined || i == Icons.train_outlined || i == Icons.directions_boat_outlined) return IconMove.drive;
  if (i == Icons.location_on_outlined || i == Icons.location_on_rounded || i == Icons.add_location_alt_outlined || i == Icons.flag_outlined) return IconMove.drop;
  if (i == Icons.schedule_rounded || i == Icons.history_rounded || i == Icons.more_time_rounded || i == Icons.trip_origin_rounded || i == Icons.my_location_rounded) return IconMove.turn;
  if (i == Icons.notifications_none_rounded || i == Icons.notifications_active_outlined || i == Icons.phone_outlined || i == Icons.warning_amber_rounded) return IconMove.ring;
  if (i == Icons.flight_rounded || i == Icons.navigation_outlined || i == Icons.navigation_rounded) return IconMove.fly;
  if (i == Icons.receipt_long_outlined || i == Icons.receipt_long_rounded || i == Icons.route_outlined || i == Icons.search_rounded || i == Icons.support_agent_rounded) return IconMove.tilt;
  return IconMove.pop;
}

/// An icon that makes its [move] when it appears, when it changes, and each time [replay] changes.
class MotionIcon extends StatefulWidget {
  const MotionIcon(this.icon, {super.key, this.size, this.color, this.move, this.delay = 0, this.replay, this.onAppear = true, this.fadeIn = true});
  final IconData icon;
  final double? size;
  final Color? color;
  final IconMove? move;

  /// Milliseconds to wait when it appears.
  final int delay;
  final Object? replay;

  /// False: already there with the page, moves only on a change.
  final bool onAppear;

  /// False: visible from the start (the tab icons, which were already on screen).
  final bool fadeIn;

  @override
  State<MotionIcon> createState() => _MotionIconState();
}

class _MotionIconState extends State<MotionIcon> with SingleTickerProviderStateMixin {
  static const _ms = 520;
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(milliseconds: _ms), value: 1);
  double _start = 0;
  bool _seen = false, _appearing = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_seen) return;
    _seen = true;
    // scrolled into view on a page that has already come in: no show
    final page = _EntranceScope.of(context);
    if (!widget.onAppear || still(context) || (page != null && page.isCompleted)) return;
    _appearing = widget.fadeIn;
    final delay = widget.delay + (page == null ? 0 : 120);
    _start = delay / (delay + _ms);
    _a.duration = Duration(milliseconds: delay + _ms);
    _a.forward(from: 0);
  }

  @override
  void didUpdateWidget(MotionIcon old) {
    super.didUpdateWidget(old);
    if ((old.icon == widget.icon && old.replay == widget.replay) || still(context)) return;
    _appearing = false;
    _start = 0;
    _a.duration = const Duration(milliseconds: _ms);
    _a.forward(from: 0);
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.size ?? IconTheme.of(context).size ?? 24;
    final move = widget.move ?? iconMove(widget.icon);
    return AnimatedBuilder(
      animation: _a,
      child: Icon(widget.icon, size: widget.size, color: widget.color),
      builder: (_, child) {
        final t = ((_a.value - _start) / (1 - _start)).clamp(0.0, 1.0);
        return Opacity(
          opacity: _appearing ? (t * 3).clamp(0.0, 1.0) : 1,
          child: Transform(alignment: Alignment.center, transform: _at(move, t, s), child: child),
        );
      },
    );
  }

  /// Where the icon is at [t]; at 1 it is always in its place.
  static Matrix4 _at(IconMove move, double t, double s) {
    if (t >= 1) return Matrix4.identity();
    final soft = 1 - Curves.easeOutCubic.transform(t);
    final back = 1 - Curves.easeOutBack.transform(t);
    final swing = math.sin(t * math.pi * 5) * (1 - t);
    return switch (move) {
      IconMove.pop => Matrix4.diagonal3Values(1 - 0.45 * back, 1 - 0.45 * back, 1),
      IconMove.drive => Matrix4.translationValues(-0.7 * s * back, 0, 0),
      IconMove.drop => Matrix4.translationValues(0, -0.6 * s * (1 - Curves.bounceOut.transform(t)), 0),
      IconMove.turn => Matrix4.rotationZ(-math.pi * soft),
      IconMove.ring => Matrix4.rotationZ(0.35 * swing),
      IconMove.fly => Matrix4.translationValues(-0.5 * s * soft, 0.5 * s * soft, 0),
      IconMove.tilt => Matrix4.rotationZ(0.22 * swing)..multiply(Matrix4.diagonal3Values(1 - 0.25 * back, 1 - 0.25 * back, 1)),
    };
  }
}

/// Swaps one icon for another (sound on / off): the old one shrinks away, the new one grows in.
class SwapIcon extends StatelessWidget {
  const SwapIcon(this.icon, {super.key, this.size, this.color});
  final IconData icon;
  final double? size;
  final Color? color;
  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
        duration: Duration(milliseconds: still(context) ? 0 : 220),
        transitionBuilder: (child, a) => ScaleTransition(scale: a, child: FadeTransition(opacity: a, child: child)),
        child: Icon(icon, key: ValueKey(icon), size: size, color: color),
      );
}

// ---- touch and waiting ----

/// Gives in a little under the finger. The button inside keeps its own tap.
class Pressable extends StatefulWidget {
  const Pressable({super.key, required this.child, this.enabled = true, this.scale = 0.97});
  final Widget child;
  final bool enabled;
  final double scale;
  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  Offset? _down;

  void _set(Offset? p) {
    if ((_down == null) != (p == null)) setState(() => _down = p);
  }

  @override
  Widget build(BuildContext context) => Listener(
        onPointerDown: widget.enabled ? (e) => _set(e.position) : null,
        onPointerUp: (_) => _set(null),
        onPointerCancel: (_) => _set(null),
        // the finger is scrolling, not pressing
        onPointerMove: (e) {
          if (_down != null && (e.position - _down!).distance > 12) _set(null);
        },
        child: AnimatedScale(
          scale: _down != null && widget.enabled && !still(context) ? widget.scale : 1,
          duration: const Duration(milliseconds: 120),
          curve: Curves.easeOut,
          child: widget.child,
        ),
      );
}

/// Something that keeps moving: [builder] gets 0 → 1 again and again. With less motion it stays at [rest].
class Loop extends StatefulWidget {
  const Loop({super.key, required this.duration, required this.builder, this.reverse = false, this.rest = 0, this.child});
  final Duration duration;
  final bool reverse;
  final double rest;
  final Widget? child;
  final Widget Function(BuildContext context, double t, Widget? child) builder;
  @override
  State<Loop> createState() => _LoopState();
}

class _LoopState extends State<Loop> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: widget.duration);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (still(context)) {
      _a.stop();
      _a.value = widget.rest;
    } else if (!_a.isAnimating) {
      _a.repeat(reverse: widget.reverse);
    }
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(child: AnimatedBuilder(animation: _a, builder: (c, child) => widget.builder(c, _a.value, child), child: widget.child));
}

/// Rings that spread out from [child] while the app is looking for something.
class Searching extends StatelessWidget {
  const Searching({super.key, required this.size, required this.child, this.color = C.brand500});
  final double size;
  final Widget child;
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: size,
        height: size,
        child: Stack(clipBehavior: Clip.none, fit: StackFit.expand, children: [
          Loop(
            duration: const Duration(milliseconds: 2200),
            builder: (_, t, _) => CustomPaint(painter: _Rings(t, color)),
          ),
          child,
        ]),
      );
}

class _Rings extends CustomPainter {
  _Rings(this.t, this.color);
  final double t;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    for (final phase in const [0.0, 0.5]) {
      final v = (t + phase) % 1;
      canvas.drawCircle(size.center(Offset.zero), size.width / 2 * (1 + 0.4 * v), Paint()..color = color.withValues(alpha: 0.28 * (1 - v)));
    }
  }

  @override
  bool shouldRepaint(covariant _Rings old) => old.t != t || old.color != color;
}
