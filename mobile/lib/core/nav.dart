import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../ui/feedback.dart';
import 'api.dart';

/// Website pages that are plain text (help, terms…): shown from the website, inside the app.
const webOnly = ['/about', '/terms', '/privacy', '/support'];

/// Screens this app has (same paths as the website).
bool isAppPath(String path) {
  final p = path.split('?').first;
  if (webOnly.contains(p)) return false;
  return p == '/' ||
      p == '/welcome' ||
      p == '/login' ||
      p == '/onboarding' ||
      p == '/forgot-password' ||
      p.startsWith('/join/') ||
      p == '/admin' ||
      p.startsWith('/admin/') ||
      p == '/ride' ||
      p.startsWith('/ride/') ||
      p == '/profile' ||
      p == '/driver' ||
      p.startsWith('/driver/');
}

/// Opens a page of the goti website (help, terms, or one newer than this app) inside the app.
void openWeb(String path) => rootNavigatorKey.currentContext?.push(webRoute(path));

/// The app screen that shows website page [path].
String webRoute(String path) => Uri(path: '/web', queryParameters: {'p': path}).toString();

/// Opens tel:, sms:, https://wa.me… links in the phone's own app.
Future<void> openExternal(String url) async {
  try {
    final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    if (!ok) toastError('Could not open $url');
  } catch (_) {
    toastError('Could not open the link.');
  }
}

/// Goes to a path the server or a notification gave (`/ride/abc`, `/driver`…).
void goPath(BuildContext context, String path) {
  if (isAppPath(path)) {
    context.go(path);
  } else if (path.startsWith('/')) {
    openWeb(path);
  } else {
    openExternal(path);
  }
}

/// Same, from places without a BuildContext of the router (toasts).
void goPathRoot(String path) {
  final ctx = rootNavigatorKey.currentContext;
  if (ctx != null) goPath(ctx, path);
}

/// Message of any error thrown while talking to the server.
String errorText(Object e) => e is ApiException ? e.message : 'Something went wrong. Try again.';
