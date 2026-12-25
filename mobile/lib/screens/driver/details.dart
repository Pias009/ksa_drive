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

const _edit = '/driver/profile/edit';

/// /driver/profile/details — "My profile": everything goti has on file about this chauffeur, to read.
/// Changes are made on the website's edit page, which opens inside the app.
class DriverDetailsScreen extends StatelessWidget {
  const DriverDetailsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loaded(
        path: '/api/v1/driver/details',
        builder: (context, d, reload) {
          // the edit page may have changed something: load again on the way back
          Future<void> open(String path) async {
            await context.push(path);
            await reload();
          }

          final me = d.m('personal'), car = d.m('car'), papers = d.m('papers'), rating = d.m('rating'), earnings = d.m('earnings');
          final license = papers.m('license'), insurance = papers.m('insurance');
          final routes = d.l('routes');
          return PageBody(children: [
            _Header(d),
            for (final (name, x) in [('driving licence', license), ('insurance', insurance)])
              if (x.b('expired') || x.b('soon'))
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: AlertBox('Your $name ${x.b('expired') ? 'expired on' : 'expires on'} ${fmtDate(x['date'])}. Please upload the new one.', tone: x.b('expired') ? Tone.error : Tone.warn),
                ),
            _Section('Personal details', onEdit: () => open(webRoute(_edit)), children: [
              InfoRow('Phone', _or(me.s('phone'))),
              InfoRow('Email', _or(me.s('email'))),
              InfoRow('City', _or(me.s('city'))),
              InfoRow('Gender', switch (me.s('gender')) { 'MALE' => 'Male', 'FEMALE' => 'Female', _ => '–' }),
              InfoRow('Date of birth', fmtDate(me['birthDate'])),
              InfoRow(switch (me.s('idType')) { 'CITIZEN' => 'National ID', 'RESIDENT' => 'Iqama', _ => 'National ID / Iqama' }, _or(me.s('nationalId'))),
              InfoRow('Driving experience', me.n('experienceYears') > 0 ? '${me.n('experienceYears').round()}+ years' : '–'),
              InfoRow('Languages', _or(me.ls('languages').join(', '))),
            ]),
            _Section('Car', onEdit: () => open(webRoute(_edit)), children: [
              InfoRow('Car', _or([car.s('carMake'), car.s('carModel')].nonNulls.join(' '))),
              InfoRow('Year', _or(car.s('carYear'))),
              InfoRow('Colour', _or(car.s('carColor'))),
              InfoRow('Plate', _or(car.s('plateNumber')), bold: true),
              InfoRow('Car type', _or(car.s('category'))),
              InfoRow('Seats', _or(car.s('seats'))),
              if (car.ls('services').isNotEmpty) InfoRow('Extras', car.ls('services').join(', ')),
            ]),
            _Section('Documents', onEdit: () => open(webRoute('$_edit#documents')), children: [
              InfoRow('Licence number', _or(papers.s('licenseNo'))),
              InfoRow('Licence expires', fmtDate(license['date'])),
              InfoRow('Istimara number', _or(papers.s('registrationNo'))),
              InfoRow('Insurance expires', fmtDate(insurance['date'])),
              const SizedBox(height: 8),
              for (final doc in d.l('docs')) _DocRow(doc),
            ]),
            _Section('Routes', editLabel: 'View', onEdit: () => open('/driver/routes'), children: [
              if (d.b('acceptAnywhere')) const _Note('You accept trips anywhere in your city.'),
              if (!d.b('acceptAnywhere') && routes.isEmpty) const _Note('No routes added yet.'),
              for (final r in routes) _RouteRow(r),
            ]),
            _Section('Earnings', editLabel: 'View', onEdit: () => open('/driver/earnings'), children: [
              InfoRow('Last 30 days', sar(earnings.n('month')), bold: true),
              InfoRow('All time', sar(earnings.n('total')), bold: true),
              const _Note('After VAT and commission.'),
            ]),
            _Section('Ratings & reviews', children: [
              if (rating.n('count') == 0) const _Note('No ratings yet.') else for (final s in rating.l('stars')) _StarBar(s, rating.n('count')),
              for (final r in rating.l('recent')) _Review(r),
            ]),
          ]);
        },
      );
}

