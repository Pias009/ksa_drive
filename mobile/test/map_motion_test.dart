import 'package:flutter_test/flutter_test.dart';
import 'package:goti/widgets/map_motion.dart';

/// The map refuses a gradient whose positions don't rise, and the route would then not show at all.
void main() {
  List<num> positions(List<Object> g) => [for (var i = 3; i < g.length; i += 2) g[i] as num];
  void rises(List<Object> g, String why) {
    final p = positions(g);
    expect(p.length, greaterThan(1), reason: why);
    for (var i = 1; i < p.length; i++) {
      expect(p[i], greaterThan(p[i - 1]), reason: '$why: $p');
    }
    expect(p.first, greaterThanOrEqualTo(0), reason: why);
    expect(p.last, lessThanOrEqualTo(1), reason: why);
  }

  test('a route can be drawn at every length and with the light anywhere', () {
    for (var i = 0; i <= 999; i++) {
      rises(routeGradient(tripLook, drawn: i / 1000), 'drawn ${i / 1000}');
    }
    rises(routeGradient(tripLook), 'whole');
    for (var i = -100; i <= 1100; i++) {
      rises(routeGradient(aheadLook, light: i / 1000), 'light ${i / 1000}');
    }
  });

  test('the part not drawn yet is see-through', () {
    expect((routeGradient(tripLook, drawn: 0.5).last as String).endsWith(',0)'), isTrue);
    expect((routeGradient(tripLook).last as String).endsWith(',1)'), isTrue);
  });
}
