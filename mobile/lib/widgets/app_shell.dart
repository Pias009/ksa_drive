import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/alerts.dart';
import '../core/api.dart';
import '../core/driver_location.dart';
import '../core/format.dart';
import '../core/live.dart';
import '../core/nav.dart';
import '../core/session.dart';
import '../core/sound.dart';
import '../ui/feedback.dart';
import '../ui/icons.dart';
import '../ui/auth_kit.dart' show PageBack, goBack;
import '../ui/motion.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'trip_popup.dart';

/// Pick popup colour + sound from the notification type (NotificationBell feel()).
(ToastTone, String) feel(String type) {
  if (type == 'NEW_ASSIGNMENT') return (ToastTone.ride, 'ride');
  if (type == 'DRIVER_ARRIVED' || type == 'PICKUP_CODE' || type == 'CODE_ALERT') return (ToastTone.warn, 'arrived');
  if (type == 'RIDE_COMPLETED') return (ToastTone.success, 'complete');
  if (RegExp('CANCELLED|EXPIRED|REJECTED|REMOVED').hasMatch(type)) return (ToastTone.error, 'error');
  if (RegExp('CONFIRMED|APPROVED|ASSIGNED|STARTED|RESOLVED').hasMatch(type)) return (ToastTone.success, 'success');
  return (ToastTone.info, 'notify');
}

/// Polls notifications every 5 s while the app is open. New ones are said out loud and show as a popup (a new trip as
/// [TripPopup]), and the open screen reloads (the website's router.refresh()). Off screen, push messages take over; without
/// them an active chauffeur's phone keeps polling, because sharing the position keeps the app running anyway.
class Notifications extends ChangeNotifier {
  Notifications._();
  static final Notifications I = Notifications._();

  List<Json> items = [];
  int unread = 0;

  /// Goes up each time something new comes in.
  int rings = 0;
  Set<String>? _seen;
  String? _userId;
  Poller? _poller;

  /// Trips that arrived while the app was off screen: shown when it is back.
  final _missed = <String>{};

  void start() {
    final uid = Session.I.user?.s('id');
    if (uid == null) return stop();
    if (_poller != null && uid == _userId) return;
    stop();
    _userId = uid;
    _poller = Poller(_load, const Duration(seconds: 5), onTick: false, background: () => DriverLocation.I.running && !Alerts.pushOn);
    Alerts.onPush = refresh;
    Alerts.login(driver: Session.I.isDriver);
  }

  void stop() {
    _poller?.stop();
    _poller = null;
    _seen = null;
    _userId = null;
    _missed.clear();
    items = [];
    unread = 0;
    notifyListeners();
  }

  Future<void> refresh() async => _poller?.refresh();

  Future<void> _load() async {
    if (Session.I.user == null) return;
    final d = await Api.I.get('/api/notifications', query: {'scope': 'app'});
    // one phone holds one login: answers for another account (just switched) are ignored
    if (d.s('userId') != _userId) return;
    final list = d.l('items');
    items = list;
    unread = d.n('unread').toInt();
    notifyListeners();
    final now = parseDate(d['now']) ?? DateTime.now();
    Duration age(Json n) => now.difference(parseDate(n['createdAt']) ?? now);
    if (_seen == null) {
      _seen = list.map((n) => n.s('id') ?? '').toSet();
      // opened because of a trip that has just arrived
      _missed.addAll(_trips(list.where((n) => n['read'] != true && age(n).inMinutes < 15)));
      _showMissed();
      return;
    }
    final fresh = list.where((n) => !_seen!.contains(n.s('id'))).toList();
    if (fresh.isEmpty) return _showMissed();
    for (final n in fresh) {
      _seen!.add(n.s('id') ?? '');
    }
    _missed.addAll(_trips(fresh));
    if (!Live.I.visible.value) {
      for (final n in fresh.reversed) {
        await Alerts.show(n);
      }
      return;
    }
    // One sound for a burst: a new trip first, otherwise the newest. Old news (the app was away) gets a chime, not a voice.
    final loud = fresh.where(_isTrip).firstOrNull ?? fresh.first;
    age(loud).inSeconds < 60 ? Sound.voice(loud.s('type')) : Sound.play(feel(loud.s('type') ?? '').$2);
    _showMissed();
    // On the screen the notification points to, that screen shows its own popup.
    for (final n in fresh.where((n) => !_isTrip(n) && n.s('url') != Live.I.path).take(3)) {
      final url = n.s('url');
      toast(n.s('title') ?? '', body: n.s('body'), tone: feel(n.s('type') ?? '').$1, sound: '', id: n.s('id'), onTap: url != null && url.isNotEmpty ? () => goPathRoot(url) : null);
    }
    rings++;
    notifyListeners();
    Live.I.bump();
  }

