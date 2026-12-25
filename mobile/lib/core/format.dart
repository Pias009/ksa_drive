import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../ui/theme.dart';

// Same wording and number formats as the website (lib/utils.ts, lib/constants.ts).

final _whole = NumberFormat('#,##0'), _cents = NumberFormat('#,##0.00');

/// "SAR 45", "SAR 45.50" or "SAR 1,240"; "–" when unknown.
String sar(num? n) {
  if (n == null) return '–';
  return 'SAR ${(n == n.roundToDouble() ? _whole : _cents).format(n)}';
}

/// Booking lead time as words: 10 → "10 min", 60 → "1 hour", 1440 → "1 day".
String leadLabel(int min) {
  if (min >= 1440 && min % 1440 == 0) return '${min ~/ 1440} day${min > 1440 ? 's' : ''}';
  if (min >= 60 && min % 60 == 0) return '${min ~/ 60} hour${min > 60 ? 's' : ''}';
  return '$min min';
}

/// 120 → "2h", 1440 → "1d", 30 → "30m" (badge on the ride type tabs).
String shortLead(int m) {
  if (m >= 1440 && m % 1440 == 0) return '${m ~/ 1440}d';
  if (m >= 60 && m % 60 == 0) return '${m ~/ 60}h';
  return '${m}m';
}

DateTime? parseDate(dynamic v) {
  if (v == null) return null;
  if (v is DateTime) return v;
  return DateTime.tryParse(v.toString());
}

/// Saudi Arabia is UTC+3 all year (no daylight saving).
DateTime _ksa(DateTime d) => d.toUtc().add(const Duration(hours: 3));

/// "19 Dec, 9:30 PM" in Saudi time (the same clock as [fmtTime]).
String fmtDateTime(dynamic date) {
  final d = parseDate(date);
  if (d == null) return '–';
  return DateFormat('d MMM, h:mm a').format(_ksa(d));
}

/// "3:45 PM" in Saudi time.
String fmtTime(dynamic date) {
  final d = parseDate(date);
  if (d == null) return '–';
  return DateFormat('h:mm a').format(_ksa(d));
}

/// "19 Dec 2026" in Saudi time.
String fmtDate(dynamic date) {
  final d = parseDate(date);
  if (d == null) return '–';
  return DateFormat('dd MMM yyyy').format(_ksa(d));
}

/// "Sat 19 Dec" in Saudi time.
String dayLabel(dynamic date) {
  final d = parseDate(date);
  if (d == null) return '';
  return DateFormat('EEE d MMM').format(_ksa(d));
}

/// "Now" for rides due within 30 min, else "Sat 19 Dec · 8:15 PM".
String whenLabel(dynamic scheduledAt, DateTime now) {
  final d = parseDate(scheduledAt);
  if (d == null || d.difference(now).inMinutes < 30) return 'Now';
  return '${dayLabel(d)} · ${fmtTime(d)}';
}

/// Booking review: "Sat, 19 Dec, 9:30 PM" in the phone's own time.
String fmtLocalLong(DateTime d) => DateFormat('EEE, d MMM, h:mm a').format(d.toLocal());

String timeAgo(dynamic date) {
  final d = parseDate(date);
  if (d == null) return '';
  final s = DateTime.now().difference(d).inSeconds.clamp(0, 1 << 31);
  if (s < 60) return '${s}s ago';
  final m = (s / 60).round();
  if (m < 60) return '$m min ago';
  final h = (m / 60).round();
  if (h < 24) return '$h h ago';
  return '${(h / 24).round()} d ago';
}

num _n(dynamic v) => v is num ? v : num.tryParse('$v') ?? 0;

/// Size of a trip for lists and cards. Hourly bookings are a fixed price for the hours.
String tripSize(Map r, [String est = 'min']) {
  if (r['tripType'] == 'HOURLY') return '${(_n(r['minutes']) / 60).round()} h · fixed price';
  final b = _n(r['breakMinutes']);
  return '${_fmtKm(r['km'])} km · ${_n(r['minutes']).round()} $est${b > 0 ? ' · ${b.round()} min breaks' : ''}';
}

