import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/nav.dart';
import '../core/public_info.dart';
import '../core/session.dart';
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
      body: Stack(children: [
        const Positioned(left: 0, right: 0, bottom: 0, child: Skyline()),
        SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 200),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Logo(),
                const Spacer(),
                TextButton(
                  onPressed: () => context.push('/login'),
                  style: TextButton.styleFrom(foregroundColor: C.brand700, shape: const StadiumBorder()),
                  child: const Text('Log in', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                ),
              ]),
              const SizedBox(height: 40),
              Rise(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99), border: Border.all(color: C.line)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Container(width: 6, height: 6, decoration: const BoxDecoration(color: C.emerald500, shape: BoxShape.circle)),
                      const SizedBox(width: 8),
                      const Text('Ride sharing across Saudi Arabia', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.brand700)),
                    ]),
                  ),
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
                              Text('Malls, centres & places · book ${leadLabel(riyadh)} ahead', style: TextStyle(fontSize: 14, color: Colors.white.withValues(alpha: 0.7))),
                            ]),
                          ),
                          const Text('→', style: TextStyle(fontSize: 20, color: C.sand)),
                        ]),
                      ),
                    ),
                  ),
                ]),
              ),
              const SizedBox(height: 40),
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
        ),
        Positioned(
          left: 0,
          right: 0,
          bottom: 8 + MediaQuery.paddingOf(context).bottom,
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (final (label, path) in const [('About', '/about'), ('Terms', '/terms'), ('Privacy', '/privacy'), ('Support', '/support')])
              GestureDetector(
                onTap: () => openWeb(path),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6), child: Text(label, style: TextStyle(fontSize: 12, color: C.brand700.withValues(alpha: 0.8)))),
              ),
          ]),
        ),
      ]),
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
          padding: const EdgeInsets.all(24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(color: primary ? Colors.white.withValues(alpha: 0.15) : C.brand50, borderRadius: BorderRadius.circular(16)),
              child: Icon(icon, color: primary ? Colors.white : C.brand600),
            ),
            const SizedBox(height: 20),
            Text(title, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: fg)),
            const SizedBox(height: 12),
            for (final p in points)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('✓  ', style: TextStyle(fontSize: 14, color: primary ? Colors.white.withValues(alpha: 0.85) : C.muted)),
                  Expanded(child: Text(p, style: TextStyle(fontSize: 14, color: primary ? Colors.white.withValues(alpha: 0.85) : C.muted))),
                ]),
              ),
            const SizedBox(height: 18),
            Text('Get started →', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: primary ? C.sand : C.brand600)),
          ]),
        ),
      ),
    );
  }
}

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

class _LoginScreenState extends State<LoginScreen> {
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
    FocusScope.of(context).unfocus();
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
      title: as == 'chauffeur' ? 'Chauffeur log in' : (as == 'customer' ? 'Customer log in' : 'Welcome back'),
      sub: as != null ? "Log in, or create an account if you're new." : null,
      footer: Row(children: [
        Expanded(
          child: _FooterBtn(
            icon: Icons.lock_outline_rounded,
            label: 'Forgot password?',
            onTap: () => context.push('/forgot-password${as != null ? '?as=$as' : ''}'),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: _FooterBtn(
            icon: as == 'chauffeur' ? Icons.trip_origin_rounded : Icons.person_outline_rounded,
            label: 'Create account',
            primary: true,
            onTap: () => context.push(as == 'chauffeur' ? '/join/driver' : '/join/passenger'),
          ),
        ),
      ]),
      child: AutofillGroup(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          FormMessage(error: _error),
          Rise(child: FloatField(controller: _id, label: 'Email or mobile', icon: 'user', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.username])),
          const SizedBox(height: 12),
          Rise(
            delay: 60,
            child: PasswordField(controller: _pw, meter: false, autofill: AutofillHints.password),
          ),
          const SizedBox(height: 12),
          Rise(
            delay: 120,
            child: Btn(_busy ? 'Logging in…' : 'Log in', size: BtnSize.lg, expand: true, loading: _busy, trailing: Icons.arrow_forward_rounded, onPressed: _submit),
          ),
        ]),
      ),
    );
  }
}

