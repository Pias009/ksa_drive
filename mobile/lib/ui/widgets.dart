import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../core/api.dart';
import '../core/format.dart';
import 'motion.dart';
import 'theme.dart';

/// White rounded card with a thin border (components/ui.tsx Card).
class AppCard extends StatelessWidget {
  const AppCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.color = Colors.white, this.borderColor = C.line, this.radius = 16, this.borderWidth = 1});
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color color;
  final Color borderColor;
  final double radius;
  final double borderWidth;

  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(
          color: color,
          borderRadius: BorderRadius.circular(radius),
          border: Border.all(color: borderColor, width: borderWidth),
          boxShadow: const [BoxShadow(color: Color(0x0A10292A), blurRadius: 2, offset: Offset(0, 1))],
        ),
        clipBehavior: Clip.antiAlias,
        padding: padding,
        child: child,
      );
}

enum BtnVariant { primary, secondary, ghost, danger, sand, black, emerald }

enum BtnSize { sm, md, lg }

/// Button with the website's variants and sizes (components/ui.tsx btn()).
class Btn extends StatelessWidget {
  const Btn(this.label, {super.key, this.onPressed, this.variant = BtnVariant.primary, this.size = BtnSize.md, this.icon, this.loading = false, this.expand = false, this.trailing});
  final String label;
  final VoidCallback? onPressed;
  final BtnVariant variant;
  final BtnSize size;
  final IconData? icon;
  final IconData? trailing;
  final bool loading;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final off = onPressed == null && !loading;
    final solid = variant != BtnVariant.secondary && variant != BtnVariant.ghost;
    var (bg, fg, border) = switch (variant) {
      BtnVariant.primary => (C.brand600, Colors.white, null),
      BtnVariant.secondary => (Colors.white, C.brand700, C.line),
      BtnVariant.ghost => (Colors.transparent, C.brand700, null),
      BtnVariant.danger => (C.rose600, Colors.white, null),
      BtnVariant.sand => (C.sand, C.brand800, null),
      BtnVariant.black => (Colors.black, Colors.white, null),
      BtnVariant.emerald => (C.emerald700, Colors.white, null),
    };
    if (off && solid) (bg, fg) = (C.stone200, C.muted);
    final h = switch (size) { BtnSize.sm => 44.0, BtnSize.md => 48.0, BtnSize.lg => 56.0 };
    final fs = switch (size) { BtnSize.sm => 14.0, BtnSize.md => 15.0, BtnSize.lg => 16.0 };
    final disabled = onPressed == null || loading;
    final child = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading) ...[Spinner(size: 16, color: fg), const SizedBox(width: 8)] else if (icon != null) ...[Icon(icon, size: fs + 3, color: fg), const SizedBox(width: 8)],
        // shrinks on narrow phones and with large text instead of cutting the label
        Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, style: TextStyle(fontSize: fs, fontWeight: FontWeight.w600, color: fg)))),
        if (trailing != null) ...[const SizedBox(width: 8), Icon(trailing, size: fs + 3, color: fg)],
      ],
    );
    return Opacity(
      opacity: off && !solid ? 0.5 : 1,
      child: Pressable(
        enabled: !disabled,
        child: Material(
          color: bg,
          borderRadius: BorderRadius.circular(size == BtnSize.lg ? 16 : 12),
          child: InkWell(
            borderRadius: BorderRadius.circular(size == BtnSize.lg ? 16 : 12),
            onTap: disabled ? null : onPressed,
            child: Container(
              height: h,
              width: expand ? double.infinity : null,
              padding: EdgeInsets.symmetric(horizontal: size == BtnSize.sm ? 12 : 16),
              decoration: border != null ? BoxDecoration(borderRadius: BorderRadius.circular(size == BtnSize.lg ? 16 : 12), border: Border.all(color: border)) : null,
              alignment: Alignment.center,
              child: child,
            ),
          ),
        ),
      ),
    );
  }
}

class Spinner extends StatelessWidget {
  const Spinner({super.key, this.size = 18, this.color = C.brand600});
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: size, child: CircularProgressIndicator(strokeWidth: size < 20 ? 2 : 3, color: color));
}

enum Tone { error, success, info, warn }

/// Coloured message box (components/ui.tsx Alert).
class AlertBox extends StatelessWidget {
  const AlertBox(this.text, {super.key, this.tone = Tone.error, this.child});
  final String text;
  final Tone tone;
  final Widget? child;
  @override
  Widget build(BuildContext context) {
    final (bg, fg, ring) = switch (tone) {
      Tone.error => (C.rose50, C.rose800, C.rose200),
      Tone.success => (C.emerald50, C.emerald800, C.emerald200),
      Tone.info => (C.brand50, C.brand800, C.brand100),
      Tone.warn => (C.amber50, C.amber900, C.amber200),
    };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12), border: Border.all(color: ring)),
      child: child ?? Text(text, style: TextStyle(color: fg, fontSize: 14)),
    );
  }
}

