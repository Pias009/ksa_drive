import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/nav.dart';
import '../../core/phone.dart';
import '../../core/session.dart';
import '../../ui/feedback.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/app_shell.dart';
import '../../widgets/loaded.dart';
import '../../widgets/ride_parts.dart';
import '../../widgets/map_credit.dart';
import '../../widgets/voice_test.dart';

/// /driver/history — the chauffeur's trips.
class DriverHistoryScreen extends StatelessWidget {
  const DriverHistoryScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/history',
        builder: (context, d, _) => PageBody(children: [
          PageTitle('My rides', sub: d.s('sub')),
          if (d.l('rides').isEmpty) const DashedHint('No trips yet.'),
          for (final r in d.l('rides')) RideCard(ride: r, hrefBase: '/driver/ride', otherLabel: 'Passenger'),
        ]),
      );
}

/// /driver/routes — the places and corridors this chauffeur drives.
class DriverRoutesScreen extends StatelessWidget {
  const DriverRoutesScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/routes',
        builder: (context, d, _) => PageBody(children: [
          const Padding(padding: EdgeInsets.only(bottom: 16), child: Text('Our team assigns you rides on these routes.', style: TextStyle(fontSize: 15, color: C.muted))),
          if (d.b('acceptAnywhere'))
            const AppCard(child: Text('Anywhere in your city', style: TextStyle(fontSize: 15, color: C.ink)))
          else if (d.l('routes').isEmpty)
            const DashedHint('No routes added yet.'),
          for (final r in d.l('routes'))
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                child: Row(children: [
                  const IconDisc(Icons.route_outlined, size: 36),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, runSpacing: 4, children: [
                      for (final (i, x) in r.ls('points').indexed) ...[
                        if (i > 0) const Icon(Icons.arrow_forward_rounded, size: 16, color: C.muted),
                        Text(x, style: const TextStyle(fontSize: 15, height: 1.4, fontWeight: FontWeight.w500, color: C.ink)),
                      ],
                    ]),
                  ),
                ]),
              ),
            ),
        ]),
      );
}

/// /driver/profile — the "You" tab: who you are, two numbers, then everything else as a list.
class DriverProfileScreen extends StatelessWidget {
  const DriverProfileScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/profile',
        builder: (context, d, _) {
          final ratings = d.n('recentCount').round();
          final avg = d.nOrNull('recentAvg');
          return PageBody(children: [
            Row(children: [
              Avatar(name: d.s('name') ?? '', src: Session.I.user?.s('photo'), size: 60),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d.s('name') ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 22, height: 1.2, fontWeight: FontWeight.w600, letterSpacing: -0.3, color: C.ink)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    Text((d.s('car') ?? '').isEmpty ? 'Add your car' : d.s('car')!, style: const TextStyle(fontSize: 14, color: C.muted)),
                    if ((d.s('plate') ?? '').isNotEmpty) PlateTag(d.s('plate')!),
                  ]),
                ]),
              ),
            ]),
            const SizedBox(height: 20),
            IntrinsicHeight(
              child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                _YouStat(Icons.star_outline_rounded, 'Rating', avg != null ? avg.toStringAsFixed(1) : '–', avg != null ? '$ratings rating${ratings == 1 ? '' : 's'}, 90 days' : 'No ratings yet'),
                const SizedBox(width: 12),
                _YouStat(Icons.directions_car_outlined, 'Trips', '${d.n('trips').round()}', 'completed'),
              ]),
            ),
            const SizedBox(height: 20),
            MenuCard(items: [
              MenuRow(Icons.badge_outlined, 'My profile', onTap: () => context.push('/driver/profile/details')),
              MenuRow(Icons.edit_outlined, 'Edit profile & car', onTap: () => openWeb('/driver/profile/edit')),
              MenuRow(Icons.assignment_outlined, 'Your documents', onTap: () => openWeb('/driver/profile/edit#documents')),
              MenuRow(Icons.route_outlined, 'Your routes', onTap: () => context.push('/driver/routes')),
              MenuRow(Icons.account_balance_wallet_outlined, 'Earnings', onTap: () => context.push('/driver/earnings')),
              MenuRow(Icons.record_voice_over_outlined, 'Test voice alerts', onTap: () => openVoiceTest(context)),
              MenuRow(Icons.battery_charging_full_rounded, 'Alerts with the screen off', onTap: _allowBackground),
              MenuRow(Icons.help_outline_rounded, 'Help center', onTap: () => openWeb('/support')),
              MenuRow(Icons.shield_outlined, 'Legal', onTap: () => openWeb('/terms')),
            ]),
            const SizedBox(height: 16),
            MenuCard(items: [MenuRow(Icons.logout_rounded, 'Log out', danger: true, onTap: () => Session.I.logout())]),
            const SizedBox(height: 20),
            const MapCredit(),
          ]);
        },
      );
}

