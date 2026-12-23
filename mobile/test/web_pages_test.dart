import 'package:flutter_test/flutter_test.dart';
import 'package:goti/core/web_screens.dart';
import 'package:goti/main.dart';
import 'package:goti/widgets/web_page.dart';

void main() {
  test('the server can name one screen or everything under a path', () {
    const list = ['/driver/earnings', '/ride/book/*'];
    for (final p in ['/driver/earnings', '/driver/earnings?x=1', '/ride/book/hourly']) {
      expect(WebScreens.matches(p, list), true, reason: p);
    }
    for (final p in ['/driver', '/driver/earnings2', '/ride/book', '/ride/bookmarks']) {
      expect(WebScreens.matches(p, list), false, reason: p);
    }
  });

  test('links inside a website page open in the right place', () {
    final base = Uri.parse('https://www.goti.site/driver/onboarding');
    WebMove go(String u) => webMove(Uri.parse(u), base, isWeb: (p) => p == '/driver/onboarding' || p == '/driver/pending');
    expect(go('https://www.goti.site/driver/pending'), WebMove.stay);
    expect(go('https://goti.site/privacy'), WebMove.stay);
    expect(go('https://www.goti.site/a-page-made-later'), WebMove.stay);
    expect(go('https://www.goti.site/driver'), WebMove.native);
    expect(go('https://www.goti.site/login?next=/driver'), WebMove.loggedOut);
    expect(go('https://www.goti.site/welcome'), WebMove.loggedOut);
    expect(go('https://www.goti.site/'), WebMove.native);
    expect(go('https://www.goti.site/auth/sync?next=/driver'), WebMove.stay);
    // the session only goes to the goti site
    expect(go('https://evil.example/driver/pending'), WebMove.external);
    expect(go('http://www.goti.site/driver/pending'), WebMove.external);
    expect(go('https://www.goti.site.evil.example/'), WebMove.external);
    expect(go('tel:+966500000000'), WebMove.external);
  });

  test('a page path can never point to another site', () {
    expect(sitePath('/terms'), '/terms');
    for (final p in [null, '', 'https://evil.example', '//evil.example', r'/\evil.example']) {
      expect(sitePath(p), '/about', reason: '$p');
    }
  });

  test('a picked photo is handed to the web view as a content address', () {
    const cache = '/data/user/0/site.goti.goti/cache';
    expect(pickedPhotoUri('$cache/ab-1/my photo.jpg', cache, 'site.goti.goti'), 'content://site.goti.goti.flutter.image_provider/cached_files/ab-1/my%20photo.jpg');
  });
}
