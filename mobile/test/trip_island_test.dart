import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Overtime and extra distance: no box in the page, a pill in the header that opens by itself and shrinks again.
void main() {
  Map<String, Object?> ride(String id, {num charge = 0}) => {
        ...fx.ride('STARTED'),
        'id': id,
        'overtime': {'bookedEndAt': DateTime.now().subtract(const Duration(minutes: 4)).toIso8601String(), 'graceMin': 10, 'overMin': 4, 'chargedMin': charge > 0 ? 3 : 0, 'perMin': 0.4, 'charge': charge},
        'extra': {'meters': 2130, 'charge': 7.23, 'perKm': 3.4},
      };
  Future<void> wait(WidgetTester t, int s) async {
    for (var i = 0; i < s; i++) {
      await t.pump(const Duration(seconds: 1));
    }
    await settle(t);
  }

  for (final d in const [phone, small]) {
    for (final (role, base) in const [('PASSENGER', '/ride'), ('DRIVER', '/driver/ride')]) {
      testWidgets('${d.name} $role', (t) async {
        await setUpApp();
        final id = '${d.name}-$role';
        answers
          ..clear()
          ..addAll({'/api/v1/public': fx.public, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}, '/api/rides/$id': ride(id), '/api/rides/$id/live': fx.live});
        final errors = await openScreen(t, role, '$base/$id', d);
        try {
          expect(find.text('Booked time is up'), findsOneWidget);
          expect(find.text('Past the drop-off'), findsOneWidget);
          await shot(t, 'island_open_$id');
          await wait(t, 8);
          expect(find.text('Past the drop-off'), findsNothing);
          expect(find.text('+SAR 7.23'), findsOneWidget);
          final pill = t.getRect(find.ancestor(of: find.text('+SAR 7.23'), matching: find.byType(Material)).first);
          expect(pill.overlaps(t.getRect(find.byTooltip('Notifications'))), isFalse);
          expect(pill.overlaps(t.getRect(find.byTooltip('Back').last)), isFalse);
          await shot(t, 'island_small_$id');

          // overtime starts to cost: opens again, with both amounts
          answers['/api/rides/$id'] = ride(id, charge: 1.2);
          await wait(t, 4);
          expect(find.text('Overtime'), findsOneWidget);
          await t.tap(find.text('Overtime'));
          await settle(t);
          expect(find.text('Overtime'), findsNothing);
          expect(find.text('+SAR 8.43'), findsOneWidget);
          await t.tap(find.text('+SAR 8.43'));
          await settle(t);
          expect(find.text('Overtime'), findsOneWidget);

          answers['/api/rides/$id'] = {...ride(id), 'passengerDoneAt': DateTime.now().toIso8601String()};
          await wait(t, 4);
          expect(find.text('Overtime'), findsNothing);
          expect(errors.where((e) => e.contains('overflowed') || e.contains('exception')), isEmpty);
        } finally {
          await closeApp(t);
        }
      });
    }
  }
}
