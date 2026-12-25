import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/nav.dart';
import '../core/public_info.dart';
import '../core/session.dart';
import '../core/sound.dart';
import '../ui/auth_kit.dart';
import '../ui/feedback.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// Skyline drawing along the bottom of the welcome and chauffeur sign-up screens.
class Skyline extends StatelessWidget {
  const Skyline({super.key, this.height = 176});
  final double height;
  @override
  Widget build(BuildContext context) => IgnorePointer(child: SizedBox(height: height, width: double.infinity, child: SvgPicture.asset('assets/svg/skyline.svg', fit: BoxFit.cover, alignment: Alignment.bottomCenter)));
}

/// A page that scrolls as one piece: content on top, then the footer and the skyline resting at the bottom edge.
class _SkylinePage extends StatelessWidget {
  const _SkylinePage({required this.child, this.footer});
  final Widget child;
  final Widget? footer;
  @override
  Widget build(BuildContext context) => CustomScrollView(slivers: [
        SliverSafeArea(
          bottom: false,
          sliver: SliverToBoxAdapter(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 560),
                child: Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), child: child),
              ),
            ),
          ),
        ),
        SliverFillRemaining(
          hasScrollBody: false,
          child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [?footer, const Skyline(height: 140)]),
        ),
      ]);
}

/// Small white label above a big heading.
class _Tag extends StatelessWidget {
  const _Tag({required this.text, required this.leading});
  final String text;
  final Widget leading;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99), border: Border.all(color: C.line)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          leading,
          const SizedBox(width: 8),
          Flexible(child: Text(text, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: C.brand700))),
        ]),
      );
}

/// One line of a list with a check mark.
class _Check extends StatelessWidget {
  const _Check(this.text, {required this.color, required this.mark});
  final String text;
  final Color color;
  final Color mark;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 1), child: Icon(Icons.check_rounded, size: 18, color: mark)),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TextStyle(fontSize: 14, height: 1.4, color: color))),
        ]),
      );
}

/// The welcome screen for visitors (components/Welcome.tsx).
class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});
  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  Json? _s = PublicInfo.cached;

  @override
  void initState() {
    super.initState();
    PublicInfo.load().then((d) {
      if (mounted) setState(() => _s = d);
    }).catchError((_) {});
  }

  int _n(String k, int def) => (_s?.nOrNull(k) ?? def).toInt();

  @override
  Widget build(BuildContext context) {
    final riyadh = _n('riyadhMinLeadMin', 60), hourly = _n('hourlyMinLeadMin', 60), intercity = _n('intercityMinLeadMin', 1440);
    return Scaffold(
      backgroundColor: C.cream,
      body: _SkylinePage(
        footer: Wrap(alignment: WrapAlignment.center, spacing: 4, children: [
          for (final (label, path) in const [('About', '/about'), ('Terms', '/terms'), ('Privacy', '/privacy'), ('Support', '/support')]) LinkBtn(label, color: C.brand700, onTap: () => openWeb(path)),
        ]),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Logo(),
                const Spacer(),
                LinkBtn('Log in', size: 15, color: C.brand700, onTap: () => context.push('/login')),
              ]),
              const SizedBox(height: 28),
              Rise(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  _Tag(text: 'Ride sharing across Saudi Arabia', leading: Container(width: 6, height: 6, decoration: const BoxDecoration(color: C.emerald500, shape: BoxShape.circle))),
                  const SizedBox(height: 12),
                  const Text('Riyadh Chauffeur.', style: TextStyle(fontSize: 36, height: 1.08, fontWeight: FontWeight.w600, letterSpacing: -0.8, color: C.ink)),
                  const SizedBox(height: 28),
                  Material(
                    color: C.brand900,
                    borderRadius: BorderRadius.circular(16),
                    elevation: 6,
                    shadowColor: C.brand900.withValues(alpha: 0.3),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(16),
                      onTap: () => context.push('/login?next=${Uri.encodeComponent('/ride/book/district')}'),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(12, 12, 20, 12),
                        child: Row(children: [
                          Stack(clipBehavior: Clip.none, children: [
                            Container(
                              width: 48,
                              height: 48,
                              decoration: BoxDecoration(color: C.sand, borderRadius: BorderRadius.circular(12)),
                              child: const Icon(Icons.directions_car_outlined, color: C.brand800, size: 24),
                            ),
                            Positioned(
                              right: -4,
                              top: -4,
                              child: Container(width: 12, height: 12, decoration: BoxDecoration(color: C.emerald400, shape: BoxShape.circle, border: Border.all(color: C.brand900, width: 2))),
                            ),
                          ]),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              const Text('Ride inside Riyadh', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: Colors.white, height: 1.2)),
                              const SizedBox(height: 2),
                              Text('Malls, centres & places · book ${leadLabel(riyadh)} ahead', style: TextStyle(fontSize: 14, color: Colors.white.withValues(alpha: 0.85))),
                            ]),
                          ),
                          const SizedBox(width: 8),
                          const Icon(Icons.arrow_forward_rounded, size: 22, color: C.sand),
                        ]),
                      ),
                    ),
                  ),
                ]),
              ),
              const SizedBox(height: 24),
              Rise(
                delay: 80,
                child: _JoinCard(
                  title: 'Join as a Customer',
                  points: [
                    'Inside Riyadh & hourly: book ${leadLabel(riyadh > hourly ? riyadh : hourly)} ahead',
                    'City to city: book ${leadLabel(intercity)} ahead',
                    'Set your fare within a fair range, up to 5 stops',
                    'Best-rated verified chauffeur, plate shown in the app',
                  ],
                  icon: Icons.person_outline_rounded,
                  primary: true,
                  onTap: () => context.push('/login?as=customer'),
                ),
              ),
              const SizedBox(height: 16),
              Rise(
                delay: 160,
                child: _JoinCard(
                  title: 'Join as a Chauffeur',
                  points: const ['Get rides assigned on the routes you drive', 'Accept or decline each assigned ride', 'Top ratings get top priority'],
                  icon: Icons.trip_origin_rounded,
                  onTap: () => context.push('/login?as=chauffeur'),
                ),
              ),
            ]),
      ),
    );
  }
}

