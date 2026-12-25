import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/live_trip_map.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// The passenger's trip page while a trip is on: the status on the map, the chauffeur and the buttons at the bottom.
void main() {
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
      expect(find.text('Arrived'), findsOneWidget);
    });
  });
}
