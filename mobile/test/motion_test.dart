import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:goti/ui/motion.dart';
import 'package:goti/widgets/app_shell.dart';
import 'package:goti/widgets/ride_parts.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

/// Pages, content and icons move, end in their place, and stand still when the phone asks for less motion.
void main() {
  Future<void> open(WidgetTester t, {String? role = 'PASSENGER', String path = '/ride'}) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({
        '/api/v1/public': fx.public,
        '/api/v1/passenger/home': fx.passengerHome,
        '/api/v1/passenger/history': fx.history('Abdullah'),
        '/api/v1/passenger/book': fx.book('STANDARD'),
        '/api/rides/ride1': fx.ride('COMPLETED'),
        '/api/notifications': const {'userId': 'u1', 'items': [], 'unread': 0},
      });
    await openScreen(t, role, path, phone);
  }

  Finder tab(String label) => find.descendant(of: find.byType(AppShell).last, matching: find.text(label));

  /// Where the mark behind the open tab is drawn.
  double mark(WidgetTester t) => t
      .getTopLeft(find.byWidgetPredicate((w) => w is Container && w.constraints?.maxWidth == 56 && w.constraints?.maxHeight == 32).last)
      .dx;

  // the app is closed before anything is checked: a failed check with the app open leaves its timers running
  testWidgets('changing tab: the bar stays, the mark slides to the new tab', (t) async {
    await open(t);
    final before = mark(t), bar = t.getCenter(tab('Trips')).dy;
    await t.tap(tab('Trips'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 80));
    await shot(t, 'motion/tab');
    final mid = mark(t), barMid = t.getCenter(tab('Trips')).dy;
    await settle(t);
    final end = mark(t), title = find.text('My trips').evaluate().length;
    await closeApp(t);
    expect(barMid, moreOrLessEquals(bar, epsilon: 0.5));
    expect(mid, greaterThan(before));
    expect(end, greaterThan(mid));
    expect(end, moreOrLessEquals(before + phone.size.width / 4, epsilon: 0.5));
    expect(title, 1);
  });

  testWidgets('booking comes up from below and goes back to the home page', (t) async {
    await open(t);
    await t.tap(find.text('Where to?'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 60));
    await shot(t, 'motion/book');
    final back = find.byTooltip('Back');
    final y = t.getCenter(back.last).dy;
    await settle(t);
    final yEnd = t.getCenter(back.last).dy;
    await t.tap(back.last);
    await settle(t);
    final home = find.text('Where to?').evaluate().length;
    await closeApp(t);
    expect(yEnd, lessThan(y));
    expect(home, 1);
  });

  testWidgets('opening a trip slides it in from the right', (t) async {
    await open(t, path: '/ride/history');
    await t.tap(find.descendant(of: find.byType(RideCard), matching: find.byType(InkWell)).first);
    await t.pump();
    await t.pump(const Duration(milliseconds: 60));
    await shot(t, 'motion/trip');
    final x = t.getTopLeft(find.byTooltip('Back').last).dx;
    await settle(t);
    final xEnd = t.getTopLeft(find.byTooltip('Back').last).dx;
    await closeApp(t);
    expect(xEnd, lessThan(x));
  });

  testWidgets('less motion: nothing slides and nothing keeps moving', (t) async {
    t.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await open(t, role: null, path: '/login');
    final moving = t.hasRunningAnimations;
    await closeApp(t);
    await open(t);
    final before = mark(t);
    await t.tap(tab('Trips'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 1));
    final after = mark(t);
    await closeApp(t);
    expect(moving, isFalse);
    expect(after, moreOrLessEquals(before + phone.size.width / 4, epsilon: 0.5));
  });

  testWidgets('every icon ends in its place', (t) async {
    for (final m in IconMove.values) {
      await t.pumpWidget(MaterialApp(home: Center(child: MotionIcon(Icons.star, key: ValueKey(m), size: 24, move: m))));
      await t.pump(const Duration(milliseconds: 100));
      await t.pumpAndSettle();
      final moved = t.widget<Transform>(find.descendant(of: find.byType(MotionIcon), matching: find.byType(Transform)).first);
      expect(moved.transform, Matrix4.identity(), reason: '$m');
    }
  });
}