class _FooterBtn extends StatelessWidget {
  const _FooterBtn({required this.icon, required this.label, required this.onTap, this.primary = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool primary;
  @override
  Widget build(BuildContext context) => Material(
        color: primary ? C.brand600 : Colors.white.withValues(alpha: 0.7),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: primary ? BorderSide.none : const BorderSide(color: C.line)),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: SizedBox(
            height: 48,
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon, size: 18, color: primary ? Colors.white : C.brand700),
              const SizedBox(width: 8),
              Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, color: primary ? Colors.white : C.brand700))),
            ]),
          ),
        ),
      );
}

/// Customer sign-up: any country, the mobile number takes that country's dial code.
class JoinPassengerScreen extends StatefulWidget {
  const JoinPassengerScreen({super.key});
  @override
  State<JoinPassengerScreen> createState() => _JoinPassengerScreenState();
}

class _JoinPassengerScreenState extends State<JoinPassengerScreen> {
  final _name = TextEditingController(), _email = TextEditingController(), _phone = TextEditingController(), _pw = TextEditingController();
  String _country = 'SA';
  List<Json> _countries = PublicInfo.cached?.l('countries') ?? [];
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    PublicInfo.load().then((d) {
      if (mounted) setState(() => _countries = d.l('countries'));
    }).catchError((_) {});
  }

  @override
  void dispose() {
    for (final c in [_name, _email, _phone, _pw]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await Api.I.act('signupPassenger', form: {'name': _name.text, 'email': _email.text, 'country': _country, 'phone': _phone.text, 'password': _pw.text});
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
      title: 'Join as a Customer',
      step: TextButton(
        onPressed: () => context.go('/login?as=customer'),
        style: TextButton.styleFrom(foregroundColor: C.brand700, shape: const StadiumBorder(), minimumSize: const Size(0, 44)),
        child: const Text('Log in', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
      ),
      child: AutofillGroup(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          FormMessage(error: _error),
          Rise(child: FloatField(controller: _name, label: 'Full name', icon: 'user', autofillHints: const [AutofillHints.name], keyboardType: TextInputType.name)),
          const SizedBox(height: 12),
          Rise(delay: 60, child: FloatField(controller: _email, label: 'Email', icon: 'mail', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email])),
          const SizedBox(height: 12),
          Rise(
            delay: 120,
            child: FloatSelect<String>(
              label: 'Country',
              icon: 'flag',
              value: _country,
              items: [for (final c in _countries) (c.s('code') ?? '', '${c.s('flag') ?? ''} ${c.s('name') ?? ''} (+${c.s('dial') ?? ''})')],
              onChanged: (v) => setState(() => _country = v),
            ),
          ),
          const SizedBox(height: 12),
          Rise(delay: 180, child: FloatField(controller: _phone, label: 'Mobile number', lead: '+$dial', keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational])),
          const SizedBox(height: 12),
          Rise(delay: 240, child: PasswordField(controller: _pw)),
          const SizedBox(height: 20),
          Btn(_busy ? 'Creating account…' : 'Create account', size: BtnSize.lg, expand: true, loading: _busy, trailing: Icons.arrow_forward_rounded, onPressed: _submit),
          const SizedBox(height: 12),
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            GestureDetector(onTap: () => openWeb('/terms'), child: const Text('Terms', style: TextStyle(fontSize: 12, color: C.muted))),
            const Text('  ·  ', style: TextStyle(fontSize: 12, color: C.muted)),
            GestureDetector(onTap: () => openWeb('/privacy'), child: const Text('Privacy', style: TextStyle(fontSize: 12, color: C.muted))),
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

class _JoinDriverScreenState extends State<JoinDriverScreen> {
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
    if (d != null) _birth.text = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    final pattern = _idType == 'CITIZEN' ? RegExp(r'^1\d{9}$') : RegExp(r'^2\d{9}$');
    if (!pattern.hasMatch(_nid.text.trim())) {
      setState(() => _error = _idType == 'CITIZEN' ? 'National ID: 10 digits starting with 1.' : 'Iqama: 10 digits starting with 2.');
      toastError(_error!);
      return;
    }
    if (_exp == null) {
      setState(() => _error = 'Choose your years driving in Saudi Arabia.');
      toastError(_error!);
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
            Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: C.ink)),
          ]),
          if (hint != null) Padding(padding: const EdgeInsets.only(left: 40, top: 4), child: Text(hint, style: const TextStyle(fontSize: 12, color: C.muted))),
          const SizedBox(height: 16),
          for (var i = 0; i < children.length; i++) ...[if (i > 0) const SizedBox(height: 12), children[i]],
        ]),
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Color.alphaBlend(C.sandLight.withValues(alpha: 0.4), C.cream),
      body: Stack(children: [
        const Positioned(left: 0, right: 0, bottom: 0, child: Skyline(height: 160)),
        SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 190),
            child: AutofillGroup(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  GestureDetector(onTap: () => context.go('/welcome'), child: const Logo()),
                  const Spacer(),
                  TextButton(
                    onPressed: () => context.go('/login?as=chauffeur'),
                    style: TextButton.styleFrom(foregroundColor: C.brand700, shape: const StadiumBorder(), minimumSize: const Size(0, 44)),
                    child: const Text('Log in', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                  ),
                ]),
                const SizedBox(height: 32),
                Rise(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99), border: Border.all(color: C.line)),
                      child: const Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(Icons.trip_origin_rounded, size: 14, color: C.brand700),
                        SizedBox(width: 8),
                        Text('Chauffeur sign-up · step 1 of 5', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.brand700)),
                      ]),
                    ),
                    const SizedBox(height: 12),
                    const Text('Drive with Riyadh Chauffeur', style: TextStyle(fontSize: 30, height: 1.15, fontWeight: FontWeight.w600, letterSpacing: -0.6, color: C.ink)),
                    const SizedBox(height: 12),
                    const Text(
                      "We take bookings across Saudi Arabia: inside Riyadh and between Riyadh, Dammam, Al Qassim, Makkah, Madinah and Jeddah. You don't pick a city: our team assigns rides on the routes you drive.",
                      style: TextStyle(fontSize: 16, color: C.muted),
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
                        const SizedBox(height: 12),
                        for (final r in _requirements)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              const Text('✓  ', style: TextStyle(color: C.sand, fontSize: 14)),
                              Expanded(child: Text(r, style: TextStyle(fontSize: 14, color: Colors.white.withValues(alpha: 0.85)))),
                            ]),
                          ),
                      ]),
                    ),
                  ]),
                ),
                const SizedBox(height: 32),
                FormMessage(error: _error),
                _section(1, 'About you', [
                  FloatField(controller: _name, label: 'Full name (as on your ID)', icon: 'user', keyboardType: TextInputType.name, autofillHints: const [AutofillHints.name]),
                  FloatField(controller: _email, label: 'Email', icon: 'mail', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email]),
                  FloatField(controller: _phone, label: 'Saudi mobile number', lead: '+966', keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational]),
                  FloatField(controller: _birth, label: 'Date of birth', icon: 'clock', readOnly: true, onTap: _pickBirth),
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
                            onTap: () => setState(() => _idType = v),
                            child: SizedBox(
                              height: 64,
                              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                                Text(l, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: _idType == v ? Colors.white : C.ink)),
                                Text(s, style: TextStyle(fontSize: 12, color: (_idType == v ? Colors.white : C.ink).withValues(alpha: 0.75))),
                              ]),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ]),
                  FloatField(
                    controller: _nid,
                    label: _idType == 'CITIZEN' ? 'National ID number (starts with 1)' : 'Iqama number (starts with 2)',
                    icon: 'shieldCheck',
                    keyboardType: TextInputType.number,
                    maxLength: 10,
                  ),
                ]),
                const SizedBox(height: 20),
                _section(3, 'Driving experience', [
                  FloatSelect<int>(label: 'Years driving in Saudi Arabia', icon: 'road', value: _exp, items: [for (final (v, l) in driverExperience) (v, l)], onChanged: (v) => setState(() => _exp = v)),
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Padding(padding: EdgeInsets.only(left: 4, bottom: 8), child: Text('Languages you speak', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink))),
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      for (final l in driverLanguages)
                        Material(
                          color: _langs.contains(l) ? C.brand600 : Colors.white.withValues(alpha: 0.9),
                          shape: StadiumBorder(side: BorderSide(color: _langs.contains(l) ? C.brand600 : C.line)),
                          child: InkWell(
                            customBorder: const StadiumBorder(),
                            onTap: () => setState(() => _langs.contains(l) ? _langs.remove(l) : _langs.add(l)),
                            child: Container(
                              height: 44,
                              padding: const EdgeInsets.symmetric(horizontal: 16),
                              alignment: Alignment.center,
                              child: Text(l, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: _langs.contains(l) ? Colors.white : C.muted)),
                            ),
                          ),
                        ),
                    ]),
                  ]),
                ]),
                const SizedBox(height: 20),
                _section(4, 'Account', [PasswordField(controller: _pw)]),
                const SizedBox(height: 20),
                Btn(_busy ? 'Creating account…' : 'Continue to car details', size: BtnSize.lg, expand: true, loading: _busy, trailing: Icons.arrow_forward_rounded, onPressed: _submit),
                const SizedBox(height: 12),
                Wrap(alignment: WrapAlignment.center, children: [
                  const Text('By continuing you agree to our ', style: TextStyle(fontSize: 12, color: C.muted)),
                  GestureDetector(onTap: () => openWeb('/terms'), child: const Text('Terms', style: TextStyle(fontSize: 12, color: C.muted, decoration: TextDecoration.underline))),
                  const Text(' and ', style: TextStyle(fontSize: 12, color: C.muted)),
                  GestureDetector(onTap: () => openWeb('/privacy'), child: const Text('Privacy policy', style: TextStyle(fontSize: 12, color: C.muted, decoration: TextDecoration.underline))),
                  const Text('.', style: TextStyle(fontSize: 12, color: C.muted)),
                ]),
                const SizedBox(height: 20),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  const Text('Already a chauffeur? ', style: TextStyle(fontSize: 14, color: C.muted)),
                  GestureDetector(onTap: () => context.go('/login?as=chauffeur'), child: const Text('Log in', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand700))),
                ]),
              ]),
            ),
          ),
        ),
      ]),
    );
  }
}

