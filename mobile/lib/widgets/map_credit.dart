import 'package:flutter/material.dart';

import '../ui/theme.dart';

/// Who made the map. The map's licence asks for this line; the maps themselves have no (i) button, so it is shown on
/// the opening screen and at the bottom of Profile. Don't remove it from both.
class MapCredit extends StatelessWidget {
  const MapCredit({super.key, this.light = false});
  final bool light;
  @override
  Widget build(BuildContext context) => Text(
        'Maps © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap',
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 11, height: 1.3, color: light ? Colors.white70 : C.hint),
      );
}