/// Round photo, or initials when there is none.
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.name, this.src, this.size = 40});
  final String name;
  final String? src;
  final double size;
  @override
  Widget build(BuildContext context) {
    final fallback = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: const BoxDecoration(color: C.brand100, shape: BoxShape.circle),
      child: Text(initials(name), style: TextStyle(fontSize: size * 0.36, fontWeight: FontWeight.w600, color: C.brand700)),
    );
    if (src == null || src!.isEmpty) return _ring(fallback);
    return _ring(ClipOval(
      child: Image.network(
        Api.I.absolute(src!),
        headers: Api.I.imageHeaders,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => fallback,
      ),
    ));
  }

  Widget _ring(Widget c) => Container(
        padding: const EdgeInsets.all(2),
        decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
        child: SizedBox(width: size, height: size, child: c),
      );
}

/// "★ 4.8 (12)" or "New".
class Stars extends StatelessWidget {
  const Stars({super.key, required this.value, this.count});
  final num value;
  final num? count;
  @override
  Widget build(BuildContext context) {
    if (count == null || count == 0) return const Text('New', style: TextStyle(fontSize: 13, color: C.muted));
    return Row(mainAxisSize: MainAxisSize.min, children: [
      const Icon(Icons.star_rounded, size: 16, color: C.amber500),
      const SizedBox(width: 2),
      Text(value.toStringAsFixed(1), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: C.ink)),
      const SizedBox(width: 4),
      Text('($count)', style: const TextStyle(fontSize: 13, color: C.muted)),
    ]);
  }
}

class StatusPill extends StatelessWidget {
  const StatusPill({super.key, required this.status, this.label});
  final String status;
  final String? label;
  @override
  Widget build(BuildContext context) {
    final (bg, fg) = rideStatusTone[status] ?? (C.stone200, C.ink);
    final text = label ?? rideStatusLabel[status] ?? status;
    return AnimatedSwitcher(
      duration: Duration(milliseconds: still(context) ? 0 : 260),
      transitionBuilder: (child, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: a.drive(Tween(begin: 0.85, end: 1)), child: child)),
      child: Container(
        key: ValueKey('$status $text'),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
        child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: fg)),
      ),
    );
  }
}

/// Dashed box with a title and a hint (components/ui.tsx EmptyState).
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.body, this.icon, this.action});
  final Widget? action;
  final String title;
  final String? body;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => DashedBox(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
          child: Column(children: [
            if (icon != null) ...[IconDisc(icon!, size: 56), const SizedBox(height: 16)],
            Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: C.ink)),
            if (body != null) ...[const SizedBox(height: 4), Text(body!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, height: 1.4, color: C.muted))],
            if (action != null) ...[const SizedBox(height: 20), action!],
          ]),
        ),
      );
}

/// Light dashed-border box used for "nothing here yet" hints.
class DashedBox extends StatelessWidget {
  const DashedBox({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => CustomPaint(
        painter: _DashPainter(),
        child: Container(
          width: double.infinity,
          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(16)),
          child: child,
        ),
      );
}

class _DashPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rr = RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(16));
    final path = Path()..addRRect(rr);
    final paint = Paint()
      ..color = C.line
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    for (final m in path.computeMetrics()) {
      for (double d = 0; d < m.length; d += 8) {
        canvas.drawPath(m.extractPath(d, d + 4), paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Hint text inside a dashed box ("No offers right now…").
class DashedHint extends StatelessWidget {
  const DashedHint(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => DashedBox(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
          child: Text(text, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, color: C.muted)),
        ),
      );
}

class PageTitle extends StatelessWidget {
  const PageTitle(this.title, {super.key, this.sub});
  final String title;
  final String? sub;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontSize: 24, height: 1.2, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: C.ink)),
          if (sub != null) ...[const SizedBox(height: 4), Text(sub!, style: const TextStyle(fontSize: 14, height: 1.4, color: C.muted))],
        ]),
      );
}

/// Label above a form control, with an optional hint below.
class Field extends StatelessWidget {
  const Field({super.key, required this.label, required this.child, this.hint});
  final String label;
  final String? hint;
  final Widget child;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink)),
        const SizedBox(height: 6),
        child,
        if (hint != null) ...[const SizedBox(height: 4), Text(hint!, style: const TextStyle(fontSize: 12, color: C.muted))],
      ]);
}

