import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/map_sheet.dart';
import 'package:goti/widgets/pin_picker.dart';
import 'package:goti/widgets/ride_map.dart';
import 'package:maplibre_gl/maplibre_gl.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Opening the map full screen: pull the sheet down, move the pin map, or tap the button on a small map.
void main() {
  Future<void> run(WidgetTester t, Device dev, String path, Map<String, Object> a, Future<void> Function() body) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({'/api/v1/public': fx.public, '/api/fare/quote': fx.quote, '/api/places': const {'place': fx.olaya, 'distanceKm': 0.1, 'results': []}, '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0}})
      ..addAll(a);
    final errors = await openScreen(t, 'PASSENGER', path, dev);
    try {
      await body();
    } finally {
      await closeApp(t);
    }
    expect(errors, isEmpty);
  }

  for (final dev in const [phone, small]) {
    testWidgets('${dev.name}: home sheet pulls down to a full map and back up', (t) => run(t, dev, '/ride', {'/api/v1/passenger/home': fx.passengerHome}, () async {
          final handle = find.byType(SheetHandle);
          final page = t.getRect(find.byType(MapSheet));
          double top() => t.getTopLeft(handle).dy;
          final rest = top();
          expect(t.getSize(find.byType(RideMap)), page.size);
          // from the text, not only from the handle
          await t.fling(find.text('Sara').last, const Offset(0, 400), 1500);
          await settle(t);
          expect(top(), greaterThan(page.bottom - page.height * 0.4 - 1));
          expect(top(), greaterThan(rest + 80));
          await shot(t, '${dev.name}/70-home-full-map');
          await t.tap(handle);
          await settle(t);
          expect(top(), closeTo(rest, 1));
          await t.drag(handle, const Offset(0, 500));
          await settle(t);
          expect(top(), greaterThan(rest + 80));
          await t.fling(handle, const Offset(0, -100), 1200);
          await settle(t);
          expect(top(), closeTo(rest, 1));
        }));

    testWidgets('${dev.name}: review sheet pulls down to a full map', (t) => run(t, dev, '/ride/book/district', {'/api/v1/passenger/book': fx.book('RIYADH_DISTRICT')}, () async {
          await t.tap(find.text('Next'));
          await settle(t);
          await t.drag(find.byType(SheetHandle), const Offset(0, 600));
          await settle(t);
          expect(t.getTopLeft(find.byType(SheetHandle)).dy, greaterThan(t.getRect(find.byType(MapSheet)).center.dy));
          await shot(t, '${dev.name}/71-review-full-map');
        }));

    testWidgets('${dev.name}: pin picker clears the map while it is moved', (t) => run(t, dev, '/ride', {'/api/v1/passenger/home': fx.passengerHome}, () async {
          final row = find.text('Drop a pin for pickup');
          await t.ensureVisible(row);
          await t.pump();
          await t.tap(row);
          await settle(t);
          final confirm = find.text('Confirm pickup here');
          final screen = t.getRect(find.byType(PinPicker));
          final map = find.descendant(of: find.byType(PinPicker), matching: find.byType(MapLibreMap));
          final shown = t.getTopLeft(confirm).dy;
          expect(shown, lessThan(screen.bottom));

          t.widget<MapLibreMap>(map).onCameraMoveStarted!(CameraMoveReason.gesture);
          await settle(t);
          expect(t.getTopLeft(confirm).dy, greaterThanOrEqualTo(screen.bottom));
          await shot(t, '${dev.name}/72-pin-moving');
          t.widget<MapLibreMap>(map).onCameraIdle!();
          await settle(t);
          expect(t.getTopLeft(confirm).dy, closeTo(shown, 1));

          // the zoom buttons move the map too, but the panel stays
          t.widget<MapLibreMap>(map).onCameraMoveStarted!(CameraMoveReason.programmatic);
          await settle(t);
          expect(t.getTopLeft(confirm).dy, lessThan(screen.bottom));
          t.widget<MapLibreMap>(map).onCameraIdle!();
          await settle(t);

          final handle = find.descendant(of: find.byType(PinPicker), matching: find.byType(SheetHandle));
          await t.fling(handle, const Offset(0, 80), 800);
          await settle(t);
          expect(confirm, findsNothing);
          await shot(t, '${dev.name}/73-pin-panel-down');
          await t.tap(handle);
          await settle(t);
          expect(confirm, findsOneWidget);
        }));

    testWidgets('${dev.name}: trip map opens full screen and closes', (t) => run(t, dev, '/ride/ride1', {'/api/rides/ride1': fx.ride('STARTED'), '/api/rides/ride1/live': fx.live}, () async {
          final open = find.byIcon(Icons.fullscreen_rounded);
          await t.ensureVisible(open);
          await t.pump();
          await t.tap(open);
          await settle(t);
          expect(t.getSize(find.byType(RideMap).last).width, dev.size.width);
          expect(find.text('Picked up').hitTestable(), findsOneWidget);
          await shot(t, '${dev.name}/74-trip-full-map');
          await t.tap(find.byIcon(Icons.close_rounded).last);
          await settle(t);
          expect(open.hitTestable(), findsOneWidget);
        }));
  }
}
