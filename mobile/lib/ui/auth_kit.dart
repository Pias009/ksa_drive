import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'icons.dart' as ic;
import 'theme.dart';
import 'widgets.dart';

/// The join / log-in frame (components/AuthShell.tsx): drifting colour, a road with a car passing along the bottom,
/// the logo, and one card that rises in.
class AuthShell extends StatelessWidget {
  const AuthShell({super.key, required this.title, this.sub, required this.child, this.footer, this.step, this.onLogo});
  final String title;
  final String? sub;
  final Widget child;
  final Widget? footer;
  final Widget? step;
  final VoidCallback? onLogo;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: C.cream,
      body: Stack(fit: StackFit.expand, children: [
        const Positioned.fill(child: AuthBackdrop()),
        SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 96),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 448),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Semantics(button: onLogo != null, label: 'goti, back to the start', excludeSemantics: true, child: GestureDetector(onTap: onLogo, behavior: HitTestBehavior.opaque, child: const SizedBox(height: 48, child: Align(alignment: Alignment.centerLeft, widthFactor: 1, child: Logo())))),
                    const Spacer(),
                    ?step,
                  ]),
                  const SizedBox(height: 24),
                  Rise(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(28),
                      child: BackdropFilter(
                        filter: ui.ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                        child: Container(
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.8),
                            borderRadius: BorderRadius.circular(28),
                            border: Border.all(color: Colors.white),
                          ),
                          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                            Text(title, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: C.ink)),
                            if (sub != null) ...[const SizedBox(height: 4), Text(sub!, style: const TextStyle(fontSize: 14, color: C.muted))],
                            const SizedBox(height: 20),
                            child,
                          ]),
                        ),
                      ),
                    ),
                  ),
                  if (footer != null) ...[const SizedBox(height: 20), footer!],
                ]),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}

/// Fades and lifts its child in once (the card / form rows rising in).
class Rise extends StatelessWidget {
  const Rise({super.key, required this.child, this.delay = 0});
  final Widget child;
  final int delay;
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: Duration(milliseconds: 550 + delay),
        curve: Interval(delay / (550 + delay), 1, curve: const Cubic(0.2, 0.8, 0.2, 1)),
        builder: (context, v, c) => Opacity(opacity: v, child: Transform.translate(offset: Offset(0, 14 * (1 - v)), child: c)),
        child: child,
      );
}

/// Colour that drifts, and a road at the bottom with a car always passing through.
class AuthBackdrop extends StatefulWidget {
  const AuthBackdrop({super.key});
  @override
  State<AuthBackdrop> createState() => _AuthBackdropState();
}

class _AuthBackdropState extends State<AuthBackdrop> with TickerProviderStateMixin {
  late final AnimationController _drift = AnimationController(vsync: this, duration: const Duration(seconds: 18))..repeat(reverse: true);
  late final AnimationController _car = AnimationController(vsync: this, duration: const Duration(seconds: 11))..repeat();
  late final AnimationController _dash = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat();

  @override
  void dispose() {
    _drift.dispose();
    _car.dispose();
    _dash.dispose();
    super.dispose();
  }

  Widget _blob(double size, Color color, double phase) => AnimatedBuilder(
        animation: _drift,
        builder: (context, _) {
          final t = (_drift.value + phase) % 1.0;
          final dx = t < 0.5 ? 96 * t : 48 - 84 * (t - 0.5) * 2 / 2;
          final dy = t < 0.5 ? -72 * t : -36 + 60 * (t - 0.5);
          final s = t < 0.5 ? 1 + 0.24 * t : 1.12 - 0.36 * (t - 0.5);
          return Transform.translate(
            offset: Offset(dx, dy),
            child: Transform.scale(
              scale: s,
              child: ImageFiltered(
                imageFilter: ui.ImageFilter.blur(sigmaX: 50, sigmaY: 50),
                child: Container(width: size, height: size, decoration: BoxDecoration(color: color.withValues(alpha: 0.7), shape: BoxShape.circle)),
              ),
            ),
          );
        },
      );

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: LayoutBuilder(builder: (context, box) {
        final w = box.maxWidth, h = box.maxHeight;
        return Stack(clipBehavior: Clip.hardEdge, children: [
          Positioned(left: -96, top: -96, child: _blob(320, C.brand200, 0)),
          Positioned(right: -80, top: h / 3, child: _blob(288, C.sand, 0.33)),
          Positioned(left: w / 4, bottom: 40, child: _blob(256, C.brand100, 0.61)),
          Positioned(left: 0, right: 0, bottom: 0, height: 64, child: Container(color: C.brand800)),
          Positioned(
            left: 0,
            right: 0,
            bottom: 30,
            height: 2,
            child: AnimatedBuilder(animation: _dash, builder: (context, _) => CustomPaint(painter: _DashLine(_dash.value))),
          ),
          AnimatedBuilder(
            animation: _car,
            builder: (context, _) => Positioned(
              bottom: 12,
              left: -72 + (w + 144) * _car.value,
              child: Container(
                width: 64,
                height: 36,
                decoration: BoxDecoration(color: C.sand, borderRadius: BorderRadius.circular(12), boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 10, offset: Offset(0, 4))]),
                child: const Icon(Icons.directions_car_rounded, color: C.brand800, size: 24),
              ),
            ),
          ),
        ]);
      }),
    );
  }
}