/// Ask the team to reset a password. They call back with a temporary one (no email/SMS service).
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.as});
  final String? as;
  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _id = TextEditingController();
  bool _busy = false;
  String? _error, _ok;

  @override
  void dispose() {
    _id.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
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
      title: 'Forgot password?',
      sub: 'Enter the email or mobile number on your account. Our team will call you with a temporary password.',
      footer: Center(
        child: GestureDetector(
          onTap: () => context.go(as != null ? '/login?as=$as' : '/login'),
          child: const Text('← Back to log in', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.brand700)),
        ),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        FormMessage(error: _error, ok: _ok),
        FloatField(controller: _id, label: 'Email or mobile', icon: 'user', keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.username]),
        const SizedBox(height: 12),
        Btn(_busy ? 'Sending…' : 'Send reset request', size: BtnSize.lg, expand: true, loading: _busy, onPressed: _submit),
        const SizedBox(height: 16),
        Wrap(children: [
          const Text('Need help sooner? Visit ', style: TextStyle(fontSize: 12, color: C.muted)),
          GestureDetector(onTap: () => openWeb('/support'), child: const Text('Support', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: C.brand700))),
          const Text('.', style: TextStyle(fontSize: 12, color: C.muted)),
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

class _OnboardingScreenState extends State<OnboardingScreen> {
  late final _phone = TextEditingController(text: Session.I.user?.s('phone') ?? '');
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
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
        Field(
          label: 'Mobile number',
          child: TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            decoration: inputDeco(hint: '5X XXX XXXX', prefix: const Padding(padding: EdgeInsets.only(left: 12, right: 8), child: Text('+966', style: TextStyle(color: C.muted)))).copyWith(prefixIconConstraints: const BoxConstraints(minWidth: 0, minHeight: 0)),
          ),
        ),
        const SizedBox(height: 16),
        Btn('Continue', size: BtnSize.lg, expand: true, loading: _busy, onPressed: _submit),
        const SizedBox(height: 12),
        Center(child: TextButton(onPressed: () => Session.I.logout(), child: const Text('Log out', style: TextStyle(color: C.muted)))),
      ]),
    );
  }
}
