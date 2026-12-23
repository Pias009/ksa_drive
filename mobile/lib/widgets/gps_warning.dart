import 'package:flutter/material.dart';

import '../core/driver_location.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// Shown to a chauffeur who is active or on a trip while the phone isn't sharing its position: what is wrong and a
/// button that fixes it. Takes no space when the position is being shared.
class GpsWarning extends StatelessWidget {
  const GpsWarning({super.key});

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<String?>(
        valueListenable: DriverLocation.I.problem,
        builder: (context, problem, _) {
          if (problem == null) return const SizedBox.shrink();
          final (title, body, button) = switch (problem) {
            'GPS_OFF' => ('Location is off', "The team and your passenger can't see your car. Turn on location on this phone.", 'Turn on location'),
            'BLOCKED' => ('Location is blocked', "The team and your passenger can't see your car. Allow location for goti.", 'Allow location'),
            _ => ('No GPS signal', "The team and your passenger can't see your car. Move to open sky; we keep trying.", null),
          };
          return Padding(
            padding: const EdgeInsets.only(bottom: 20),
            child: AppCard(
              color: C.amber50,
              borderColor: C.amber300,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Icon(Icons.location_off_outlined, size: 22, color: C.amber800),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: C.amber900)),
                      const SizedBox(height: 2),
                      Text(body, style: const TextStyle(fontSize: 14, color: C.amber800)),
                    ]),
                  ),
                ]),
                if (button != null) ...[
                  const SizedBox(height: 12),
                  Btn(button, expand: true, onPressed: DriverLocation.I.fix),
                ],
              ]),
            ),
          );
        },
      );
}