class _JoinCard extends StatelessWidget {
  const _JoinCard({required this.title, required this.points, required this.icon, this.primary = false, required this.onTap});
  final String title;
  final List<String> points;
  final IconData icon;
  final bool primary;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final fg = primary ? Colors.white : C.ink;
    return Material(
      color: primary ? C.brand600 : Colors.white,
      elevation: primary ? 8 : 0,
      shadowColor: C.brand900.withValues(alpha: 0.2),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24), side: primary ? BorderSide.none : const BorderSide(color: C.line)),
      child: InkWell(
        borderRadius: BorderRadius.circular(24),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              IconDisc(icon, size: 44, color: primary ? Colors.white : C.brand600, background: primary ? Colors.white.withValues(alpha: 0.15) : C.brand50),
              const SizedBox(width: 12),
              Expanded(child: Text(title, style: TextStyle(fontSize: 18, height: 1.25, fontWeight: FontWeight.w600, color: fg))),
              const SizedBox(width: 8),
              Icon(Icons.arrow_forward_rounded, size: 22, color: primary ? C.sand : C.brand600),
            ]),
            const SizedBox(height: 8),
            for (final p in points) _Check(p, color: primary ? Colors.white.withValues(alpha: 0.92) : C.muted, mark: primary ? C.sand : C.brand600),
          ]),
        ),
      ),
    );
  }
}

/// Checks a form before it is sent: each wrong box gets its message under it, and the first one is scrolled into view.
mixin _Checks<T extends StatefulWidget> on State<T> {
  final _bad = <String, String>{};
  final _spots = <String, GlobalKey>{};

  /// [child] is the box called [name] in [_check].
  Widget _spot(String name, Widget child) => KeyedSubtree(key: _spots.putIfAbsent(name, GlobalKey.new), child: child);

  /// [rules]: box → what is wrong with it, or null. True when all are fine.
  bool _check(Map<String, String?> rules) {
    setState(() {
      _bad.clear();
      for (final e in rules.entries) {
        if (e.value != null) _bad[e.key] = e.value!;
      }
    });
    if (_bad.isEmpty) return true;
    Sound.play('error');
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final at = _spots[_bad.keys.firstOrNull]?.currentContext;
      if (at != null) Scrollable.ensureVisible(at, alignment: 0.3, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
    });
    return false;
  }

  /// The person is changing this box: its message goes away.
  void _fixed(String name) {
    if (_bad.containsKey(name)) setState(() => _bad.remove(name));
  }
}

