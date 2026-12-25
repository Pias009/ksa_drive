import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/live.dart';
import '../../core/nav.dart';
import '../../core/session.dart';
import '../../ui/feedback.dart';
import '../../ui/motion.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/app_shell.dart';
import '../../widgets/loaded.dart';
import '../../widgets/map_sheet.dart';
import '../../widgets/pin_picker.dart';
import '../../widgets/place_input.dart';
import '../../widgets/ride_map.dart';
import '../../widgets/ride_parts.dart';
import '../../widgets/map_credit.dart';
import '../../widgets/voice_test.dart';

String _greeting() {
  final h = DateTime.now().toUtc().add(const Duration(hours: 3)).hour; // Riyadh time
  return h < 5 ? 'Good evening' : (h < 12 ? 'Good morning' : (h < 17 ? 'Good afternoon' : 'Good evening'));
}

/// Passenger home (app/(passenger)/ride + RiderHome): rate the last ride first, else map, "Where to?" and shortcuts.
class PassengerHomeScreen extends StatelessWidget {
  const PassengerHomeScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/passenger/home',
        builder: (context, d, reload) {
          final toRate = d.mOrNull('toRate');
          if (toRate != null && toRate.mOrNull('driver') != null) {
            return PageBody(children: [RateGate(ride: toRate, onDone: reload)]);
          }
          return _RiderHome(d: d);
        },
      );
}

class _RiderHome extends StatelessWidget {
  const _RiderHome({required this.d});
  final Json d;

  Future<void> _dropPin(BuildContext context) async {
    while (true) {
      final r = await openPinPicker(context);
      if (r == null || !context.mounted) return;
      final city = r.place.s('cityName');
      final ok = await confirmSheet(
        title: 'Add this place as your pickup?',
        iconName: 'pin',
        bodyWidget: Text.rich(TextSpan(children: [
          const TextSpan(text: 'Near '),
          TextSpan(text: r.place.s('nameEn') ?? '', style: const TextStyle(fontWeight: FontWeight.w700, color: C.ink)),
          TextSpan(text: '${city != null && city.isNotEmpty ? ', $city' : ''}. Next, choose where you\'re going.'),
        ])),
        confirmLabel: 'Yes, choose destination',
        cancelLabel: 'Move pin',
      );
      if (!context.mounted) return;
      if (ok) {
        context.push('/ride/book?pin=${r.lat.toStringAsFixed(6)},${r.lng.toStringAsFixed(6)}&from=${Uri.encodeComponent(r.place.s('id') ?? '')}');
        return;
      }
      // "Move pin": open the picker again so they can move it
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = d.mOrNull('active');
    final busy = active != null;
    final hourly = d.m('hourly');
    final recent = d.l('recent').take(5).toList();
    final mapH = (MediaQuery.sizeOf(context).height * 0.3).clamp(180.0, 340.0);
    return MapSheet(
      mapHeight: mapH,
      map: (height, cover) => RideMap(points: const [], height: height, cover: cover, radius: 0, expandable: false),
      child: Entrance(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: Entrance.items([
        Text('${_greeting()},', style: const TextStyle(fontSize: 14, color: C.muted)),
        const SizedBox(height: 2),
        Text(d.s('firstName') ?? firstName(Session.I.user?.s('name')), style: const TextStyle(fontSize: 24, height: 1.2, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: Colors.black)),
        const SizedBox(height: 16),
        if (active != null) ...[
          _ActiveRide(ride: active),
          const SizedBox(height: 12),
          const Row(children: [
            Icon(Icons.info_outline_rounded, size: 18, color: C.muted),
            SizedBox(width: 8),
            Expanded(child: Text('Finish your current ride to book another.', style: TextStyle(fontSize: 14, color: C.muted))),
          ]),
        ] else ...[
          Pressable(child: Material(
            color: Colors.black,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => context.push('/ride/book'),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 60),
                child: Row(children: [
                  const SizedBox(width: 14),
                  const IconDisc(Icons.search_rounded, size: 36, color: Colors.black, background: Colors.white),
                  const SizedBox(width: 12),
                  const Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text('Where to?', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: Colors.white)))),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(99)),
                    child: const Row(children: [
                      Icon(Icons.schedule_rounded, size: 16, color: Colors.white),
                      SizedBox(width: 6),
                      Text('Schedule', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: Colors.white)),
                    ]),
                  ),
                  const SizedBox(width: 14),
                ]),
              ),
            ),
          )),
          const SizedBox(height: 12),
          Pressable(child: Material(
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: C.line)),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => _dropPin(context),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 60),
                child: const Row(children: [
                  SizedBox(width: 14),
                  IconDisc(Icons.location_on_outlined, size: 36),
                  SizedBox(width: 12),
                  Expanded(child: Text('Drop a pin for pickup', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: Colors.black))),
                  Icon(Icons.chevron_right_rounded, size: 20, color: C.muted),
                  SizedBox(width: 14),
                ]),
              ),
            ),
          )),
        ],
        const SizedBox(height: 28),
        const SectionTitle('Ride options'),
        IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Expanded(child: _ServiceTile(href: '/ride/book/district', icon: Icons.directions_car_outlined, title: 'Riyadh', sub: '${leadLabel(d.n('riyadhMinLeadMin').toInt())} ahead', disabled: busy)),
            if (hourly.b('enabled')) ...[
              const SizedBox(width: 12),
              Expanded(child: _ServiceTile(href: '/ride/book/hourly', icon: Icons.schedule_rounded, title: 'Hourly', sub: '${leadLabel(hourly.n('leadMin').toInt())} ahead', disabled: busy)),
            ],
            const SizedBox(width: 12),
            Expanded(child: _ServiceTile(href: '/ride/book', icon: Icons.route_outlined, title: 'City to city', sub: '${leadLabel(d.n('intercityMinLeadMin').toInt())} ahead', disabled: busy)),
          ]),
        ),
        if (recent.isNotEmpty && !busy) ...[
          const SizedBox(height: 28),
          const SectionTitle('Go again', gap: 4),
          for (final (i, p) in recent.indexed) ...[
            if (i > 0) const Divider(height: 1, indent: 56, color: C.line),
            InkWell(
              onTap: () => context.push('/ride/book?to=${Uri.encodeComponent(p.s('id') ?? '')}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Row(children: [
                  const IconDisc(Icons.history_rounded, color: C.ink, background: C.stone100),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(p.s('nameEn') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
                      if ((p.s('cityName') ?? '').isNotEmpty) Text(p.s('cityName')!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: C.muted)),
                    ]),
                  ),
                  const Icon(Icons.chevron_right_rounded, size: 20, color: C.muted),
                ]),
              ),
            ),
          ],
        ],
      ]))),
    );
  }
}

