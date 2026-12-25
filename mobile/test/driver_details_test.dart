import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// "My profile" of the chauffeur: opened from the You tab, shows what the server sent.
void main() {
  const tall = Device('tall', Size(393, 2600));

  Future<List<String>> open(WidgetTester t, String path) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({'/api/v1/public': fx.public, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}, '/api/v1/driver/profile': fx.driverProfile, '/api/v1/driver/details': fx.driverDetails});
    return openScreen(t, 'DRIVER', path, tall);
  }

  testWidgets('opens from the You tab with all sections', (t) async {
    final errors = await open(t, '/driver/profile');
    try {
      await t.tap(find.text('My profile'));
      await settle(t);
      for (final title in ['Personal details', 'Car', 'Documents', 'Routes', 'Earnings', 'Ratings & reviews']) {
        expect(find.textContaining(title, findRichText: true), findsWidgets, reason: title);
      }
      for (final value in ['2123456789', 'Toyota Camry', 'ABC 1234', '9876543210', '556677', 'Dammam']) {
        expect(find.text(value), findsOneWidget, reason: value);
      }
      expect(find.text('Iqama'), findsOneWidget);
    } finally {
      await closeApp(t);
    }
    expect(errors, isEmpty);
  });

  testWidgets('says which papers and documents need attention', (t) async {
    await open(t, '/driver/profile/details');
    try {
      expect(find.textContaining('Your driving licence expires on 10 Jan 2027'), findsOneWidget);
      expect(find.textContaining('Your insurance expired on 01 Dec 2026'), findsOneWidget);
      expect(find.text('Not accepted'), findsOneWidget);
      expect(find.text('The text is not readable'), findsOneWidget);
      expect(find.text('Missing'), findsOneWidget);
      expect(find.text('Not added (optional)'), findsOneWidget);
    } finally {
      await closeApp(t);
    }
  });

  testWidgets('a document opens large and closes again', (t) async {
    await open(t, '/driver/profile/details');
    try {
      await t.tap(find.text('Driving licence (front)'));
      await settle(t);
      expect(find.byType(InteractiveViewer), findsOneWidget);
      await t.tap(find.byTooltip('Close'));
      await settle(t);
      expect(find.byType(InteractiveViewer), findsNothing);
    } finally {
      await closeApp(t);
    }
  });
}
