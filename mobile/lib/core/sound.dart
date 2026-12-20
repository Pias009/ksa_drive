import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The website's sound kit (components/feedback/sound.ts) with the same notes, plus a vibration.
/// The mute switch is kept on the phone, like the website keeps it per browser.
class Sound {
  Sound._();
  static final ValueNotifier<bool> enabled = ValueNotifier(true);
  static const _key = 'otg:sound';
  static final Map<String, AudioPlayer> _players = {};

  static Future<void> init() async {
    final p = await SharedPreferences.getInstance();
    enabled.value = p.getString(_key) != 'off';
    await AudioPlayer.global.setAudioContext(AudioContextConfig(focus: AudioContextConfigFocus.mixWithOthers).build());
  }

  static Future<void> toggle() async {
    enabled.value = !enabled.value;
    final p = await SharedPreferences.getInstance();
    await p.setString(_key, enabled.value ? 'on' : 'off');
    if (enabled.value) play('pop');
  }

  /// tap · pop · success · error · notify · ride · arrived · complete
  static void play(String name) {
    _vibrate(name);
    if (!enabled.value) return;
    try {
      final player = _players.putIfAbsent(name, () => AudioPlayer()..setReleaseMode(ReleaseMode.stop));
      player.stop().then((_) => player.play(AssetSource('sounds/$name.wav'), volume: 1));
    } catch (_) {}
  }

  static void _vibrate(String name) {
    switch (name) {
      case 'tap':
        HapticFeedback.selectionClick();
      case 'pop':
        HapticFeedback.lightImpact();
      case 'ride':
      case 'arrived':
      case 'error':
        HapticFeedback.heavyImpact();
        Future.delayed(const Duration(milliseconds: 250), HapticFeedback.heavyImpact);
      default:
        HapticFeedback.mediumImpact();
    }
  }
}
