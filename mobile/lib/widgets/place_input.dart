import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderAbstractViewport;

import '../core/api.dart';
import '../core/location.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// A place as the website passes it around (PlaceValue): id, nameEn, nameAr, kind, cityId, cityName, status, lat, lng.
typedef PlaceValue = Json;

const _kindIcon = {
  'airport': 'plane', 'mall': 'building', 'university': 'building', 'hospital': 'plus', 'station': 'train', 'district': 'pin', 'street': 'road', 'landmark': 'star', 'custom': 'pin', //
};
const _kindLabel = {
  'airport': 'Airport', 'mall': 'Shopping', 'university': 'University', 'hospital': 'Hospital', 'station': 'Station', 'district': 'Area', 'street': 'Street', 'landmark': 'Place', 'custom': 'Place', //
};

/// Name with the typed letters in bold (lib/place-search.ts highlightRanges).
List<(int, int)> highlightRanges(String text, String query) {
  final lower = text.toLowerCase();
  final out = <(int, int)>[];
  final words = query.toLowerCase().split(RegExp(r'[\s,.-]+')).where((w) => w.length >= 2).toList()..sort((a, b) => b.length - a.length);
  for (final w in words) {
    var i = lower.indexOf(w);
    while (i != -1) {
      final s = i;
      if (!out.any((r) => s < r.$2 && s + w.length > r.$1)) out.add((s, s + w.length));
      i = lower.indexOf(w, i + w.length);
    }
  }
  out.sort((a, b) => a.$1 - b.$1);
  return out;
}

TextSpan _highlight(String text, String query, TextStyle base) {
  final ranges = highlightRanges(text, query);
  if (ranges.isEmpty) return TextSpan(text: text, style: base);
  final parts = <TextSpan>[];
  var at = 0;
  for (final (s, e) in ranges) {
    if (s > at) parts.add(TextSpan(text: text.substring(at, s)));
    parts.add(TextSpan(text: text.substring(s, e), style: const TextStyle(fontWeight: FontWeight.w600, color: C.ink)));
    at = e;
  }
  if (at < text.length) parts.add(TextSpan(text: text.substring(at)));
  return TextSpan(style: base, children: parts);
}

/// Place search backed by the database (components/PlaceInput.tsx). If the place isn't found, the person can add it
/// (choosing the area it's in) and it's saved for everyone. Results open right under the box.
class PlaceInput extends StatefulWidget {
  const PlaceInput({
    super.key,
    required this.value,
    required this.onChanged,
    this.placeholder = 'Search a place',
    this.cityId,
    this.allowCreate = true,
    this.dot,
    this.autoFocus = false,
    this.exclude,
    this.near,
    this.emptyHint,
    this.online = true,
    this.trailing,
  });
  final PlaceValue? value;
  final ValueChanged<PlaceValue?> onChanged;
  final String placeholder;
  final String? cityId;
  final bool allowCreate;
  final String? dot; // pickup | stop | drop
  final bool autoFocus;
  final String? exclude;
  final Spot? near;
  final String? emptyHint;
  final bool online;

  /// Stays at the right end of the box, after the clear button (e.g. the map icon).
  final Widget? trailing;

  @override
  State<PlaceInput> createState() => _PlaceInputState();
}