// the same words as the website's sign-up (lib/actions/auth.ts)
String? _nameRule(String v) => v.trim().length < 3 ? 'Enter your full name.' : null;
String? _emailRule(String v) => RegExp(r'^\S+@\S+\.\S+$').hasMatch(v.trim()) ? null : 'Enter a valid email address.';
String? _phoneRule(String v) => v.trim().isEmpty ? 'Enter your mobile number.' : null;
String? _passwordRule(String v) => v.length < 8 ? 'Password must be at least 8 characters.' : null;

/// After a log-in or sign-up: load the account and open the screen it belongs on.
Future<void> _afterAuth(BuildContext context, {String? next}) async {
  final home = await Session.I.loggedInNow();
  if (!context.mounted) return;
  final n = next ?? '';
  final blocked = RegExp(r'^/(login|join|auth|forgot-password)?(/|\?|$)').hasMatch(n);
  final allowed = n.isNotEmpty && !blocked && isAppPath(n) && ((Session.I.isPassenger && (n.startsWith('/ride') || n.startsWith('/profile'))) || (Session.I.isDriver && n.startsWith('/driver')));
  context.go(allowed && home == (Session.I.isDriver ? '/driver' : '/ride') ? n : home);
}

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, this.as, this.next});
  final String? as; // customer | chauffeur
  final String? next;
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> with _Checks {
  final _id = TextEditingController();
  final _pw = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    if (!_check({'id': _id.text.trim().isEmpty ? 'Enter your email or mobile number.' : null, 'pw': _pw.text.isEmpty ? 'Enter your password.' : null})) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Api.I.act('login', form: {'identifier': _id.text, 'password': _pw.text, 'next': widget.next ?? ''});
      if (!mounted) return;
      await _afterAuth(context, next: widget.next);
    } catch (e) {
      final m = errorText(e);
      toastError(m);
      if (mounted) setState(() => _error = m);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final as = widget.as;
    return AuthShell(
      onLogo: () => context.go('/welcome'),
      backTo: '/welcome',
      title: as == 'chauffeur' ? 'Chauffeur log in' : (as == 'customer' ? 'Customer log in' : 'Welcome back'),
      sub: as != null ? "Log in, or create an account if you're new." : 'Log in to your goti account.',
      footer: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('New to goti?', textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: C.muted)),
        const SizedBox(height: 8),
        Btn('Create account', variant: BtnVariant.secondary, size: BtnSize.lg, expand: true, onPressed: () => context.push(as == 'chauffeur' ? '/join/driver' : '/join/passenger')),
      ]),
      child: AutofillGroup(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          FormMessage(error: _error),
          _spot('id', FloatField(controller: _id, label: 'Email or mobile', icon: 'user', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.username], error: _bad['id'], onChanged: (_) => _fixed('id'))),
          const SizedBox(height: 12),
          _spot('pw', PasswordField(controller: _pw, meter: false, autofill: AutofillHints.password, error: _bad['pw'], onChanged: (_) => _fixed('pw'), onSubmitted: _submit)),
          Align(alignment: Alignment.centerRight, child: LinkBtn('Forgot password?', color: C.brand700, onTap: () => context.push('/forgot-password${as != null ? '?as=$as' : ''}'))),
          const SizedBox(height: 4),
          Btn(_busy ? 'Logging in…' : 'Log in', size: BtnSize.lg, expand: true, loading: _busy, onPressed: _submit),
        ]),
      ),
    );
  }
}

/// Customer sign-up: name, nationality, mobile number, password. The number has its own dial code (+966 to start with).
class JoinPassengerScreen extends StatefulWidget {
  const JoinPassengerScreen({super.key});
  @override
  State<JoinPassengerScreen> createState() => _JoinPassengerScreenState();
}

