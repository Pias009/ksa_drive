import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'public_info.dart';

/// Which screens are shown from the goti website instead of the version built into the app. The server decides
/// (lib/in-app.ts, WEB_SCREENS), so a screen can be changed on the website without an app update.
class WebScreens {
  WebScreens._();

  static const _key = 'web_screens';

  /// Screens the app never had its own version of.
  static const builtIn = ['/driver/profile/edit', '/driver/onboarding', '/driver/pending', '/admin', '/admin/*'];

  static List<String> _fromServer = const [];

  /// Uses the list from last time at once, then asks the server for the current one.
  static Future<void> init() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      _fromServer = prefs.getStringList(_key) ?? const [];
      PublicInfo.load().then((d) {
        _fromServer = d.ls('webScreens');
        return prefs.setStringList(_key, _fromServer);
      }).catchError((Object _) => false); // no connection: keep the last list
    } catch (_) {/* storage not available: the app's own screens */}
  }

  static bool contains(String path) => matches(path, builtIn) || matches(path, _fromServer);

  /// [patterns]: an exact path, or "/x/*" for everything under /x.
  static bool matches(String path, List<String> patterns) {
    final p = path.split('?').first;
    return patterns.any((w) => w.endsWith('/*') ? p.startsWith(w.substring(0, w.length - 1)) : p == w);
  }
}
