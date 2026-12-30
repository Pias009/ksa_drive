import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../ui/motion.dart';
import '../ui/theme.dart';
import 'ride_parts.dart';

/// Something that costs extra during a trip.
class TripNote {
  const TripNote({required this.key, required this.icon, required this.title, required this.value, required this.text, this.charge = 0, this.left});

  /// A new key opens the island by itself.
  final String key;
  final IconData icon;
  final String title, value, text;
  final num charge;

  /// Share of the free minutes that is left (0–1): a ring around the icon.
  final double? left;

  /// What there is to tell about ride [r] now: booked time that is up, and driving on past the drop-off.
  static List<TripNote> of(Json r) {
    final ot = r.mOrNull('overtime');
    // once the passenger said the trip is finished nothing more is added: TripClock says so
    if (r.s('status') != 'STARTED' || ot == null || r.s('passengerDoneAt') != null) return const [];
    final end = parseDate(ot.s('bookedEndAt'));
    final up = end == null || !end.isAfter(DateTime.now());
    final extra = r.mOrNull('extra');
    return [
      if (up) _time(ot),
      if (extra != null)
        TripNote(
          key: 'extra',
          icon: Icons.route_outlined,
          title: 'Past the drop-off',
          value: '+${sar(extra.n('charge'))}',
          text: '${metresText(extra['meters'])} extra · ${sar(extra.n('perKm'))}/km, the price of this trip',
          charge: extra.n('charge'),
        ),
    ];
  }

  static TripNote _time(Json ot) {
    final rate = ot.n('perMin') <= 0
        ? ''
        : ot.n('stepMin') > 1
            ? '${sar(ot.n('stepCharge'))} for every started ${ot.n('stepMin').round()} min'
            : '${sar(ot.n('perMin'))}/min';
    final charged = ot.n('chargedMin').round();
    if (charged > 0) {
      return TripNote(key: 'over', icon: Icons.schedule_rounded, title: 'Overtime', value: '+${sar(ot.n('charge'))}', text: '$charged min so far${rate.isEmpty ? '' : ' · $rate'}', charge: ot.n('charge'));
    }
    final grace = ot.n('graceMin'), free = (grace - ot.n('overMin')).clamp(0, 1 << 30).round();
    return TripNote(
      key: 'time',
      icon: Icons.schedule_rounded,
      title: 'Booked time is up',
      value: free > 0 ? '$free min free' : 'Overtime',
      text: free > 0 ? 'Then overtime${rate.isEmpty ? '' : ' at $rate'}' : 'Overtime starts now${rate.isEmpty ? '' : ' at $rate'}',
      left: grace > 0 ? (free / grace).clamp(0, 1).toDouble() : null,
    );
  }
}

/// The black pill in the header of a trip's page (like the iPhone's Dynamic Island). It springs open when something new
/// costs extra, then shrinks to the amount, which keeps counting; a tap opens or closes it, pushing it up closes it.
class TripIsland extends StatefulWidget {
  const TripIsland({super.key, required this.r, required this.driver, required this.child});
  final Json r;
  final bool driver;
  final Widget child;
  @override
  State<TripIsland> createState() => _TripIslandState();
}

class _TripIslandState extends State<TripIsland> {
  /// What was already shown open: coming back to the page doesn't open it again.
  static final _told = <String>{};
  static const _openFor = Duration(seconds: 7), _move = Duration(milliseconds: 520);

  final _portal = OverlayPortalController()..show();
  bool _open = false;
  Timer? _close;

  @override
  void initState() {
    super.initState();
    _tell();
  }

  @override
  void didUpdateWidget(covariant TripIsland old) {
    super.didUpdateWidget(old);
    _tell();
  }

  @override
  void dispose() {
    _close?.cancel();
    super.dispose();
  }

  void _tell() {
    var fresh = false;
    for (final n in TripNote.of(widget.r)) {
      if (_told.add('${widget.r.s('id')}:${n.key}')) fresh = true;
    }
    if (!fresh) return;
    _open = true;
    _close?.cancel();
    _close = Timer(_openFor, () => _set(false));
  }

  void _set(bool open) {
    _close?.cancel();
    if (mounted && open != _open) setState(() => _open = open);
  }

  @override
  Widget build(BuildContext context) => OverlayPortal(controller: _portal, overlayChildBuilder: _island, child: widget.child);

  Widget _island(BuildContext overlay) {
    final notes = TripNote.of(widget.r);
    final quiet = still(context);
    final ms = quiet ? Duration.zero : _move;
    final screen = MediaQuery.sizeOf(context).width;
    final wide = math.min(screen - 24, 460.0);
    return Positioned(
      top: MediaQuery.viewPaddingOf(overlay).top + 8,
      left: 0,
      right: 0,
      child: FadeTransition(
        // leaves together with the page
        opacity: ModalRoute.of(context)?.animation ?? kAlwaysCompleteAnimation,
        child: AnimatedSwitcher(
          duration: ms,
          reverseDuration: ms * 0.5,
          transitionBuilder: (child, a) => FadeTransition(opacity: a, child: ScaleTransition(scale: a.drive(Tween(begin: 0.4, end: 1.0).chain(CurveTween(curve: const _Spring()))), alignment: Alignment.topCenter, child: child)),
          child: notes.isEmpty
              ? const SizedBox.shrink()
              : AnimatedPadding(
                  key: const ValueKey('island'),
                  duration: ms,
                  curve: const _Spring(),
                  // closed: between the title and the bell; open: over the whole header
                  padding: EdgeInsets.only(right: _open ? (screen - wide) / 2 : 56),
                  child: Align(alignment: Alignment.topRight, heightFactor: 1, child: _pill(notes, wide, screen, ms)),
                ),
        ),
      ),
    );
  }