class _JoinPassengerScreenState extends State<JoinPassengerScreen> with _Checks {
  final _name = TextEditingController(), _phone = TextEditingController(), _pw = TextEditingController();
  String? _nationality;
  String _country = 'SA'; // of the mobile number
  List<Json> _countries = PublicInfo.cached?.l('countries') ?? [];
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadCountries();
  }

  void _loadCountries() {
    PublicInfo.load().then((d) {
      if (mounted) setState(() => _countries = d.l('countries'));
    }).catchError((_) {});
  }

  Future<void> _pickDial() async {
    final code = await pickFromList<String>(context, label: 'Country code', value: _country, items: [for (final c in _countries) (c.s('code') ?? '', '${c.s('flag') ?? ''} ${c.s('name') ?? ''} (+${c.s('dial') ?? ''})')]);
    if (code != null && mounted) setState(() => _country = code);
  }

  @override
  void dispose() {
    for (final c in [_name, _phone, _pw]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    if (_countries.isEmpty) _loadCountries(); // no connection when the page opened
    if (!_check({'name': _nameRule(_name.text), 'nationality': _nationality == null ? 'Choose your nationality.' : null, 'phone': _phoneRule(_phone.text), 'pw': _passwordRule(_pw.text)})) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Api.I.act('signupPassenger', form: {'name': _name.text, 'nationality': _nationality!, 'country': _country, 'phone': _phone.text, 'password': _pw.text});
      if (!mounted) return;
      await _afterAuth(context);
    } catch (e) {
      final m = errorText(e);
      toastError(m);
      if (mounted) setState(() => _error = m);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    String dial = '966';
    for (final c in _countries) {
      if (c.s('code') == _country) dial = c.s('dial') ?? '966';
    }
    return AuthShell(
      onLogo: () => context.go('/welcome'),
      backTo: '/welcome',
      title: 'Join as a Customer',
      step: LinkBtn('Log in', size: 15, color: C.brand700, onTap: () => context.go('/login?as=customer')),
      child: AutofillGroup(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          FormMessage(error: _error),
          _spot('name', FloatField(controller: _name, label: 'Full name', icon: 'user', autofillHints: const [AutofillHints.name], keyboardType: TextInputType.name, error: _bad['name'], onChanged: (_) => _fixed('name'))),
          const SizedBox(height: 12),
          _spot(
            'nationality',
            FloatSelect<String>(
              label: 'Nationality',
              icon: 'flag',
              value: _nationality,
              items: [for (final c in _countries) (c.s('code') ?? '', '${c.s('flag') ?? ''} ${c.s('name') ?? ''}')],
              error: _bad['nationality'],
              onChanged: (v) {
                setState(() => _nationality = v);
                _fixed('nationality');
              },
            ),
          ),
          const SizedBox(height: 12),
          _spot('phone', FloatField(controller: _phone, label: 'Mobile number', lead: '+$dial', onLeadTap: _pickDial, keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational], error: _bad['phone'], onChanged: (_) => _fixed('phone'))),
          const SizedBox(height: 12),
          _spot('pw', PasswordField(controller: _pw, error: _bad['pw'], onChanged: (_) => _fixed('pw'), onSubmitted: _submit)),
          const SizedBox(height: 20),
          Btn(_busy ? 'Creating account…' : 'Create account', size: BtnSize.lg, expand: true, loading: _busy, onPressed: _submit),
          const SizedBox(height: 4),
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            LinkBtn('Terms', size: 13, color: C.muted, onTap: () => openWeb('/terms')),
            const SizedBox(width: 8),
            LinkBtn('Privacy', size: 13, color: C.muted, onTap: () => openWeb('/privacy')),
          ]),
        ]),
      ),
    );
  }
}

/// Chauffeur sign-up, step 1 of 5 (app/join/driver + ChauffeurSignupForm): Saudi Arabia only, no city.
class JoinDriverScreen extends StatefulWidget {
  const JoinDriverScreen({super.key});
  @override
  State<JoinDriverScreen> createState() => _JoinDriverScreenState();
}

class _JoinDriverScreenState extends State<JoinDriverScreen> with _Checks {
  final _name = TextEditingController(), _email = TextEditingController(), _phone = TextEditingController(), _birth = TextEditingController(), _nid = TextEditingController(), _pw = TextEditingController();
  String _idType = 'CITIZEN';
  int? _exp;
  final Set<String> _langs = {'Arabic'};
  bool _busy = false;
  String? _error;

  static const _requirements = ['A Saudi mobile number (+966)', 'Saudi National ID or a valid Iqama', 'A valid Saudi driving licence', 'A car registered in Saudi Arabia, with insurance'];

  @override
  void dispose() {
    for (final c in [_name, _email, _phone, _birth, _nid, _pw]) {
      c.dispose();
    }
    super.dispose();
  }

  DateTime _yearsAgo(int y) {
    final n = DateTime.now();
    return DateTime(n.year - y, n.month, n.day);
  }

