import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Every screen, on a normal phone and on a small one with large text: nothing may overflow.
/// SHOTS_DIR=/tmp/shots flutter test   also saves a picture of each.
class _Screen {
  final String name;
  final String? role;
  final String path;
  final Map<String, Object> answers;
  final Future<void> Function(WidgetTester t)? then;
  const _Screen(this.name, this.role, this.path, this.answers, {this.then});
}

Future<void> _tap(WidgetTester t, Finder f) async {
  await t.ensureVisible(f.first);
  await t.pump();
  await t.tap(f.first, warnIfMissed: false);
  await settle(t);
}

/// Scrolls down the page until [f] is there, then taps it.
Future<void> _tapFar(WidgetTester t, Finder f) async {
  for (var i = 0; i < 40 && f.evaluate().isEmpty; i++) {
    await t.drag(find.byType(Scrollable).first, const Offset(0, -200), warnIfMissed: false);
    await t.pump(const Duration(milliseconds: 100));
  }
  expect(f, findsWidgets);
  await _tap(t, f);
}

void main() {
  const p = 'PASSENGER', d = 'DRIVER';
  final screens = <_Screen>[
    const _Screen('01-welcome', null, '/welcome', {}),
    const _Screen('02-login', null, '/login?as=customer', {}),
    const _Screen('03-join-passenger', null, '/join/passenger', {}),
    _Screen('03a-join-dial-code', null, '/join/passenger', const {}, then: (t) async {
      await _tap(t, find.text('+966'));
      await _tap(t, find.textContaining('+880'));
      expect(find.text('+880'), findsOneWidget);
      expect(find.text('Choose'), findsOneWidget); // the nationality is not touched
      expect(find.text('Email'), findsNothing);
    }),
    const _Screen('04-join-driver', null, '/join/driver', {}),
    const _Screen('05-forgot', null, '/forgot-password', {}),
    // sent empty: every box says what is missing
    _Screen('06-login-errors', null, '/login', {}, then: (t) async {
      await _tapFar(t, find.text('Log in').last);
      expect(find.text('Enter your password.'), findsOneWidget);
    }),
    _Screen('07-join-passenger-errors', null, '/join/passenger', {}, then: (t) async {
      await _tapFar(t, find.text('Create account').last);
      expect(find.text('Enter your full name.'), findsOneWidget);
    }),
    _Screen('08-join-driver-errors', null, '/join/driver', {}, then: (t) async {
      await _tapFar(t, find.text('Continue to car details'));
      expect(find.text('Choose your date of birth.'), findsOneWidget);
    }),
    _Screen('10-home', p, '/ride', {'/api/v1/passenger/home': fx.passengerHome}),
    _Screen('11-home-busy', p, '/ride', {'/api/v1/passenger/home': fx.passengerHomeBusy}),
    _Screen('12-home-rate', p, '/ride', {'/api/v1/passenger/home': fx.passengerHomeRate}),
    _Screen('13-book-empty', p, '/ride/book/district', {'/api/v1/passenger/book': fx.book('RIYADH_DISTRICT', filled: false)}),
    _Screen('14-book-city', p, '/ride/book', {'/api/v1/passenger/book': fx.book('STANDARD')}),
    _Screen('15-book-hourly', p, '/ride/book/hourly', {'/api/v1/passenger/book': fx.book('HOURLY')}),
    _Screen('16-book-review', p, '/ride/book/district', {'/api/v1/passenger/book': fx.book('RIYADH_DISTRICT')}, then: (t) => _tap(t, find.text('Next'))),
    _Screen('17-pin', p, '/ride', {'/api/v1/passenger/home': fx.passengerHome}, then: (t) => _tap(t, find.textContaining('pin'))),
    _Screen('18-history', p, '/ride/history', {'/api/v1/passenger/history': fx.history('Abdullah')}),
    _Screen('19-history-empty', p, '/ride/history', {'/api/v1/passenger/history': const {'rides': []}}),
    _Screen('20-places', p, '/ride/places', {'/api/v1/passenger/places': fx.places}),
    const _Screen('21-profile', p, '/profile', {'/api/v1/passenger/profile': fx.passengerProfile}),
    for (final (i, s) in const ['OPEN', 'ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVED', 'STARTED', 'COMPLETED', 'CANCELLED'].indexed)
      _Screen('3$i-ride-${s.toLowerCase()}', p, '/ride/ride1', {'/api/rides/ride1': fx.ride(s), if (s != 'OPEN' && s != 'ASSIGNED') '/api/rides/ride1/live': fx.live}),
    _Screen('40-driver-offline', d, '/driver', {'/api/driver/feed': fx.feed('OFFLINE', busy: false)}),
    _Screen('41-driver-online', d, '/driver', {'/api/driver/feed': fx.feed('ONLINE')}),
    _Screen('42-driver-ontrip', d, '/driver', {'/api/driver/feed': fx.feed('ON_TRIP', busy: false)}),
    _Screen('43-driver-history', d, '/driver/history', {'/api/v1/driver/history': fx.history('Sara')}),
    const _Screen('44-driver-routes', d, '/driver/routes', {'/api/v1/driver/routes': fx.driverRoutes}),
    const _Screen('45-driver-profile', d, '/driver/profile', {'/api/v1/driver/profile': fx.driverProfile}),
    const _Screen('45a-driver-details', d, '/driver/profile/details', {'/api/v1/driver/details': fx.driverDetails}),
    const _Screen('45b-driver-details-empty', d, '/driver/profile/details', {'/api/v1/driver/details': fx.driverDetailsEmpty}),
    _Screen('45c-driver-details-end', d, '/driver/profile/details', const {'/api/v1/driver/details': fx.driverDetails}, then: (t) => _tapFar(t, find.textContaining('Khalid'))),
    _Screen('46-driver-earnings', d, '/driver/earnings', {'/api/v1/driver/earnings': fx.earnings}),
    const _Screen('47-driver-web', d, '/driver/onboarding', {}),
    for (final (i, s) in const ['ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVED', 'STARTED', 'COMPLETED', 'CANCELLED'].indexed)
      _Screen('5$i-drive-${s.toLowerCase()}', d, '/driver/ride/ride1', {'/api/rides/ride1': fx.ride(s)}),
    _Screen('56-drive-ontheway', d, '/driver/ride/ride1', {'/api/rides/ride1': fx.ride('ACCEPTED', onTheWay: true)}),
    // the parts that open with a tap
    _Screen('60-book-extras', p, '/ride/book/district', {'/api/v1/passenger/book': fx.book('RIYADH_DISTRICT')}, then: (t) async {
      await _tap(t, find.text('Next'));
      await _tap(t, find.byIcon(Icons.tune_rounded));
    }),
    _Screen('61-cancel-reasons', p, '/ride/ride1', {'/api/rides/ride1': fx.ride('ACCEPTED'), '/api/rides/ride1/live': fx.live}, then: (t) => _tap(t, find.text('Cancel'))),
    _Screen('62-extend', p, '/ride/ride1', {'/api/rides/ride1': fx.ride('STARTED'), '/api/rides/ride1/live': fx.live}, then: (t) => _tap(t, find.text('Extend'))),
    _Screen('67-trip-details', p, '/ride/ride1', {'/api/rides/ride1': fx.ride('ACCEPTED'), '/api/rides/ride1/live': fx.live}, then: (t) => _tap(t, find.text('Trip details'))),
    _Screen('68-pickup-spot', p, '/ride/ride1', {'/api/rides/ride1': fx.ride('OPEN')}, then: (t) => _tap(t, find.text('Pickup spot'))),
    _Screen('63-report', p, '/ride/ride1', {'/api/rides/ride1': fx.ride('COMPLETED')}, then: (t) => _tapFar(t, find.text('Report a problem'))),
    _Screen('64-offer-open', d, '/driver/ride/ride1', {'/api/rides/ride1': fx.ride('ASSIGNED')}, then: (t) => _tap(t, find.byIcon(Icons.keyboard_arrow_down_rounded))),
    _Screen('65-offer-decline', d, '/driver/ride/ride1', {'/api/rides/ride1': fx.ride('ASSIGNED')}, then: (t) => _tapFar(t, find.text('Decline'))),
    _Screen('66-drive-cancel', d, '/driver/ride/ride1', {'/api/rides/ride1': fx.ride('ACCEPTED')}, then: (t) => _tapFar(t, find.text('Cancel ride'))),
  ];
  final tall = Platform.environment['SHOTS_TALL'] != null;
  final devices = tall ? const [Device('tall', Size(393, 1900))] : const [phone, small];

  for (final dev in devices) {
    for (final s in screens) {
      testWidgets('${dev.name} ${s.name}', (t) async {
        await setUpApp();
        answers
          ..clear()
          ..addAll({'/api/v1/public': fx.public, '/api/v1/driver/home': fx.driverHome, '/api/fare/quote': fx.quote, '/api/places': const {'place': fx.olaya, 'distanceKm': 0.1, 'results': []}, '/api/route/nearest': const {'road': 'Al Olaya Street', 'roadAr': 'شارع العليا', 'landmark': 'Kingdom Centre', 'landmarkM': 58, 'area': 'Al Olaya', 'lat': 24.7136, 'lng': 46.6753, 'distanceM': 8}, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}})
          ..addAll(s.answers);
        final errors = await openScreen(t, s.role, s.path, dev);
        try {
          if (s.then != null) await s.then!(t);
          await shot(t, '${dev.name}/${s.name}');
        } finally {
          await closeApp(t);
        }
        expect(errors, isEmpty);
      });
    }
  }
}
