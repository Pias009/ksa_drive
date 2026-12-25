import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'alerts.dart';

/// The website's sound kit (components/feedback/sound.ts) with the same notes, plus a vibration.
/// The mute switch is kept on the phone, like the website keeps it per browser.
class Sound {
  Sound._();
  static final ValueNotifier<bool> enabled = ValueNotifier(true);
  static const _key = 'otg:sound';
  static final Map<String, AudioPlayer> _players = {};
  static String _said = '';

  /// The line said last, e.g. driver_arrived.
  @visibleForTesting
  static String get lastSaid => _said;
  static DateTime _saidAt = DateTime(0);

  /// Tests have no loudspeaker: they get the name of every sound instead.
  @visibleForTesting
  static void Function(String name)? heard;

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
  /// Buttons (tap) are felt, never heard. [always] plays it with the sounds switched off too.
  static void play(String name, {bool always = false}) {
    _vibrate(name);
    if (name == 'tap' || (!enabled.value && !always)) return;
    if (heard != null) return heard!(name);
    try {
      final spoken = name.startsWith('voice/');
      // one player for all spoken lines: a newer line replaces the one being said
      final player = _players.putIfAbsent(spoken ? 'voice' : name, () => AudioPlayer()..setReleaseMode(ReleaseMode.stop));
      player.stop().then((_) => player.play(AssetSource('sounds/$name.${spoken ? 'mp3' : 'wav'}'), volume: 1));
    } catch (_) {}
  }

  /// Says the update out loud, after its chime. Two parts of the app may notice the same update (a trip page and the
  /// notifications), so the same line isn't said again within a few seconds.
  static void voice(String? type) {
    final name = voiceOf(type);
    final now = DateTime.now();
    if (name == _said && now.difference(_saidAt) < const Duration(seconds: 12)) return;
    _said = name;
    _saidAt = now;
    play('voice/$name');
  }

  /// Plays one spoken line because the user asked to hear it.
  static void sample(String type) => play('voice/${voiceOf(type)}', always: true);

  static void _vibrate(String name) {
    switch (name) {
      case 'tap':
        HapticFeedback.selectionClick();
      case 'pop':
        HapticFeedback.lightImpact();
      case 'ride':
      case 'voice/new_offer':
      case 'voice/new_assignment':
      case 'voice/driver_arrived':
      case 'arrived':
      case 'error':
        HapticFeedback.heavyImpact();
        Future.delayed(const Duration(milliseconds: 250), HapticFeedback.heavyImpact);
      default:
        HapticFeedback.mediumImpact();
    }
  }
}
