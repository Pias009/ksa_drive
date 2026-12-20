import 'api.dart';

/// Booking lead times and the country list, shown before anyone logs in (GET /api/v1/public).
class PublicInfo {
  PublicInfo._();
  static Json? _data;
  static Future<Json>? _loading;

  static Future<Json> load({bool fresh = false}) {
    if (_data != null && !fresh) return Future.value(_data!);
    return _loading ??= Api.I.get('/api/v1/public').then((d) {
      _data = d;
      _loading = null;
      return d;
    }).catchError((Object e) {
      _loading = null;
      throw e;
    });
  }

  static Json? get cached => _data;
}
