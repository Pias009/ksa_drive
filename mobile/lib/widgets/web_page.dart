import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import '../core/api.dart';
import '../core/nav.dart';
import '../core/session.dart';
import '../core/web_screens.dart';
import '../ui/feedback.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// What to do when a website page inside the app goes to [url].
enum WebMove { stay, native, loggedOut, external }

/// [base] is the goti site. Only its pages open inside the app (they get the person's session).
WebMove webMove(Uri url, Uri base, {bool Function(String) isWeb = WebScreens.contains}) {
  if (url._site != base._site) return WebMove.external;
  final p = url.path.isEmpty ? '/' : url.path;
  // the site sends people here after "Log out", or when their session is over
  if (p == '/login' || p == '/welcome') return WebMove.loggedOut;
  if (p.startsWith('/api/') || isWeb(p)) return WebMove.stay;
  return isAppPath(p) ? WebMove.native : WebMove.stay;
}

extension on Uri {
  /// goti.site and www.goti.site are the same site
  String get _site => '$scheme://${host.startsWith('www.') ? host.substring(4) : host}:$port';
}

/// A page of the goti website inside the app, already logged in. The site hides its own header and menu there.
class WebContent extends StatefulWidget {
  const WebContent(this.path, {super.key});
  final String path;
  @override
  State<WebContent> createState() => _WebContentState();
}

class _WebContentState extends State<WebContent> {
  static const _agent = 'GotiApp'; // lib/in-app.ts

  final _web = WebViewController();
  late final Uri _start = Uri.parse(Api.I.absolute(widget.path));
  bool _loading = true, _failed = false, _left = false;

  @override
  void initState() {
    super.initState();
    _open();
  }

  Future<void> _open() async {
    await _web.setJavaScriptMode(JavaScriptMode.unrestricted);
    await _web.setBackgroundColor(C.cream);
    final platform = _web.platform;
    if (platform is AndroidWebViewController) await platform.setOnShowFileSelector(_pickFile);
    final agent = await _web.getUserAgent() ?? '';
    await _web.setUserAgent('$agent $_agent'.trim());
    await _web.setNavigationDelegate(NavigationDelegate(
      onNavigationRequest: (r) {
        if (!r.isMainFrame) return NavigationDecision.navigate;
        return _go(Uri.parse(r.url)) ? NavigationDecision.navigate : NavigationDecision.prevent;
      },
      // moves inside the page (Next.js links) don't ask first
      onUrlChange: (c) {
        final u = Uri.tryParse(c.url ?? '');
        if (u != null && u.hasScheme && u.scheme.startsWith('http')) _go(u);
      },
      onPageFinished: (_) {
        if (mounted) setState(() => _loading = false);
      },
      onWebResourceError: (e) {
        if (mounted && (e.isForMainFrame ?? false)) setState(() => _failed = true);
      },
    ));
    await _load();
  }

  Future<void> _load() async {
    final cookies = WebViewCookieManager();
    final token = Api.I.token;
    if (token == null) {
      await cookies.clearCookies();
    } else {
      await cookies.setCookie(WebViewCookie(name: Api.cookieName, value: token, domain: _start.host));
    }
    if (!mounted) return;
    setState(() {
      _loading = true;
      _failed = false;
    });
    await _web.loadRequest(_start);
  }

  /// False when the page belongs somewhere else, which is opened instead.
  bool _go(Uri url) {
    switch (webMove(url, _start)) {
      case WebMove.stay:
        return true;
      case WebMove.external:
        openExternal(url.toString());
      case WebMove.native:
        _leave(url.hasQuery ? '${url.path}?${url.query}' : url.path);
      case WebMove.loggedOut:
        _leave(null, logout: true);
    }
    return false;
  }

  /// To another screen of the app. The step just finished on the website (e.g. documents sent) may have changed where
  /// this account belongs, so that is asked first. null = to that place.
  Future<void> _leave(String? path, {bool logout = false}) async {
    if (_left) return;
    _left = true;
    try {
      if (Session.I.loggedIn) await (logout ? Session.I.logout() : Session.I.refresh());
    } catch (_) {/* no connection: the next screen says so */}
    if (mounted) context.go(path ?? Session.I.home);
  }

  /// Document photos: the person chooses the camera or the gallery, also when the page itself asks for the camera.
  Future<List<String>> _pickFile(FileSelectorParams params) async {
    final source = await askPhotoSource();
    if (source == null) return const [];
    try {
      final photo = await ImagePicker().pickImage(source: source);
      if (photo == null) return const [];
      final app = (await PackageInfo.fromPlatform()).packageName;
      return [pickedPhotoUri(photo.path, (await getTemporaryDirectory()).path, app)];
    } catch (_) {
      toastError('Could not open the photo. Try again.');
      return const [];
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_failed) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const AlertBox('No connection. Check your internet and try again.'),
            const SizedBox(height: 12),
            Btn('Try again', variant: BtnVariant.secondary, onPressed: _load),
          ]),
        ),
      );
    }
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await _web.canGoBack()) return _web.goBack();
        if (!context.mounted) return;
        context.canPop() ? context.pop() : context.go('/');
      },
      child: Stack(children: [
        Positioned.fill(child: WebViewWidget(controller: _web)),
        if (_loading) const Positioned.fill(child: ColoredBox(color: C.cream, child: Center(child: Spinner(size: 32)))),
      ]),
    );
  }
}

/// "Take photo" or "Choose from gallery". Null when closed without a choice.
Future<ImageSource?> askPhotoSource() async {
  final ctx = rootNavigatorKey.currentContext;
  if (ctx == null) return null;
  return showModalBottomSheet<ImageSource>(
    context: ctx,
    backgroundColor: Colors.white,
    useSafeArea: true,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    builder: (c) => Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 16 + MediaQuery.paddingOf(c).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Text('Add a photo', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w600, color: C.ink)),
        const SizedBox(height: 20),
        Btn('Choose from gallery', icon: Icons.photo_library_outlined, size: BtnSize.lg, expand: true, onPressed: () => Navigator.of(c).pop(ImageSource.gallery)),
        const SizedBox(height: 8),
        Btn('Take photo', icon: Icons.photo_camera_outlined, variant: BtnVariant.secondary, size: BtnSize.lg, expand: true, onPressed: () => Navigator.of(c).pop(ImageSource.camera)),
        const SizedBox(height: 8),
        Btn('Cancel', variant: BtnVariant.ghost, size: BtnSize.lg, expand: true, onPressed: () => Navigator.of(c).pop()),
      ]),
    ),
  );
}

/// Address of a picked photo for the web view: the content:// address of image_picker's file provider, which covers the
/// [cache] folder photos are copied to, so the web view doesn't need access to the app's files.
String pickedPhotoUri(String path, String cache, String app) => path.startsWith('$cache/')
    ? Uri(scheme: 'content', host: '$app.flutter.image_provider', pathSegments: ['cached_files', ...path.substring(cache.length + 1).split('/')]).toString()
    : Uri.file(path).toString();

/// [WebContent] as a full screen with a back button.
class WebPage extends StatelessWidget {
  const WebPage(this.path, {super.key});
  final String path;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: C.cream,
        appBar: AppBar(
          backgroundColor: C.cream,
          leading: IconButton(
            tooltip: 'Back',
            icon: const Icon(Icons.arrow_back_rounded),
            onPressed: () => context.canPop() ? context.pop() : context.go('/'),
          ),
        ),
        body: SafeArea(top: false, child: WebContent(path)),
      );
}