class _DashLine extends CustomPainter {
  _DashLine(this.t);
  final double t;
  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = C.sand
      ..strokeWidth = 2;
    for (double x = -32 + 32 * t; x < size.width; x += 32) {
      canvas.drawLine(Offset(x, 1), Offset(x + 18, 1), p);
    }
  }

  @override
  bool shouldRepaint(covariant _DashLine old) => old.t != t;
}

/// Input with its label inside the box that floats up when focused or filled (components/auth/FloatField.tsx).
class FloatField extends StatefulWidget {
  const FloatField({
    super.key,
    required this.controller,
    required this.label,
    this.icon,
    this.lead,
    this.trailing,
    this.keyboardType,
    this.obscure = false,
    this.autofillHints,
    this.onChanged,
    this.maxLength,
    this.readOnly = false,
    this.onTap,
    this.textInputAction = TextInputAction.next,
    this.onSubmitted,
  });
  final TextEditingController controller;
  final String label;
  final String? icon;
  final String? lead;
  final Widget? trailing;
  final TextInputType? keyboardType;
  final bool obscure;
  final Iterable<String>? autofillHints;
  final ValueChanged<String>? onChanged;
  final int? maxLength;
  final bool readOnly;
  final VoidCallback? onTap;
  final TextInputAction textInputAction;
  final ValueChanged<String>? onSubmitted;

  @override
  State<FloatField> createState() => _FloatFieldState();
}

class _FloatFieldState extends State<FloatField> {
  final _focus = FocusNode();
  @override
  void initState() {
    super.initState();
    _focus.addListener(() => setState(() {}));
    widget.controller.addListener(_changed);
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    widget.controller.removeListener(_changed);
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final focused = _focus.hasFocus;
    final floated = focused || widget.controller.text.isNotEmpty;
    final left = widget.lead != null ? 76.0 : (widget.icon != null ? 44.0 : 16.0);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 150),
      height: 56,
      decoration: BoxDecoration(
        color: focused ? Colors.white : Colors.white.withValues(alpha: 0.9),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: focused ? C.brand400 : C.line),
        boxShadow: focused ? const [BoxShadow(color: C.brand100, spreadRadius: 4)] : null,
      ),
      child: Stack(children: [
        if (widget.lead != null)
          Positioned(
            left: 8,
            top: 8,
            bottom: 8,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: focused ? C.brand100 : C.brand50, borderRadius: BorderRadius.circular(12)),
              child: Text(widget.lead!, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand700)),
            ),
          )
        else if (widget.icon != null)
          Positioned(left: 14, top: 0, bottom: 0, child: Icon(ic.icon(widget.icon!), size: 19, color: focused ? C.brand600 : C.muted)),
        AnimatedPositioned(
          duration: const Duration(milliseconds: 200),
          left: left,
          right: 12,
          top: floated ? 7 : 17,
          child: IgnorePointer(
            child: AnimatedDefaultTextStyle(
              duration: const Duration(milliseconds: 200),
              style: TextStyle(fontSize: floated ? 12 : 15, fontWeight: floated ? FontWeight.w500 : FontWeight.w400, color: focused ? C.brand700 : C.muted, fontFamily: DefaultTextStyle.of(context).style.fontFamily),
              child: Text(widget.label, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
          ),
        ),
        Positioned(
          left: left,
          right: widget.trailing != null ? 52 : 16,
          top: 22,
          bottom: 0,
          child: TextField(
            controller: widget.controller,
            focusNode: _focus,
            keyboardType: widget.keyboardType,
            obscureText: widget.obscure,
            autofillHints: widget.autofillHints,
            onChanged: widget.onChanged,
            maxLength: widget.maxLength,
            readOnly: widget.readOnly,
            onTap: widget.onTap,
            textInputAction: widget.textInputAction,
            onSubmitted: widget.onSubmitted,
            style: const TextStyle(fontSize: 15, color: C.ink),
            decoration: const InputDecoration(
              isCollapsed: true,
              filled: false,
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              counterText: '',
              contentPadding: EdgeInsets.only(top: 4, bottom: 8),
            ),
          ),
        ),
        if (widget.trailing != null) Positioned(right: 6, top: 0, bottom: 0, child: Center(child: widget.trailing!)),
      ]),
    );
  }
}