  Future<void> _pickBirth() async {
    FocusScope.of(context).unfocus();
    final first = _yearsAgo(80), last = _yearsAgo(18);
    final cur = DateTime.tryParse(_birth.text);
    final d = await showDatePicker(context: context, firstDate: first, lastDate: last, initialDate: cur ?? DateTime(last.year - 12, last.month, last.day), initialDatePickerMode: DatePickerMode.year);
    if (d == null) return;
    _fixed('birth');
    _birth.text = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    final pattern = _idType == 'CITIZEN' ? RegExp(r'^1\d{9}$') : RegExp(r'^2\d{9}$');
    if (!_check({
      'name': _nameRule(_name.text),
      'email': _emailRule(_email.text),
      'phone': _phoneRule(_phone.text),
      'birth': _birth.text.isEmpty ? 'Choose your date of birth.' : null,
      'nid': pattern.hasMatch(_nid.text.trim()) ? null : (_idType == 'CITIZEN' ? 'National ID: 10 digits starting with 1.' : 'Iqama: 10 digits starting with 2.'),
      'exp': _exp == null ? 'Choose your years driving in Saudi Arabia.' : null,
      'langs': _langs.isEmpty ? 'Choose at least one language you speak.' : null,
      'pw': _passwordRule(_pw.text),
    })) {
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Api.I.act('signupDriver', form: {
        'name': _name.text,
        'email': _email.text,
        'phone': _phone.text,
        'birthDate': _birth.text,
        'idType': _idType,
        'nationalId': _nid.text.trim(),
        'experienceYears': '$_exp',
        'languages': [for (final l in driverLanguages) if (_langs.contains(l)) l],
        'password': _pw.text,
      });
      if (!mounted) return;
      await _afterAuth(context);
    } catch (e) {
      final m = errorText(e);
      toastError(m);
      if (mounted) setState(() => _error = m);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _section(int n, String title, List<Widget> children, {String? hint}) => Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.85), borderRadius: BorderRadius.circular(24), border: Border.all(color: C.line)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Container(width: 28, height: 28, alignment: Alignment.center, decoration: const BoxDecoration(color: C.brand50, shape: BoxShape.circle), child: Text('$n', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: C.brand700))),
            const SizedBox(width: 12),
            Expanded(child: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: C.ink))),
          ]),
          if (hint != null) Padding(padding: const EdgeInsets.only(left: 40, top: 4), child: Text(hint, style: const TextStyle(fontSize: 13, color: C.muted))),
          const SizedBox(height: 16),
          for (var i = 0; i < children.length; i++) ...[if (i > 0) const SizedBox(height: 12), children[i]],
        ]),
      );

  @override
  Widget build(BuildContext context) {
    return BackScope(to: '/welcome', child: Scaffold(
      backgroundColor: Color.alphaBlend(C.sandLight.withValues(alpha: 0.4), C.cream),
      body: _SkylinePage(
            child: AutofillGroup(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  const PageBack('/welcome'),
                  Semantics(button: true, label: 'goti, back to the start', excludeSemantics: true, child: GestureDetector(onTap: () => context.go('/welcome'), behavior: HitTestBehavior.opaque, child: const SizedBox(height: 48, child: Center(widthFactor: 1, child: Logo())))),
                  const Spacer(),
                  LinkBtn('Log in', size: 15, color: C.brand700, onTap: () => context.go('/login?as=chauffeur')),
                ]),
                const SizedBox(height: 24),
                Rise(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const _Tag(text: 'Chauffeur sign-up · step 1 of 5', leading: Icon(Icons.trip_origin_rounded, size: 14, color: C.brand700)),
                    const SizedBox(height: 12),
                    const Text('Drive with Riyadh Chauffeur', style: TextStyle(fontSize: 28, height: 1.2, fontWeight: FontWeight.w600, letterSpacing: -0.6, color: C.ink)),
                    const SizedBox(height: 12),
                    const Text(
                      "We take bookings across Saudi Arabia: inside Riyadh and between Riyadh, Dammam, Al Qassim, Makkah, Madinah and Jeddah. You don't pick a city: our team assigns rides on the routes you drive.",
                      style: TextStyle(fontSize: 15, height: 1.5, color: C.muted),
                    ),
                    const SizedBox(height: 24),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(color: C.brand900, borderRadius: BorderRadius.circular(24)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        const Row(children: [
                          Icon(Icons.flag_outlined, size: 18, color: C.sand),
                          SizedBox(width: 8),
                          Text('Saudi Arabia only', style: TextStyle(fontWeight: FontWeight.w600, color: Colors.white)),
                        ]),
                        const SizedBox(height: 4),
                        for (final r in _requirements)
                          _Check(r, color: Colors.white.withValues(alpha: 0.92), mark: C.sand),
                      ]),
                    ),
                  ]),
                ),
                const SizedBox(height: 24),
                _section(1, 'About you', [
                  _spot('name', FloatField(controller: _name, label: 'Full name (as on your ID)', icon: 'user', keyboardType: TextInputType.name, autofillHints: const [AutofillHints.name], error: _bad['name'], onChanged: (_) => _fixed('name'))),
                  _spot('email', FloatField(controller: _email, label: 'Email', icon: 'mail', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email], error: _bad['email'], onChanged: (_) => _fixed('email'))),
                  _spot('phone', FloatField(controller: _phone, label: 'Saudi mobile number', lead: '+966', keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational], error: _bad['phone'], onChanged: (_) => _fixed('phone'))),
                  _spot('birth', FloatField(controller: _birth, label: 'Date of birth', icon: 'clock', readOnly: true, onTap: _pickBirth, error: _bad['birth'])),
                ]),
                const SizedBox(height: 20),
                _section(2, 'Identity', hint: 'Saudi citizens use their National ID, residents their Iqama.', [
                  Row(children: [
                    for (final (v, l, s) in const [('CITIZEN', 'Saudi citizen', 'National ID'), ('RESIDENT', 'Resident', 'Iqama')]) ...[
                      if (v == 'RESIDENT') const SizedBox(width: 8),
                      Expanded(
                        child: Material(
                          color: _idType == v ? C.brand600 : Colors.white.withValues(alpha: 0.9),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _idType == v ? C.brand600 : C.line)),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(16),
                            onTap: () {
                              _fixed('nid');
                              setState(() => _idType = v);
                            },
                            child: SizedBox(
                              height: 72,
                              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                                Text(l, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: _idType == v ? Colors.white : C.ink)),
                                Text(s, style: TextStyle(fontSize: 13, color: _idType == v ? Colors.white : C.muted)),
                              ]),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ]),
                  _spot('nid', FloatField(
                    error: _bad['nid'],
                    onChanged: (_) => _fixed('nid'),
                    controller: _nid,
                    label: _idType == 'CITIZEN' ? 'National ID number (starts with 1)' : 'Iqama number (starts with 2)',
                    icon: 'shieldCheck',
                    keyboardType: TextInputType.number,
                    maxLength: 10,
                  )),
                ]),
                const SizedBox(height: 20),
                _section(3, 'Driving experience', [
                  _spot('exp', FloatSelect<int>(label: 'Years driving in Saudi Arabia', icon: 'road', value: _exp, items: [for (final (v, l) in driverExperience) (v, l)], error: _bad['exp'], onChanged: (v) {
                    _fixed('exp');
                    setState(() => _exp = v);
                  })),
                  _spot('langs', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Padding(padding: EdgeInsets.only(left: 4, bottom: 8), child: Text('Languages you speak', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink))),
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      for (final l in driverLanguages)
                        Material(
                          color: _langs.contains(l) ? C.brand600 : Colors.white.withValues(alpha: 0.9),
                          shape: StadiumBorder(side: BorderSide(color: _langs.contains(l) ? C.brand600 : C.line)),
                          child: InkWell(
                            customBorder: const StadiumBorder(),
                            onTap: () {
                              _fixed('langs');
                              setState(() => _langs.contains(l) ? _langs.remove(l) : _langs.add(l));
                            },
                            child: Container(
                              height: 44,
                              padding: const EdgeInsets.symmetric(horizontal: 16),
                              child: Center(widthFactor: 1, child: Text(l, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: _langs.contains(l) ? Colors.white : C.muted))),
                            ),
                          ),
                        ),
                    ]),
                    if (_bad['langs'] != null) FieldError(_bad['langs']!),
                  ])),
                ]),
                const SizedBox(height: 20),
                _section(4, 'Account', [_spot('pw', PasswordField(controller: _pw, error: _bad['pw'], onChanged: (_) => _fixed('pw'), onSubmitted: _submit))]),
                const SizedBox(height: 20),
                // next to the button that was just pressed, not at the top of the form
                FormMessage(error: _error),
                Btn(_busy ? 'Creating account…' : 'Continue to car details', size: BtnSize.lg, expand: true, loading: _busy, trailing: Icons.arrow_forward_rounded, onPressed: _submit),
                const SizedBox(height: 12),
                const Text('By continuing you agree to our terms and privacy policy.', textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: C.muted)),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  LinkBtn('Terms', size: 13, color: C.brand700, onTap: () => openWeb('/terms')),
                  const SizedBox(width: 8),
                  LinkBtn('Privacy policy', size: 13, color: C.brand700, onTap: () => openWeb('/privacy')),
                ]),
                Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  const Text('Already a chauffeur?', style: TextStyle(fontSize: 14, color: C.muted)),
                  LinkBtn('Log in', color: C.brand700, onTap: () => context.go('/login?as=chauffeur')),
                ]),
              ]),
            ),
      ),
    ));
  }
}