String _or(String? v) => (v ?? '').trim().isEmpty ? '–' : v!.trim();

/// Photo, name, rating, trips and how long they have been driving with goti.
class _Header extends StatelessWidget {
  const _Header(this.d);
  final Json d;
  @override
  Widget build(BuildContext context) {
    final rating = d.m('rating');
    final trips = d.n('trips').round();
    final verified = d.s('verifiedAt') != null;
    return AppCard(
      child: Row(children: [
        Avatar(name: d.s('name') ?? '', src: d.s('photo'), size: 72),
        const SizedBox(width: 16),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(d.s('name') ?? '', style: const TextStyle(fontSize: 20, height: 1.2, fontWeight: FontWeight.w600, letterSpacing: -0.3, color: C.ink)),
            const SizedBox(height: 6),
            Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Stars(value: rating.n('avg'), count: rating.n('count')),
              Text('$trips trip${trips == 1 ? '' : 's'}', style: const TextStyle(fontSize: 13, color: C.muted)),
            ]),
            const SizedBox(height: 6),
            Row(children: [
              Icon(verified ? Icons.verified_rounded : Icons.event_outlined, size: 16, color: verified ? C.brand600 : C.muted),
              const SizedBox(width: 6),
              Expanded(child: Text(verified ? 'Verified since ${fmtDate(d['verifiedAt'])}' : 'Joined ${fmtDate(d['joinedAt'])}', style: const TextStyle(fontSize: 13, color: C.muted))),
            ]),
          ]),
        ),
      ]),
    );
  }
}

/// White card with a heading and, on the right, the link to where it can be changed.
class _Section extends StatelessWidget {
  const _Section(this.title, {required this.children, this.onEdit, this.editLabel = 'Edit'});
  final String title, editLabel;
  final VoidCallback? onEdit;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 16),
        child: AppCard(
          child: Material(
            type: MaterialType.transparency,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SectionTitle(title, gap: 4, trailing: onEdit == null ? null : Semantics(label: '$editLabel $title', excludeSemantics: true, button: true, onTap: onEdit, child: LinkBtn(editLabel, onTap: onEdit))),
              ...children,
            ]),
          ),
        ),
      );
}

class _Note extends StatelessWidget {
  const _Note(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(text, style: const TextStyle(fontSize: 14, height: 1.4, color: C.muted)));
}

/// One document: small picture (tap to see it large), name and whether the team approved it.
class _DocRow extends StatelessWidget {
  const _DocRow(this.doc);
  final Json doc;
  @override
  Widget build(BuildContext context) {
    final url = doc.s('url');
    final label = doc.s('label') ?? '';
    final note = doc.s('note') ?? '';
    final (status, color) = switch (doc.s('status')) {
      'APPROVED' => ('Approved', C.emerald700),
      'PENDING' => ('Being checked', C.amber800),
      'REJECTED' => ('Not accepted', C.rose600),
      _ => (doc.b('required') ? 'Missing' : 'Not added (optional)', doc.b('required') ? C.rose600 : C.muted),
    };
    return InkWell(
      onTap: url == null ? null : () => _showDoc(context, label, url),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(children: [
          ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 56, height: 44, child: url == null ? const _NoPicture() : _picture(url, fit: BoxFit.cover, cacheWidth: 220))),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink)),
              const SizedBox(height: 2),
              Text(status, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: color)),
              if (note.isNotEmpty) Text(note, style: const TextStyle(fontSize: 13, color: C.muted)),
            ]),
          ),
          if (url != null) const Icon(Icons.chevron_right_rounded, size: 20, color: C.muted),
        ]),
      ),
    );
  }
}

