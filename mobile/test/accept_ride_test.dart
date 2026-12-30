import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:goti/screens/driver/home.dart';
import 'package:goti/core/live.dart';
import 'package:goti/widgets/app_shell.dart';
import 'package:goti/widgets/driver_parts.dart';
import 'package:goti/widgets/trip_popup.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// After accepting a ride the chauffeur is on that ride: the accept page doesn't come back, the tabs still work.
void main() {
  final accept = find.widgetWithText(SlideAction, 'Slide to accept');
  final ridePage = find.text('Ride details');

  Map<String, Object?> feed({bool offer = false, bool assigned = false}) {
    final d = fx.feed('ONLINE');
    return {...d, 'adminMode': !offer, 'offers': offer ? d['offers'] : [], 'assignments': assigned ? d['assignments'] : [], 'upcoming': []};
  }

  Future<void> run(WidgetTester t, String path, Map<String, Object> more, Future<void> Function() body) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({
        '/api/v1/public': fx.public,
        '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
        '/api/v1/driver/home': fx.driverHome,
        '/api/v1/driver/profile': fx.driverProfile,
        '/api/driver/feed': feed(assigned: true),
        '/api/rides/a1': {...fx.ride('ACCEPTED'), 'id': 'a1'},
        '/api/v1/rpc/respondAssignment': () {
          answers['/api/driver/feed'] = feed();
          return const {'ok': 'Accepted'};
        },
      })
      ..addAll(more);
    logIn('DRIVER');
    try {
      await openScreen(t, 'DRIVER', path, phone);
      await body();
    } finally {
      Notifications.I.stop();
      await closeApp(t);
    }
  }

  // same as sliding to the end
  Future<void> slide(WidgetTester t) async {
    await t.ensureVisible(accept.first);
    await t.pump();
    final box = t.getRect(accept.first);
    await t.dragFrom(box.centerLeft.translate(30, 0), Offset(box.width, 0));
    await t.pump();
  }

  Future<void> later(WidgetTester t, int seconds) async {
    for (var i = 0; i < seconds; i++) {
      await t.pump(const Duration(seconds: 1));
    }
    await settle(t);
  }

  for (final (name, back) in [
    ('arrow', (WidgetTester t) async => t.tap(find.byTooltip('Back').last)),
    ('phone back', (WidgetTester t) async => t.binding.handlePopRoute()),
  ]) {
    testWidgets('$name after accepting on the home screen opens a fresh home, not the accept page', (t) => run(t, '/driver', const {}, () async {
          await slide(t);
          await settle(t);
          expect(ridePage, findsOneWidget);
          expect(find.byType(DriverHomeScreen, skipOffstage: false), findsNothing);
          await later(t, 8); // the message over the header is gone
          await back(t);
          await settle(t);
          expect(ridePage, findsNothing);
          expect(accept, findsNothing);
        }));
  }

  testWidgets('the tabs work from the accepted ride', (t) => run(t, '/driver', const {}, () async {
        await slide(t);
        await settle(t);
        await later(t, 8);
        await t.tap(find.text('You'));
        await settle(t);
        expect(ridePage, findsNothing);
        await t.tap(find.text('Offers'));
        await settle(t);
        expect(find.text('Trips today'), findsOneWidget);
        expect(accept, findsNothing);
      }));

  testWidgets('the ride opens although the list dropped its card before the answer came', (t) async {
    final answer = Completer<Object>();
    await run(t, '/driver', {
      '/api/v1/rpc/respondAssignment': () {
        answers['/api/driver/feed'] = feed();
        return answer.future;
      }
    }, () async {
      await slide(t);
      await later(t, 5);
      expect(accept, findsNothing);
      answer.complete(const {'ok': 'Accepted'});
      await settle(t);
      expect(ridePage, findsOneWidget);
    });
  });

  testWidgets('accepting in the popup opens the ride with nothing behind it', (t) => run(t, '/driver/profile', const {}, () async {
        unawaited(TripPopup.show(['a1']));
        await settle(t);
        await slide(t);
        await settle(t);
        expect(TripPopup.isOpen, isFalse);
        expect(ridePage, findsOneWidget);
        await t.binding.handlePopRoute();
        await settle(t);
        expect(find.text('Trips today'), findsOneWidget);
        expect(accept, findsNothing);
      }));

  testWidgets('on the ride page an old answer still on its way does not bring the slider back', (t) => run(t, '/driver/ride/a1', {
        '/api/rides/a1': {...fx.ride('ASSIGNED'), 'id': 'a1'},
      }, () async {
        final old = Completer<Object>();
        answers['/api/rides/a1'] = () => old.future;
        await later(t, 4); // a poll is waiting for its answer
        answers['/api/v1/rpc/respondAssignment'] = () {
          answers['/api/rides/a1'] = {...fx.ride('ACCEPTED'), 'id': 'a1'};
          return const {'ok': 'Accepted'};
        };
        await slide(t);
        await t.pump(const Duration(milliseconds: 100));
        expect(t.widget<SlideAction>(accept).pending, isTrue);
        old.complete({...fx.ride('ASSIGNED'), 'id': 'a1'});
        await t.pump(const Duration(milliseconds: 500));
        await t.pump(const Duration(milliseconds: 500));
        expect(accept, findsNothing);
      }));

  testWidgets('an accepted open offer stays locked until the list is loaded again', (t) async {
    final fresh = Completer<Object>();
    await run(t, '/driver', {
      '/api/driver/feed': feed(offer: true),
      '/api/v1/rpc/acceptOffer': () {
        answers['/api/driver/feed'] = () => fresh.future;
        return const {'ok': 'Accepted'};
      },
    }, () async {
      await slide(t);
      await t.pump(const Duration(milliseconds: 300));
      expect(t.widget<SlideAction>(accept).pending, isTrue);
      fresh.complete(feed());
      await settle(t);
      expect(accept, findsNothing);
    });
  });

  testWidgets('a refresh asked for during a load runs right after it', (t) async {
    final loads = <Completer<void>>[];
    final p = Poller(() {
      loads.add(Completer<void>());
      return loads.last.future;
    }, const Duration(days: 1));
    var done = false;
    unawaited(p.refresh().then((_) => done = true));
    expect(loads, hasLength(1));
    loads[0].complete();
    await t.pump();
    expect(loads, hasLength(2));
    expect(done, isFalse);
    loads[1].complete();
    await t.pump();
    expect(done, isTrue);
    p.stop();
  });
}
