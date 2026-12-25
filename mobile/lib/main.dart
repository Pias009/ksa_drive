import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import 'core/live.dart';
import 'core/session.dart';
import 'core/sound.dart';
import 'screens/auth.dart';
import 'screens/driver/extra.dart';
import 'screens/driver/home.dart';
import 'screens/driver/ride.dart';
import 'screens/passenger/book.dart';
import 'screens/passenger/home.dart';
import 'screens/passenger/ride.dart';
import 'ui/feedback.dart';
import 'ui/theme.dart';
import 'ui/widgets.dart';
import 'widgets/app_shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Future.wait([Session.I.init(), Sound.init()]);
  Live.I.init();
  runApp(const GotiApp());
}

/// The app: the website's screens for passengers and chauffeurs, on the same API.
class GotiApp extends StatelessWidget {
  const GotiApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp.router(
        title: 'goti',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        routerConfig: _router,
        // Inside MaterialApp so the toast Stack has Directionality, Theme and MediaQuery above it.
        builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
          // every screen is light: dark clock and battery icons, no grey band behind the gesture bar
          value: SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent, systemNavigationBarColor: Colors.transparent),
          child: ToastHost(child: child ?? const SizedBox.shrink()),
        ),
      );
}

final GoRouter _router = GoRouter(
  navigatorKey: rootNavigatorKey,
  initialLocation: '/',
  refreshListenable: Session.I,
  redirect: (context, state) {
    final s = Session.I;
    if (!s.ready) return null;
    final p = state.matchedLocation;
    final public = p == '/welcome' || p == '/login' || p.startsWith('/join/') || p == '/forgot-password';
    if (!s.loggedIn) return public ? null : '/welcome';
    if (p == '/' || public || p.startsWith('/admin')) return s.home;
    if (s.isDriver && (p.startsWith('/ride') || p.startsWith('/profile'))) return s.home;
    if (!s.isDriver && p.startsWith('/driver')) return s.home;
    return null;
  },
  routes: [
    GoRoute(path: '/', builder: (context, state) => const SizedBox.shrink()),
    GoRoute(path: '/welcome', builder: (context, state) => const WelcomeScreen()),
    GoRoute(path: '/login', builder: (context, state) => LoginScreen(as: state.uri.queryParameters['as'], next: state.uri.queryParameters['next'])),
    GoRoute(path: '/join/passenger', builder: (context, state) => const JoinPassengerScreen()),
    GoRoute(path: '/join/driver', builder: (context, state) => const JoinDriverScreen()),
    GoRoute(path: '/forgot-password', builder: (context, state) => ForgotPasswordScreen(as: state.uri.queryParameters['as'])),
    GoRoute(path: '/onboarding', builder: (context, state) => const OnboardingScreen()),
    ..._passengerRoutes(),
    ..._driverRoutes(),
    GoRoute(path: '/admin', builder: (context, state) => const WebFallback('/admin')),
    GoRoute(path: '/admin/:section', builder: (context, state) => WebFallback('/admin/${state.pathParameters['section']}')),
    GoRoute(path: '/admin/:section/:id', builder: (context, state) => WebFallback('/admin/${state.pathParameters['section']}/${state.pathParameters['id']}')),
  ],
  errorBuilder: (context, state) => Scaffold(
    backgroundColor: C.cream,
    body: Center(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(32, 0, 32, 60),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.explore_off_rounded, size: 48, color: C.brand600),
          const SizedBox(height: 16),
          const Text('Page not found', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: C.ink)),
          const SizedBox(height: 20),
          Btn('Go to my home', expand: true, onPressed: () => context.go(Session.I.home)),
        ]),
      ),
    ),
  ),
);

List<GoRoute> _passengerRoutes() => [
      GoRoute(path: '/ride', builder: (context, state) => _shell(state, const PassengerHomeScreen(), home: '/ride', nav: passengerNav)),
      GoRoute(path: '/ride/history', builder: (context, state) => _shell(state, const PassengerHistoryScreen(), home: '/ride', nav: passengerNav)),
      GoRoute(path: '/ride/places', builder: (context, state) => _shell(state, const PlacesScreen(), home: '/ride', nav: passengerNav)),
      GoRoute(path: '/ride/book', builder: (context, state) => BookScreen(tripType: 'STANDARD', query: state.uri.queryParameters)),
      GoRoute(path: '/ride/book/district', builder: (context, state) => BookScreen(tripType: 'RIYADH_DISTRICT', query: state.uri.queryParameters)),
      GoRoute(path: '/ride/book/hourly', builder: (context, state) => BookScreen(tripType: 'HOURLY', query: state.uri.queryParameters)),
      GoRoute(path: '/ride/:id', builder: (context, state) => _shell(state, PassengerRideScreen(id: state.pathParameters['id'] ?? ''), home: '/ride', nav: passengerNav, title: 'Your trip')),
      GoRoute(path: '/profile', builder: (context, state) => _shell(state, const PassengerProfileScreen(), home: '/ride', nav: passengerNav)),
    ];

List<GoRoute> _driverRoutes() => [
      GoRoute(path: '/driver', builder: (context, state) => _shell(state, const DriverHomeScreen(), home: '/driver', nav: driverNav)),
      GoRoute(path: '/driver/history', builder: (context, state) => _shell(state, const DriverHistoryScreen(), home: '/driver', nav: driverNav)),
      GoRoute(path: '/driver/routes', builder: (context, state) => _shell(state, const DriverRoutesScreen(), home: '/driver', nav: driverNav, title: 'Your routes', parent: '/driver/profile')),
      GoRoute(path: '/driver/profile', builder: (context, state) => _shell(state, const DriverProfileScreen(), home: '/driver', nav: driverNav)),
      GoRoute(path: '/driver/earnings', builder: (context, state) => _shell(state, const DriverEarningsScreen(), home: '/driver', nav: driverNav, title: 'Earnings', parent: '/driver/profile')),
      GoRoute(path: '/driver/ride/:id', builder: (context, state) => _shell(state, DriverRideScreen(id: state.pathParameters['id'] ?? ''), home: '/driver', nav: driverNav, title: 'Ride details')),
      GoRoute(path: '/driver/profile/edit', builder: (context, state) => const WebFallback('/driver/profile/edit')),
      GoRoute(path: '/driver/onboarding', builder: (context, state) => const WebFallback('/driver/onboarding')),
      GoRoute(path: '/driver/pending', builder: (context, state) => const WebFallback('/driver/pending')),
    ];

Widget _shell(GoRouterState state, Widget child, {required String home, required List<NavItem> nav, String? title, String? parent}) {
  Live.I.path = state.uri.toString();
  return AppShell(home: home, nav: nav, path: state.matchedLocation, title: title, parent: parent, child: child);
}
