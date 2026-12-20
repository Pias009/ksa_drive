import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/location.dart';
import '../../core/nav.dart';
import '../../core/sound.dart';
import '../../ui/feedback.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/map_base.dart';
import '../../widgets/pin_picker.dart';
import '../../widgets/place_input.dart';
import '../../widgets/ride_map.dart';

const bookPath = {'STANDARD': '/ride/book', 'RIYADH_DISTRICT': '/ride/book/district', 'HOURLY': '/ride/book/hourly'};

/// Loads the booking page data (lib/booking-page.ts) for one trip type, then shows the booking flow.
/// Rebook / destination / pin links meant for another type are sent to the right page by the server.
class BookScreen extends StatefulWidget {
  const BookScreen({super.key, required this.tripType, required this.query});
  final String tripType;
  final Map<String, String> query;
  @override
  State<BookScreen> createState() => _BookScreenState();
}

class _BookScreenState extends State<BookScreen> {
  Json? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final d = await Api.I.get('/api/v1/passenger/book', query: {'type': widget.tripType, ...widget.query});
      if (!mounted) return;
      final to = d.s('redirect');
      if (to != null) {
        // another booking page (other trip type) replaces this one; anything else (active ride, rate first) too
        context.replace(to);
        return;
      }
      setState(() => _data = d);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_data == null) {
      return Scaffold(
        backgroundColor: Colors.white,
        appBar: AppBar(backgroundColor: Colors.white, leading: IconButton(icon: const Icon(Icons.arrow_back_rounded), onPressed: () => _close(context))),
        body: Loader(loading: _error == null, error: _error, onRetry: _load, builder: (_) => const SizedBox.shrink()),
      );
    }
    return BookingFlow(cfg: _data!.m('cfg'), init: _data!.m('init'));
  }
}

void _close(BuildContext context) {
  if (context.canPop()) {
    context.pop();
  } else {
    context.go('/ride');
  }
}

class _Dest {
  final int key;
  PlaceValue? place;
  int breakMin;
  _Dest(this.key, this.place, [this.breakMin = 0]);
}

int _keySeq = 1;

/// Earliest allowed pickup: now + lead time, rounded up to the next 5 minutes.
DateTime _earliest(int leadMin) {
  final ms = DateTime.now().millisecondsSinceEpoch + leadMin * 60000;
  return DateTime.fromMillisecondsSinceEpoch((ms / 300000).ceil() * 300000);
}

/// Full-screen booking (components/passenger/BookingFlow.tsx): step 1 "Where", step 2 "Review" (map + time + fare).
class BookingFlow extends StatefulWidget {
  const BookingFlow({super.key, required this.cfg, required this.init});
  final Json cfg;
  final Json init;
  @override
  State<BookingFlow> createState() => _BookingFlowState();
}

class _BookingFlowState extends State<BookingFlow> {
  Json get cfg => widget.cfg;
  Json get init => widget.init;

  String _step = 'where';
  late final String tripType = init.s('tripType') ?? 'STANDARD';
  bool get isDistrict => tripType == 'RIYADH_DISTRICT';
  bool get isHourly => tripType == 'HOURLY';
  String? get riyadhCityId => cfg.s('riyadhCityId');

  PlaceValue? _pickup;
  ({double lat, double lng})? _pin;
  bool _pinIsGps = false;
  int? _gpsAcc;
  bool _locating = false;
  Spot? _here = lastSpot();
  ({int key, double lat, double lng})? _dropPin;
  final Map<String, SpotAbout?> _spots = {};
  final _flight = TextEditingController();
  late List<_Dest> _dests;
  String? _categoryId;
  bool _womenOnly = false;
  List<String> _svc = [];
  final _note = TextEditingController();
  bool _showOptions = false;
  late int _hours;
  late DateTime _when; // pickup date + time, phone's local time
  Map<String, Json>? _avail;
  String _busyNote = '';
  Json? _quote;
  String _quoteErr = '';
  num? _fare;
  String _error = '';
  bool _pending = false;
  Timer? _tick, _quoteT;
  int _quoteSeq = 0;

  @override
  void initState() {
    super.initState();
    final places = init.l('places');
    _pickup = places.isNotEmpty ? places.first : null;
    final p = init.mOrNull('pin');
    if (p != null) _pin = (lat: p.n('lat').toDouble(), lng: p.n('lng').toDouble());
    final breaks = (init['breaks'] is List) ? (init['breaks'] as List).map((e) => e is num ? e.toInt() : 0).toList() : <int>[];
    _dests = places.length > 1
        ? [for (var i = 1; i < places.length; i++) _Dest(_keySeq++, places[i], i < breaks.length ? breaks[i] : 0)]
        : [_Dest(_keySeq++, init.mOrNull('destination'))];
    final cats = cfg.l('categories');
    final ic = init.s('categoryId');
    _categoryId = cats.any((c) => c.s('id') == ic) ? ic : (cats.isNotEmpty ? cats.first.s('id') : null);
    _womenOnly = init.b('womenOnly');
    _svc = init.ls('services');
    final h = cfg.m('hourly');
    final ih = init.nOrNull('hours')?.toInt();
    _hours = ih != null && ih >= h.n('minHours') && ih <= h.n('maxHours') ? ih : h.n('minHours').toInt();
    _when = _earliest(_minLead);
    // ticks the clock and re-checks prices + car availability on the review screen
    _tick = Timer.periodic(const Duration(seconds: 15), (_) {
      if (_step == 'review') _loadQuote();
    });
    // empty pickup + location already allowed → fill it from where the passenger is, once
    if (_pickup == null && _pin == null && !isHourly) {
      locationAllowed().then((ok) {
        if (ok && mounted) _fillFromMyLocation(true);
      });
    }
    _lookupSpots();
  }

  @override
  void dispose() {
    _tick?.cancel();
    _quoteT?.cancel();
    _flight.dispose();
    _note.dispose();
    super.dispose();
  }

