import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import 'core/alerts.dart';
import 'core/live.dart';
import 'core/session.dart';
import 'core/sound.dart';
import 'core/web_screens.dart';
import 'screens/auth.dart';
import 'screens/driver/details.dart';
import 'screens/driver/extra.dart';
import 'screens/driver/home.dart';
import 'screens/driver/ride.dart';
import 'screens/passenger/book.dart';
import 'screens/passenger/home.dart';
import 'screens/passenger/ride.dart';
import 'ui/feedback.dart';
import 'ui/motion.dart';
import 'ui/theme.dart';
import 'widgets/app_shell.dart';
import 'widgets/splash.dart';
import 'widgets/web_page.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(GotiApp(boot: _boot()));
}

/// Everything the first page needs. The opening screen is up meanwhile.
Future<void> _boot() async {
  await Future.wait([Session.I.init(), Sound.init(), WebScreens.init(), Alerts.init()]);
  Live.I.init();
  Session.I.addListener(Notifications.I.start); // login, logout, another account
  Notifications.I.start();
}

/// The app: the website's screens for passengers and chauffeurs, on the same API.
class GotiApp extends StatelessWidget {
  const GotiApp({super.key, this.boot});

  /// The app's start: the opening screen stays until it is done. Null = already started.
  final Future<void>? boot;

  @override
  Widget build(BuildContext context) => MaterialApp.router(
        title: 'goti',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        routerConfig: _router,
        // Inside MaterialApp so the toast Stack has Directionality, Theme and MediaQuery above it.
        builder: (context, child) {
          _keepUpright(MediaQuery.sizeOf(context).shortestSide);
          final app = ToastHost(child: child ?? const SizedBox.shrink());
          return AnnotatedRegion<SystemUiOverlayStyle>(
            // every screen is light: dark clock and battery icons, no grey band behind the gesture bar
            value: SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent, systemNavigationBarColor: Colors.transparent),
            child: boot == null ? app : Splash(boot: boot!, onOpen: Alerts.openLaunch, child: app),
          );
        },
      );
}

bool? _upright;

/// Phones stay in portrait: sideways, the header and the tab bar leave no room for the page. Tablets turn freely.
void _keepUpright(double shortestSide) {
  if (shortestSide <= 0) return; // no size yet
  final phone = shortestSide < 600;
  if (phone == _upright) return;
  _upright = phone;
  SystemChrome.setPreferredOrientations(phone ? const [DeviceOrientation.portraitUp] : const []);
}

/// Screens for people who aren't logged in; every other path goes to the welcome screen.
bool isPublicPath(String p) => p == '/welcome' || p == '/login' || p == '/forgot-password' || p == '/web' || p.startsWith('/join/');

final GoRouter _router = GoRouter(
  navigatorKey: rootNavigatorKey,
  initialLocation: '/',
  refreshListenable: Session.I,
  redirect: (context, state) {
    final s = Session.I;
    if (!s.ready) return null;
    final p = state.matchedLocation;
    if (!s.loggedIn) return isPublicPath(p) ? null : '/welcome';
    if (p == '/' || p == '/welcome' || p == '/login' || p.startsWith('/join/') || p == '/forgot-password') return s.home;
    if (p.startsWith('/admin')) return s.isAdmin ? null : s.home;
    if (s.isDriver && (p.startsWith('/ride') || p.startsWith('/profile'))) return s.home;
    if (!s.isDriver && p.startsWith('/driver')) return s.home;
    return null;
  },
  routes: [
    GoRoute(path: '/', builder: (context, state) => const SizedBox.shrink()),
    GoRoute(path: '/welcome', pageBuilder: (context, state) => motionPage(state, PageMove.fade, const WelcomeScreen())),
    GoRoute(path: '/login', pageBuilder: (context, state) => motionPage(state, PageMove.fade, LoginScreen(as: state.uri.queryParameters['as'], next: state.uri.queryParameters['next']))),
    GoRoute(path: '/join/passenger', pageBuilder: (context, state) => motionPage(state, PageMove.fade, const JoinPassengerScreen())),
    GoRoute(path: '/join/driver', pageBuilder: (context, state) => motionPage(state, PageMove.fade, const JoinDriverScreen())),
    GoRoute(path: '/forgot-password', pageBuilder: (context, state) => motionPage(state, PageMove.fade, ForgotPasswordScreen(as: state.uri.queryParameters['as']))),
    GoRoute(path: '/onboarding', pageBuilder: (context, state) => motionPage(state, PageMove.fade, const OnboardingScreen())),
    ..._passengerRoutes(),
    ..._driverRoutes(),
    GoRoute(path: '/admin', builder: (context, state) => const WebPage('/admin')),
    GoRoute(path: '/admin/:rest(.*)', builder: (context, state) => WebPage(state.uri.toString())),
    GoRoute(path: '/web', builder: (context, state) => WebPage(sitePath(state.uri.queryParameters['p']))),
  ],
  // a page newer than this app: show it from the website
  errorBuilder: (context, state) => WebPage(sitePath(state.uri.toString())),
);

