import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';

import 'motion.dart';

/// The website's colours (app/globals.css).
class C {
  static const brand50 = Color(0xFFEBF5F4);
  static const brand100 = Color(0xFFD3EAE8);
  static const brand200 = Color(0xFFA9D4D1);
  static const brand300 = Color(0xFF6FB6B3);
  static const brand400 = Color(0xFF2F9A98);
  static const brand500 = Color(0xFF12807F);
  static const brand600 = Color(0xFF0B6466);
  static const brand700 = Color(0xFF084A4C);
  static const brand800 = Color(0xFF063A3B);
  static const brand900 = Color(0xFF042A2B);
  static const cream = Color(0xFFF4F5F0);
  static const sand = Color(0xFFE8D9B5);
  static const sandLight = Color(0xFFF5EEDB);
  static const ink = Color(0xFF10292A);
  static const muted = Color(0xFF5B7172);
  static const line = Color(0xFFDFE3DC);

  /// Placeholder text: the lightest grey that still reads on white (4.5:1).
  static const hint = Color(0xFF667879);

  static const stone100 = Color(0xFFF5F5F4);
  static const stone200 = Color(0xFFE7E5E4);
  static const stone300 = Color(0xFFD6D3D1);
  static const stone400 = Color(0xFFA8A29E);
  static const emerald50 = Color(0xFFECFDF5);
  static const emerald100 = Color(0xFFD1FAE5);
  static const emerald200 = Color(0xFFA7F3D0);
  static const emerald400 = Color(0xFF34D399);
  static const emerald500 = Color(0xFF10B981);
  static const emerald600 = Color(0xFF059669);
  static const emerald700 = Color(0xFF047857);
  static const emerald800 = Color(0xFF065F46);
  static const emerald900 = Color(0xFF064E3B);
  static const amber50 = Color(0xFFFFFBEB);
  static const amber100 = Color(0xFFFEF3C7);
  static const amber200 = Color(0xFFFDE68A);
  static const amber300 = Color(0xFFFCD34D);
  static const amber400 = Color(0xFFFBBF24);
  static const amber500 = Color(0xFFF59E0B);
  static const amber700 = Color(0xFFB45309);
  static const amber800 = Color(0xFF92400E);
  static const amber900 = Color(0xFF78350F);
  static const amber950 = Color(0xFF451A03);
  static const rose50 = Color(0xFFFFF1F2);
  static const rose100 = Color(0xFFFFE4E6);
  static const rose200 = Color(0xFFFECDD3);
  static const rose300 = Color(0xFFFDA4AF);
  static const rose500 = Color(0xFFF43F5E);
  static const rose600 = Color(0xFFE11D48);
  static const rose700 = Color(0xFFBE123C);
  static const rose800 = Color(0xFF9F1239);
  static const rose900 = Color(0xFF881337);
  static const sky50 = Color(0xFFF0F9FF);
  static const sky100 = Color(0xFFE0F2FE);
  static const sky200 = Color(0xFFBAE6FD);
  static const sky500 = Color(0xFF0EA5E9);
  static const sky600 = Color(0xFF0284C7);
  static const sky800 = Color(0xFF075985);
  static const sky900 = Color(0xFF0C4A6E);
  static const sky950 = Color(0xFF082F49);
  static const teal50 = Color(0xFFF0FDFA);
  static const teal200 = Color(0xFF99F6E4);
  static const teal700 = Color(0xFF0F766E);
  static const teal900 = Color(0xFF134E4A);
  static const violet100 = Color(0xFFEDE9FE);
  static const violet800 = Color(0xFF5B21B6);
  static const indigo100 = Color(0xFFE0E7FF);
  static const indigo800 = Color(0xFF3730A3);
  static const pink100 = Color(0xFFFCE7F3);
  static const pink800 = Color(0xFF9D174D);
  static const whatsapp = Color(0xFF25D366);
  static const driveTeal = Color(0xFF2A6E6F);
  static const driveTeal2 = Color(0xFF367E7F);
  static const black = Color(0xFF000000);
  static const white = Color(0xFFFFFFFF);
}

ThemeData buildTheme() {
  final base = ThemeData(
    useMaterial3: true,
    fontFamily: 'Outfit',
    colorScheme: ColorScheme.fromSeed(seedColor: C.brand600, primary: C.brand600, surface: Colors.white),
    scaffoldBackgroundColor: C.cream,
    splashFactory: InkSparkle.splashFactory,
  );
  final text = base.textTheme.apply(bodyColor: C.ink, displayColor: C.ink);
  return base.copyWith(
    textTheme: text,
    appBarTheme: const AppBarTheme(backgroundColor: C.cream, foregroundColor: C.ink, elevation: 0, scrolledUnderElevation: 0, centerTitle: false),
    dividerColor: C.line,
    pageTransitionsTheme: const PageTransitionsTheme(builders: {TargetPlatform.android: SlideTransitions(), TargetPlatform.iOS: CupertinoPageTransitionsBuilder()}),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      hintStyle: const TextStyle(color: C.hint),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: C.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: C.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: C.brand400, width: 1.5)),
      disabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: C.line)),
    ),
    // A style given to one button replaces the theme's: the family has to be named here too.
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(textStyle: const TextStyle(fontFamily: 'Outfit', fontSize: 16, fontWeight: FontWeight.w600))),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}
