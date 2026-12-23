import 'package:flutter_test/flutter_test.dart';
import 'package:goti/main.dart';

void main() {
  test('logged-out people can open log in, sign-up and password reset, and nothing else', () {
    for (final p in ['/welcome', '/login', '/join/passenger', '/join/driver', '/forgot-password']) {
      expect(isPublicPath(p), true, reason: p);
    }
    for (final p in ['/', '/ride', '/driver', '/profile', '/onboarding', '/admin']) {
      expect(isPublicPath(p), false, reason: p);
    }
  });
}