/// Ask the team to reset a password. They call back with a temporary one (no email/SMS service).
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.as});
  final String? as;
  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> with _Checks {
  final _id = TextEditingController();
  bool _busy = false;
  String? _error, _ok;

  @override
  void dispose() {
    _id.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    if (!_check({'id': _id.text.trim().isEmpty ? 'Enter your email or mobile number.' : null})) return;
    setState(() {
      _busy = true;
      _error = null;
      _ok = null;
    });
    try {
      final d = await Api.I.act('requestPasswordReset', form: {'identifier': _id.text});
      final ok = d.s('ok');
      if (ok != null) toast(ok, tone: ToastTone.success);
      _id.clear();
      if (mounted) setState(() => _ok = ok);
    } catch (e) {
      final m = errorText(e);
      toastError(m);
      if (mounted) setState(() => _error = m);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final as = widget.as;
    return AuthShell(
      onLogo: () => context.go('/welcome'),
      backTo: as != null ? '/login?as=$as' : '/login',
      title: 'Forgot password?',
      sub: 'Enter the email or mobile number on your account. Our team will call you with a temporary password.',
      footer: Center(
        child: LinkBtn('Back to log in', icon: Icons.arrow_back_rounded, color: C.brand700, onTap: () => context.go(as != null ? '/login?as=$as' : '/login')),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        FormMessage(error: _error, ok: _ok),
        _spot('id', FloatField(controller: _id, label: 'Email or mobile', icon: 'user', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.username], textInputAction: TextInputAction.done, onSubmitted: (_) => _submit(), error: _bad['id'], onChanged: (_) => _fixed('id'))),
        const SizedBox(height: 12),
        Btn(_busy ? 'Sending…' : 'Send reset request', size: BtnSize.lg, expand: true, loading: _busy, onPressed: _submit),
        const SizedBox(height: 8),
        Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, children: [
          const Text('Need help sooner?', style: TextStyle(fontSize: 14, color: C.muted)),
          LinkBtn('Contact support', color: C.brand700, onTap: () => openWeb('/support')),
        ]),
      ]),
    );
  }
}