String _fmtKm(dynamic km) {
  final v = _n(km);
  return v == v.roundToDouble() ? '${v.round()}' : '$v';
}

String kmText(dynamic km) => _fmtKm(km);

/// "Inside Riyadh", "Hourly · 4 h"; null for a normal trip.
String? tripLabel(String? tripType, dynamic minutes) {
  if (tripType == 'RIYADH_DISTRICT') return 'Inside Riyadh';
  if (tripType == 'HOURLY') return 'Hourly · ${(_n(minutes) / 60).round()} h';
  return null;
}

String whatsappLink(String phone) => 'https://wa.me/${phone.replaceAll(RegExp(r'[^\d]'), '')}';

String initials(String name) =>
    name.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).take(2).map((p) => p[0].toUpperCase()).join();

String firstName(String? name) => (name ?? '').split(' ').first;

const rideStatusLabel = {
  'OPEN': 'Waiting for chauffeur assignment',
  'ASSIGNED': 'Chauffeur assigned · confirming',
  'ACCEPTED': 'Chauffeur confirmed',
  'DRIVER_ARRIVED': 'Chauffeur arrived',
  'STARTED': 'On trip',
  'COMPLETED': 'Completed',
  'CANCELLED': 'Cancelled',
  'EXPIRED': 'Expired',
};

/// Background / text colours of the status pills (RIDE_STATUS_TONE).
const rideStatusTone = <String, (Color, Color)>{
  'OPEN': (C.amber100, C.amber800),
  'ASSIGNED': (C.violet100, C.violet800),
  'ACCEPTED': (C.sky100, C.sky800),
  'DRIVER_ARRIVED': (C.indigo100, C.indigo800),
  'STARTED': (Color(0xFFCCFBF1), Color(0xFF115E59)),
  'COMPLETED': (C.emerald100, C.emerald800),
  'CANCELLED': (C.rose100, C.rose800),
  'EXPIRED': (C.stone200, Color(0xFF44403C)),
};

const breakOptions = [0, 10, 15, 30, 60];
const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const reportCategories = ['Safety concern', 'Chauffeur behaviour', 'Passenger behaviour', 'Fare dispute', 'Car condition', 'Lost item', 'Other'];
const driverLanguages = ['Arabic', 'English', 'Urdu', 'Hindi', 'Bengali', 'Filipino', 'Indonesian', 'Other'];
const driverExperience = [(1, '1 year'), (2, '2 years'), (3, '3–5 years'), (6, '6–10 years'), (11, 'More than 10 years')];

class ArrivalMode {
  final String key, label, refLabel;
  final IconData icon;
  const ArrivalMode(this.key, this.label, this.icon, this.refLabel);
}

const arrivalModes = [
  ArrivalMode('FLIGHT', 'Flight', Icons.flight_rounded, 'Flight number'),
  ArrivalMode('TRAIN', 'Train', Icons.train_outlined, 'Train number'),
  ArrivalMode('BUS', 'Bus', Icons.directions_bus_outlined, 'Bus / company'),
  ArrivalMode('BOAT', 'Boat', Icons.directions_boat_outlined, 'Ferry / boat'),
];

ArrivalMode? arrivalMode(String? k) {
  for (final m in arrivalModes) {
    if (m.key == k) return m;
  }
  return null;
}

/// Saudi mobile → +9665XXXXXXXX, or null (lib/utils.ts normalizeSaudiPhone).
String? normalizeSaudiPhone(String raw) {
  var local = raw.replaceAll(RegExp(r'[^\d]'), '');
  if (local.startsWith('00966')) {
    local = local.substring(5);
  } else if (local.startsWith('966')) {
    local = local.substring(3);
  }
  if (local.startsWith('0')) local = local.substring(1);
  if (!RegExp(r'^5\d{8}$').hasMatch(local)) return null;
  return '+966$local';
}