class _YouStat extends StatelessWidget {
  const _YouStat(this.icon, this.label, this.value, this.hint);
  final IconData icon;
  final String label, value, hint;
  @override
  Widget build(BuildContext context) => Expanded(
        child: AppCard(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Icon(icon, size: 20, color: C.muted), const SizedBox(width: 8), Flexible(child: Text(label, style: const TextStyle(fontSize: 14, color: C.muted)))]),
            const SizedBox(height: 8),
            Text(value, style: const TextStyle(fontSize: 28, height: 1.15, fontWeight: FontWeight.w600, color: C.ink)),
            const SizedBox(height: 2),
            Text(hint, style: const TextStyle(fontSize: 13, color: C.muted)),
          ]),
        ),
      );
}

/// /driver/earnings — the last two weeks and the totals.
class DriverEarningsScreen extends StatelessWidget {
  const DriverEarningsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/earnings',
        builder: (context, d, _) => PageBody(children: [
          const Padding(padding: EdgeInsets.only(bottom: 16), child: Text('After VAT and commission.', style: TextStyle(fontSize: 15, color: C.muted))),
          Row(children: [
            for (final (i, t) in d.l('totals').indexed) ...[
              if (i > 0) const SizedBox(width: 8),
              Expanded(
                child: AppCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    FitLine(height: 18, child: Text(t.s('label') ?? '', style: const TextStyle(fontSize: 13, color: C.muted))),
                    const SizedBox(height: 4),
                    FitLine(height: 24, child: Text(sar(t.n('value')), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: C.ink))),
                  ]),
                ),
              ),
            ],
          ]),
          const SizedBox(height: 20),
          AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Last 14 days', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: C.ink)),
            const SizedBox(height: 8),
            _DayBars(d.l('days')),
          ])),
        ]),
      );
}

/// One line per day: the date, a bar next to the best day, and the amount.
class _DayBars extends StatelessWidget {
  const _DayBars(this.days);
  final List<Json> days;
  @override
  Widget build(BuildContext context) {
    final top = days.fold<num>(0, (a, d) => d.n('value') > a ? d.n('value') : a);
    final labelW = MediaQuery.textScalerOf(context).scale(56);
    return Column(children: [
      for (final d in days)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 7),
          child: Row(children: [
            SizedBox(width: labelW, child: Text(d.s('label') ?? '', maxLines: 1, style: const TextStyle(fontSize: 14, color: C.muted))),
            Expanded(
              child: Align(
                alignment: Alignment.centerLeft,
                child: FractionallySizedBox(
                  widthFactor: top > 0 && d.n('value') > 0 ? (d.n('value') / top).clamp(0.02, 1.0).toDouble() : 0,
                  child: Container(height: 8, decoration: BoxDecoration(color: C.brand400, borderRadius: BorderRadius.circular(99))),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Text(sar(d.n('value')), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: d.n('value') > 0 ? C.ink : C.muted, fontFeatures: const [FontFeature.tabularFigures()])),
          ]),
        ),
    ]);
  }
}

/// Some phones stop apps to save battery, and trips are then missed with the screen off.
Future<void> _allowBackground() async {
  final ok = await confirmSheet(
    title: 'Get trips with the screen off',
    body: "Your phone may stop goti to save battery. In the next screen, find goti and choose “Don't optimize” or “Unrestricted”.",
    confirmLabel: 'Open battery settings',
    cancelLabel: 'Not now',
    iconName: 'check',
  );
  if (ok && !await Phone.openBatterySettings()) toastError("Open your phone's Settings, then Battery, and allow goti to run in the background.");
}