  // ---- derived values ----
  _Dest get _lastDest => _dests.last;
  ({double lat, double lng})? get _drop => !isHourly && _dropPin != null && _lastDest.key == _dropPin!.key ? (lat: _dropPin!.lat, lng: _dropPin!.lng) : null;
  String? get _pinKey => _pin != null ? pointKey(_pin!.lat, _pin!.lng) : null;
  String? get _dropKey => _drop != null ? pointKey(_drop!.lat, _drop!.lng) : null;
  PlaceValue? get _lastPlace => _dests.isNotEmpty ? _dests.last.place : null;
  SpotText? get _pickupSpot => _pinKey != null ? spotText(_spots[_pinKey], _pickup?.s('nameEn')) : null;
  SpotText? get _dropSpot => _dropKey != null ? spotText(_spots[_dropKey], _lastPlace?.s('nameEn')) : null;
  String? get _pickupName => _pickupSpot?.title ?? _pickup?.s('nameEn');
  String? get _dropName => _dropSpot?.title ?? _lastPlace?.s('nameEn');
  PlaceValue? get _pickupShown => _pickup != null && _pickupSpot != null ? {..._pickup!, 'nameEn': _pickupSpot!.title} : _pickup;

  bool get _intercity {
    final ids = {_pickup?.s('cityId'), ..._dests.map((d) => d.place?.s('cityId'))}..removeWhere((x) => x == null || x.isEmpty);
    return !isDistrict && !isHourly && ids.length > 1;
  }

  int get _minLead => (isDistrict
          ? cfg.n('riyadhMinLeadMin')
          : isHourly
              ? cfg.n('hourlyMinLeadMin')
              : _intercity
                  ? cfg.n('intercityMinLeadMin')
                  : cfg.n('minLeadMin'))
      .toInt();

  bool get _allSet => _pickup != null && (isHourly || _dests.every((d) => d.place != null));
  List<String> get _placeIds => [_pickup?.s('id'), if (!isHourly) ..._dests.map((d) => d.place?.s('id'))].whereType<String>().toList();
  List<int> get _breaks => isHourly ? [0] : [0, for (var i = 0; i < _dests.length; i++) i == _dests.length - 1 ? 0 : _dests[i].breakMin];
  String get _pickupIso => _when.toUtc().toIso8601String();
  bool get _selectedBusy => _avail != null && _categoryId != null && (_avail![_categoryId]?.n('free') ?? 0) == 0;
  bool get _noneFree => _avail != null && cfg.l('categories').every((c) => (_avail![c.s('id')]?.n('free') ?? 0) == 0);
  Spot? get _nearPt => _pin != null ? Spot(_pin!.lat, _pin!.lng, 0) : (_pickup?.nOrNull('lat') != null ? Spot(_pickup!.n('lat').toDouble(), _pickup!.n('lng').toDouble(), 0) : null);

  void _lookupSpots() {
    for (final p in [_pin, _drop]) {
      if (p == null) continue;
      final k = pointKey(p.lat, p.lng);
      if (_spots.containsKey(k)) continue;
      fetchSpot(p.lat, p.lng).then((a) {
        if (mounted) setState(() => _spots[k] = a);
      });
    }
  }

  void _setPickup(PlaceValue? p) => setState(() {
        _pickup = p;
        _pin = null;
        _pinIsGps = false;
      });