  bool _isTrip(Json n) => Session.I.isDriver && (n.s('type') == 'NEW_OFFER' || n.s('type') == 'NEW_ASSIGNMENT');
  Iterable<String> _trips(Iterable<Json> list) => list.where(_isTrip).map((n) => n.s('rideId')).nonNulls;

  void _showMissed() {
    if (_missed.isEmpty || !Live.I.visible.value) return;
    TripPopup.show(_missed.toList());
    _missed.clear();
  }

  Future<void> markAll() async {
    try {
      await Api.I.post('/api/notifications', {}, query: {'scope': 'app'});
    } catch (_) {}
    refresh();
  }
}

class NavItem {
  final String href, label, icon;
  const NavItem(this.href, this.label, this.icon);
}

const passengerNav = [NavItem('/ride', 'Home', 'car'), NavItem('/ride/history', 'Trips', 'receipt'), NavItem('/ride/places', 'Places', 'pin'), NavItem('/profile', 'Profile', 'user')];
const driverNav = [NavItem('/driver', 'Offers', 'list'), NavItem('/driver/history', 'Rides', 'car'), NavItem('/driver/profile', 'You', 'user')];

bool _isActive(String path, String href, List<NavItem> items) {
  // opened from the "You" menu
  if (path == '/driver/earnings' || path == '/driver/routes') return href == '/driver/profile';
  const roots = ['/ride', '/driver', '/admin'];
  if (roots.contains(href)) return path == href || (path.startsWith('$href/') && !items.any((i) => i.href != href && path.startsWith(i.href)));
  return path.startsWith(href);
}

/// Header + bottom tab bar for the passenger and chauffeur apps (components/AppShell.tsx).
/// A screen under a tab has a [title]: its header shows a back button, which goes to [parent] when nothing is behind it.
class AppShell extends StatefulWidget {
  const AppShell({super.key, required this.home, required this.nav, required this.path, required this.child, this.title, this.parent});
  final String? title;
  final String? parent;
  final String home;
  final List<NavItem> nav;
  final String path;
  final Widget child;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  /// The tab the person was on last. Every page has its own bars, so this is how a new page knows where the mark comes from.
  static (String, int)? _last;

  /// The tab this page was opened from.
  late final int _from = _last?.$1 == widget.home ? _last!.$2 : _tab;

  int get _tab => math.max(0, widget.nav.indexWhere((it) => _isActive(widget.path, it.href, widget.nav)));

  @override
  void initState() {
    super.initState();
    _from; // read before it changes
    _last = (widget.home, _tab);
  }

  void _open(NavItem it) {
    // after going back from a page this is the one on screen
    _last = (widget.home, _tab);
    Sound.play('tap');
    context.go(it.href);
  }

  @override
  Widget build(BuildContext context) {
    final AppShell(:title, :parent, :home, :nav, :path, :child) = widget;
    final tab = _tab;
    final pad = MediaQuery.paddingOf(context);
    final up = parent ?? home;
    return PopScope(
      // Android back: from another tab go to the first one, and only leave the app from there
      canPop: path == home || context.canPop(),
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) context.go(up);
      },
      child: Scaffold(
      backgroundColor: C.cream,
      body: Column(children: [
        Container(
          padding: EdgeInsets.only(top: pad.top),
          decoration: BoxDecoration(color: C.cream.withValues(alpha: 0.95), border: Border(bottom: BorderSide(color: C.line.withValues(alpha: 0.7)))),
          child: SizedBox(
            height: 56,
            child: title != null
                ? Row(children: [
                    const SizedBox(width: 4),
                    IconButton(onPressed: () => goBack(context, up), tooltip: 'Back', icon: const Icon(Icons.arrow_back_rounded, size: 24, color: C.ink)),
                    const SizedBox(width: 4),
                    Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: C.ink))),
                    const NotificationBell(),
                    const SizedBox(width: 8),
                  ])
                : Row(children: [
                    const SizedBox(width: 16),
                    if (path != home) PageBack(up),
                    Semantics(button: true, label: 'goti, home', excludeSemantics: true, child: GestureDetector(onTap: () => context.go(home), behavior: HitTestBehavior.opaque, child: const SizedBox(height: 48, child: Center(widthFactor: 1, child: Logo())))),
                    const Spacer(),
                    const _SoundToggle(),
                    const NotificationBell(),
                    const _AccountMenu(),
                    const SizedBox(width: 10),
                  ]),
          ),
        ),
        // the bars above already keep clear of the notch and the gesture bar
        Expanded(
          child: MediaQuery.removePadding(
            context: context,
            removeTop: true,
            removeBottom: true,
            child: _TabContent(side: (tab - _from).sign, child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 640), child: child))),
          ),
        ),
        Container(
          decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.95), border: const Border(top: BorderSide(color: C.line))),
          padding: EdgeInsets.only(bottom: pad.bottom),
          child: _BottomBar(nav: nav, from: _from, tab: tab, onOpen: _open),
        ),
      ]),
      ),
    );
  }
}

