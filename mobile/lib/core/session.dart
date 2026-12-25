import 'driver_location.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'alerts.dart';
import 'api.dart';

/// Who is logged in and which part of the app they belong on (/ride, /driver, /driver/onboarding…).
/// The server decides that with the same checks as the website (GET /api/v1/me).
class Session extends ChangeNotifier {
  Session._();
  static final Session I = Session._();

  static const _key = 'otg_session';
  final _storage = const FlutterSecureStorage();

  Json? user;
  Json? driver;
  String home = '/welcome';
  bool ready = false;

  /// Set when the first check failed for a reason other than being logged out (no connection).
  String? startError;

  bool get loggedIn => user != null;
  String get role => user?['role']?.toString() ?? '';
  bool get isDriver => role == 'DRIVER';
  bool get isPassenger => role == 'PASSENGER';
  bool get isAdmin => role == 'ADMIN' || role == 'SUPER_ADMIN';

  Future<void> init() async {
    Api.I.onToken = (t) {
      if (t == null) {
        _storage.delete(key: _key);
      } else {
        _storage.write(key: _key, value: t);
      }
    };
    Api.I.onUnauthorized = () {
      if (user != null) {
        user = null;
        driver = null;
        home = '/login';
        notifyListeners();
      }
    };
    try {
      Api.I.token = await _storage.read(key: _key);
    } catch (_) {
      Api.I.token = null;
    }
    await start();
  }

  /// First check on app start (also the "Try again" button when there was no connection).
  Future<void> start() async {
    startError = null;
    try {
      await refresh();
    } on ApiException catch (e) {
      if (!e.unauthorized) startError = e.message;
    }
    ready = true;
    notifyListeners();
  }

  /// Reloads the account from the server; returns the screen it belongs on.
  Future<String> refresh() async {
    if (Api.I.token == null) {
      _clear();
      return home;
    }
    final d = await Api.I.get('/api/v1/me');
    user = d.mOrNull('user');
    driver = d.mOrNull('driver');
    home = d.s('home') ?? '/welcome';
    if (user == null) home = '/welcome';
    notifyListeners();
    return home;
  }

  /// After login / sign-up: the server already sent the token; load the account.
  Future<String> loggedInNow() => refresh();

  Future<void> logout() async {
    DriverLocation.I.stop();
    await Alerts.logout();
    try {
      await Api.I.rpc('logout');
    } catch (_) {}
    Api.I.token = null;
    await _storage.delete(key: _key);
    try {
      await WebViewCookieManager().clearCookies(); // website pages shown inside the app
    } catch (_) {}
    _clear();
    notifyListeners();
  }

  void _clear() {
    user = null;
    driver = null;
    home = '/welcome';
  }
}
