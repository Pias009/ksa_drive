import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/driver_parts.dart';
import 'package:goti/widgets/web_page.dart';
import 'package:goti/ui/feedback.dart';
import 'package:image_picker/image_picker.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

void main() {
  Future<int Function()> show(WidgetTester t, {bool enabled = true}) async {
    var done = 0;
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SlideAction(label: 'End Trip', hint: 'Slide', pending: false, enabled: enabled, onSlide: () async => done++))));
    return () => done;
  }

  final handle = find.byType(GestureDetector);

  testWidgets('a tap or a short drag does nothing, a full slide acts once', (t) async {
    final done = await show(t);
    await t.tap(find.text('End Trip'));
    await t.tap(handle);
    await t.drag(handle, const Offset(200, 0));
    await t.pumpAndSettle();
    expect(done(), 0);
    await t.drag(handle, const Offset(790, 0));
    await t.pumpAndSettle();
    expect(done(), 1);
  });

  testWidgets('locked: a full slide does nothing', (t) async {
    final done = await show(t, enabled: false);
    await t.drag(handle, const Offset(790, 0));
    await t.pumpAndSettle();
    expect(done(), 0);
  });

  for (final (status, way, label) in const [('ACCEPTED', false, 'On the way'), ('ACCEPTED', true, 'Arrived'), ('DRIVER_ARRIVED', true, 'Start Trip'), ('STARTED', true, 'End Trip'), ('COMPLETED', true, 'Ready for next ride')]) {
    testWidgets('$label is a slider on the trip page', (t) async {
      await setUpApp();
      answers
        ..clear()
        ..addAll({'/api/v1/public': fx.public, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}, '/api/rides/ride1': fx.ride(status, onTheWay: way)});
      final errors = await openScreen(t, 'DRIVER', '/driver/ride/ride1', const Device('tall', Size(320, 2600), text: 1.3));
      try {
        expect(find.descendant(of: find.byType(SlideAction), matching: find.text(label)), findsOneWidget);
        await shot(t, 'slide-$label');
        expect(errors, isEmpty);
      } finally {
        await closeApp(t);
      }
    });
  }

  testWidgets('a photo can come from the gallery or the camera', (t) async {
    await t.pumpWidget(MaterialApp(navigatorKey: rootNavigatorKey, home: const Scaffold()));
    for (final (label, source) in const [('Choose from gallery', ImageSource.gallery), ('Take photo', ImageSource.camera), ('Cancel', null)]) {
      final answer = askPhotoSource();
      await t.pumpAndSettle();
      await t.tap(find.text(label));
      await t.pumpAndSettle();
      expect(await answer, source);
    }
  });
}