  Widget _pill(List<TripNote> notes, double wide, double screen, Duration ms) => Semantics(
        button: true,
        expanded: _open,
        liveRegion: true,
        child: GestureDetector(
          onTap: () => _set(!_open),
          onVerticalDragEnd: (e) {
            if ((e.primaryVelocity ?? 0) < 0) _set(false);
            if ((e.primaryVelocity ?? 0) > 0) _set(true);
          },
          child: Material(
            color: const Color(0xFF0B0B0C),
            elevation: 10,
            shadowColor: Colors.black54,
            borderRadius: BorderRadius.circular(28), // more than half the closed height: a pill
            clipBehavior: Clip.antiAlias,
            child: AnimatedSize(
              duration: ms,
              curve: const _Spring(),
              alignment: Alignment.topRight,
              child: TweenAnimationBuilder<double>(
                key: ValueKey(_open),
                tween: Tween(begin: 0, end: 1),
                duration: ms,
                curve: const Interval(0.15, 0.8, curve: Curves.easeOut),
                builder: (_, v, child) => Opacity(opacity: v, child: child),
                child: _open ? SizedBox(width: wide, child: _Full(notes, driver: widget.driver)) : ConstrainedBox(constraints: BoxConstraints(maxWidth: screen * 0.4), child: _Small(notes)),
              ),
            ),
          ),
        ),
      );
}

/// Closed: the icons and what it costs so far.
class _Small extends StatelessWidget {
  const _Small(this.notes);
  final List<TripNote> notes;
  @override
  Widget build(BuildContext context) {
    final sum = notes.fold<num>(0, (s, n) => s + n.charge);
    return SizedBox(
      height: 40,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 0, 14, 0),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            // a narrow phone keeps the page's title readable
            for (final n in MediaQuery.sizeOf(context).width < 360 ? notes.reversed.take(1) : notes) Padding(padding: const EdgeInsets.only(right: 4), child: _Icon(n, size: 26)),
            const SizedBox(width: 4),
            _Count(sum > 0 ? '+${sar(sum)}' : notes.first.value, size: 14),
          ]),
        ),
      ),
    );
  }
}

/// Open: one line per note.
class _Full extends StatelessWidget {
  const _Full(this.notes, {required this.driver});
  final List<TripNote> notes;
  final bool driver;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 18, 14),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final n in notes)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Row(children: [
                _Icon(n, size: 42),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(n.title, style: const TextStyle(fontSize: 15, height: 1.25, fontWeight: FontWeight.w600, color: Colors.white)),
                    const SizedBox(height: 2),
                    Text(n.text, style: const TextStyle(fontSize: 13, height: 1.3, color: Color(0xE6FFFFFF))),
                  ]),
                ),
                const SizedBox(width: 10),
                _Count(n.value, size: 16),
              ]),
            ),
          Text(driver ? "End the trip if it's finished." : 'Added to your fare until your chauffeur ends the trip.', style: const TextStyle(fontSize: 12, height: 1.3, color: Color(0xD9FFFFFF))),
        ]),
      );
}

class _Icon extends StatelessWidget {
  const _Icon(this.n, {required this.size});
  final TripNote n;
  final double size;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: size,
        height: size,
        child: Stack(alignment: Alignment.center, children: [
          DecoratedBox(decoration: BoxDecoration(color: C.amber400.withValues(alpha: 0.18), shape: BoxShape.circle), child: SizedBox.square(dimension: size)),
          if (n.left != null)
            TweenAnimationBuilder<double>(
              tween: Tween(begin: 1, end: n.left),
              duration: Duration(milliseconds: still(context) ? 0 : 900),
              curve: Curves.easeOutCubic,
              builder: (_, v, _) => SizedBox.square(dimension: size - 2, child: CircularProgressIndicator(value: v, strokeWidth: 2, strokeCap: StrokeCap.round, color: C.amber400)),
            ),
          Icon(n.icon, size: size * 0.55, color: C.amber400),
        ]),
      );
}

/// A value that rolls up to the next one.
class _Count extends StatelessWidget {
  const _Count(this.text, {required this.size});
  final String text;
  final double size;
  @override
  Widget build(BuildContext context) => ClipRect(
        child: AnimatedSwitcher(
          duration: Duration(milliseconds: still(context) ? 0 : 320),
          transitionBuilder: (child, a) => FadeTransition(opacity: a, child: SlideTransition(position: a.drive(Tween(begin: Offset(0, child.key == ValueKey(text) ? 0.7 : -0.7), end: Offset.zero).chain(CurveTween(curve: Curves.easeOutCubic))), child: child)),
          child: Text(text, key: ValueKey(text), maxLines: 1, style: TextStyle(fontSize: size, height: 1.3, fontWeight: FontWeight.w600, color: C.amber300, fontFeatures: const [FontFeature.tabularFigures()])),
        ),
      );
}

/// Goes a little too far and comes back, once.
class _Spring extends Curve {
  const _Spring();
  @override
  double transformInternal(double t) => 1 - math.exp(-7 * t) * math.cos(6.5 * t) * (1 - t);
}
