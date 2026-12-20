import 'dart:async';

import 'package:flutter/material.dart';

import '../core/sound.dart';
import 'icons.dart';
import 'theme.dart';

/// Popups at the top of the screen and the confirm sheet (components/feedback/feedback.tsx).

final GlobalKey<NavigatorState> rootNavigatorKey = GlobalKey<NavigatorState>();

enum ToastTone { success, error, info, warn, ride }

class _ToastData {
  final String id;
  final String title;
  final String? body;
  final ToastTone tone;
  final VoidCallback? onTap;
  _ToastData(this.id, this.title, this.body, this.tone, this.onTap);
}

class _Toasts extends ChangeNotifier {
  final List<_ToastData> items = [];
  void add(_ToastData t, Duration d) {
    items.removeWhere((x) => x.id == t.id);
    items.insert(0, t);
    if (items.length > 3) items.removeLast();
    notifyListeners();
    Timer(d, () => remove(t.id));
  }

  void remove(String id) {
    items.removeWhere((x) => x.id == id);
    notifyListeners();
  }
}

final _toasts = _Toasts();
int _seq = 0;

/// Show a popup. [sound] null = pick from the tone; '' = silent.
void toast(String title, {String? body, ToastTone tone = ToastTone.info, String? sound, VoidCallback? onTap, Duration? duration, String? id}) {
  final s = sound ?? switch (tone) { ToastTone.success => 'success', ToastTone.error => 'error', ToastTone.ride => 'ride', ToastTone.warn => 'notify', ToastTone.info => 'notify' };
  if (s.isNotEmpty) Sound.play(s);
  _toasts.add(_ToastData(id ?? 't${_seq++}', title, body, tone, onTap), duration ?? Duration(milliseconds: tone == ToastTone.error ? 6000 : 4500));
}

void toastError(String message) => toast(message, tone: ToastTone.error);

/// Draws the popups above every screen (put once around the app).
class ToastHost extends StatelessWidget {
  const ToastHost({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Stack(children: [
        child,
        Positioned(
          left: 12,
          right: 12,
          top: MediaQuery.paddingOf(context).top + 8,
          child: ListenableBuilder(
            listenable: _toasts,
            builder: (context, _) => Column(
              mainAxisSize: MainAxisSize.min,
              children: [for (final t in _toasts.items) _ToastCard(key: ValueKey(t.id), t: t)],
            ),
          ),
        ),
      ]);
}

class _ToastCard extends StatelessWidget {
  const _ToastCard({super.key, required this.t});
  final _ToastData t;
  @override
  Widget build(BuildContext context) {
    final (bg, fg, ic) = switch (t.tone) {
      ToastTone.success => (C.emerald600, Colors.white, Icons.check_circle_outline_rounded),
      ToastTone.error => (C.rose600, Colors.white, Icons.error_outline_rounded),
      ToastTone.warn => (C.amber400, Colors.black, Icons.notifications_active_outlined),
      ToastTone.ride => (C.brand700, Colors.white, Icons.directions_car_rounded),
      ToastTone.info => (C.ink, Colors.white, Icons.info_outline_rounded),
    };
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOutCubic,
      builder: (context, v, child) => Opacity(opacity: v, child: Transform.translate(offset: Offset(0, -12 * (1 - v)), child: child)),
      child: Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Material(
          color: bg,
          elevation: 8,
          shadowColor: Colors.black38,
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () {
              _toasts.remove(t.id);
              t.onTap?.call();
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(ic, color: fg, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(t.title, style: TextStyle(color: fg, fontWeight: FontWeight.w600, fontSize: 15)),
                    if (t.body != null && t.body!.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text(t.body!, style: TextStyle(color: fg.withValues(alpha: 0.88), fontSize: 13.5))),
                  ]),
                ),
                GestureDetector(onTap: () => _toasts.remove(t.id), child: Icon(Icons.close_rounded, size: 18, color: fg.withValues(alpha: 0.7))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Bottom sheet asking to confirm an action. Resolves true when confirmed.
Future<bool> confirmSheet({
  required String title,
  String? body,
  Widget? bodyWidget,
  String confirmLabel = 'Confirm',
  String cancelLabel = 'Cancel',
  bool danger = false,
  String? iconName,
}) async {
  final ctx = rootNavigatorKey.currentContext;
  if (ctx == null) return false;
  Sound.play('pop');
  final ok = await showModalBottomSheet<bool>(
    context: ctx,
    backgroundColor: Colors.white,
    useSafeArea: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    builder: (c) => Padding(
      padding: EdgeInsets.fromLTRB(20, 12, 20, 16 + MediaQuery.paddingOf(c).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 40, height: 4, decoration: BoxDecoration(color: C.stone300, borderRadius: BorderRadius.circular(2))),
        const SizedBox(height: 18),
        if (iconName != null || danger)
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(color: danger ? C.rose100 : C.brand50, shape: BoxShape.circle),
            child: Icon(danger ? Icons.warning_amber_rounded : icon(iconName!), color: danger ? C.rose600 : C.brand600, size: 26),
          ),
        const SizedBox(height: 12),
        Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600, color: C.ink)),
        if (bodyWidget != null) ...[const SizedBox(height: 8), DefaultTextStyle(style: const TextStyle(fontSize: 14.5, color: C.muted, height: 1.35), textAlign: TextAlign.center, child: bodyWidget)],
        if (body != null) ...[const SizedBox(height: 8), Text(body, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14.5, color: C.muted, height: 1.35))],
        const SizedBox(height: 20),
        SizedBox(
          width: double.infinity,
          height: 54,
          child: FilledButton(
            style: FilledButton.styleFrom(backgroundColor: danger ? C.rose600 : Colors.black, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
            onPressed: () => Navigator.of(c).pop(true),
            child: Text(confirmLabel, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          height: 50,
          child: TextButton(
            onPressed: () => Navigator.of(c).pop(false),
            child: Text(cancelLabel, style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600, color: C.ink)),
          ),
        ),
      ]),
    ),
  );
  return ok ?? false;
}
