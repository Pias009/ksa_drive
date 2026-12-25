import 'package:flutter_test/flutter_test.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// The back arrow, and the phone's own back button, on pages with nothing behind them and on pages opened from another.
void main() {
  Future<void> run(WidgetTester t, String? role, String path, Map<String, Object> more, Future<void> Function() body) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({'/api/v1/public': fx.public, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}})
      ..addAll(more);
    await openScreen(t, role, path, phone);
    try {
      await body();
    } finally {
      await closeApp(t);
    }
  }

  Future<void> arrow(WidgetTester t) async {
    await t.tap(find.byTooltip('Back').last);
    await settle(t);
  }

  Future<void> phoneBack(WidgetTester t) async {
    await t.binding.handlePopRoute();
    await settle(t);
  }

  final welcome = find.text('Customer log in');
  for (final (name, back) in [('arrow', arrow), ('phone back', phoneBack)]) {
    for (final path in const ['/join/passenger', '/join/driver', '/login?as=chauffeur']) {
      testWidgets('$name: $path goes to the welcome page', (t) => run(t, null, path, const {}, () async {
            await back(t);
            expect(find.byTooltip('Back'), findsNothing);
            expect(find.text('Full name'), findsNothing);
            expect(find.text('Password'), findsNothing);
          }));
    }

    testWidgets('$name: sign-up opened from log in goes back to log in', (t) => run(t, null, '/login?as=customer', const {}, () async {
          await t.ensureVisible(find.text('Create account'));
          await t.tap(find.text('Create account'));
          await settle(t);
          expect(find.text('Nationality'), findsOneWidget);
          await back(t);
          expect(welcome, findsOneWidget);
        }));

    testWidgets('$name: a tab goes back to the home tab, which has no arrow', (t) => run(t, 'PASSENGER', '/ride/places', {'/api/v1/passenger/places': fx.places, '/api/v1/passenger/home': fx.passengerHome}, () async {
          expect(find.byTooltip('Back'), findsOneWidget);
          await back(t);
          expect(find.byTooltip('Back'), findsNothing);
        }));
  }
}