/// A list picker in the same box (FloatSelect): label always floated.
class FloatSelect<T> extends StatelessWidget {
  const FloatSelect({super.key, required this.label, this.icon, required this.value, required this.items, required this.onChanged, this.hint = 'Choose'});
  final String label;
  final String? icon;
  final T? value;
  final List<(T, String)> items;
  final ValueChanged<T> onChanged;
  final String hint;

  @override
  Widget build(BuildContext context) {
    String? current;
    for (final it in items) {
      if (it.$1 == value) current = it.$2;
    }
    return Material(
      color: Colors.white.withValues(alpha: 0.9),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: C.line)),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () async {
          final picked = await showModalBottomSheet<T>(
            context: context,
            backgroundColor: Colors.white,
            isScrollControlled: true,
            useSafeArea: true,
            shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
            builder: (c) => ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(c).height * 0.7),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Padding(padding: const EdgeInsets.fromLTRB(20, 18, 20, 8), child: Text(label, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
                Flexible(
                  child: ListView(shrinkWrap: true, children: [
                    for (final it in items)
                      ListTile(
                        title: Text(it.$2),
                        trailing: it.$1 == value ? const Icon(Icons.check_rounded, color: C.brand600) : null,
                        onTap: () => Navigator.of(c).pop(it.$1),
                      ),
                  ]),
                ),
              ]),
            ),
          );
          if (picked != null) onChanged(picked);
        },
        child: Container(
          constraints: const BoxConstraints(minHeight: 56),
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(children: [
            SizedBox(width: icon != null ? 44 : 16, child: icon != null ? Icon(_icon(icon!), size: 19, color: C.muted) : null),
            Expanded(
              child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.muted)),
                const SizedBox(height: 2),
                Text(current ?? hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15, color: current == null ? C.muted : C.ink)),
              ]),
            ),
            const Padding(padding: EdgeInsets.only(right: 14), child: Icon(Icons.keyboard_arrow_down_rounded, size: 22, color: C.muted)),
          ]),
        ),
      ),
    );
  }

  IconData _icon(String n) => ic.icon(n);
}

/// 0–4: length, then a mix of cases, digits and symbols (components/AccountForm.tsx).
int passwordStrength(String pw) {
  if (pw.length < 8) return pw.isEmpty ? 0 : 1;
  final kinds = [RegExp('[a-z]'), RegExp('[A-Z]'), RegExp(r'\d'), RegExp('[^A-Za-z0-9]')].where((r) => r.hasMatch(pw)).length;
  final s = 1 + (pw.length >= 12 ? 1 : 0) + (kinds >= 3 ? 2 : (kinds >= 2 ? 1 : 0));
  return s > 4 ? 4 : s;
}

const _strengthTone = [C.line, C.rose500, C.amber500, C.brand400, C.emerald500];

/// Password with show/hide and a strength meter.
class PasswordField extends StatefulWidget {
  const PasswordField({super.key, required this.controller, this.label = 'Password', this.meter = true, this.autofill = AutofillHints.newPassword});
  final TextEditingController controller;
  final String label;
  final bool meter;
  final String autofill;
  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _show = false;
  int _score = 0;
  @override
  Widget build(BuildContext context) => Column(children: [
        FloatField(
          controller: widget.controller,
          label: widget.label,
          icon: 'lock',
          obscure: !_show,
          autofillHints: [widget.autofill],
          onChanged: (v) => setState(() => _score = passwordStrength(v)),
          trailing: IconButton(
            tooltip: _show ? 'Hide password' : 'Show password',
            onPressed: () => setState(() => _show = !_show),
            icon: Icon(_show ? Icons.visibility_off_outlined : Icons.visibility_outlined, size: 19, color: C.muted),
          ),
        ),
        if (widget.meter) ...[
          const SizedBox(height: 8),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Row(children: [
              for (var i = 1; i <= 4; i++) ...[
                if (i > 1) const SizedBox(width: 6),
                Expanded(
                  child: Container(
                    height: 4,
                    decoration: BoxDecoration(color: C.line, borderRadius: BorderRadius.circular(99)),
                    alignment: Alignment.centerLeft,
                    child: AnimatedFractionallySizedBox(
                      duration: const Duration(milliseconds: 300),
                      widthFactor: i <= _score ? 1 : 0,
                      child: Container(decoration: BoxDecoration(color: _strengthTone[_score], borderRadius: BorderRadius.circular(99))),
                    ),
                  ),
                ),
              ],
            ]),
          ),
        ],
      ]);
}

/// Error / success line above a form (ActionForm).
class FormMessage extends StatelessWidget {
  const FormMessage({super.key, this.error, this.ok});
  final String? error;
  final String? ok;
  @override
  Widget build(BuildContext context) {
    if (error != null && error!.isNotEmpty) return Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(error!));
    if (ok != null && ok!.isNotEmpty) return Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(ok!, tone: Tone.success));
    return const SizedBox.shrink();
  }
}
