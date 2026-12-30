import 'package:flutter/services.dart';

import 'alerts.dart';

/// Small things only the phone itself can do (MainActivity.kt). Android only.
class Phone {
  Phone._();
  static const _channel = MethodChannel('goti/phone');

  /// Buzzes at full strength; a phone without it gets the normal strong tick.
  static Future<void> buzzHard() async {
    try {
      await _channel.invokeMethod('buzz', hardBuzz);
    } catch (_) {
      HapticFeedback.heavyImpact();
    }
  }

  /// Opens the phone's battery settings, where goti can be allowed to keep running with the screen off.
  static Future<bool> openBatterySettings() async {
    try {
      return await _channel.invokeMethod<bool>('battery') ?? false;
    } catch (_) {
      return false;
    }
  }
}
