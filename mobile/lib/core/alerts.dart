import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'api.dart';
import 'nav.dart';

/// Spoken alerts: notification type → its name in the phone's notification settings. Each has a clip made by
/// tool/make_voice.py. The website keeps the same list in lib/voice.ts.
const voices = {
  'NEW_OFFER': 'New trip',
  'NEW_ASSIGNMENT': 'New trip for you',
  'ASSIGNMENT_EXPIRED': 'Trip not answered in time',
  'ASSIGNMENT_REMOVED': 'Trip removed',
  'PICKUP_SHARED': 'Pickup spot shared',
  'PASSENGER_DONE': 'Passenger finished the trip',
  'EXTENSION_REQUEST': 'Passenger asks to extend',
  'PASSENGER_CANCELLED': 'Passenger cancelled',
  'DRIVER_APPROVED': 'Account approved',
  'DRIVER_REJECTED': 'Documents need changes',
  'DRIVER_ASSIGNED': 'Chauffeur assigned',
  'RIDE_CONFIRMED': 'Chauffeur confirmed',
  'DRIVER_ON_THE_WAY': 'Chauffeur on the way',
  'DRIVER_ARRIVED': 'Chauffeur arrived',
  'RIDE_STARTED': 'Trip started',
  'RIDE_COMPLETED': 'Trip completed',
  'DRIVER_CANCELLED': 'Chauffeur cancelled',
  'RIDE_EXPIRED': 'Booking expired',
  'EXTENSION_ACCEPTED': 'Extension accepted',
  'EXTENSION_DECLINED': 'Extension declined',
  'EXTRA_DISTANCE': 'Past the drop-off',
  'BOOKED_TIME_UP': 'Booked time is up',
  'FARE_CHANGED': 'Trip price changed',
  'ADMIN_CANCELLED': 'Trip cancelled by support',
  'MESSAGE': 'Messages',
};
const _chauffeurOnly = {'NEW_OFFER', 'NEW_ASSIGNMENT', 'ASSIGNMENT_EXPIRED', 'ASSIGNMENT_REMOVED', 'PICKUP_SHARED', 'PASSENGER_DONE', 'EXTENSION_REQUEST', 'PASSENGER_CANCELLED', 'DRIVER_APPROVED', 'DRIVER_REJECTED'};
const _both = {'BOOKED_TIME_UP', 'FARE_CHANGED', 'ADMIN_CANCELLED', 'MESSAGE'};

/// The spoken alerts a chauffeur or a passenger can get, as type → name.
Map<String, String> voicesFor({required bool driver}) => {
      for (final e in voices.entries)
        if (_both.contains(e.key) || _chauffeurOnly.contains(e.key) == driver) e.key: e.value,
    };

/// Part of the channel name. Android keeps a channel's sound and vibration forever, so changing either needs a new number here and in lib/voice.ts.
const voiceVersion = 2;

/// Long, hard buzzes that are felt in a pocket: wait, buzz, wait, buzz… in milliseconds. In-app alerts use it too.
const hardBuzz = [0, 900, 250, 900, 250, 1400];

/// The clip for a notification type; anything without its own line says "You have a new message".
String voiceOf(String? type) => (voices.containsKey(type) ? type! : 'MESSAGE').toLowerCase();

String channelOf(String? type) => 'voice_${voiceOf(type)}_$voiceVersion';

/// Notifications of the phone itself, for when goti isn't on screen. Android plays the spoken clip (the channel's sound),
/// also with the phone locked or goti closed; the phone's silent mode is respected.
/// Push messages come through Firebase; a build without android/app/google-services.json works, without push.
class Alerts {
  Alerts._();
  static final _local = FlutterLocalNotificationsPlugin();
  static AndroidFlutterLocalNotificationsPlugin? get _android => _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();

  static bool _ready = false, _push = false;
  static String? _token, _launchUrl;

  /// The server can reach this phone when goti is closed.
  static bool get pushOn => _token != null;

  /// A push message came in while goti is on screen.
  static VoidCallback? onPush;