List<GoRoute> _passengerRoutes() => [
      GoRoute(path: '/ride', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const PassengerHomeScreen(), home: '/ride', nav: passengerNav))),
      GoRoute(path: '/ride/history', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const PassengerHistoryScreen(), home: '/ride', nav: passengerNav))),
      GoRoute(path: '/ride/places', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const PlacesScreen(), home: '/ride', nav: passengerNav))),
      GoRoute(path: '/ride/book', pageBuilder: (context, state) => motionPage(state, PageMove.up, _screen(state, BookScreen(tripType: 'STANDARD', query: state.uri.queryParameters)))),
      GoRoute(path: '/ride/book/district', pageBuilder: (context, state) => motionPage(state, PageMove.up, _screen(state, BookScreen(tripType: 'RIYADH_DISTRICT', query: state.uri.queryParameters)))),
      GoRoute(path: '/ride/book/hourly', pageBuilder: (context, state) => motionPage(state, PageMove.up, _screen(state, BookScreen(tripType: 'HOURLY', query: state.uri.queryParameters)))),
      GoRoute(path: '/ride/:id', builder: (context, state) => _shell(state, PassengerRideScreen(id: state.pathParameters['id'] ?? ''), home: '/ride', nav: passengerNav, title: 'Your trip')),
      GoRoute(path: '/profile', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const PassengerProfileScreen(), home: '/ride', nav: passengerNav))),
    ];

List<GoRoute> _driverRoutes() => [
      GoRoute(path: '/driver', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const DriverHomeScreen(), home: '/driver', nav: driverNav))),
      GoRoute(path: '/driver/history', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const DriverHistoryScreen(), home: '/driver', nav: driverNav))),
      GoRoute(path: '/driver/routes', builder: (context, state) => _shell(state, const DriverRoutesScreen(), home: '/driver', nav: driverNav, title: 'Your routes', parent: '/driver/profile')),
      GoRoute(path: '/driver/profile', pageBuilder: (context, state) => motionPage(state, PageMove.tab, _shell(state, const DriverProfileScreen(), home: '/driver', nav: driverNav))),
      GoRoute(path: '/driver/profile/details', builder: (context, state) => _shell(state, const DriverDetailsScreen(), home: '/driver', nav: driverNav, title: 'My profile', parent: '/driver/profile')),
      GoRoute(path: '/driver/earnings', builder: (context, state) => _shell(state, const DriverEarningsScreen(), home: '/driver', nav: driverNav, title: 'Earnings', parent: '/driver/profile')),
      GoRoute(path: '/driver/ride/:id', builder: (context, state) => _shell(state, DriverRideScreen(id: state.pathParameters['id'] ?? ''), home: '/driver', nav: driverNav, title: 'Ride details')),
      GoRoute(path: '/driver/profile/edit', builder: (context, state) => const WebPage('/driver/profile/edit')),
      GoRoute(path: '/driver/onboarding', builder: (context, state) => const WebPage('/driver/onboarding')),
      GoRoute(path: '/driver/pending', builder: (context, state) => const WebPage('/driver/pending')),
    ];

/// The app's own screen, or the website's version when the server says so (WebScreens).
Widget _screen(GoRouterState state, Widget child) => WebScreens.contains(state.matchedLocation) ? WebPage(state.uri.toString()) : child;

Widget _shell(GoRouterState state, Widget child, {required String home, required List<NavItem> nav, String? title, String? parent}) {
  Live.I.path = state.uri.toString();
  final web = WebScreens.contains(state.matchedLocation);
  return AppShell(home: home, nav: nav, path: state.matchedLocation, title: title, parent: parent, child: web ? WebContent(state.uri.toString(), key: ValueKey(state.uri)) : child);
}

/// A path on the goti site, never another address.
String sitePath(String? p) => p != null && p.startsWith('/') && !p.startsWith('//') && !p.startsWith(r'/\') ? p : '/about';