/// The ride going on now: opens it.
class _ActiveRide extends StatelessWidget {
  const _ActiveRide({required this.ride});
  final Json ride;
  @override
  Widget build(BuildContext context) => Material(
        color: C.brand600,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () => context.push('/ride/${ride.s('id')}'),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              const _Ping(),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  RouteText(ride.s('from') ?? '', ride.s('to') ?? '', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.white)),
                  const SizedBox(height: 2),
                  Text('${ride.s('label')} · ${fmtDateTime(ride.s('scheduledAt'))}', style: TextStyle(fontSize: 13, color: Colors.white.withValues(alpha: 0.85))),
                ]),
              ),
              const SizedBox(width: 12),
              const Icon(Icons.chevron_right_rounded, size: 24, color: Colors.white),
            ]),
          ),
        ),
      );
}

class _Ping extends StatelessWidget {
  const _Ping();
  @override
  Widget build(BuildContext context) => SizedBox(
        width: 12,
        height: 12,
        child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          Loop(
            duration: const Duration(seconds: 1),
            builder: (_, t, _) => Transform.scale(
              scale: 1 + t,
              child: Container(width: 12, height: 12, decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.7 * (1 - t)), shape: BoxShape.circle)),
            ),
          ),
          Container(width: 12, height: 12, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle)),
        ]),
      );
}

class _ServiceTile extends StatelessWidget {
  const _ServiceTile({required this.href, required this.icon, required this.title, required this.sub, this.disabled = false});
  final String href, title, sub;
  final IconData icon;
  final bool disabled;
  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: disabled ? 0.5 : 1,
      child: Pressable(
        enabled: !disabled,
        scale: 0.95,
        child: DecoratedBox(
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: Color(0x1410292A), blurRadius: 14, offset: Offset(0, 5))]),
          child: Material(
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: const BorderSide(color: C.brand100)),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: disabled ? null : () => context.push(href),
              child: Ink(
                decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [C.brand50, Colors.white], stops: [0, 0.7])),
                padding: const EdgeInsets.fromLTRB(8, 18, 8, 16),
                child: Column(children: [
                  Container(
                    width: 60,
                    height: 60,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [C.brand500, C.brand700]),
                      border: Border.all(color: Colors.white, width: 3),
                      boxShadow: const [BoxShadow(color: Color(0x33084A4C), blurRadius: 10, offset: Offset(0, 4))],
                    ),
                    child: Center(child: MotionIcon(icon, size: 28, color: Colors.white, delay: 160)),
                  ),
                  const SizedBox(height: 14),
                  FittedBox(fit: BoxFit.scaleDown, child: Text(title, maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600, color: C.ink, fontSize: 16, letterSpacing: -0.2))),
                  const SizedBox(height: 4),
                  Text(sub, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, height: 1.3, color: C.muted)),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Passengers must rate their last completed ride before booking another one (components/passenger/RateGate.tsx).
