import 'package:flutter/material.dart';

import '../core/alerts.dart';
import '../core/session.dart';
import '../core/sound.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// Every spoken alert this account can get; tapping one plays it.
Future<void> openVoiceTest(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      useRootNavigator: true,
      useSafeArea: true,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (_) => const _VoiceTest(),
    );

class _VoiceTest extends StatefulWidget {
  const _VoiceTest();
  @override
  State<_VoiceTest> createState() => _VoiceTestState();
}

class _VoiceTestState extends State<_VoiceTest> {
  String? _last;

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const SizedBox(height: 12),
        Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: C.stone300, borderRadius: BorderRadius.circular(2)))),
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 18, 20, 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Voice alerts', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w600, color: C.ink)),
            SizedBox(height: 4),
            Text('Tap one to hear it. To hear them while goti is closed, turn up your phone\'s notification volume.', style: TextStyle(fontSize: 14, height: 1.35, color: C.muted)),
          ]),
        ),
        Flexible(
          child: SingleChildScrollView(
            padding: EdgeInsets.only(bottom: 16 + MediaQuery.paddingOf(context).bottom),
            child: Column(children: [
              for (final e in voicesFor(driver: Session.I.isDriver).entries)
                InkWell(
                  onTap: () {
                    setState(() => _last = e.key);
                    Sound.sample(e.key);
                  },
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                    child: Row(children: [
                      IconDisc(_last == e.key ? Icons.volume_up_rounded : Icons.play_arrow_rounded, size: 40, color: _last == e.key ? Colors.white : C.brand700, background: _last == e.key ? C.brand600 : C.brand50),
                      const SizedBox(width: 14),
                      Expanded(child: Text(e.value, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: C.ink))),
                    ]),
                  ),
                ),
            ]),
          ),
        ),
      ]);
}
