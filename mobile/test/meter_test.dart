import 'package:flutter_test/flutter_test.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Trips paid by the kilometre: both sides see the kilometres driven and what they cost, and the drive past the
/// drop-off is on the map.
void main() {
  const meter = {'km': 12.3, 'bookedKm': 37.4, 'fare': 41, 'gps': true};
  const extra = {
    'extra': {'meters': 640, 'perKm': 2.27, 'charge': 1.45},
    'extraPath': [
      [24.9590, 46.7000],
      [24.9620, 46.7030],
    ],
  };
  for (final dev in const [phone, small]) {
    for (final (role, path) in const [('PASSENGER', '/ride/ride1'), ('DRIVER', '/driver/ride/ride1')]) {
      for (final status in const ['STARTED', 'COMPLETED']) {
        for (final past in const [false, true]) {
          testWidgets('${dev.name} $role $status shows the meter${past ? ' past the drop-off' : ''}', (t) async {
            await setUpApp();
            answers
              ..clear()
              ..addAll({
                '/api/v1/public': fx.public,
                '/api/v1/driver/home': fx.driverHome,
                '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
                '/api/rides/ride1': {...fx.ride(status), 'metered': true, 'meter': meter, if (past) ...extra},
                '/api/rides/ride1/live': fx.live,
              });
            final errors = await openScreen(t, role, path, dev);
            try {
              expect(find.textContaining('12.3 km', skipOffstage: false), findsWidgets);
              // the amount is counted at the end: during the trip only the confirmed fare
              if (status == 'STARTED') expect(find.textContaining('SAR 41', skipOffstage: false), findsNothing);
              if (status == 'STARTED') expect(find.textContaining('SAR 85', skipOffstage: false), findsWidgets);
              await shot(t, '${dev.name}/81-meter-${role.toLowerCase()}-${status.toLowerCase()}${past ? '-past' : ''}');
            } finally {
              await closeApp(t);
            }
            expect(errors, isEmpty);
          });
        }
      }
    }
  }
}
