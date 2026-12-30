import 'package:flutter_test/flutter_test.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Driving on after the drop-off: both sides see the metres and the charge, during the trip and after it.
void main() {
  const extra = {'meters': 640, 'perKm': 2.27, 'charge': 1.45};
  for (final dev in const [phone, small]) {
    for (final (role, base) in const [('PASSENGER', '/ride'), ('DRIVER', '/driver/ride')]) {
      for (final status in const ['STARTED', 'COMPLETED']) {
        testWidgets('${dev.name} $role $status shows the extra distance', (t) async {
          await setUpApp();
          final id = '${dev.name}-$role'; // the island opens by itself once per ride
          answers
            ..clear()
            ..addAll({
              '/api/v1/public': fx.public,
              '/api/v1/driver/home': fx.driverHome,
              '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
              '/api/rides/$id': {...fx.ride(status), 'id': id, 'extra': extra},
              '/api/rides/$id/live': fx.live,
            });
          final errors = await openScreen(t, role, '$base/$id', dev);
          try {
            final text = find.textContaining('640 m', skipOffstage: false);
            expect(text, findsWidgets);
            expect(find.textContaining('1.45', skipOffstage: false), findsWidgets);
            await t.ensureVisible(text.first);
            await settle(t);
            await shot(t, '${dev.name}/80-extra-${role.toLowerCase()}-${status.toLowerCase()}');
          } finally {
            await closeApp(t);
          }
          expect(errors, isEmpty);
        });
      }
    }
  }
}