class _NoPicture extends StatelessWidget {
  const _NoPicture();
  @override
  Widget build(BuildContext context) => const ColoredBox(color: C.stone100, child: Center(child: Icon(Icons.insert_drive_file_outlined, size: 20, color: C.muted)));
}

/// Documents are private: the server only sends them to their owner, so the login goes along.
Widget _picture(String url, {required BoxFit fit, int? cacheWidth}) =>
    Image.network(Api.I.absolute(url), headers: Api.I.imageHeaders, fit: fit, cacheWidth: cacheWidth, errorBuilder: (_, _, _) => const _NoPicture());

void _showDoc(BuildContext context, String label, String url) => showDialog<void>(
      context: context,
      builder: (context) => Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: SafeArea(
          child: Column(children: [
            Row(children: [
              IconButton(onPressed: () => Navigator.of(context).pop(), tooltip: 'Close', icon: const Icon(Icons.close_rounded, color: Colors.white)),
              Expanded(child: Text(label, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: Colors.white))),
            ]),
            Expanded(child: InteractiveViewer(maxScale: 5, child: SizedBox.expand(child: _picture(url, fit: BoxFit.contain)))),
          ]),
        ),
      ),
    );

const _dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

class _RouteRow extends StatelessWidget {
  const _RouteRow(this.r);
  final Json r;
  @override
  Widget build(BuildContext context) {
    final days = r.ls('days').map(int.tryParse).nonNulls.where((x) => x >= 0 && x < 7).toList()..sort();
    final when = days.length == 7 ? 'Every day' : days.map((x) => _dayNames[x]).join(', ');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, runSpacing: 2, children: [
          for (final (i, x) in r.ls('points').indexed) ...[
            if (i > 0) const Icon(Icons.arrow_forward_rounded, size: 16, color: C.muted),
            Text(x, style: const TextStyle(fontSize: 14, height: 1.4, fontWeight: FontWeight.w500, color: C.ink)),
          ],
        ]),
        const SizedBox(height: 2),
        Text([if (when.isNotEmpty) when, '${r.s('startTime')}–${r.s('endTime')}', if (!r.b('active')) 'paused'].join(' · '), style: const TextStyle(fontSize: 13, color: C.muted)),
      ]),
    );
  }
}

class _StarBar extends StatelessWidget {
  const _StarBar(this.s, this.total);
  final Json s;
  final num total;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [
          Text('${s.n('stars').round()}', style: const TextStyle(fontSize: 13, color: C.muted, fontFeatures: [FontFeature.tabularFigures()])),
          const Icon(Icons.star_rounded, size: 14, color: C.amber500),
          const SizedBox(width: 8),
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: LinearProgressIndicator(value: total > 0 ? (s.n('count') / total).clamp(0, 1).toDouble() : 0, minHeight: 8, color: C.amber400, backgroundColor: C.stone100),
            ),
          ),
          const SizedBox(width: 8),
          ConstrainedBox(constraints: const BoxConstraints(minWidth: 28), child: Text('${s.n('count').round()}', textAlign: TextAlign.right, style: const TextStyle(fontSize: 13, color: C.muted))),
        ]),
      );
}

class _Review extends StatelessWidget {
  const _Review(this.r);
  final Json r;
  @override
  Widget build(BuildContext context) {
    final comment = r.s('comment') ?? '';
    final stars = r.n('stars').round();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(
          label: '$stars out of 5',
          child: Row(mainAxisSize: MainAxisSize.min, children: [for (var i = 1; i <= 5; i++) Icon(Icons.star_rounded, size: 16, color: i <= stars ? C.amber500 : C.stone200)]),
        ),
        if (comment.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(comment, style: const TextStyle(fontSize: 14, height: 1.4, color: C.ink))),
        const SizedBox(height: 2),
        Text('${r.s('from') ?? 'Passenger'} · ${fmtDate(r['at'])}', style: const TextStyle(fontSize: 13, color: C.muted)),
      ]),
    );
  }
}