class RateGate extends StatefulWidget {
  const RateGate({super.key, required this.ride, required this.onDone});
  final Json ride;
  final Future<void> Function() onDone;
  @override
  State<RateGate> createState() => _RateGateState();
}

class _RateGateState extends State<RateGate> {
  int _stars = 0;
  final _comment = TextEditingController();
  String? _error;
  bool _pending = false;
  static const _labels = ['', 'Very bad', 'Bad', 'OK', 'Good', 'Excellent'];

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _pending = true;
      _error = null;
    });
    try {
      await Api.I.act('rateRide', args: [widget.ride.s('id'), _stars, _comment.text]);
      await widget.onDone();
      Live.I.bump();
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.ride;
    final dr = r.m('driver');
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          color: C.brand700,
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Before your next booking', style: TextStyle(fontSize: 13, color: Colors.white.withValues(alpha: 0.85))),
            const Text('Please rate your last ride', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: Colors.white)),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Avatar(name: dr.s('name') ?? '', src: dr.s('photo'), size: 48),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(dr.s('name') ?? '', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                  if ((r.s('route') ?? '').contains(' → '))
                    RouteText(r.s('route')!.split(' → ').first, r.s('route')!.split(' → ').last, style: const TextStyle(fontSize: 14, color: C.muted))
                  else
                    Text(r.s('route') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: C.muted)),
                  Text('${fmtDateTime(r.s('when'))} · ${sar(r.nOrNull('fare'))}', style: const TextStyle(fontSize: 12, color: C.muted)),
                ]),
              ),
            ]),
            const SizedBox(height: 16),
            Center(child: StarPicker(value: _stars, onChanged: (n) => setState(() => _stars = n))),
            Text(_stars == 0 ? 'Tap a star to rate' : _labels[_stars], textAlign: TextAlign.center, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: _stars == 0 ? C.muted : C.brand700)),
            const SizedBox(height: 12),
            TextField(controller: _comment, minLines: 3, maxLines: 5, maxLength: 300, decoration: inputDeco(hint: 'Tell us about the chauffeur and the car (optional)').copyWith(counterText: '')),
            const SizedBox(height: 12),
            const Text("Your rating appears on the chauffeur's profile. Best-rated chauffeurs get priority for new bookings.", style: TextStyle(fontSize: 12, color: C.muted)),
            if (_error != null) ...[const SizedBox(height: 12), AlertBox(_error!)],
            const SizedBox(height: 16),
            Btn('Submit rating & continue', size: BtnSize.lg, expand: true, loading: _pending, onPressed: _stars == 0 ? null : _submit),
          ]),
        ),
      ]),
    );
  }
}

/// My trips (app/(passenger)/ride/history).
class PassengerHistoryScreen extends StatelessWidget {
  const PassengerHistoryScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/passenger/history',
        builder: (context, d, _) => PageBody(children: [ // each card is its own item: only those on screen are built
          const PageTitle('My trips', sub: 'Open a trip to see details, rate your chauffeur or book it again.'),
          if (d.l('rides').isEmpty)
            EmptyState(icon: Icons.receipt_long_outlined, title: 'No trips yet', body: 'Your booked and finished trips are listed here.', action: Btn('Book a ride', onPressed: () => context.push('/ride/book/district')))
          else
            for (final r in d.l('rides')) RideCard(ride: r, hrefBase: '/ride', otherLabel: 'Chauffeur'),
        ]),
      );
}

/// Saved places (app/(passenger)/ride/places + SavedPlaces).
class PlacesScreen extends StatelessWidget {
  const PlacesScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/passenger/places',
        builder: (context, d, reload) => PageBody(children: [
          const PageTitle('Saved places', sub: 'Quick-pick these when you book a ride.'),
          _SavedPlaces(d: d, reload: reload),
        ]),
      );
}

class _SavedPlaces extends StatefulWidget {
  const _SavedPlaces({required this.d, required this.reload});
  final Json d;
  final Future<void> Function() reload;
  @override
  State<_SavedPlaces> createState() => _SavedPlacesState();
}

