import 'package:flutter_test/flutter_test.dart';
import 'package:goti/core/alerts.dart';
import 'package:goti/core/api.dart';
import 'package:goti/core/sound.dart';
import 'package:goti/widgets/app_shell.dart';
import 'package:goti/widgets/trip_offers.dart';
import 'package:goti/widgets/trip_popup.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// New updates while the app is open: said out loud, a new trip as a big popup on every screen of the chauffeur.
void main() {
  Json note(String type, {String? ride, String url = '/driver', Duration age = Duration.zero}) => {
        'id': 'n-$type-$ride', 'type': type, 'title': 'Title $type', 'body': 'Body', 'url': url, 'rideId': ride, 'read': false, //
        'createdAt': DateTime.now().subtract(age).toIso8601String(),
      };
  void notes(List<Json> items) => answers['/api/notifications'] = {'userId': 'u1', 'items': items, 'unread': items.length, 'now': DateTime.now().toIso8601String()};
  Map<String, Object?> feed({bool offer = false, bool assigned = false}) {
    final d = fx.feed('OFFLINE');
    return {...d, 'adminMode': !offer, 'offers': offer ? d['offers'] : [], 'assignments': assigned ? d['assignments'] : [], 'upcoming': []};
  }

  /// Opens [path], lets the first (silent) load pass, then runs [body]; always takes the app down again.
  Future<void> run(WidgetTester t, String role, String path, Future<void> Function(List<String> errors) body, {Device d = phone, List<Json> before = const []}) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({'/api/v1/public': fx.public, '/api/driver/feed': feed(), '/api/rides/ride1': fx.ride('ACCEPTED'), '/api/rides/ride1/live': fx.live});
    notes(before);
    logIn(role);
    try {
      Notifications.I.start();
      final errors = await openScreen(t, role, path, d);
      await body(errors);
    } finally {
      Notifications.I.stop();
      await closeApp(t);
    }
  }

  Future<void> later(WidgetTester t, int seconds) async {
    for (var i = 0; i < seconds; i++) {
      await t.pump(const Duration(seconds: 1));
    }
    await settle(t);
  }

  for (final d in const [phone, small]) {
    testWidgets('${d.name}: an open offer pops up on another screen and goes away when someone else took it', (t) async {
      await run(t, 'DRIVER', '/driver/routes', d: d, (errors) async {
        expect(TripPopup.isOpen, isFalse);
        answers['/api/driver/feed'] = feed(offer: true);
        notes([note('NEW_OFFER', ride: 'o1')]);
        await later(t, 6);
        expect(find.text('New trip arrived'), findsOneWidget);
        expect(find.byType(OfferItem), findsOneWidget);
        expect(Sound.lastSaid, 'new_offer');
        await shot(t, 'trip_popup_${d.name}');

        answers['/api/driver/feed'] = feed();
        await later(t, 5);
        expect(find.text('New trip arrived'), findsNothing);
        expect(TripPopup.isOpen, isFalse);
        expect(errors.where((e) => e.contains('overflowed')), isEmpty);
      });
    });
  }

  testWidgets('a trip the team assigned: slide or decline, closing keeps it for the home screen', (t) async {
    await run(t, 'DRIVER', '/driver/routes', (_) async {
      answers['/api/driver/feed'] = feed(assigned: true);
      notes([note('NEW_ASSIGNMENT', ride: 'a1', url: '/driver/ride/a1')]);
      await later(t, 6);
      expect(find.byType(AssignmentCard), findsOneWidget);
      expect(Sound.lastSaid, 'new_assignment');
      await t.tap(find.byTooltip('Close').last);
      await later(t, 6);
      expect(TripPopup.isOpen, isFalse);
    });
  });

  testWidgets('a trip that was taken before the popup opens stays away', (t) async {
    await run(t, 'DRIVER', '/driver/routes', (_) async {
      notes([note('NEW_OFFER', ride: 'o1')]);
      await later(t, 6);
      expect(TripPopup.isOpen, isFalse);
    });
  });

  testWidgets('opening the app right after a trip arrived shows it', (t) async {
    await setUpApp();
    await run(t, 'DRIVER', '/driver/routes', before: [note('NEW_ASSIGNMENT', ride: 'a1', age: const Duration(minutes: 2))], (_) async {
      answers['/api/driver/feed'] = feed(assigned: true);
      Notifications.I.stop();
      Notifications.I.start();
      await later(t, 2);
      expect(find.byType(AssignmentCard), findsOneWidget);
    });
  });

  testWidgets('the passenger hears the update, also on the trip page itself', (t) async {
    await run(t, 'PASSENGER', '/ride/ride1', (_) async {
      notes([note('DRIVER_ON_THE_WAY', ride: 'ride1', url: '/ride/ride1')]);
      await later(t, 6);
      expect(Sound.lastSaid, 'driver_on_the_way');
      answers['/api/rides/ride1'] = fx.ride('DRIVER_ARRIVED');
      await later(t, 4);
      expect(Sound.lastSaid, 'driver_arrived');
      expect(TripPopup.isOpen, isFalse);
    });
  });

  testWidgets('old news is not said out loud', (t) async {
    await run(t, 'PASSENGER', '/ride/history', (_) async {
      final before = Sound.lastSaid;
      notes([note('RIDE_EXPIRED', ride: 'r9', url: '/ride/r9', age: const Duration(minutes: 20))]);
      await later(t, 6);
      expect(find.text('Title RIDE_EXPIRED'), findsOneWidget);
      expect(Sound.lastSaid, before);
    });
  });

  test('a type without its own line is a message', () {
    expect(voiceOf('BROADCAST'), 'message');
    expect(channelOf('DRIVER_ARRIVED'), 'voice_driver_arrived_$voiceVersion');
  });
}