/// One last step after sign-up without a phone (app/onboarding).
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});
  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> with _Checks {
  late final _phone = TextEditingController(text: Session.I.user?.s('phone') ?? '');
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    if (!_check({'phone': _phoneRule(_phone.text)})) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Api.I.act('completeProfile', form: {'phone': _phone.text});
      if (!mounted) return;
      await _afterAuth(context);
    } catch (e) {
      final m = errorText(e);
      toastError(m);
      if (mounted) setState(() => _error = m);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthShell(
      title: 'Welcome, ${firstName(Session.I.user?.s('name'))}',
      sub: 'One last step: your mobile number is required so your chauffeur or passenger can reach you.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        FormMessage(error: _error),
        _spot('phone', FloatField(controller: _phone, label: 'Mobile number (5X XXX XXXX)', lead: '+966', keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational], textInputAction: TextInputAction.done, onSubmitted: (_) => _submit(), error: _bad['phone'], onChanged: (_) => _fixed('phone'))),
        const SizedBox(height: 16),
        Btn('Continue', size: BtnSize.lg, expand: true, loading: _busy, onPressed: _submit),
        const SizedBox(height: 12),
        Center(child: LinkBtn('Log out', color: C.muted, onTap: () => Session.I.logout())),
      ]),
    );
  }
}
