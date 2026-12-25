import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/live_trip_map.dart';
import 'package:goti/widgets/trip_status_popup.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// The passenger's trip page while a trip is on: the status on the map, the chauffeur and the buttons at the bottom.
void main() {
  setUp(LiveTripMap.showAllAgain);

  Map<String, dynamic> live(Map<String, Object?> change) => {...fx.live, ...change};

  test('badge text', () {
    expect(tripStatusText('OPEN', null), ('Finding chauffeur', null));
    expect(tripStatusText('ASSIGNED', null), ('Confirming', null));
    expect(tripStatusText('ACCEPTED', null), ('Confirmed', null));
    expect(tripStatusText('ACCEPTED', live({'arriveAt': null})), ('Confirmed', '6.4 km away'));
    expect(tripStatusText('ACCEPTED', live({'arriveAt': null, 'onTheWay': true})), ('On the way', '12 min · 6.4 km'));
    // the chauffeur set off, but the phone sends no position
    expect(tripStatusText('ACCEPTED', {'onTheWay': true, 'car': null}), ('On the way', null));
    // a server without the onTheWay field
    expect(tripStatusText('ACCEPTED', live({})), ('On the way', '12 min · 6.4 km'));
    expect(tripStatusText('ACCEPTED', live({'onTheWay': true, 'car': {'lat': 24.7, 'lng': 46.6, 'stale': true, 'ageSec': 130}})), ('On the way', 'Seen 3 min ago'));
    expect(tripStatusText('DRIVER_ARRIVED', live({})), ('Arrived', null));
    expect(tripStatusText('STARTED', live({})), ('Picked up', '12 min to drop-off'));
    expect(tripStatusText('STARTED', live({}), offline: true), ('Picked up', 'Reconnecting…'));
  });

  Future<void> open(WidgetTester t, String status, {Device d = phone}) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({'/api/v1/public': fx.public, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}, '/api/rides/ride1': fx.ride(status), '/api/rides/ride1/live': fx.live});
    await openScreen(t, 'PASSENGER', '/ride/ride1', d);
  }

  /// Runs [body] and always takes the app down, so its timers stop.
  Future<void> run(WidgetTester t, Future<void> Function() body) async {
    try {
      await body();
    } finally {
      await closeApp(t);
    }
  }

  for (final d in const [phone, small]) {
    testWidgets('${d.name}: status top right, chauffeur and buttons in view without scrolling', (t) async {
      await open(t, 'ACCEPTED', d: d);
      await run(t, () async {
        final map = t.getRect(find.byType(LiveTripMap));
        final popup = t.getRect(find.byType(TripScene));
        expect(popup.center.dx, closeTo(map.center.dx, 1));
        expect(map.contains(popup.topLeft) && map.contains(popup.bottomRight), isTrue);
        final badge = t.getRect(find.byType(TripStatusBadge));
        expect(map.right - badge.right, 12);
        expect(badge.top - map.top, 12);
        expect(find.text('Abdullah Al Qahtani'), findsOneWidget);
        for (final x in ['Call Abdullah', 'WhatsApp', 'Pickup spot', 'Trip details', 'Cancel']) {
          expect(find.text(x).hitTestable(), findsOneWidget, reason: x);
        }
        // the old text panels
        for (final x in ['Speed', 'TIMELINE', 'Timeline', 'Need to cancel?', 'Live location of the car']) {
          expect(find.text(x), findsNothing, reason: x);
        }
      });
    });
  }

  final popup = find.byType(TripScene);
  final badge = find.byType(TripStatusBadge).hitTestable();

  testWidgets('status popup: stays, is pushed up to hide, and the badge brings it back', (t) async {
    await open(t, 'OPEN');
    await run(t, () async {
      expect(find.text('Finding your chauffeur'), findsOneWidget);
      expect(badge, findsNothing);
      await t.pump(const Duration(seconds: 20));
      expect(popup, findsOneWidget);
      // a small push springs back
      await t.drag(popup, const Offset(0, -30));
      await settle(t);
      expect(popup, findsOneWidget);
      await t.drag(popup, const Offset(0, -120));
      await settle(t);
      expect(popup, findsNothing);
      await t.tap(badge);
      await settle(t);
      expect(popup, findsOneWidget);
      await t.tap(find.text('Push up to hide'));
      await settle(t);
      expect(popup, findsNothing);
      // the next step shows by itself
      answers['/api/rides/ride1'] = fx.ride('ASSIGNED');
      await t.pump(const Duration(seconds: 3));
      await settle(t);
      await settle(t);
      expect(find.text('Chauffeur assigned'), findsOneWidget);
    });
  });

  for (final d in const [phone, small]) {
    for (final (name, status, way) in const [('1-finding', 'OPEN', false), ('2-assigned', 'ASSIGNED', false), ('3-confirmed', 'ACCEPTED', false), ('4-way', 'ACCEPTED', true), ('5-arrived', 'DRIVER_ARRIVED', true), ('6-started', 'STARTED', true)]) {
      testWidgets('${d.name}: popup fits, $name', (t) async {
        await setUpApp();
        answers
          ..clear()
          ..addAll({
            '/api/v1/public': fx.public,
            '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
            '/api/rides/ride1': {...fx.ride(status), 'onTheWay': way},
            '/api/rides/ride1/live': status == 'OPEN' || name == '3-confirmed' ? const {'car': null, 'onTheWay': false} : live({'onTheWay': way}),
          });
        final errors = await openScreen(t, 'PASSENGER', '/ride/ride1', d);
        await run(t, () async {
          expect(errors, isEmpty);
          expect(popup, findsOneWidget);
          await shot(t, '${d.name}/90-popup-$name');
        });
      });
    }
  }

  testWidgets('no call buttons before the chauffeur confirms', (t) async {
    await open(t, 'ASSIGNED');
    await run(t, () async {
      expect(find.text('Confirming'), findsOneWidget);
      expect(find.text('WhatsApp'), findsNothing);
    });
  });

  testWidgets('cancel asks for a reason, then to confirm', (t) async {
    await open(t, 'ACCEPTED');
    await run(t, () async {
      await t.tap(find.text('Cancel'));
      await settle(t);
      await t.tap(find.text('Plans changed'));
      await settle(t);
      expect(find.text('Why are you cancelling?'), findsNothing);
      expect(find.text('Reason: Plans changed'), findsOneWidget);
      await t.tap(find.text('Keep ride'));
      await settle(t);
      expect(find.text('On the way'), findsOneWidget);
    });
  });

  testWidgets('an open sheet closes when the trip moves on', (t) async {
    await open(t, 'ACCEPTED');
    await run(t, () async {
      await t.tap(find.text('Pickup spot'));
      await settle(t);
      expect(find.text('Where exactly are you waiting?'), findsOneWidget);
      answers['/api/rides/ride1'] = fx.ride('DRIVER_ARRIVED');
      await t.pump(const Duration(seconds: 3));
      await settle(t);
      await settle(t);
      expect(find.text('Where exactly are you waiting?'), findsNothing);
      // the popup, and a message on top because the sheet was over the page
      expect(find.descendant(of: find.byType(LiveTripMap), matching: find.text('Your chauffeur has arrived')), findsOneWidget);
    });
  });
}
