import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/nav.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../../widgets/app_shell.dart';
import '../../widgets/loaded.dart';
import '../../widgets/ride_parts.dart';

/// /driver/history — the chauffeur's trips.
class DriverHistoryScreen extends StatelessWidget {
  const DriverHistoryScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/history',
        builder: (context, d, _) => PageBody(children: [
          PageTitle('My rides', sub: d.s('sub')),
          RideTable(rides: d.l('rides'), hrefBase: '/driver/ride', otherLabel: 'Passenger'),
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
          const PageTitle('My routes', sub: 'Trips you accept on these routes.'),
          if (d.b('acceptAnywhere'))
            const AppCard(child: Text('Anywhere in your city', style: TextStyle(fontSize: 15, color: C.ink)))
          else if (d.l('routes').isEmpty)
            const DashedHint('No routes added yet.'),
          for (final r in d.l('routes'))
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                child: Text(r.ls('points').join(' → '), style: const TextStyle(fontSize: 15, color: C.ink)),
              ),
            ),
        ]),
      );
}

/// /driver/profile — the "You" tab.
class DriverProfileScreen extends StatelessWidget {
  const DriverProfileScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/profile',
        builder: (context, d, _) => PageBody(children: [
          const PageTitle('You', sub: 'Your car, rating and trips.'),
          AppCard(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(d.s('name') ?? '', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: C.ink)),
            const SizedBox(height: 12),
            InfoRow('Car', d.s('car') ?? '—'),
            InfoRow('Plate', d.s('plate') ?? '—'),
            InfoRow('Rating', d.nOrNull('recentAvg') != null ? '★ ${d.n('recentAvg').toStringAsFixed(1)} (${d.n('recentCount').round()})' : 'No ratings yet'),
            InfoRow('Trips', '${d.n('trips').round()}'),
            const SizedBox(height: 8),
            Btn('Edit profile', variant: BtnVariant.secondary, expand: true, onPressed: () => context.push('/driver/profile/edit')),
          ])),
        ]),
      );
}

/// /driver/earnings — the last two weeks and the totals.
class DriverEarningsScreen extends StatelessWidget {
  const DriverEarningsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/earnings',
        builder: (context, d, _) => PageBody(children: [
          const PageTitle('Earnings', sub: 'After VAT and commission.'),
          Row(children: [
            for (final t in d.l('totals'))
              Expanded(
                child: AppCard(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(t.s('label') ?? '', style: const TextStyle(fontSize: 11, color: C.muted)),
                    const SizedBox(height: 4),
                    FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(sar(t.n('value')), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: C.ink))),
                  ]),
                ),
              ),
          ]),
          const SizedBox(height: 20),
          AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Last 14 days', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: C.ink)),
            const SizedBox(height: 8),
            for (final day in d.l('days')) InfoRow(day.s('label') ?? '', sar(day.n('value'))),
          ])),
        ]),
      );
}

/// Screens that live on the website (admin, document upload, verification): open them there.
class WebFallback extends StatelessWidget {
  const WebFallback(this.path, {super.key});
  final String path;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: C.cream,
        appBar: AppBar(
          leading: IconButton(
            icon: const Icon(Icons.arrow_back_rounded),
            onPressed: () => context.canPop() ? context.pop() : context.go('/'),
          ),
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(32, 0, 32, 60),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.public_rounded, size: 52, color: C.brand600),
              const SizedBox(height: 20),
              const Text('This page is on the website', textAlign: TextAlign.center, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: C.ink)),
              const SizedBox(height: 8),
              const Text('Continue there to finish this step, then come back to the app.', textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: C.muted)),
              const SizedBox(height: 22),
              Btn('Open on goti.site', expand: true, onPressed: () => openWeb(path)),
            ]),
          ),
        ),
      );
}