  /// Once, before the first screen. Android only for now: iPhone needs an Apple push key.
  static Future<void> init() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _local.initialize(
        settings: const InitializationSettings(android: AndroidInitializationSettings('ic_notification')),
        onDidReceiveNotificationResponse: (r) => _open(r.payload),
      );
      final launch = await _local.getNotificationAppLaunchDetails();
      if (launch?.didNotificationLaunchApp ?? false) _launchUrl = launch!.notificationResponse?.payload;
      _ready = true;
    } catch (e) {
      debugPrint('Phone notifications are off: $e');
      return;
    }
    try {
      await Firebase.initializeApp();
      final m = FirebaseMessaging.instance;
      FirebaseMessaging.onMessage.listen((_) => onPush?.call());
      FirebaseMessaging.onMessageOpenedApp.listen((x) => _open(x.data['url']?.toString()));
      // the token is what Firebase's send API takes; its successor (installation IDs) is still off by default
      // ignore: deprecated_member_use
      m.onTokenRefresh.listen((t) {
        if (Api.I.token != null) _register(t);
      });
      _launchUrl ??= (await m.getInitialMessage())?.data['url']?.toString();
      _push = true;
    } catch (e) {
      debugPrint('No push in this build: $e');
    }
  }

  /// After the first screen: opens the page of the notification that started goti.
  static void openLaunch() {
    final url = _launchUrl;
    _launchUrl = null;
    _open(url);
  }

  static void _open(String? url) {
    if (url != null && url.startsWith('/')) goPathRoot(url);
  }

  /// Someone is logged in: asks once for permission and tells the server where to send their updates.
  static Future<void> login({required bool driver}) async {
    if (!_ready) return;
    try {
      for (final e in voicesFor(driver: driver).entries) {
        await _android?.createNotificationChannel(AndroidNotificationChannel(channelOf(e.key), e.value, importance: Importance.max, sound: _sound(e.key), enableVibration: true, vibrationPattern: _buzz));
        // the channels of older versions would stay in the phone's settings
        for (var v = 1; v < voiceVersion; v++) {
          await _android?.deleteNotificationChannel(channelId: 'voice_${voiceOf(e.key)}_$v');
        }
      }
      await _android?.requestNotificationsPermission();
      if (!_push) return;
      // ignore: deprecated_member_use
      final t = await FirebaseMessaging.instance.getToken();
      if (t != null) await _register(t);
    } catch (e) {
      debugPrint('Push is off: $e');
    }
  }

  static Future<void> _register(String t) async {
    try {
      await Api.I.post('/api/push', {'token': t});
      _token = t;
    } catch (_) {/* no connection, or a server without push: tried again at the next start */}
  }

  /// Before logging out: this phone gets no more updates of that account.
  static Future<void> logout() async {
    if (!_ready) return;
    final t = _token;
    _token = null;
    try {
      if (t != null) await Api.I.post('/api/push', {'token': t, 'off': true});
      await _local.cancelAll();
    } catch (_) {}
  }

  /// Shows [n] (a row of /api/notifications) as a notification of the phone, with its voice.
  static Future<void> show(Json n) async {
    if (!_ready) return;
    final type = n.s('type');
    try {
      await _local.show(
        id: (n.s('id') ?? '').hashCode & 0x7fffffff,
        title: n.s('title'),
        body: n.s('body'),
        notificationDetails: NotificationDetails(
          android: AndroidNotificationDetails(
            channelOf(type),
            voices[type] ?? voices['MESSAGE']!,
            importance: Importance.max,
            priority: Priority.max,
            sound: _sound(type),
            enableVibration: true,
            vibrationPattern: _buzz,
            visibility: NotificationVisibility.public, // readable on the lock screen
          ),
        ),
        payload: n.s('url'),
      );
    } catch (_) {}
  }

  static final _buzz = Int64List.fromList(hardBuzz);
  static AndroidNotificationSound _sound(String? type) => RawResourceAndroidNotificationSound('voice_${voiceOf(type)}');
}