class _SavedPlacesState extends State<_SavedPlaces> {
  Json? _place;
  late final _label = TextEditingController(text: 'Home');
  bool _pending = false;

  @override
  void dispose() {
    _label.dispose();
    super.dispose();
  }

  Future<void> _remove(Json s) async {
    final ok = await confirmSheet(title: 'Remove ${s.s('label') ?? 'this place'}?', body: '${s.s('name') ?? 'It'} will no longer be in your saved places.', confirmLabel: 'Remove', cancelLabel: 'Keep', danger: true);
    if (ok && mounted) await _run(() => Api.I.act('removeSavedPlace', args: [s.s('id')]));
  }

  Future<void> _run(Future<void> Function() f) async {
    setState(() => _pending = true);
    try {
      await f();
      await widget.reload();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final saved = widget.d.l('saved');
    final recent = widget.d.l('recent');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (saved.isEmpty)
        const EmptyState(title: 'No saved places yet', body: 'Save Home and Work for one-tap booking.', icon: Icons.location_on_outlined)
      else
        for (final s in saved)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 12, 4, 12),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.line)),
              child: Row(children: [
                IconDisc(s.s('label') == 'Home' ? Icons.home_outlined : (s.s('label') == 'Work' ? Icons.work_outline_rounded : Icons.star_border_rounded)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.s('label') ?? '', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15)),
                    Text('${s.s('name')} · ${s.s('city')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: C.muted)),
                  ]),
                ),
                IconButton(
                  onPressed: _pending ? null : () => _remove(s),
                  tooltip: 'Remove ${s.s('label') ?? 'place'}',
                  icon: const Icon(Icons.delete_outline_rounded, size: 22, color: C.rose600),
                ),
              ]),
            ),
          ),
      const SizedBox(height: 12),
      AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const SectionTitle('Add a place'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final l in const ['Home', 'Work', 'Gym', 'School', 'Family'])
              ChipButton(label: l, on: _label.text == l, onColor: C.brand600, offColor: C.stone100, onTap: () => setState(() => _label.text = l)),
          ]),
          const SizedBox(height: 16),
          Field(label: 'Name', child: TextField(controller: _label, maxLength: 30, onChanged: (_) => setState(() {}), decoration: inputDeco().copyWith(counterText: ''))),
          const SizedBox(height: 16),
          Field(label: 'Place', child: PlaceInput(value: _place, onChanged: (p) => setState(() => _place = p), cityId: widget.d.s('cityId'), placeholder: 'Search the place')),
          const SizedBox(height: 20),
          Btn(
              'Save place',
              expand: true,
              loading: _pending,
              onPressed: _place == null
                  ? null
                  : () => _run(() async {
                        await Api.I.act('savePlaceForUser', args: [_place!.s('id'), _label.text]);
                        setState(() => _place = null);
                      }),
          ),
        ]),
      ),
      if (recent.isNotEmpty) ...[
        const SizedBox(height: 28),
        const SectionTitle('Recently used'),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final p in recent)
            Material(
              color: Colors.white,
              shape: StadiumBorder(side: BorderSide(color: C.line)),
              child: InkWell(
                customBorder: const StadiumBorder(),
                onTap: () => setState(() => _place = p),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), child: Text(p.s('nameEn') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14))),
              ),
            ),
        ]),
      ],
    ]);
  }
}

/// Profile (app/(passenger)/profile + ProfileForms).
class PassengerProfileScreen extends StatelessWidget {
  const PassengerProfileScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/passenger/profile',
        builder: (context, d, reload) {
          final u = d.m('user');
          return PageBody(children: [
            const PageTitle('Profile'),
            AppCard(
              child: Row(children: [
                Avatar(name: u.s('name') ?? '', src: Session.I.user?.s('photo'), size: 56),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(u.s('name') ?? '', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 17)),
                    const SizedBox(height: 2),
                    Text('${d.n('trips').toInt()} completed trips', style: const TextStyle(fontSize: 14, color: C.muted)),
                    const SizedBox(height: 4),
                    Stars(value: u.n('avgRating'), count: u.n('ratingCount')),
                  ]),
                ),
              ]),
            ),
            const SizedBox(height: 16),
            ProfileForms(user: u, cities: d.l('cities'), onSaved: reload),
            const SizedBox(height: 16),
            MenuCard(items: [
              MenuRow(Icons.record_voice_over_outlined, 'Test voice alerts', onTap: () => openVoiceTest(context)),
              MenuRow(Icons.help_outline_rounded, 'Help & support', onTap: () => openWeb('/support')),
              MenuRow(Icons.logout_rounded, 'Log out', danger: true, onTap: () => Session.I.logout()),
            ]),
            const SizedBox(height: 20),
            const MapCredit(),
          ]);
        },
      );
}

