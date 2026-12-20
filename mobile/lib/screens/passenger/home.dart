import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/live.dart';
import '../../core/nav.dart';
import '../../core/session.dart';
import '../../ui/feedback.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/app_shell.dart';
import '../../widgets/loaded.dart';
import '../../widgets/pin_picker.dart';
import '../../widgets/place_input.dart';
import '../../widgets/ride_map.dart';
import '../../widgets/ride_parts.dart';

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
            return PageBody(padding: const EdgeInsets.fromLTRB(16, 36, 16, 32), children: [RateGate(ride: toRate, onDone: reload)]);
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
    final recent = d.l('recent');
    final h = MediaQuery.sizeOf(context).height;
    final mapH = (h * 0.6).clamp(320.0, 640.0);
    return ListView(padding: EdgeInsets.zero, physics: const AlwaysScrollableScrollPhysics(), children: [
      SizedBox(
        height: mapH,
        child: Stack(children: [
          Positioned.fill(child: RideMap(points: const [], height: mapH, radius: 0)),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: 176,
            child: IgnorePointer(
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(begin: Alignment.bottomCenter, end: Alignment.topCenter, colors: [Colors.white, Colors.white.withValues(alpha: 0.75), Colors.white.withValues(alpha: 0)]),
                ),
              ),
            ),
          ),
          Positioned(
            left: 16,
            right: 16,
            bottom: 16,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('${_greeting()},', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Colors.black.withValues(alpha: 0.6))),
              Text(d.s('firstName') ?? firstName(Session.I.user?.s('name')), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600, color: Colors.black)),
              const SizedBox(height: 12),
              if (busy)
                Container(
                  height: 56,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  decoration: BoxDecoration(color: C.stone200.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.black.withValues(alpha: 0.1))),
                  child: Row(children: [
                    Icon(Icons.location_on_outlined, size: 20, color: Colors.black.withValues(alpha: 0.6)),
                    const SizedBox(width: 12),
                    Expanded(child: Text('Finish your current ride to book another', style: TextStyle(fontSize: 15, color: Colors.black.withValues(alpha: 0.6)))),
                  ]),
                )
              else ...[
                Material(
                  color: Colors.black,
                  borderRadius: BorderRadius.circular(16),
                  elevation: 10,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () => context.push('/ride/book'),
                    child: SizedBox(
                      height: 56,
                      child: Row(children: [
                        const SizedBox(width: 16),
                        Container(width: 32, height: 32, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle), child: const Icon(Icons.location_on_outlined, size: 16, color: Colors.black)),
                        const SizedBox(width: 12),
                        const Expanded(child: Text('Where to?', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: Colors.white))),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(99)),
                          child: Row(children: [
                            Icon(Icons.schedule_rounded, size: 14, color: Colors.white.withValues(alpha: 0.8)),
                            const SizedBox(width: 4),
                            Text('Schedule', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Colors.white.withValues(alpha: 0.8))),
                          ]),
                        ),
                        const SizedBox(width: 16),
                      ]),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                Material(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  elevation: 6,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () => _dropPin(context),
                    child: Container(
                      height: 48,
                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.black.withValues(alpha: 0.1))),
                      child: Row(children: [
                        const SizedBox(width: 16),
                        Container(width: 32, height: 32, decoration: const BoxDecoration(color: C.brand500, shape: BoxShape.circle), child: const Icon(Icons.location_on_outlined, size: 16, color: Colors.white)),
                        const SizedBox(width: 12),
                        const Expanded(child: Text('Drop a pin for pickup', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.black))),
                        Icon(Icons.chevron_right_rounded, size: 18, color: Colors.black.withValues(alpha: 0.4)),
                        const SizedBox(width: 12),
                      ]),
                    ),
                  ),
                ),
              ],
            ]),
          ),
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (active != null) ...[
            Material(
              color: C.brand500,
              borderRadius: BorderRadius.circular(16),
              elevation: 6,
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () => context.push('/ride/${active.s('id')}'),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  child: Row(children: [
                    const _Ping(),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${active.s('from')} → ${active.s('to')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Colors.white)),
                        Text('${active.s('label')} · ${fmtDateTime(active.s('scheduledAt'))}', style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.8))),
                      ]),
                    ),
                    const Text('View', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Colors.white)),
                    const Icon(Icons.chevron_right_rounded, size: 18, color: Colors.white),
                  ]),
                ),
              ),
            ),
            const SizedBox(height: 28),
          ],
          const Text('Ride options', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const SizedBox(height: 12),
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: _ServiceTile(href: '/ride/book/district', icon: Icons.directions_car_outlined, title: 'Riyadh', sub: '${leadLabel(d.n('riyadhMinLeadMin').toInt())}+ ahead', disabled: busy)),
              if (hourly.b('enabled')) ...[
                const SizedBox(width: 10),
                Expanded(child: _ServiceTile(href: '/ride/book/hourly', icon: Icons.schedule_rounded, title: 'Hourly', sub: '${leadLabel(hourly.n('leadMin').toInt())}+ ahead', disabled: busy)),
              ],
              const SizedBox(width: 10),
              Expanded(child: _ServiceTile(href: '/ride/book', icon: Icons.route_outlined, title: 'City to city', sub: '${leadLabel(d.n('intercityMinLeadMin').toInt())}+ ahead', disabled: busy)),
            ]),
          ),
          if (recent.isNotEmpty && !busy) ...[
            const SizedBox(height: 28),
            const Text('Go again', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            for (final p in recent.take(5)) ...[
              InkWell(
                onTap: () => context.push('/ride/book?to=${Uri.encodeComponent(p.s('id') ?? '')}'),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 56),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Row(children: [
                      Container(width: 40, height: 40, decoration: const BoxDecoration(color: C.stone100, shape: BoxShape.circle), child: Icon(Icons.history_rounded, size: 18, color: Colors.black.withValues(alpha: 0.7))),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(p.s('nameEn') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
                          if ((p.s('cityName') ?? '').isNotEmpty) Text(p.s('cityName')!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: Colors.black.withValues(alpha: 0.45))),
                        ]),
                      ),
                      Icon(Icons.chevron_right_rounded, size: 18, color: Colors.black.withValues(alpha: 0.3)),
                    ]),
                  ),
                ),
              ),
              if (p != recent.take(5).last) Divider(height: 1, color: Colors.black.withValues(alpha: 0.06)),
            ],
          ],
        ]),
      ),
    ]);
  }
}