  /// Pickup = where the passenger is now: read the device location once, label it with the nearest saved place.
  Future<void> _fillFromMyLocation(bool quiet) async {
    setState(() => _locating = true);
    try {
      final spot = await getCurrentSpot();
      if (!mounted) return;
      setState(() => _here = spot);
      final d = await Api.I.get('/api/places', query: {
        'lat': '${spot.lat}',
        'lng': '${spot.lng}',
        if (isDistrict) 'exclude': 'district',
        if (isDistrict) 'city': riyadhCityId,
      });
      final place = d.mOrNull('place');
      if (place == null) throw LocationError('No saved place near you. Search a place or drop a pin.');
      if (d['served'] == false) {
        final c = place.s('cityName');
        throw LocationError("You're outside our service area${c != null && c.isNotEmpty ? ' in $c' : ''}. Search your pickup place instead.");
      }
      if (!mounted) return;
      setState(() {
        _pickup = place;
        _pin = (lat: spot.lat, lng: spot.lng);
        _pinIsGps = true;
        _gpsAcc = spot.accuracy;
      });
      _lookupSpots();
      if (!quiet) {
        Sound.play('tap');
        // only approximate (Wi-Fi / indoors): let the passenger put the pin on their exact spot
        if (spot.accuracy > roughM) {
          toast('Your location is approximate (about ${spot.accuracy} m). Move the map to your exact spot.');
          _openPickupPin();
        }
      }
    } catch (e) {
      if (!quiet) toastError(e is LocationError ? e.message : (e is ApiException ? e.message : "Couldn't find your location."));
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _openPickupPin() async {
    final start = _pin != null ? Spot(_pin!.lat, _pin!.lng, 0) : (_pickup?.nOrNull('lat') != null ? Spot(_pickup!.n('lat').toDouble(), _pickup!.n('lng').toDouble(), 0) : null);
    final r = await openPinPicker(context, start: start, exclude: isDistrict ? 'district' : null, area: isDistrict ? 'Riyadh' : null, cityId: isDistrict ? riyadhCityId : null);
    if (r == null || !mounted) return;
    setState(() {
      _spots[pointKey(r.lat, r.lng)] = r.about;
      _pickup = r.place;
      _pin = (lat: r.lat, lng: r.lng);
      _pinIsGps = false;
    });
  }

  Future<void> _openDropPin() async {
    final last = _lastDest;
    final lp = last.place;
    final start = _drop != null
        ? Spot(_drop!.lat, _drop!.lng, 0)
        : lp?.nOrNull('lat') != null
            ? Spot(lp!.n('lat').toDouble(), lp.n('lng').toDouble(), 0)
            : (_pin != null ? Spot(_pin!.lat, _pin!.lng, 0) : (_pickup?.nOrNull('lat') != null ? Spot(_pickup!.n('lat').toDouble(), _pickup!.n('lng').toDouble(), 0) : null));
    final r = await openPinPicker(context, mode: 'drop', start: start, exclude: isDistrict ? 'district' : null, area: isDistrict ? 'Riyadh' : null, cityId: isDistrict ? riyadhCityId : null);
    if (r == null || !mounted) return;
    // the route ends on the road next to the pin (where the chauffeur can stop)
    final pt = r.road != null ? (lat: r.road!.lat, lng: r.road!.lng) : (lat: r.lat, lng: r.lng);
    setState(() {
      _spots[pointKey(pt.lat, pt.lng)] = r.about;
      _dests.last.place = r.place;
      _dropPin = (key: last.key, lat: pt.lat, lng: pt.lng);
    });
  }

  void _chooseRecent(PlaceValue p) {
    if (_pickup == null) return _setPickup(p);
    final empty = _dests.indexWhere((d) => d.place == null);
    setState(() => _dests[empty >= 0 ? empty : _dests.length - 1].place = p);
  }

  List<MapPoint> get _mapPoints {
    final pts = <MapPoint>[];
    final pk = _pin ?? (_pickup?.nOrNull('lat') != null ? (lat: _pickup!.n('lat').toDouble(), lng: _pickup!.n('lng').toDouble()) : null);
    if (pk != null) pts.add(MapPoint(pk.lat, pk.lng, 'pickup', _pickupName ?? 'Pickup'));
    if (!isHourly) {
      for (var i = 0; i < _dests.length; i++) {
        final d = _dests[i];
        final lastOne = i == _dests.length - 1;
        if (lastOne && _drop != null) {
          pts.add(MapPoint(_drop!.lat, _drop!.lng, 'drop', _dropName ?? 'Drop-off'));
        } else if (d.place?.nOrNull('lat') != null) {
          pts.add(MapPoint(d.place!.n('lat').toDouble(), d.place!.n('lng').toDouble(), lastOne ? 'drop' : 'stop', d.place!.s('nameEn')));
        }
      }
    }
    return pts;
  }

  void _fail(String m) {
    setState(() => _error = m);
    toast("Can't book yet", body: m, tone: ToastTone.error);
  }

  String? _pickupTimeError() {
    if (_when.difference(DateTime.now()).inSeconds / 60 < _minLead - 1) return 'Pickup must be at least ${leadLabel(_minLead)} from now.';
    return null;
  }

  void _next() {
    final err = _pickupTimeError();
    if (err != null) {
      // too soon for this kind of trip (e.g. city to city needs a day): offer the earliest allowed time
      setState(() => _when = _earliest(_minLead));
      return _fail('$err We set the earliest time; tap Next again to continue.');
    }
    setState(() {
      _error = '';
      _step = 'review';
    });
    Sound.play('tap');
    _loadQuote();
  }

  void _goWhere() => setState(() => _step = 'where');

  void _loadQuote() {
    if (_step != 'review' || !_allSet) return;
    _quoteT?.cancel();
    final seq = ++_quoteSeq;
    _quoteT = Timer(const Duration(milliseconds: 200), () async {
      try {
        final data = await Api.I.post('/api/fare/quote', {
          'placeIds': _placeIds,
          'breaks': _breaks,
          'categoryId': _categoryId,
          'at': _pickupIso,
          'pickupPoint': _pin != null ? {'lat': _pin!.lat, 'lng': _pin!.lng} : null,
          'dropPoint': _drop != null ? {'lat': _drop!.lat, 'lng': _drop!.lng} : null,
          if (isHourly) 'hours': _hours,
        });
        if (seq != _quoteSeq || !mounted) return;
        final q = data.m('quote');
        final av = <String, Json>{};
        data.m('availability').forEach((k, v) {
          if (v is Map) av[k] = Map<String, dynamic>.from(v);
        });
        setState(() {
          _quoteErr = '';
          _quote = q;
          // the fare is the selected car's price (hourly: the fixed price)
          _fare = q.nOrNull('recommended');
          _avail = av;
          // the chosen car type just got fully booked: move to the first type that still has a free car
          if (_categoryId != null && (av[_categoryId]?.n('free') ?? 0) == 0) {
            final cats = cfg.l('categories');
            final was = cats.firstWhere((c) => c.s('id') == _categoryId, orElse: () => {'name': 'That car type'}).s('name');
            final alt = cats.where((c) => (av[c.s('id')]?.n('free') ?? 0) > 0).firstOrNull;
            if (alt != null) {
              _categoryId = alt.s('id');
              _fare = null;
              _busyNote = 'All $was cars are busy now, so we picked ${alt.s('name')} for you. You can choose another free car.';
              _loadQuote();
            }
          }
        });
      } on ApiException catch (e) {
        if (seq != _quoteSeq || !mounted) return;
        if (e.status >= 400) {
          setState(() {
            _quote = null;
            _quoteErr = e.message.isNotEmpty ? e.message : 'Could not calculate fare.';
          });
        }
      } catch (_) {}
    });
  }

  String _catName(String? id) => cfg.l('categories').firstWhere((c) => c.s('id') == id, orElse: () => {}).s('name') ?? '';

  Future<void> _book() async {
    setState(() => _error = '');
    if (_quote == null || _fare == null) return;
    final timeErr = _pickupTimeError();
    if (timeErr != null) return _fail(timeErr);
    if (_selectedBusy) {
      final n = _catName(_categoryId);
      return _fail('All ${n.isNotEmpty ? n : 'cars of that type'} cars are busy now. Try booking another car.');
    }
    final flight = _flight.text.trim().toUpperCase();
    final whenText = fmtLocalLong(_when);
    final carName = _catName(_categoryId);
    final ok = await confirmSheet(
      title: 'Book this ride for ${sar(_fare)}?',
      iconName: 'car',
      bodyWidget: Column(children: [
        Text(isHourly ? '$_pickupName · $_hours hours with your chauffeur' : '$_pickupName → $_dropName', maxLines: 1, overflow: TextOverflow.ellipsis),
        Text('Pickup $whenText · ${carName.isNotEmpty ? carName : 'Any car'} · cash'),
        if (flight.isNotEmpty) Text('Flight $flight · your chauffeur meets you at arrivals'),
        const SizedBox(height: 4),
        const Opacity(opacity: 0.8, child: Text('Our team will assign the best-rated chauffeur and notify you.', style: TextStyle(fontSize: 12))),
      ]),
      confirmLabel: 'Confirm Ride',
      cancelLabel: 'Edit',
    );
    if (!ok || !mounted) return;
    setState(() => _pending = true);
    try {
      final res = await Api.I.act('createRide', args: [
        {
          'tripType': tripType,
          if (isHourly) 'hours': _hours,
          'placeIds': _placeIds,
          'breaks': _breaks,
          'offeredFare': _fare,
          'seats': 1,
          'categoryId': _categoryId,
          'acRequired': false,
          'womenOnly': _womenOnly,
          'services': _svc,
          'note': _note.text,
          'when': {'at': _pickupIso},
          'pickupPoint': _pin != null ? {'lat': _pin!.lat, 'lng': _pin!.lng} : null,
          'dropPoint': _drop != null ? {'lat': _drop!.lat, 'lng': _drop!.lng} : null,
          'arrival': flight.isNotEmpty ? {'mode': 'FLIGHT', 'ref': flight, 'at': null, 'info': ''} : null,
        },
      ]);
      final id = res.m('data').s('rideId');
      if (id != null && mounted) {
        toast('Ride booked!', body: "We'll notify you when a chauffeur is assigned.", tone: ToastTone.success);
        context.go('/ride/$id');
      }
    } catch (e) {
      _fail(errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  // ---- UI ----
  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.paddingOf(context);
    final review = _step == 'review';
    return PopScope(
      canPop: !review,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && review) _goWhere();
      },
      child: Scaffold(
        backgroundColor: Colors.white,
        body: Column(children: [
          SizedBox(height: pad.top),
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
            child: Row(children: [
              IconButton(icon: const Icon(Icons.arrow_back_rounded, size: 22), onPressed: () => review ? _goWhere() : _close(context)),
              Expanded(
                child: Column(children: [
                  Text(review ? 'Review & book' : (isDistrict ? 'Ride in Riyadh' : (isHourly ? 'Hourly chauffeur' : 'City to city')), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, height: 1.2)),
                  const SizedBox(height: 6),
                  SizedBox(
                    width: 64,
                    child: Row(children: [
                      Expanded(child: Container(height: 4, decoration: BoxDecoration(color: Colors.black, borderRadius: BorderRadius.circular(99)))),
                      const SizedBox(width: 4),
                      Expanded(child: AnimatedContainer(duration: const Duration(milliseconds: 300), height: 4, decoration: BoxDecoration(color: review ? Colors.black : Colors.black.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(99)))),
                    ]),
                  ),
                ]),
              ),
              const SizedBox(width: 48),
            ]),
          ),
          Expanded(
            child: Stack(children: [
              Positioned.fill(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 250),
                  child: review ? _reviewStep(context) : _whereStep(context),
                ),
              ),
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: Container(
                  padding: EdgeInsets.fromLTRB(16, 32, 16, pad.bottom > 16 ? pad.bottom : 16),
                  decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.bottomCenter, end: Alignment.topCenter, stops: const [0, 0.6, 1], colors: [Colors.white, Colors.white.withValues(alpha: 0.95), Colors.white.withValues(alpha: 0)])),
                  child: SizedBox(
                    height: 56,
                    width: double.infinity,
                    child: FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.black,
                        disabledBackgroundColor: C.stone200,
                        disabledForegroundColor: Colors.black.withValues(alpha: 0.4),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                      ),
                      onPressed: review ? (_quote == null || _pending || _selectedBusy ? null : _book) : (_allSet ? _next : null),
                      child: review
                          ? Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                              if (_pending) ...[const Spinner(size: 16, color: Colors.white), const SizedBox(width: 8)],
                              Text(_selectedBusy ? 'Busy / Unavailable' : 'Confirm Ride${_fare != null && _quote != null ? ' · ${sar(_fare)}' : ''}'),
                            ])
                          : const Text('Next'),
                    ),
                  ),
                ),
              ),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _link(IconData ic, String text, VoidCallback? onTap, {Color color = C.brand600, bool bold = true, bool pulse = false}) => InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Row(children: [
              Opacity(opacity: pulse ? 0.5 : 1, child: Icon(ic, size: 16, color: color)),
              const SizedBox(width: 8),
              Expanded(child: Text(text, style: TextStyle(fontSize: 14, fontWeight: bold ? FontWeight.w600 : FontWeight.w500, color: color))),
            ]),
          ),
        ),
      );

  Widget _pinBox({required bool drop, required IconData ic, required String title, String? ar, required String? acc, bool accWarn = false, required String sub, required VoidCallback onChange, required VoidCallback onRemove}) {
    final bg = drop ? C.teal50 : C.emerald50;
    final ring = drop ? C.teal200 : C.emerald200;
    final fg = drop ? C.teal900 : C.emerald900;
    return Container(
      constraints: const BoxConstraints(minHeight: 44),
      padding: const EdgeInsets.only(left: 12),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12), border: Border.all(color: ring)),
      child: Row(children: [
        Icon(ic, size: 16, color: fg),
        const SizedBox(width: 8),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text.rich(
                TextSpan(style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: fg), children: [
                  TextSpan(text: title),
                  if (acc != null) TextSpan(text: '  $acc', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: accWarn ? C.amber700 : fg.withValues(alpha: 0.7))),
                  if (ar != null && ar.isNotEmpty) TextSpan(text: '  $ar', style: TextStyle(fontWeight: FontWeight.w400, color: fg.withValues(alpha: 0.7))),
                ]),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              if (sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: fg.withValues(alpha: 0.8))),
            ]),
          ),
        ),
        TextButton(onPressed: onChange, style: TextButton.styleFrom(foregroundColor: fg, minimumSize: const Size(0, 36)), child: const Text('Change', style: TextStyle(fontWeight: FontWeight.w500))),
        IconButton(onPressed: onRemove, icon: Icon(Icons.close_rounded, size: 16, color: fg), tooltip: drop ? 'Remove drop-off pin' : 'Remove pin'),
      ]),
    );
  }

  Widget _whereStep(BuildContext context) {
    final h = cfg.m('hourly');
    final maxDest = cfg.n('maxDestinations').toInt();
    final recent = cfg.l('recent').where((p) => isDistrict ? p.s('cityId') == riyadhCityId && p.s('kind') != 'district' : true).take(6).toList();
    final minH = h.n('minHours').toInt(), maxH = h.n('maxHours').toInt();
    final hourChoices = {minH, 2, 3, 4, 5, 6, 8, 10, 12, maxH}.where((x) => x >= minH && x <= maxH).toList()..sort();
    final near = _pin != null ? Spot(_pin!.lat, _pin!.lng, 0) : _here;

    return ListView(key: const ValueKey('where'), padding: const EdgeInsets.fromLTRB(16, 0, 16, 128), children: [
      _ModeTabs(active: tripType, hourly: h.b('enabled'), leads: {
        'RIYADH_DISTRICT': cfg.n('riyadhMinLeadMin').toInt(),
        'HOURLY': cfg.n('hourlyMinLeadMin').toInt(),
        'STANDARD': cfg.n('intercityMinLeadMin').toInt(),
      }),
      isDistrict
          ? PlaceInput(value: _pickupShown, onChanged: _setPickup, cityId: riyadhCityId, exclude: 'district', near: near, allowCreate: false, dot: 'pickup', placeholder: 'Pickup: mall, centre, place…', emptyHint: "Can't find it? Drop a pin on the map below.")
          : PlaceInput(value: _pickupShown, onChanged: _setPickup, cityId: cfg.s('cityId'), near: near, dot: 'pickup', placeholder: 'Pickup'),
      const SizedBox(height: 10),
      if (!_pinIsGps) _link(Icons.my_location_rounded, _locating ? 'Finding your location…' : 'Use my current location', _locating ? null : () => _fillFromMyLocation(false), pulse: _locating),
      if (_pin != null)
        _pinBox(
          drop: false,
          ic: _pinIsGps ? Icons.my_location_rounded : Icons.location_on_outlined,
          title: _pinIsGps ? 'Your current location' : 'Exact pickup spot',
          acc: _pinIsGps && _gpsAcc != null ? (_gpsAcc! > roughM ? 'approx. ±$_gpsAcc m' : '±$_gpsAcc m') : null,
          accWarn: (_gpsAcc ?? 0) > roughM,
          ar: _pickupSpot?.ar,
          sub: _pinKey != null && !_spots.containsKey(_pinKey) ? 'Finding the road and landmarks…' : (_pickupSpot?.sub ?? (_pickup != null ? 'near ${_pickup!.s('nameEn')}' : '')),
          onChange: _openPickupPin,
          onRemove: () => setState(() {
            _pin = null;
            _pinIsGps = false;
          }),
        )
      else
        _link(Icons.location_on_outlined, _pickup != null ? 'Set exact pickup spot on map' : 'Or drop a pin on the map', _openPickupPin, bold: false),
      if (isHourly) ...[
        const SizedBox(height: 12),
        Row(children: [Icon(Icons.schedule_rounded, size: 16, color: Colors.black.withValues(alpha: 0.6)), const SizedBox(width: 8), Text('How long?', style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.6)))]),
        const SizedBox(height: 8),
        GridView.count(
          crossAxisCount: 4,
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 1.35,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          children: [
            for (final hc in hourChoices)
              Material(
                color: _hours == hc ? Colors.black : C.stone100,
                borderRadius: BorderRadius.circular(16),
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () {
                    Sound.play('tap');
                    setState(() => _hours = hc);
                  },
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text('$hc', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: _hours == hc ? Colors.white : Colors.black)),
                    Text('hours', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: _hours == hc ? Colors.white70 : Colors.black54)),
                  ]),
                ),
              ),
          ],
        ),
      ],
      if (!isHourly)
        for (var i = 0; i < _dests.length; i++) _destRow(i, near),
      if (!isHourly && _dests.length < maxDest)
        _link(Icons.add_rounded, 'Add stop', () {
          Sound.play('tap');
          setState(() => _dests.add(_Dest(_keySeq++, null)));
        }, color: Colors.black.withValues(alpha: 0.8), bold: false),
      const SizedBox(height: 20),
      Row(children: [Icon(Icons.schedule_rounded, size: 16, color: Colors.black.withValues(alpha: 0.6)), const SizedBox(width: 8), Text('Pickup date & time', style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.6)))]),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(child: _pickerBox('Date', fmtDateLocal(_when), _pickDate)),
        const SizedBox(width: 10),
        Expanded(child: _pickerBox('Time', fmtTimeLocal(_when), _pickTime)),
      ]),
      const SizedBox(height: 8),
      Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Text('Earliest pickup: ${leadLabel(_minLead)} from now.', style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.45)))),
      const SizedBox(height: 10),
      Padding(
        padding: const EdgeInsets.only(left: 4, bottom: 4),
        child: Text.rich(TextSpan(style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Colors.black.withValues(alpha: 0.55)), children: [
          const TextSpan(text: 'Flight number '),
          TextSpan(text: '(optional)', style: TextStyle(fontWeight: FontWeight.w400, color: Colors.black.withValues(alpha: 0.4))),
        ])),
      ),
      TextField(
        controller: _flight,
        maxLength: 12,
        textCapitalization: TextCapitalization.characters,
        autocorrect: false,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(
          hintText: 'e.g. SV 1022',
          counterText: '',
          filled: true,
          fillColor: C.stone100,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: C.brand500, width: 2)),
        ),
      ),
      if (recent.isNotEmpty) ...[
        const SizedBox(height: 24),
        Text('Recent locations', style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.5))),
        const SizedBox(height: 4),
        for (final p in recent)
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => _chooseRecent(p),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Row(children: [
                Icon(Icons.history_rounded, size: 20, color: Colors.black.withValues(alpha: 0.6)),
                const SizedBox(width: 16),
                Expanded(
                  child: Text.rich(
                    TextSpan(style: const TextStyle(fontSize: 15), children: [
                      TextSpan(text: p.s('nameEn') ?? ''),
                      if ((p.s('cityName') ?? '').isNotEmpty) TextSpan(text: ', ${p.s('cityName')}', style: TextStyle(color: Colors.black.withValues(alpha: 0.45))),
                    ]),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ]),
            ),
          ),
      ],
      if (tripType == 'STANDARD') ...[
        const SizedBox(height: 24),
        Text('Book ahead: at least ${leadLabel(cfg.n('minLeadMin').toInt())} before pickup inside a city, ${leadLabel(cfg.n('intercityMinLeadMin').toInt())} for city to city trips.', style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.4))),
      ],
      if (_error.isNotEmpty) ...[const SizedBox(height: 12), _errorBox(_error)],
    ]);
  }

  Widget _destRow(int i, Spot? here) {
    final d = _dests[i];
    final last = i == _dests.length - 1;
    final value = last && d.place != null && _dropSpot != null ? {...d.place!, 'nameEn': _dropSpot!.title} : d.place;
    void onChanged(PlaceValue? p) => setState(() {
          d.place = p;
          if (last) _dropPin = null;
        });
    final near = _nearPt ?? here;
    return Padding(
      key: ValueKey(d.key),
      padding: const EdgeInsets.only(top: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: isDistrict
                ? PlaceInput(value: value, onChanged: onChanged, cityId: riyadhCityId, exclude: 'district', near: near, allowCreate: false, dot: last ? 'drop' : 'stop', placeholder: last ? 'Where to? Mall, centre, place…' : 'Stop ${i + 1}')
                : PlaceInput(value: value, onChanged: onChanged, near: near, dot: last ? 'drop' : 'stop', placeholder: last ? 'Where to?' : 'Stop ${i + 1}', autoFocus: i == 0 && init.mOrNull('pin') != null && d.place == null),
          ),
          if (_dests.length > 1)
            IconButton(
              tooltip: 'Remove ${last ? 'Destination' : 'Stop ${i + 1}'}',
              onPressed: () => setState(() => _dests.removeAt(i)),
              icon: Icon(Icons.close_rounded, size: 18, color: Colors.black.withValues(alpha: 0.6)),
            ),
        ]),
        if (last)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: _drop != null
                ? _pinBox(
                    drop: true,
                    ic: Icons.location_on_outlined,
                    title: 'Exact drop-off spot',
                    acc: null,
                    ar: _dropSpot?.ar,
                    sub: _dropKey != null && !_spots.containsKey(_dropKey) ? 'Finding the road and landmarks…' : (_dropSpot?.sub ?? (d.place != null ? 'near ${d.place!.s('nameEn')}' : '')),
                    onChange: _openDropPin,
                    onRemove: () => setState(() => _dropPin = null),
                  )
                : _link(Icons.location_on_outlined, d.place != null ? 'Set exact drop-off spot on map' : 'Or drop a pin for your destination', _openDropPin, bold: false),
          ),
        if (!last)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Row(children: [
                for (final b in breakOptions)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: Material(
                      color: d.breakMin == b ? C.amber500 : C.stone200,
                      borderRadius: BorderRadius.circular(99),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(99),
                        onTap: () => setState(() => d.breakMin = b),
                        child: Container(
                          height: 36,
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          alignment: Alignment.center,
                          child: b == 0
                              ? Text('No break', style: TextStyle(fontSize: 13, color: d.breakMin == b ? Colors.black : Colors.black.withValues(alpha: 0.7)))
                              : Row(children: [
                                  Icon(Icons.coffee_outlined, size: 13, color: d.breakMin == b ? Colors.black : Colors.black.withValues(alpha: 0.7)),
                                  const SizedBox(width: 4),
                                  Text('${b}m', style: TextStyle(fontSize: 13, color: d.breakMin == b ? Colors.black : Colors.black.withValues(alpha: 0.7))),
                                ]),
                        ),
                      ),
                    ),
                  ),
              ]),
            ),
          ),
      ]),
    );
  }

  Widget _pickerBox(String label, String value, VoidCallback onTap) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(left: 4, bottom: 4), child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Colors.black.withValues(alpha: 0.55)))),
        Material(
          color: C.stone100,
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: onTap,
            child: Container(height: 48, alignment: Alignment.centerLeft, padding: const EdgeInsets.symmetric(horizontal: 16), child: Text(value, style: const TextStyle(fontSize: 15, color: Colors.black))),
          ),
        ),
      ]);

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, firstDate: DateTime(now.year, now.month, now.day), lastDate: now.add(const Duration(days: 365)), initialDate: _when.isBefore(now) ? now : _when);
    if (d != null) setState(() => _when = DateTime(d.year, d.month, d.day, _when.hour, _when.minute));
  }

  Future<void> _pickTime() async {
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_when));
    if (t != null) {
      // 5-minute steps, like the website's time box
      final m = (t.minute / 5).round() * 5;
      setState(() => _when = DateTime(_when.year, _when.month, _when.day, t.hour).add(Duration(minutes: m)));
    }
  }

  Widget _errorBox(String t) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(color: C.rose500.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
        child: Text(t, style: const TextStyle(fontSize: 14, color: C.rose700)),
      );

  Widget _reviewStep(BuildContext context) {
    final cats = cfg.l('categories');
    final services = cfg.l('services');
    final flight = _flight.text.trim();
    final mapH = (MediaQuery.sizeOf(context).height * 0.3).clamp(224.0, 400.0);
    final optsLabel = [_svc.isNotEmpty ? '${_svc.length} extra${_svc.length > 1 ? 's' : ''}' : 'Extras & note', _womenOnly ? 'Women-only' : ''].where((x) => x.isNotEmpty).join(' · ');
    return ListView(key: const ValueKey('review'), padding: const EdgeInsets.only(bottom: 128), children: [
      RideMap(points: _mapPoints, route: true, stats: true, height: mapH, radius: 0),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(16)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _reviewRow(
                dot: C.emerald500,
                title: Text.rich(TextSpan(children: [TextSpan(text: _pickupName ?? ''), if (_pin != null) const TextSpan(text: ' · exact pin', style: TextStyle(fontSize: 12, color: C.emerald700))]), maxLines: 1, overflow: TextOverflow.ellipsis),
                sub: _pickupSpot?.sub,
              ),
              if (isHourly)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Row(children: [Icon(Icons.schedule_rounded, size: 14, color: Colors.black.withValues(alpha: 0.6)), const SizedBox(width: 12), Text('$_hours hours with your chauffeur', style: const TextStyle(fontSize: 15))]),
                ),
              if (!isHourly)
                for (var i = 0; i < _dests.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: _reviewRow(
                      dot: i == _dests.length - 1 ? C.brand500 : C.amber500,
                      title: Text.rich(
                        TextSpan(children: [
                          TextSpan(text: i == _dests.length - 1 ? (_dropName ?? '') : (_dests[i].place?.s('nameEn') ?? '')),
                          if (_drop != null && i == _dests.length - 1) const TextSpan(text: ' · exact pin', style: TextStyle(fontSize: 12, color: C.teal700)),
                        ]),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      sub: i == _dests.length - 1 ? _dropSpot?.sub : null,
                      trailing: _dests[i].breakMin > 0 && i < _dests.length - 1
                          ? Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.coffee_outlined, size: 12, color: C.amber700), const SizedBox(width: 4), Text('${_dests[i].breakMin}m', style: const TextStyle(fontSize: 12, color: C.amber700))])
                          : null,
                    ),
                  ),
              const SizedBox(height: 10),
              Divider(height: 1, color: Colors.black.withValues(alpha: 0.05)),
              const SizedBox(height: 10),
              Row(children: [
                Icon(Icons.schedule_rounded, size: 14, color: Colors.black.withValues(alpha: 0.6)),
                const SizedBox(width: 12),
                Expanded(child: Text('${fmtLocalLong(_when)}${flight.isNotEmpty ? ' · Flight ${flight.toUpperCase()}' : ''}', style: TextStyle(fontSize: 15, color: Colors.black.withValues(alpha: 0.7)))),
                GestureDetector(onTap: _goWhere, child: const Text('Change', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.brand600))),
              ]),
            ]),
          ),
          if (cats.isNotEmpty) ...[
            const SizedBox(height: 24),
            Row(children: [Icon(Icons.directions_car_outlined, size: 18, color: Colors.black.withValues(alpha: 0.8)), const SizedBox(width: 8), Text('Choose your car', style: TextStyle(fontSize: 16, color: Colors.black.withValues(alpha: 0.8)))]),
            const SizedBox(height: 12),
            CarPicker(
              options: cats,
              value: _categoryId,
              fixed: isHourly,
              onChanged: (id) {
                setState(() => _busyNote = '');
                if (id == _categoryId) return;
                setState(() {
                  _categoryId = id;
                  _fare = null;
                });
                _loadQuote();
              },
              onBusy: (c) => setState(() => _busyNote = 'All ${c.s('name')} cars are busy now. Try booking another car.'),
              price: (c) => _quote == null
                  ? null
                  : (c.s('id') == _categoryId ? _quote!.nOrNull('recommended') : _quote!.l('options').where((o) => o.s('categoryId') == c.s('id')).firstOrNull?.nOrNull('recommended')),
              free: (c) => _avail == null ? null : (_avail![c.s('id')]?.n('free') ?? 0).toInt(),
            ),
            if (_quoteErr.isNotEmpty) ...[const SizedBox(height: 12), _errorBox(_quoteErr)],
            if (_busyNote.isNotEmpty && !_noneFree) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(color: C.amber500.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(padding: EdgeInsets.only(top: 2), child: Icon(Icons.directions_car_outlined, size: 16, color: C.amber900)),
                  const SizedBox(width: 8),
                  Expanded(child: Text(_busyNote, style: const TextStyle(fontSize: 14, color: C.amber900))),
                  GestureDetector(onTap: () => setState(() => _busyNote = ''), child: const Text('OK', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.amber900, decoration: TextDecoration.underline))),
                ]),
              ),
            ],
            if (_noneFree) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(color: C.rose500.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
                child: Wrap(children: [
                  const Text('All cars are busy at this time. ', style: TextStyle(fontSize: 14, color: C.rose700)),
                  GestureDetector(onTap: _goWhere, child: const Text('Pick another time', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.rose700, decoration: TextDecoration.underline))),
                ]),
              ),
            ],
          ],
          const SizedBox(height: 20),
          Material(
            color: C.stone100,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => setState(() => _showOptions = !_showOptions),
              child: Container(
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                child: Row(children: [
                  const Icon(Icons.tune_rounded, size: 16),
                  const SizedBox(width: 8),
                  Expanded(child: Text(optsLabel, style: const TextStyle(fontSize: 14))),
                  Icon(_showOptions ? Icons.keyboard_arrow_down_rounded : Icons.chevron_right_rounded, size: 16, color: Colors.black.withValues(alpha: 0.5)),
                ]),
              ),
            ),
          ),
          if (_showOptions)
            Container(
              margin: const EdgeInsets.only(top: 8),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(16)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (cfg.b('isFemale')) ChipButton(label: 'Women-only', on: _womenOnly, onTap: () => setState(() => _womenOnly = !_womenOnly)),
                  for (final s in services)
                    ChipButton(
                      label: s.s('label') ?? '',
                      on: _svc.contains(s.s('key')),
                      onTap: () => setState(() => _svc.contains(s.s('key')) ? _svc.remove(s.s('key')) : _svc.add(s.s('key')!)),
                    ),
                ]),
                const SizedBox(height: 12),
                TextField(
                  controller: _note,
                  maxLength: 300,
                  decoration: InputDecoration(
                    hintText: 'Note for chauffeur',
                    counterText: '',
                    filled: true,
                    fillColor: C.stone200,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                  ),
                ),
              ]),
            ),
          if (_error.isNotEmpty) ...[const SizedBox(height: 12), _errorBox(_error)],
        ]),
      ),
    ]);
  }

  Widget _reviewRow({required Color dot, required Widget title, String? sub, Widget? trailing}) => Row(children: [
        Container(width: 10, height: 10, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            DefaultTextStyle.merge(style: const TextStyle(fontSize: 15, color: Colors.black), child: title),
            if (sub != null && sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.55))),
          ]),
        ),
        ?trailing,
      ]);
}