/// The content between the bars. On a tab change it fades in and moves a little from [side] (1 right, -1 left).
class _TabContent extends StatelessWidget {
  const _TabContent({required this.side, required this.child});
  final int side;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final a = TabMove.of(context) ?? kAlwaysCompleteAnimation;
    return FadeTransition(
      opacity: a.drive(CurveTween(curve: Curves.easeOut)),
      child: SlideTransition(position: a.drive(CurveTween(curve: Curves.easeOutCubic)).drive(Tween(begin: Offset(side * 0.08, 0), end: Offset.zero)), child: child),
    );
  }
}

/// The tabs. The mark behind the icon slides from the last tab to this one.
class _BottomBar extends StatelessWidget {
  const _BottomBar({required this.nav, required this.from, required this.tab, required this.onOpen});
  final List<NavItem> nav;
  final int from, tab;
  final ValueChanged<NavItem> onOpen;

  static const _top = 8.5, _markW = 56.0, _markH = 32.0;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: 68,
        child: LayoutBuilder(builder: (context, box) {
          final cell = box.maxWidth / nav.length;
          return Stack(children: [
            Positioned(
              left: (cell - _markW) / 2,
              top: _top,
              child: TweenAnimationBuilder<double>(
                tween: Tween(begin: (still(context) ? tab : from).toDouble(), end: tab.toDouble()),
                duration: const Duration(milliseconds: 320),
                curve: Curves.easeOutCubic,
                builder: (_, v, child) => Transform.translate(offset: Offset(cell * v, 0), child: child),
                child: Container(width: _markW, height: _markH, decoration: BoxDecoration(color: C.brand100, borderRadius: BorderRadius.circular(99))),
              ),
            ),
            Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (final (i, it) in nav.indexed) Expanded(child: _BottomLink(item: it, active: i == tab, fresh: from != tab, onTap: () => onOpen(it))),
            ]),
          ]);
        }),
      );
}

class _BottomLink extends StatelessWidget {
  const _BottomLink({required this.item, required this.active, required this.fresh, required this.onTap});
  final NavItem item;
  final bool active;

  /// The tab was just changed: its icon moves.
  final bool fresh;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        selected: active,
        button: true,
        child: InkWell(
          onTap: onTap,
          child: Pressable(
            scale: 0.92,
            child: Column(children: [
              const SizedBox(height: _BottomBar._top),
              SizedBox(
                height: _BottomBar._markH,
                child: MotionIcon(active ? iconFilled(item.icon) : icon(item.icon), size: 22, color: active ? C.brand700 : C.muted, onAppear: active && fresh, fadeIn: false),
              ),
              const SizedBox(height: 4),
              // fixed bar height: very large text settings stop growing here
              Text(item.label, maxLines: 1, textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.2), style: TextStyle(fontSize: 12, height: 1.2, fontWeight: active ? FontWeight.w600 : FontWeight.w500, color: active ? C.brand700 : C.muted)),
            ]),
          ),
        ),
      );
}

class _SoundToggle extends StatelessWidget {
  const _SoundToggle();
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<bool>(
        valueListenable: Sound.enabled,
        builder: (context, on, _) => IconButton(
          onPressed: Sound.toggle,
          tooltip: on ? 'Sounds on' : 'Sounds off',
          icon: SwapIcon(on ? Icons.volume_up_outlined : Icons.volume_off_outlined, size: 20, color: C.brand700),
        ),
      );
}

class NotificationBell extends StatelessWidget {
  const NotificationBell({super.key});

