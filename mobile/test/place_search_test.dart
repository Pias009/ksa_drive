import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/place_input.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// The search results must be visible between the box and the keyboard.
void main() {
  for (final dev in const [phone, small]) {
    testWidgets('${dev.name}: place results show above the keyboard', (t) async {
      await setUpApp();
      answers
        ..clear()
        ..addAll({
          '/api/v1/public': fx.public,
          '/api/fare/quote': fx.quote,
          '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
          '/api/v1/passenger/book': fx.book('RIYADH_DISTRICT'),
          '/api/places': {
            'place': fx.olaya,
            'distanceKm': 0.1,
            'results': [for (var i = 1; i <= 8; i++) {...fx.olaya, 'id': 'r$i', 'nameEn': 'Result $i'}],
          },
        });
      final errors = await openScreen(t, 'PASSENGER', '/ride/book/district', dev);
      try {
        final field = find.descendant(of: find.byType(PlaceInput).last, matching: find.byType(TextField));
        await t.tap(field);
        final screen = t.view.physicalSize.height / t.view.devicePixelRatio;
        t.view.viewInsets = FakeViewPadding(bottom: screen * 0.42 * t.view.devicePixelRatio);
        addTearDown(t.view.resetViewInsets);
        await settle(t);
        await t.enterText(field, 'Res');
        await settle(t);
        final keyboard = screen * 0.58;
        final rows = [for (var i = 1; i <= 2; i++) t.getRect(find.textContaining('Result $i', findRichText: true).first)];
        debugPrint('${dev.name}: box ${t.getRect(field)} rows $rows keyboard $keyboard');
        expect(t.getRect(field).top, greaterThan(0));
        // the smallest phone with large text has room for one row above the Next bar
        for (final (i, r) in rows.take(dev == phone ? 2 : 1).indexed) {
          expect(r.bottom, lessThan(keyboard));
          expect(find.textContaining('Result ${i + 1}', findRichText: true).hitTestable(), findsWidgets, reason: 'row ${i + 1} is covered');
        }
      } finally {
        t.view.resetViewInsets();
        await closeApp(t);
      }
      expect(errors, isEmpty);
    });
  }
}