String fmtDateLocal(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
String fmtTimeLocal(DateTime d) => '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

/// Riyadh / Hourly / City to city tabs with the lead-time badge.
class _ModeTabs extends StatelessWidget {
  const _ModeTabs({required this.active, required this.leads, required this.hourly});
  final String active;
  final Map<String, int> leads;
  final bool hourly;
  static const _modes = [('RIYADH_DISTRICT', 'Riyadh', Icons.directions_car_outlined), ('HOURLY', 'Hourly', Icons.schedule_rounded), ('STANDARD', 'City to city', Icons.route_outlined)];

  @override
  Widget build(BuildContext context) {
    final modes = _modes.where((m) => hourly || m.$1 != 'HOURLY').toList();
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: C.stone100, borderRadius: BorderRadius.circular(16)),
      child: Row(children: [
        for (final m in modes)
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(2),
              child: Material(
                color: m.$1 == active ? Colors.black : Colors.transparent,
                elevation: m.$1 == active ? 3 : 0,
                borderRadius: BorderRadius.circular(12),
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: m.$1 == active ? null : () => context.replace(bookPath[m.$1]!),
                  child: SizedBox(
                    height: 56,
                    child: Stack(children: [
                      Center(
                        child: Column(mainAxisSize: MainAxisSize.min, children: [
                          Icon(m.$3, size: 19, color: m.$1 == active ? Colors.white : Colors.black.withValues(alpha: 0.6)),
                          const SizedBox(height: 2),
                          Text(m.$2, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: m.$1 == active ? Colors.white : Colors.black.withValues(alpha: 0.6))),
                        ]),
                      ),
                      Positioned(
                        right: 6,
                        top: 6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          decoration: BoxDecoration(color: m.$1 == active ? C.emerald400 : C.emerald100, borderRadius: BorderRadius.circular(99)),
                          child: Text(shortLead(leads[m.$1] ?? 0), style: TextStyle(fontSize: 10, height: 1.6, fontWeight: FontWeight.w700, color: m.$1 == active ? Colors.black : C.emerald800)),
                        ),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
          ),
      ]),
    );
  }
}

const _blurb = {
  'economy': 'Everyday rides, best price',
  'business': 'Executive sedans, top-rated chauffeurs',
  'suv': 'GMC, vans · 7+ seats, room for bags',
  'premium': 'Top cars, top-rated chauffeurs',
};

/// Car types as a list: picture, name and blurb on the left, the price on the right (components/passenger/CarPicker.tsx).
class CarPicker extends StatelessWidget {
  const CarPicker({super.key, required this.options, required this.value, required this.onChanged, this.onBusy, required this.price, this.free, this.fixed = false});
  final List<Json> options;
  final String? value;
  final ValueChanged<String> onChanged;
  final void Function(Json c)? onBusy;
  final num? Function(Json c) price;
  final int? Function(Json c)? free;
  final bool fixed;

  @override
  Widget build(BuildContext context) => Column(children: [
        for (final c in options)
          Builder(builder: (context) {
            final on = c.s('id') == value;
            final p = price(c);
            final n = free?.call(c);
            final busy = n == 0;
            final key = c.s('key') ?? '';
            final photo = c.s('photo');
            return Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Opacity(
                opacity: busy ? 0.5 : 1,
                child: Material(
                  color: on && !busy ? C.stone100 : Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: busy ? C.stone200 : (on ? Colors.black : C.stone200), width: 2)),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () {
                      if (busy) {
                        Sound.play('error');
                        onBusy?.call(c);
                        return;
                      }
                      if (!on) Sound.play('tap');
                      onChanged(c.s('id')!);
                    },
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(children: [
                        SizedBox(
                          width: 96,
                          height: 56,
                          child: ColorFiltered(
                            colorFilter: busy ? const ColorFilter.matrix([0.33, 0.33, 0.33, 0, 0, 0.33, 0.33, 0.33, 0, 0, 0.33, 0.33, 0.33, 0, 0, 0, 0, 0, 1, 0]) : const ColorFilter.mode(Colors.transparent, BlendMode.dst),
                            child: photo != null && photo.isNotEmpty
                                ? Image.network(Api.I.absolute(photo), fit: BoxFit.contain, errorBuilder: (_, _, _) => _art(key))
                                : _art(key),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(c.s('name') ?? '', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, height: 1.2)),
                            Text(busy ? 'All busy now · try another' : (fixed ? 'Fixed price' : (_blurb[key] ?? 'Comfortable ride')), style: TextStyle(fontSize: 14, color: Colors.black.withValues(alpha: 0.6))),
                          ]),
                        ),
                        Text(busy ? 'Busy' : (p == null ? '…' : sar(p)), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, fontFeatures: [FontFeature.tabularFigures()])),
                      ]),
                    ),
                  ),
                ),
              ),
            );
          }),
      ]);

  Widget _art(String key) => SvgPicture.asset('assets/svg/car_${key == 'suv' ? 'suv' : (key == 'premium' || key == 'business' ? 'business' : 'economy')}.svg', fit: BoxFit.contain);
}
