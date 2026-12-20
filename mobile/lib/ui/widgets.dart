import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../core/api.dart';
import '../core/format.dart';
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
    final (bg, fg, border) = switch (variant) {
      BtnVariant.primary => (C.brand600, Colors.white, null),
      BtnVariant.secondary => (Colors.white, C.brand700, C.line),
      BtnVariant.ghost => (Colors.transparent, C.brand700, null),
      BtnVariant.danger => (C.rose600, Colors.white, null),
      BtnVariant.sand => (C.sand, C.brand800, null),
      BtnVariant.black => (Colors.black, Colors.white, null),
      BtnVariant.emerald => (C.emerald500, Colors.white, null),
    };
    final h = switch (size) { BtnSize.sm => 40.0, BtnSize.md => 46.0, BtnSize.lg => 56.0 };
    final fs = switch (size) { BtnSize.sm => 14.0, BtnSize.md => 15.0, BtnSize.lg => 16.0 };
    final disabled = onPressed == null || loading;
    final child = Row(
      mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading) ...[Spinner(size: 16, color: fg), const SizedBox(width: 8)] else if (icon != null) ...[Icon(icon, size: fs + 3, color: fg), const SizedBox(width: 8)],
        Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: fs, fontWeight: FontWeight.w600, color: fg))),
        if (trailing != null) ...[const SizedBox(width: 8), Icon(trailing, size: fs + 3, color: fg)],
      ],
    );
    return Opacity(
      opacity: disabled && !loading ? 0.5 : 1,
      child: Material(
        color: bg,
        borderRadius: BorderRadius.circular(size == BtnSize.lg ? 16 : 12),
        child: InkWell(
          borderRadius: BorderRadius.circular(size == BtnSize.lg ? 16 : 12),
          onTap: disabled ? null : onPressed,
          child: Container(
            height: h,
            width: expand ? double.infinity : null,
            padding: EdgeInsets.symmetric(horizontal: size == BtnSize.sm ? 14 : 20),
            decoration: border != null ? BoxDecoration(borderRadius: BorderRadius.circular(size == BtnSize.lg ? 16 : 12), border: Border.all(color: border)) : null,
            alignment: Alignment.center,
            child: child,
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
    if (count == null || count == 0) return const Text('New', style: TextStyle(fontSize: 12, color: C.muted));
    return Row(mainAxisSize: MainAxisSize.min, children: [
      const Text('★', style: TextStyle(color: C.amber500, fontSize: 12)),
      const SizedBox(width: 4),
      Text(value.toStringAsFixed(1), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.ink)),
      const SizedBox(width: 4),
      Text('($count)', style: const TextStyle(fontSize: 12, color: C.muted)),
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
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
      child: Text(label ?? rideStatusLabel[status] ?? status, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: fg)),
    );
  }
}

/// Dashed box with a title and a hint (components/ui.tsx EmptyState).
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.body, this.icon});
  final String title;
  final String? body;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => DashedBox(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 40),
          child: Column(children: [
            if (icon != null) ...[Icon(icon, size: 30, color: C.brand400), const SizedBox(height: 12)],
            Text(title, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w500, color: C.ink)),
            if (body != null) ...[const SizedBox(height: 4), Text(body!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, color: C.muted))],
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
          Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, letterSpacing: -0.3, color: C.ink)),
          if (sub != null) ...[const SizedBox(height: 2), Text(sub!, style: const TextStyle(fontSize: 14, color: C.muted))],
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
        child: Text(text.toUpperCase(), style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, letterSpacing: 1.1, color: color)),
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
  const ChipButton({super.key, required this.label, required this.on, required this.onTap, this.onColor = Colors.black, this.offColor = C.stone200, this.height = 40, this.leading});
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
            height: height,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            alignment: Alignment.center,
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (leading != null) ...[Icon(leading, size: 14, color: on ? Colors.white : Colors.black87), const SizedBox(width: 4)],
              Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: on ? Colors.white : Colors.black87)),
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
    if (loading) return const Center(child: Padding(padding: EdgeInsets.all(48), child: Spinner(size: 32)));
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

/// Text field styled like the website's inputs.
InputDecoration inputDeco({String? hint, Widget? prefix, Widget? suffix, String? prefixText, Color? fill}) => InputDecoration(
      hintText: hint,
      prefixIcon: prefix,
      suffixIcon: suffix,
      prefixText: prefixText,
      fillColor: fill,
      isDense: true,
    );