class _Ping extends StatefulWidget {
  const _Ping();
  @override
  State<_Ping> createState() => _PingState();
}

class _PingState extends State<_Ping> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(seconds: 1))..repeat();
  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        width: 12,
        height: 12,
        child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          AnimatedBuilder(
            animation: _a,
            builder: (_, _) => Transform.scale(
              scale: 1 + _a.value,
              child: Container(width: 12, height: 12, decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.7 * (1 - _a.value)), shape: BoxShape.circle)),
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
    final body = Padding(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(width: 48, height: 48, decoration: BoxDecoration(color: C.stone200, borderRadius: BorderRadius.circular(12)), child: Icon(icon, size: 26, color: Colors.black)),
        const SizedBox(height: 12),
        Text(title, style: const TextStyle(fontWeight: FontWeight.w600, color: Colors.black, fontSize: 15)),
        const SizedBox(height: 2),
        Text(sub, style: TextStyle(fontSize: 12, height: 1.3, color: Colors.black.withValues(alpha: 0.5))),
      ]),
    );
    return Opacity(
      opacity: disabled ? 0.5 : 1,
      child: Material(
        color: C.stone100,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(borderRadius: BorderRadius.circular(16), onTap: disabled ? null : () => context.push(href), child: body),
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
            Text('BEFORE YOUR NEXT BOOKING', style: TextStyle(fontSize: 12, letterSpacing: 1, color: Colors.white.withValues(alpha: 0.7))),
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
                  Text(r.s('route') ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: C.muted)),
                  Text('${fmtDateTime(r.s('when'))} · ${sar(r.nOrNull('fare'))}', style: const TextStyle(fontSize: 12, color: C.muted)),
                ]),
              ),
            ]),
            const SizedBox(height: 16),
            Center(child: StarPicker(value: _stars, onChanged: (n) => setState(() => _stars = n))),
            SizedBox(height: 22, child: Center(child: Text(_labels[_stars], style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.brand700)))),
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
        builder: (context, d, _) => PageBody(children: [
          const PageTitle('My trips', sub: 'Open a trip to see details, rate your chauffeur or book it again.'),
          RideTable(rides: d.l('rides'), hrefBase: '/ride', otherLabel: 'Chauffeur'),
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
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.line)),
              child: Row(children: [
                Icon(s.s('label') == 'Home' ? Icons.home_outlined : (s.s('label') == 'Work' ? Icons.work_outline_rounded : Icons.star_border_rounded), size: 20, color: C.brand700),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.s('label') ?? '', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15)),
                    Text('${s.s('name')} · ${s.s('city')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: C.muted)),
                  ]),
                ),
                TextButton(
                  onPressed: _pending ? null : () => _run(() => Api.I.act('removeSavedPlace', args: [s.s('id')])),
                  child: const Text('Remove', style: TextStyle(fontSize: 14, color: C.rose600)),
                ),
              ]),
            ),
          ),
      const SizedBox(height: 12),
      AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('Add a place', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
          const SizedBox(height: 12),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final l in const ['Home', 'Work', 'Gym', 'School', 'Family'])
              GestureDetector(
                onTap: () => setState(() => _label.text = l),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                  decoration: BoxDecoration(color: _label.text == l ? C.brand600 : Colors.white, borderRadius: BorderRadius.circular(99), border: Border.all(color: _label.text == l ? C.brand600 : C.line)),
                  child: Text(l, style: TextStyle(fontSize: 12, color: _label.text == l ? Colors.white : C.ink)),
                ),
              ),
          ]),
          const SizedBox(height: 12),
          TextField(controller: _label, maxLength: 30, onChanged: (_) => setState(() {}), decoration: inputDeco().copyWith(counterText: '')),
          const SizedBox(height: 12),
          PlaceInput(value: _place, onChanged: (p) => setState(() => _place = p), cityId: widget.d.s('cityId'), placeholder: 'Search the place'),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: Btn(
              'Save place',
              loading: _pending,
              onPressed: _place == null
                  ? null
                  : () => _run(() async {
                        await Api.I.act('savePlaceForUser', args: [_place!.s('id'), _label.text]);
                        setState(() => _place = null);
                      }),
            ),
          ),
        ]),
      ),
      if (recent.isNotEmpty) ...[
        const SizedBox(height: 20),
        const Text('Recently used', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.muted)),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final p in recent)
            Material(
              color: Colors.white,
              shape: StadiumBorder(side: BorderSide(color: C.line)),
              child: InkWell(
                customBorder: const StadiumBorder(),
                onTap: () => setState(() => _place = p),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), child: Text(p.s('nameEn') ?? '', style: const TextStyle(fontSize: 14))),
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
              padding: const EdgeInsets.all(20),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(u.s('name') ?? '', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                    Text('${d.n('trips').toInt()} completed trips', style: const TextStyle(fontSize: 14, color: C.muted)),
                  ]),
                ),
                Stars(value: u.n('avgRating'), count: u.n('ratingCount')),
              ]),
            ),
            const SizedBox(height: 16),
            ProfileForms(user: u, cities: d.l('cities'), onSaved: reload),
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
          const Text('Account', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
          const SizedBox(height: 16),
          if (_err1 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_err1!)),
          if (_ok1 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_ok1!, tone: Tone.success)),
          Field(label: 'Email', child: TextField(controller: TextEditingController(text: widget.user.s('email') ?? ''), enabled: false, decoration: inputDeco(fill: C.stone100))),
          const SizedBox(height: 12),
          Field(label: 'Full name', child: TextField(controller: _name, decoration: inputDeco())),
          const SizedBox(height: 12),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: Field(label: 'Mobile', child: TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: inputDeco()))),
            if (widget.cities.isNotEmpty) ...[
              const SizedBox(width: 12),
              Expanded(
                child: Field(
                  label: 'City',
                  child: DropdownButtonFormField<String>(
                    initialValue: widget.cities.any((c) => c.s('id') == _city) ? _city : null,
                    isExpanded: true,
                    items: [for (final c in widget.cities) DropdownMenuItem(value: c.s('id'), child: Text(c.s('nameEn') ?? '', overflow: TextOverflow.ellipsis))],
                    onChanged: (v) => setState(() => _city = v ?? _city),
                    decoration: inputDeco(),
                  ),
                ),
              ),
            ],
          ]),
          const SizedBox(height: 16),
          Align(alignment: Alignment.centerLeft, child: Btn(_p1 ? 'Please wait…' : 'Save', loading: _p1, onPressed: _save)),
        ]),
      ),
      const SizedBox(height: 16),
      AppCard(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(hasPw ? 'Change password' : 'Set a password', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
          const SizedBox(height: 16),
          if (_err2 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_err2!)),
          if (_ok2 != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: AlertBox(_ok2!, tone: Tone.success)),
          if (hasPw) ...[Field(label: 'Current password', child: TextField(controller: _current, obscureText: true, decoration: inputDeco())), const SizedBox(height: 12)],
          Field(label: 'New password', hint: 'At least 8 characters', child: TextField(controller: _next, obscureText: true, decoration: inputDeco())),
          const SizedBox(height: 16),
          Align(alignment: Alignment.centerLeft, child: Btn(_p2 ? 'Please wait…' : 'Update password', variant: BtnVariant.secondary, loading: _p2, onPressed: _password)),
        ]),
      ),
    ]);
  }
}