/// Small uppercase heading inside cards ("TRIP", "TIMELINE").
class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key, this.color = C.muted});
  final String text;
  final Color color;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Text(text.toUpperCase(), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 0.8, color: color)),
      );
}

/// goti logo: teal road mark + wordmark.
class Logo extends StatelessWidget {
  const Logo({super.key, this.light = false, this.size = 34});
  final bool light;
  final double size;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        SvgPicture.asset('assets/svg/logo_mark.svg', width: size, height: size),
        const SizedBox(width: 8),
        Text('goti', style: TextStyle(fontSize: size * 0.6, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: light ? Colors.white : C.brand600, height: 1)),
      ]);
}

/// Pill toggle chip (booking extras, cancel reasons…).
class ChipButton extends StatelessWidget {
  const ChipButton({super.key, required this.label, required this.on, required this.onTap, this.onColor = Colors.black, this.offColor = C.stone200, this.height = 44, this.leading});
  final String label;
  final bool on;
  final VoidCallback onTap;
  final Color onColor;
  final Color offColor;
  final double height;
  final IconData? leading;
  @override
  Widget build(BuildContext context) => Material(
        color: on ? onColor : offColor,
        borderRadius: BorderRadius.circular(99),
        child: InkWell(
          borderRadius: BorderRadius.circular(99),
          onTap: onTap,
          child: Container(
            constraints: BoxConstraints(minHeight: height),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (leading != null) ...[Icon(leading, size: 16, color: on ? Colors.white : Colors.black87), const SizedBox(width: 6)],
              Flexible(child: Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: on ? Colors.white : Colors.black87))),
            ]),
          ),
        ),
      );
}

/// Loading / error / content wrapper for screens that load JSON once.
class Loader extends StatelessWidget {
  const Loader({super.key, required this.loading, this.error, required this.onRetry, required this.builder});
  final bool loading;
  final String? error;
  final VoidCallback onRetry;
  final WidgetBuilder builder;
  @override
  Widget build(BuildContext context) {
    if (loading) return const PageSkeleton();
    if (error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            AlertBox(error!),
            const SizedBox(height: 12),
            Btn('Try again', onPressed: onRetry, variant: BtnVariant.secondary),
          ]),
        ),
      );
    }
    return builder(context);
  }
}

/// Grey shapes where a page's title and cards will be, while it loads.
class PageSkeleton extends StatefulWidget {
  const PageSkeleton({super.key});
  @override
  State<PageSkeleton> createState() => _PageSkeletonState();
}

class _PageSkeletonState extends State<PageSkeleton> with SingleTickerProviderStateMixin {
  late final _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));
  late final _fade = Tween(begin: 1.0, end: 0.5).animate(CurvedAnimation(parent: _a, curve: Curves.easeInOut));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    MediaQuery.disableAnimationsOf(context) ? _a.stop() : _a.repeat(reverse: true);
  }

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  Widget _bar(double w, double h) => Align(alignment: Alignment.centerLeft, child: Container(width: w, height: h, decoration: BoxDecoration(color: C.stone200, borderRadius: BorderRadius.circular(8))));

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Loading',
        child: FadeTransition(
          opacity: _fade,
          child: SingleChildScrollView(
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _bar(140, 24),
              const SizedBox(height: 20),
              for (var i = 0; i < 3; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [_bar(96, 14), const SizedBox(height: 16), _bar(220, 14), const SizedBox(height: 12), _bar(180, 14)])),
                ),
            ]),
          ),
        ),
      );
}

/// Password box with a show/hide button, for forms with the label above the box.
class SecretField extends StatefulWidget {
  const SecretField({super.key, required this.controller, this.autofill = AutofillHints.password});
  final TextEditingController controller;
  final String autofill;
  @override
  State<SecretField> createState() => _SecretFieldState();
}

class _SecretFieldState extends State<SecretField> {
  bool _show = false;
  @override
  Widget build(BuildContext context) => TextField(
        controller: widget.controller,
        obscureText: !_show,
        autofillHints: [widget.autofill],
        decoration: inputDeco(
          suffix: IconButton(
            tooltip: _show ? 'Hide password' : 'Show password',
            onPressed: () => setState(() => _show = !_show),
            icon: Icon(_show ? Icons.visibility_off_outlined : Icons.visibility_outlined, size: 20, color: C.muted),
          ),
        ),
      );
}

/// Text field styled like the website's inputs.
InputDecoration inputDeco({String? hint, Widget? prefix, Widget? suffix, String? prefixText, Color? fill}) => InputDecoration(
      hintText: hint,
      prefixIcon: prefix,
      suffixIcon: suffix,
      prefixText: prefixText,
      fillColor: fill,
      isDense: true,
    );