class _PlaceInputState extends State<PlaceInput> with WidgetsBindingObserver {
  late final TextEditingController _q = TextEditingController(text: widget.value?.s('nameEn') ?? '');
  final _focus = FocusNode();
  bool _open = false;
  List<Json> _results = [];
  String _searched = '';
  String? _saving;
  bool _loading = false;
  bool _creating = false;
  PlaceValue? _area;
  String _error = '';
  Timer? _t;
  int _seq = 0;
  String _lastKey = '';
  bool _typed = false; // the value was cleared by typing: keep the typed text

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _focus.addListener(() {
      if (_focus.hasFocus && !_open) _setOpen(true);
    });
  }

  @override
  void didUpdateWidget(covariant PlaceInput old) {
    super.didUpdateWidget(old);
    final v = widget.value;
    if (v?.s('id') != old.value?.s('id') || v?.s('nameEn') != old.value?.s('nameEn')) {
      if (!(_typed && v == null)) _q.text = v?.s('nameEn') ?? '';
      _typed = false;
    }
    if (_open) _search();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _t?.cancel();
    _q.dispose();
    _focus.dispose();
    super.dispose();
  }

  /// The keyboard came up: it covers the lower part of the page, where the results are.
  @override
  void didChangeMetrics() {
    if (_open && _focus.hasFocus) _reveal();
  }

  /// Scrolls the page so the results are in view, as far as the box itself stays on screen.
  void _reveal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_open) return;
      final box = context.findRenderObject();
      final at = Scrollable.maybeOf(context, axis: Axis.vertical)?.position;
      final view = RenderAbstractViewport.maybeOf(box);
      if (box == null || at == null || view == null || !at.hasContentDimensions) return;
      final top = view.getOffsetToReveal(box, 0).offset - 8;
      final bottom = view.getOffsetToReveal(box, 1).offset + 8;
      final to = math.min(top, bottom).clamp(at.minScrollExtent, at.maxScrollExtent);
      if (to > at.pixels + 1) at.animateTo(to, duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
    });
  }

  void _setOpen(bool v) {
    setState(() => _open = v);
    if (v) _reveal();
    if (v) _search(force: true);
  }

  void _search({bool force = false}) {
    final q = _q.text;
    final near = widget.near;
    final key = '$q|${widget.cityId}|${widget.exclude}|${near?.lat},${near?.lng}|${widget.online}';
    if (!force && key == _lastKey) return;
    _lastKey = key;
    _t?.cancel();
    final seq = ++_seq;
    _t = Timer(Duration(milliseconds: q.trim().length >= 3 ? 250 : 150), () async {
      if (!mounted) return;
      setState(() => _loading = true);
      try {
        final d = await Api.I.get('/api/places', query: {
          'q': q,
          'city': widget.cityId,
          'exclude': widget.exclude,
          'near': near != null ? '${near.lat},${near.lng}' : null,
          'online': widget.online && q.trim().length >= 3 ? '1' : null,
        });
        if (seq != _seq || !mounted) return;
        setState(() {
          _results = d.l('results');
          _searched = q;
          _loading = false;
        });
        _reveal();
      } catch (_) {
        if (seq == _seq && mounted) setState(() => _loading = false);
      }
    });
  }

  void _done(PlaceValue p) {
    widget.onChanged(p);
    _q.text = p.s('nameEn') ?? '';
    _focus.unfocus();
    setState(() {
      _open = false;
      _creating = false;
      _error = '';
    });
  }

  Future<void> _pick(Json r) async {
    final ref = r.s('ref');
    if (ref == null || ref.isEmpty) return _done(r);
    // found on the map, not stored yet: save it at its real spot first
    setState(() {
      _saving = r.s('id');
      _error = '';
    });
    try {
      final res = await Api.I.act('importPlace', args: [ref]);
      if (!mounted) return;
      setState(() => _saving = null);
      final place = res.mOrNull('place');
      if (place == null) return setState(() => _error = 'Could not use this place.');
      _done(place);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _saving = null;
          _error = e.message;
        });
      }
    }
  }

  Future<void> _create() async {
    if (_area == null) return setState(() => _error = 'Choose the area this place is in.');
    setState(() => _error = '');
    try {
      final res = await Api.I.act('addPlace', args: [_q.text, _area!.s('id')]);
      final place = res.mOrNull('place');
      if (place == null) return setState(() => _error = 'Could not save.');
      _done(place);
      setState(() => _area = null);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final term = _q.text.trim();
    final value = widget.value;
    final exact = _results.any((r) => (r.s('nameEn') ?? '').toLowerCase() == term.toLowerCase());
    final showCreate = widget.allowCreate && term.length >= 3 && !exact && !_loading;
    final stale = _loading && _searched != _q.text;
    final (dotColor, dotRing) = switch (widget.dot) {
      'pickup' => (C.emerald500, C.emerald100),
      'stop' => (C.amber500, C.amber100),
      'drop' => (C.brand700, C.brand100),
      _ => (Colors.transparent, Colors.transparent),
    };

    return TapRegion(
      onTapOutside: (_) {
        if (_open) setState(() => _open = false);
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(
          controller: _q,
          focusNode: _focus,
          autofocus: widget.autoFocus,
          textInputAction: TextInputAction.search,
          onChanged: (_) {
            if (!_open) _open = true;
            _creating = false;
            if (widget.value != null) {
              _typed = true;
              widget.onChanged(null);
            }
            setState(() {});
            _search();
          },
          onSubmitted: (_) {
            if (_results.isNotEmpty && _saving == null) _pick(_results.first);
          },
          style: TextStyle(fontSize: 15, fontWeight: value != null ? FontWeight.w500 : FontWeight.w400, color: C.ink),
          decoration: InputDecoration(
            hintText: widget.placeholder,
            isDense: true,
            filled: true,
            fillColor: value != null ? C.brand50.withValues(alpha: 0.4) : Colors.white,
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: value != null ? C.brand300 : C.line)),
            prefixIcon: widget.dot == null
                ? null
                : Center(
                    widthFactor: 1,
                    child: Container(
                      margin: const EdgeInsets.only(left: 12, right: 6),
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(color: dotColor, shape: BoxShape.circle, boxShadow: [BoxShadow(color: dotRing, spreadRadius: 4)]),
                    ),
                  ),
            prefixIconConstraints: const BoxConstraints(minWidth: 36),
            suffixIcon: _suffix(value != null, _loading && term.isNotEmpty),
          ),
        ),
        if (_open)
          Container(
            margin: const EdgeInsets.only(top: 6),
            constraints: const BoxConstraints(maxHeight: 384),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: C.line),
              boxShadow: const [BoxShadow(color: Color(0x22000000), blurRadius: 20, offset: Offset(0, 8))],
            ),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                if (_loading && _results.isEmpty) for (var i = 0; i < 3; i++) const _SkeletonRow(),
                Opacity(
                  opacity: stale && _results.isNotEmpty ? 0.6 : 1,
                  child: Column(children: [for (final r in _results) _row(r, term)]),
                ),
                if (_error.isNotEmpty && !_creating) Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), child: Text(_error, style: const TextStyle(fontSize: 12, color: C.rose600))),
                if (!_loading && _results.isEmpty && term.isNotEmpty && term.length < 3) _hint('Keep typing…'),
                if (!_loading && _results.isEmpty && term.isEmpty) _hint('Type or paste a place, address, road or Google Maps link.'),
                if (!_loading && _results.isEmpty && term.length >= 3 && !widget.allowCreate)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('No place found for “$term”', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink)),
                      const SizedBox(height: 2),
                      const Text('Check the spelling, or try the mall, hospital or landmark next to it.', style: TextStyle(fontSize: 12, color: C.muted)),
                    ]),
                  ),
                if (widget.emptyHint != null && !_loading) Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), child: Text(widget.emptyHint!, style: const TextStyle(fontSize: 12, color: C.muted))),
                if (showCreate && !_creating)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => setState(() => _creating = true),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: C.brand200)),
                        child: Text('+  Add “$term” as a new place', style: const TextStyle(fontSize: 14, color: C.brand700)),
                      ),
                    ),
                  ),
                if (_creating)
                  Container(
                    margin: const EdgeInsets.only(top: 4),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: C.sandLight, borderRadius: BorderRadius.circular(8)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Text.rich(TextSpan(style: const TextStyle(fontSize: 12, color: C.brand800), children: [
                        const TextSpan(text: 'Which area or landmark is '),
                        TextSpan(text: term, style: const TextStyle(fontWeight: FontWeight.w700)),
                        const TextSpan(text: ' in or next to? We use it for distance and fare.'),
                      ])),
                      const SizedBox(height: 8),
                      PlaceInput(value: _area, onChanged: (p) => setState(() => _area = p), cityId: widget.cityId, allowCreate: false, online: false, placeholder: 'e.g. Olaya, Al Malqa…'),
                      if (_error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error, style: const TextStyle(fontSize: 12, color: C.rose600))),
                      const SizedBox(height: 8),
                      Row(children: [
                        Btn('Save place', size: BtnSize.sm, onPressed: _create),
                        const SizedBox(width: 8),
                        Btn('Cancel', size: BtnSize.sm, variant: BtnVariant.ghost, onPressed: () => setState(() => _creating = false)),
                      ]),
                    ]),
                  ),
              ]),
            ),
          ),
      ]),
    );
  }

  Widget? _suffix(bool filled, bool busy) {
    final end = filled
        ? IconButton(
            tooltip: 'Clear',
            constraints: const BoxConstraints(minWidth: 40, minHeight: 48),
            icon: const Icon(Icons.close_rounded, size: 18, color: C.muted),
            onPressed: () {
              widget.onChanged(null);
              _q.clear();
              _focus.requestFocus();
              _setOpen(true);
            },
          )
        : (busy ? const Padding(padding: EdgeInsets.all(14), child: Spinner(size: 16, color: C.muted)) : null);
    final trailing = widget.trailing;
    if (trailing == null) return end;
    return Row(mainAxisSize: MainAxisSize.min, children: [?end, trailing]);
  }

  Widget _hint(String t) => Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), child: Text(t, style: const TextStyle(fontSize: 14, color: C.muted)));

  Widget _row(Json r, String term) {
    final id = r.s('id') ?? '';
    final exactSpot = id.startsWith('pt:');
    final sub = [exactSpot ? 'Exact spot' : (_kindLabel[r.s('kind') ?? ''] ?? 'Place'), r.s('area'), r.s('cityName')].where((x) => x != null && x.isNotEmpty).join(' · ');
    final ar = r.s('nameAr') != null && r.s('nameAr') != r.s('nameEn') && r.s('nameAr')!.isNotEmpty ? r.s('nameAr') : null;
    return InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: _saving != null ? null : () => _pick(r),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
        child: Row(children: [
          Container(
            width: 32,
            height: 32,
            decoration: const BoxDecoration(color: C.stone100, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: _saving == id ? const Spinner(size: 14) : Icon(icon(exactSpot ? 'locate' : (_kindIcon[r.s('kind') ?? 'landmark'] ?? 'pin')), size: 16, color: const Color(0xFF57534E)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text.rich(_highlight(r.s('nameEn') ?? '', term, const TextStyle(fontSize: 14, color: Color(0xFF44403C))), maxLines: 1, overflow: TextOverflow.ellipsis)),
                if (ar != null) ...[
                  const SizedBox(width: 8),
                  ConstrainedBox(constraints: const BoxConstraints(maxWidth: 120), child: Text(ar, textDirection: TextDirection.rtl, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted))),
                ],
              ]),
              Text('$sub${r.s('status') == 'PENDING' ? ' · new' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _SkeletonRow extends StatelessWidget {
  const _SkeletonRow();
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
        child: Row(children: [
          Container(width: 32, height: 32, decoration: const BoxDecoration(color: C.stone100, shape: BoxShape.circle)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FractionallySizedBox(widthFactor: 0.66, child: Container(height: 12, decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(4)))),
              const SizedBox(height: 6),
              FractionallySizedBox(widthFactor: 0.33, child: Container(height: 10, decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(4)))),
            ]),
          ),
        ]),
      );
}
