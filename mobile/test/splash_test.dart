import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:goti/core/alerts.dart';
import 'package:goti/core/sound.dart';
import 'package:goti/ui/theme.dart';
import 'package:goti/widgets/map_credit.dart';
import 'package:goti/widgets/splash.dart';
import 'package:maplibre_gl/maplibre_gl.dart';

import 'fixtures.dart' as fx;
import 'support.dart';

void main() {
  Finder road() => find.byWidgetPredicate((w) => w is CustomPaint && w.painter is LogoRoad);

  testWidgets('opening screen: stays while the app starts, then gives way', (t) async {
    final boot = Completer<void>();
    var opened = 0;
    await t.pumpWidget(MaterialApp(home: Splash(boot: boot.future, onOpen: () => opened++, child: const Text('home'))));
    await t.pump(const Duration(seconds: 5));
    expect(road(), findsOneWidget);
    expect(find.byType(MapCredit), findsOneWidget);
    expect(find.text('home'), findsNothing);
    boot.complete();
    await t.pump();
    await t.pump();
    expect(opened, 1);
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 500));
    await t.pump();
    expect(road(), findsNothing);
    expect(find.text('home'), findsOneWidget);
    expect(opened, 1);
  });

  testWidgets('opening screen: a quick or failed start still shows the logo, then the app', (t) async {
    await t.pumpWidget(MaterialApp(home: Splash(boot: Future<void>.delayed(Duration.zero, () => throw StateError('x')), child: const Text('home'))));
    await t.pump(const Duration(milliseconds: 1000));
    expect(road(), findsOneWidget);
    expect(find.text('home'), findsOneWidget);
    await t.pump(const Duration(milliseconds: 800));
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 500));
    await t.pump();
    expect(road(), findsNothing);
  });

  testWidgets('opening screen: pictures', (t) async {
    await setUpApp();
    for (final d in const [phone, small]) {
      t.view.devicePixelRatio = 2;
      t.view.physicalSize = d.size * 2;
      t.view.padding = const FakeViewPadding(top: 72, bottom: 48);
      addTearDown(t.view.reset);
      final boot = Completer<void>();
      await pumpForShot(t, MaterialApp(theme: buildTheme(), home: Splash(key: UniqueKey(), boot: boot.future, child: const SizedBox())));
      for (final (i, ms) in const [0, 350, 350, 400, 700].indexed) {
        await t.pump(Duration(milliseconds: ms));
        await shot(t, '${d.name}/95-splash-$i');
      }
      expect(t.takeException(), isNull);
      boot.complete();
      await t.pump(const Duration(seconds: 2));
      await t.pump(const Duration(seconds: 1));
    }
  });

  test('voices per account', () {
    final driver = voicesFor(driver: true), passenger = voicesFor(driver: false);
    expect(driver.keys, contains('NEW_OFFER'));
    expect(driver.keys, isNot(contains('DRIVER_ON_THE_WAY')));
    expect(passenger.keys, contains('DRIVER_ON_THE_WAY'));
    expect(passenger.keys, isNot(contains('NEW_OFFER')));
    expect({...driver.keys, ...passenger.keys}, voices.keys.toSet());
  });

  testWidgets('profile: hear every voice; the map has no (i) button', (t) async {
    await setUpApp();
    answers
      ..clear()
      ..addAll({'/api/v1/public': fx.public, '/api/v1/passenger/profile': fx.passengerProfile, '/api/v1/passenger/home': fx.passengerHome});
    try {
      await openScreen(t, 'PASSENGER', '/profile', phone);
      await t.scrollUntilVisible(find.text('Test voice alerts'), 200, scrollable: find.byType(Scrollable).first);
      await settle(t);
      await t.tap(find.text('Test voice alerts'));
      await settle(t);
      final said = <String>[];
      Sound.heard = said.add;
      addTearDown(() => Sound.heard = null);
      await t.tap(find.text('Chauffeur on the way'));
      expect(said, ['voice/driver_on_the_way']); // also with the sounds switched off, as here
      await settle(t);
      expect(find.byIcon(Icons.volume_up_rounded), findsOneWidget);
      await shot(t, 'phone/96-voices');
      await openScreen(t, 'PASSENGER', '/ride', phone);
      expect(t.widget<MapLibreMap>(find.byType(MapLibreMap).first).attributionEnabled, isFalse);
    } finally {
      await closeApp(t);
    }
  });

  test('buttons make no sound', () {
    TestWidgetsFlutterBinding.ensureInitialized();
    final said = <String>[];
    Sound.heard = said.add;
    Sound.enabled.value = true;
    Sound.play('tap');
    Sound.play('notify');
    Sound.enabled.value = false;
    Sound.heard = null;
    expect(said, ['notify']);
  });
}
