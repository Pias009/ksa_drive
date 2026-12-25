import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/pin_picker.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Pickup and destination boxes of the booking screen: one map icon in each, an add-stop pin between them on the left.
void main() {
  for (final dev in const [phone, small]) {
    Future<void> open(WidgetTester t, Future<void> Function() body) async {
      await setUpApp();
      answers
        ..clear()
        ..addAll({
          '/api/v1/public': fx.public,
          '/api/v1/passenger/book': fx.book('RIYADH_DISTRICT', filled: false),
          '/api/places': const {'place': fx.olaya, 'distanceKm': 0.1, 'results': []},
          '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
        });
      final errors = await openScreen(t, 'PASSENGER', '/ride/book/district', dev);
      try {
        await body();
      } finally {
        await closeApp(t);
      }
      expect(errors, isEmpty);
    }

    final pickup = find.byTooltip('Choose pickup on the map');
    final drop = find.byTooltip('Choose destination on the map');
    final add = find.byTooltip('Add stop');

    testWidgets('${dev.name}: the icon in each box opens the map', (t) async {
      await open(t, () async {
        for (final (icon, mode) in [(pickup, 'pickup'), (drop, 'drop')]) {
          await t.tap(icon);
          await settle(t);
          expect(t.widget<PinPicker>(find.byType(PinPicker)).mode, mode);
          Navigator.of(t.element(find.byType(PinPicker))).pop();
          await settle(t);
        }
      });
    });

    testWidgets('${dev.name}: the add-stop pin opens a stop between the boxes, and it can be removed', (t) async {
      await open(t, () async {
        await shot(t, '${dev.name}/80-route');
        expect(t.getCenter(add).dy, inExclusiveRange(t.getCenter(pickup).dy, t.getCenter(drop).dy));
        expect(t.getCenter(add).dx, lessThan(60)); // left, under the pickup dot
        final before = t.getCenter(drop).dy;
        await t.tap(add);
        await t.pump();
        await t.pump(const Duration(milliseconds: 60));
        final opening = t.getCenter(drop).dy;
        await settle(t);
        final after = t.getCenter(drop).dy;
        expect(opening, inExclusiveRange(before, after)); // slides open
        final stop = t.getCenter(find.text('Stop 1')).dy;
        expect(stop, inExclusiveRange(t.getCenter(pickup).dy, after));
        await shot(t, '${dev.name}/81-route-stop');
        await t.tap(find.byTooltip('Remove Stop 1'));
        await settle(t);
        expect(find.text('Stop 1'), findsNothing);
        expect(t.getCenter(drop).dy, closeTo(before, 1));
      });
    });
  }
}
