import 'package:flutter_test/flutter_test.dart';
import 'package:goti/core/api.dart';
import 'package:goti/widgets/fare_summary.dart';
import 'package:goti/widgets/ride_map.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// The end of a trip: the driven road, and the lines from the confirmed fare to the total.
void main() {
  Json done(Map<String, Object?> more) => {...fx.ride('COMPLETED'), 'agreedFare': 50, 'metered': true, 'overtime': null, ...more};
  final longer = done({
    'tripFare': 58,
    'fare': {'offered': 50, 'final': 70.68},
    'meter': {'km': 16.4, 'bookedKm': 12.3, 'fare': 65.23, 'gps': true},
    'extra': {'meters': 2130, 'perKm': 3.4, 'charge': 7.23},
    'waiting': {'charge': 3, 'waitedMin': 13, 'chargedMin': 3, 'perMin': 1},
    'overtime': {'bookedEndAt': fx.at(-10), 'graceMin': 10, 'overMin': 16, 'chargedMin': 6, 'perMin': 0.4, 'charge': 2.45},
    'drivenPath': [[24.7114, 46.6744], [24.7560, 46.6290], [24.9576, 46.6988], [24.9620, 46.7030]],
    'extraPath': [[24.9576, 46.6988], [24.9620, 46.7030]],
  });
  final shorter = done({
    'tripFare': 38,
    'fare': {'offered': 50, 'final': 38},
    'meter': {'km': 8, 'bookedKm': 12.3, 'fare': 38, 'gps': true},
    'drivenPath': [[24.7114, 46.6744], [24.7560, 46.6290]],
  });

  test('the lines add up to the total', () {
    for (final r in [longer, shorter]) {
      final sum = fareLines(r).fold<num>(0, (s, x) => s + (x.amount ?? x.change ?? 0));
      expect(sum, closeTo(r.m('fare').n('final'), 0.001));
    }
    expect(fareLines(longer).map((x) => x.title), ['Confirmed fare', 'Longer drive', 'Past the drop-off', 'Waiting at pickup', 'Overtime']);
    expect(fareLines(shorter).last.change, -12);
    // a trip that ended before the confirmed fare was kept
    expect(fareLines({...shorter, 'agreedFare': null}).single.title, 'Trip fare');
  });

  for (final d in const [phone, small]) {
    for (final (role, base) in const [('PASSENGER', '/ride'), ('DRIVER', '/driver/ride')]) {
      for (final (name, r) in [('longer', longer), ('shorter', shorter)]) {
        testWidgets('${d.name} $role $name', (t) async {
          await setUpApp();
          answers
            ..clear()
            ..addAll({'/api/v1/public': fx.public, '/api/v1/driver/home': fx.driverHome, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}, '/api/rides/ride1': r});
          final errors = await openScreen(t, role, '$base/ride1', d);
          try {
            expect(find.text('Confirmed fare', skipOffstage: false), findsOneWidget);
            expect(find.text(name == 'longer' ? '+ SAR 8' : '− SAR 12', skipOffstage: false), findsOneWidget);
            expect(t.widget<RideMap>(find.byType(RideMap, skipOffstage: false)).driven, isNotEmpty);
            await t.ensureVisible(find.text('Confirmed fare', skipOffstage: false));
            await settle(t);
            await shot(t, 'fare_${d.name}_${role}_$name');
          } finally {
            await closeApp(t);
          }
          expect(errors, isEmpty);
        });
      }
    }
  }
}