/// Account details + password (components/ProfileForms.tsx). [cities] empty = no city field (chauffeurs).
class ProfileForms extends StatefulWidget {
  const ProfileForms({super.key, required this.user, required this.cities, required this.onSaved});
  final Json user;
  final List<Json> cities;
  final Future<void> Function() onSaved;
  @override
  State<ProfileForms> createState() => _ProfileFormsState();
}

class _ProfileFormsState extends State<ProfileForms> {
  late final _name = TextEditingController(text: widget.user.s('name') ?? '');
  late final _phone = TextEditingController(text: widget.user.s('phone') ?? '');
  late String _city = widget.user.s('cityId') ?? (widget.cities.isNotEmpty ? widget.cities.first.s('id') ?? '' : '');
  final _current = TextEditingController(), _next = TextEditingController();
  String? _err1, _ok1, _err2, _ok2;
  bool _p1 = false, _p2 = false;

  @override
  void dispose() {
    for (final c in [_name, _phone, _current, _next]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _p1 = true;
      _err1 = _ok1 = null;
    });
    try {
      final r = await Api.I.act('updateProfile', form: {'name': _name.text, 'phone': _phone.text, if (widget.cities.isNotEmpty) 'cityId': _city});
      _ok1 = r.s('ok');
      if (_ok1 != null) toast(_ok1!, tone: ToastTone.success);
      await Session.I.refresh();
      await widget.onSaved();
    } catch (e) {
      _err1 = errorText(e);
      toastError(_err1!);
    } finally {
      if (mounted) setState(() => _p1 = false);
    }
  }

  Future<void> _password() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _p2 = true;
      _err2 = _ok2 = null;
    });
    try {
      final r = await Api.I.act('changePassword', form: {if (widget.user.b('hasPassword')) 'current': _current.text, 'next': _next.text});
      _ok2 = r.s('ok');
      if (_ok2 != null) toast(_ok2!, tone: ToastTone.success);
      _current.clear();
      _next.clear();
      await widget.onSaved();
    } catch (e) {
      _err2 = errorText(e);
      toastError(_err2!);
    } finally {
      if (mounted) setState(() => _p2 = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final hasPw = widget.user.b('hasPassword');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      AppCard(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const SectionTitle('Account', gap: 16),
          if (_err1 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_err1!)),
          if (_ok1 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_ok1!, tone: Tone.success)),
          if (widget.user.s('email') case final email?) ...[
            Field(label: 'Email', child: TextFormField(initialValue: email, enabled: false, style: const TextStyle(color: C.muted), decoration: inputDeco(fill: C.stone100))),
            const SizedBox(height: 16),
          ],
          Field(label: 'Full name', child: TextField(controller: _name, decoration: inputDeco())),
          const SizedBox(height: 16),
          Field(label: 'Mobile', child: TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: inputDeco())),
            if (widget.cities.isNotEmpty) ...[
              const SizedBox(height: 16),
                Field(
                  label: 'City',
                  child: DropdownButtonFormField<String>(
                    initialValue: widget.cities.any((c) => c.s('id') == _city) ? _city : null,
                    isExpanded: true,
                    items: [for (final c in widget.cities) DropdownMenuItem(value: c.s('id'), child: Text(c.s('nameEn') ?? '', overflow: TextOverflow.ellipsis))],
                    onChanged: (v) => setState(() => _city = v ?? _city),
                    decoration: inputDeco(),
                  ),
                ),
            ],
          const SizedBox(height: 20),
          Btn(_p1 ? 'Please wait…' : 'Save changes', expand: true, loading: _p1, onPressed: _save),
        ]),
      ),
      const SizedBox(height: 16),
      AppCard(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SectionTitle(hasPw ? 'Change password' : 'Set a password', gap: 16),
          if (_err2 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_err2!)),
          if (_ok2 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_ok2!, tone: Tone.success)),
          if (hasPw) ...[Field(label: 'Current password', child: SecretField(controller: _current)), const SizedBox(height: 16)],
          Field(label: 'New password', hint: 'At least 8 characters', child: SecretField(controller: _next, autofill: AutofillHints.newPassword)),
          const SizedBox(height: 20),
          Btn(_p2 ? 'Please wait…' : 'Update password', variant: BtnVariant.secondary, expand: true, loading: _p2, onPressed: _password),
        ]),
      ),
    ]);
  }
}
