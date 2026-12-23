import 'package:flutter_test/flutter_test.dart';
import 'package:goti/core/api.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  final seen = <String>[];

  void server(String base, String redirectTo) {
    seen.clear();
    Api.I.base = base;
    Api.I.token = 'secret';
    Api.I.client = MockClient((req) async {
      seen.add('${req.method} ${req.url.host} ${req.body}');
      if (req.url.origin == base) return http.Response('Redirecting...', 308, headers: {'location': redirectTo});
      return http.Response('{"saved":true}', 200);
    });
  }

  test('a POST is sent again when goti.site redirects to www.goti.site', () async {
    server('https://goti.site', 'https://www.goti.site/api/driver/location');
    final d = await Api.I.post('/api/driver/location', {'lat': 1});
    expect(d['saved'], true);
    expect(seen, ['POST goti.site {"lat":1}', 'POST www.goti.site {"lat":1}']);
    await Api.I.post('/api/driver/location', {'lat': 2});
    expect(seen.length, 3, reason: 'the new address is remembered');
  });

  for (final to in ['https://evil.example/x', 'http://www.goti.site/x', 'https://www.goti.site.evil.example/x']) {
    test('the session never follows a redirect to $to', () async {
      server('https://goti.site', to);
      await expectLater(Api.I.post('/x', {}), throwsA(isA<ApiException>()));
      expect(seen.length, 1);
    });
  }
}