/// Icon in a soft round disc (menus, lists, empty states).
class IconDisc extends StatelessWidget {
  const IconDisc(this.icon, {super.key, this.size = 40, this.color = C.brand700, this.background = C.brand50});
  final IconData icon;
  final double size;
  final Color color, background;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: background, shape: BoxShape.circle),
        child: MotionIcon(icon, size: size * 0.5, color: color),
      );
}

/// Heading of a block inside a screen, with something small on the right.
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.title, {super.key, this.hint, this.trailing, this.gap = 12});
  final String title;
  final String? hint;
  final Widget? trailing;
  final double gap;
  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: gap),
        child: Row(children: [
          Expanded(
            child: Text.rich(TextSpan(style: const TextStyle(fontSize: 17, height: 1.3, fontWeight: FontWeight.w600, color: C.ink), children: [
              TextSpan(text: title),
              if (hint != null) TextSpan(text: '  $hint', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400, color: C.muted)),
            ])),
          ),
          ?trailing,
        ]),
      );
}

/// White bar fixed under a screen, holding its main action.
class ActionBar extends StatelessWidget {
  const ActionBar({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Container(
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: C.line))),
      padding: EdgeInsets.fromLTRB(16, 12, 16, bottom + 12),
      // as wide as the page above it on tablets
      child: Center(heightFactor: 1, child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 608), child: child)),
    );
  }
}

/// Car plate, spaced so it can be compared with the real one at a glance.
class PlateTag extends StatelessWidget {
  const PlateTag(this.plate, {super.key, this.big = false});
  final String plate;
  final bool big;
  @override
  Widget build(BuildContext context) => Container(
        padding: EdgeInsets.symmetric(horizontal: big ? 20 : 8, vertical: big ? 8 : 3),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(big ? 12 : 6), border: Border.all(color: C.ink, width: big ? 2 : 1.2)),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(plate, maxLines: 1, style: TextStyle(fontSize: big ? 28 : 13, height: 1.2, fontWeight: FontWeight.w700, letterSpacing: big ? 3 : 1.2, color: C.ink, fontFeatures: const [FontFeature.tabularFigures()])),
        ),
      );
}

/// "Kingdom Centre → Red Sea Mall" on one line; a long end is shortened, never the arrow.
class RouteText extends StatelessWidget {
  const RouteText(this.from, this.to, {super.key, this.style = const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: C.ink)});
  final String from, to;
  final TextStyle style;
  @override
  Widget build(BuildContext context) => Semantics(
        label: '$from to $to',
        excludeSemantics: true,
        child: Row(children: [
          Flexible(child: Text(from, maxLines: 1, overflow: TextOverflow.ellipsis, style: style)),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 6), child: Icon(Icons.arrow_forward_rounded, size: (style.fontSize ?? 15), color: style.color)),
          Flexible(child: Text(to, maxLines: 1, overflow: TextOverflow.ellipsis, style: style)),
        ]),
      );
}

/// One line of text in a narrow box: it gets smaller instead of being cut, and always takes the same height.
class FitLine extends StatelessWidget {
  const FitLine({super.key, required this.height, required this.child});
  final double height;
  final Widget child;
  @override
  Widget build(BuildContext context) => SizedBox(
        height: MediaQuery.textScalerOf(context).scale(height),
        child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: child),
      );
}

/// Text link that is as tall as a finger.
class LinkBtn extends StatelessWidget {
  const LinkBtn(this.label, {super.key, required this.onTap, this.icon, this.color = C.brand600, this.size = 14});
  final String label;
  final VoidCallback? onTap;
  final IconData? icon;
  final Color color;
  final double size;
  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (icon != null) ...[Icon(icon, size: size + 4, color: color), const SizedBox(width: 6)],
              Flexible(child: Text(label, style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: color))),
            ]),
          ),
        ),
      );
}

/// Rows that open something, in one card (profile menus).
class MenuCard extends StatelessWidget {
  const MenuCard({super.key, required this.items});
  final List<MenuRow> items;
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: C.line)),
        clipBehavior: Clip.antiAlias,
        child: Column(children: [
          for (final (i, it) in items.indexed) ...[if (i > 0) const Divider(height: 1, indent: 68, color: C.line), it],
        ]),
      );
}

class MenuRow extends StatelessWidget {
  const MenuRow(this.icon, this.label, {super.key, required this.onTap, this.danger = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool danger;
  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(children: [
            IconDisc(icon, size: 36, color: danger ? C.rose600 : C.brand700, background: danger ? C.rose50 : C.brand50),
            const SizedBox(width: 16),
            Expanded(child: Text(label, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: danger ? C.rose600 : C.ink))),
            if (!danger) const Icon(Icons.chevron_right_rounded, size: 20, color: C.muted),
          ]),
        ),
      );
}