  void _open(BuildContext context) {
    final n = Notifications.I;
    if (n.unread > 0) n.markAll();
    final top = MediaQuery.paddingOf(context).top + 60;
    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close',
      barrierColor: Colors.transparent,
      transitionDuration: const Duration(milliseconds: 200),
      pageBuilder: (c, _, _) => Stack(children: [
        Positioned(
          left: 12,
          right: 12,
          top: top,
          child: Align(alignment: Alignment.topRight, heightFactor: 1, child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 420), child: Material(
            color: Colors.white,
            elevation: 16,
            shadowColor: Colors.black38,
            borderRadius: BorderRadius.circular(16),
            clipBehavior: Clip.antiAlias,
            child: ListenableBuilder(
              listenable: n,
              builder: (c, _) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.line))),
                  child: const Text('Notifications', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                ),
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: (MediaQuery.sizeOf(c).height * 0.65).clamp(0, 384)),
                  child: n.items.isEmpty
                      ? const Padding(padding: EdgeInsets.symmetric(vertical: 32), child: Text('No notifications yet.', textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: C.muted)))
                      : ListView.separated(
                          shrinkWrap: true,
                          padding: EdgeInsets.zero,
                          itemCount: n.items.length,
                          separatorBuilder: (_, _) => Divider(height: 1, color: C.line.withValues(alpha: 0.6)),
                          itemBuilder: (c, i) {
                            final it = n.items[i];
                            return InkWell(
                              onTap: () {
                                Navigator.of(c).pop();
                                final url = it.s('url');
                                if (url != null && url.isNotEmpty) goPath(context, url);
                              },
                              child: Container(
                                color: it.b('read') ? null : C.brand50.withValues(alpha: 0.5),
                                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(it.s('title') ?? '', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink)),
                                  const SizedBox(height: 2),
                                  Text(it.s('body') ?? '', style: const TextStyle(fontSize: 13, height: 1.35, color: C.muted)),
                                  const SizedBox(height: 4),
                                  Text(timeAgo(it.s('createdAt')), style: const TextStyle(fontSize: 12, color: C.muted)),
                                ]),
                              ),
                            );
                          },
                        ),
                ),
              ]),
            ),
          ))),
        ),
      ]),
      transitionBuilder: (c, a, _, child) => FadeTransition(opacity: a, child: SlideTransition(position: Tween(begin: const Offset(0, -0.03), end: Offset.zero).animate(a), child: child)),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Notifications.I,
        builder: (context, _) {
          final unread = Notifications.I.unread;
          return IconButton(
            onPressed: () => _open(context),
            tooltip: 'Notifications${unread > 0 ? ', $unread unread' : ''}',
            icon: Stack(clipBehavior: Clip.none, children: [
              // rings when something new comes in, not on every page
              MotionIcon(Icons.notifications_none_rounded, size: 22, color: C.brand700, onAppear: false, replay: Notifications.I.rings),
              if (unread > 0)
                Positioned(
                  right: -6,
                  top: -4,
                  child: AnimatedSwitcher(
                    duration: Duration(milliseconds: still(context) ? 0 : 260),
                    transitionBuilder: (child, a) => ScaleTransition(scale: a.drive(CurveTween(curve: Curves.easeOutBack)), child: child),
                    child: Container(
                    key: ValueKey(unread),
                    constraints: const BoxConstraints(minWidth: 16),
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    height: 16,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: C.rose500, borderRadius: BorderRadius.circular(99)),
                    child: Text(unread > 9 ? '9+' : '$unread', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.white, height: 1)),
                  ),
                  ),
                ),
            ]),
          );
        },
      );
}

class _AccountMenu extends StatelessWidget {
  const _AccountMenu();
  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Session.I,
        builder: (context, _) {
          final u = Session.I.user;
          final name = u?.s('name') ?? '';
          return PopupMenuButton<String>(
            tooltip: 'Account menu',
            offset: const Offset(0, 48),
            color: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            onSelected: (v) async {
              if (v == 'help') openWeb('/support');
              if (v == 'logout') await Session.I.logout();
            },
            itemBuilder: (_) => [
              PopupMenuItem(enabled: false, child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, color: C.ink, fontSize: 14))),
              const PopupMenuItem(value: 'help', child: Text('Help & support', style: TextStyle(fontSize: 14))),
              const PopupMenuItem(value: 'logout', child: Text('Log out', style: TextStyle(fontSize: 14, color: C.rose600))),
            ],
            child: Padding(padding: const EdgeInsets.all(4), child: Avatar(name: name, src: u?.s('photo'), size: 32)),
          );
        },
      );
}

/// Pull-to-refresh list body with the website's page padding.
class PageBody extends StatelessWidget {
  const PageBody({super.key, required this.children, this.onRefresh, this.padding = const EdgeInsets.fromLTRB(16, 20, 16, 32)});
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) {
    final list = Entrance(child: ListView(padding: padding, physics: const AlwaysScrollableScrollPhysics(), children: Entrance.items(children)));
    if (onRefresh == null) return list;
    return RefreshIndicator(color: C.brand600, onRefresh: onRefresh!, child: list);
  }
}
