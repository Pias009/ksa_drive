/// Made-up server answers used by the layout tests.
library;

String at(int minutes) => DateTime.now().toUtc().add(Duration(minutes: minutes)).toIso8601String();

const olaya = {'id': 'p1', 'nameEn': 'Kingdom Centre', 'nameAr': 'برج المملكة', 'kind': 'mall', 'cityId': 'r', 'cityName': 'Riyadh', 'lat': 24.7114, 'lng': 46.6744};
const airport = {'id': 'p2', 'nameEn': 'King Khalid International Airport Terminal 5', 'nameAr': 'مطار الملك خالد', 'kind': 'airport', 'cityId': 'r', 'cityName': 'Riyadh', 'lat': 24.9576, 'lng': 46.6988};
const jeddah = {'id': 'p3', 'nameEn': 'Red Sea Mall', 'nameAr': 'رد سي مول', 'kind': 'mall', 'cityId': 'j', 'cityName': 'Jeddah', 'lat': 21.6277, 'lng': 39.1108};

Map<String, Object?> get passengerHome => {
      'firstName': 'Sara',
      'riyadhMinLeadMin': 120,
      'intercityMinLeadMin': 1440,
      'hourly': {'enabled': true, 'leadMin': 120},
      'recent': [olaya, airport, jeddah],
    };

Map<String, Object?> get passengerHomeBusy => {
      ...passengerHome,
      'active': {'id': 'ride1', 'from': 'Kingdom Centre', 'to': 'King Khalid International Airport Terminal 5', 'label': 'Chauffeur confirmed', 'scheduledAt': at(150)},
    };

Map<String, Object?> get passengerHomeRate => {
      ...passengerHome,
      'toRate': {
        'id': 'ride0', 'route': 'Kingdom Centre → King Khalid International Airport Terminal 5', 'when': at(-600), 'fare': 85, //
        'driver': {'name': 'Abdullah Al Qahtani'},
      },
    };

const categories = [
  {'id': 'c1', 'key': 'economy', 'name': 'Economy'},
  {'id': 'c2', 'key': 'business', 'name': 'Business'},
  {'id': 'c3', 'key': 'suv', 'name': 'SUV'},
];

Map<String, Object?> book(String type, {bool filled = true}) => {
      'cfg': {
        'categories': categories,
        'services': [
          {'key': 'wifi', 'label': 'Wi-Fi'},
          {'key': 'water', 'label': 'Cold water'},
          {'key': 'child', 'label': 'Child seat'},
        ],
        'hourly': {'enabled': true, 'minHours': 2, 'maxHours': 12},
        'riyadhCityId': 'r', 'cityId': 'r', 'maxDestinations': 5, 'minLeadMin': 120, 'riyadhMinLeadMin': 120, 'hourlyMinLeadMin': 120, 'intercityMinLeadMin': 1440, //
        'recent': [olaya, airport, jeddah],
        'isFemale': true,
      },
      'init': {
        'tripType': type,
        'places': filled ? [olaya, if (type != 'HOURLY') airport] : [],
        'services': [],
      },
    };

const quote = {
  'quote': {
    'recommended': 85,
    'options': [
      {'categoryId': 'c1', 'recommended': 85},
      {'categoryId': 'c2', 'recommended': 140},
      {'categoryId': 'c3', 'recommended': 165},
    ],
  },
  'availability': {
    'c1': {'free': 3},
    'c2': {'free': 1},
    'c3': {'free': 0},
  },
};

Map<String, Object?> history(String other) => {
      'sub': '12 completed trips · SAR 1,240 earned',
      'rides': [
        for (final (i, st) in const ['ACCEPTED', 'COMPLETED', 'CANCELLED', 'COMPLETED', 'EXPIRED'].indexed)
          {
            'id': 'ride$i', 'stops': i == 1 ? ['Kingdom Centre', 'Riyadh Park', 'King Khalid International Airport Terminal 5'] : ['Kingdom Centre', 'Red Sea Mall'], 'createdAt': at(-1500 * i), 'km': 37.4, 'minutes': 42, //
            'other': st == 'EXPIRED' ? null : other, 'finalFare': 85 + i * 20, 'status': st,
          },
      ],
    };

final places = {
  'cityId': 'r',
  'saved': [
    {'id': 's1', 'label': 'Home', 'name': 'Al Malqa', 'city': 'Riyadh'},
    {'id': 's2', 'label': 'Work', 'name': 'King Abdullah Financial District', 'city': 'Riyadh'},
  ],
  'recent': [olaya, airport],
};

const passengerProfile = {
  'user': {'name': 'Sara Al Otaibi', 'email': 'sara@example.com', 'phone': '+966512345678', 'cityId': 'r', 'avgRating': 4.8, 'ratingCount': 12, 'hasPassword': true},
  'trips': 12,
  'cities': [
    {'id': 'r', 'nameEn': 'Riyadh'},
    {'id': 'j', 'nameEn': 'Jeddah'},
  ],
};

const _stops = [
  {'type': 'PICKUP', 'name': 'Kingdom Centre', 'nameAr': 'برج المملكة', 'lat': 24.7114, 'lng': 46.6744, 'breakMinutes': 0},
  {'type': 'STOP', 'name': 'Riyadh Park', 'nameAr': 'الرياض بارك', 'lat': 24.7560, 'lng': 46.6290, 'breakMinutes': 15},
  {'type': 'DROPOFF', 'name': 'King Khalid International Airport Terminal 5', 'nameAr': 'مطار الملك خالد', 'lat': 24.9576, 'lng': 46.6988, 'breakMinutes': 0},
];

Map<String, Object?> ride(String status, {bool onTheWay = false}) => {
      'id': 'ride1', 'status': status, 'tripType': 'RIYADH_DISTRICT', 'km': 37.4, 'minutes': 42, 'city': 'Riyadh', 'category': 'Business', 'assigned': true, 'onTheWay': onTheWay, 'arriveRadiusM': 200, //
      'scheduledAt': at(150),
      'acceptBy': at(8),
      'stops': _stops,
      'fare': {'offered': 85, 'final': status == 'OPEN' || status == 'ASSIGNED' ? null : 85},
      'tripFare': 85,
      'driver': status == 'OPEN' ? null : {'name': 'Abdullah Al Qahtani', 'rating': 4.9, 'ratingCount': 210, 'car': 'Toyota Camry', 'year': 2024, 'category': 'Business', 'plate': 'ABC 1234', 'services': ['Wi-Fi', 'Cold water'], 'phone': status == 'ASSIGNED' ? null : '+966512345678'},
      'passenger': {'name': 'Sara Al Otaibi', 'rating': 4.8, 'ratingCount': 12, 'phone': '+966512345678'},
      'pickup': {'place': 'Kingdom Centre', 'note': 'Gate 3, next to Starbucks'},
      'arrival': {'mode': 'FLIGHT', 'ref': 'SV 1022', 'at': null, 'info': ''},
      'note': 'Two large bags',
      'services': ['Wi-Fi'],
      'extensions': [],
      'extend': status == 'STARTED' ? {'hourly': false, 'canAddStop': true, 'waitOptions': [15, 30, 60], 'cityId': 'r'} : null,
      'overtime': {'bookedEndAt': at(25), 'graceMin': 10, 'overMin': 0, 'perMin': 1, 'charge': 0},
      'waiting': {'charge': 0, 'waitedMin': 4, 'chargedMin': 0, 'perMin': 1},
      'receiptUrl': status == 'COMPLETED' ? '/receipt/1' : null,
      'cancelReason': status == 'CANCELLED' ? 'Plans changed' : null,
      'timeline': {
        'createdAt': at(-60),
        if (status != 'OPEN') 'assignedAt': at(-40),
        if (!const ['OPEN', 'ASSIGNED'].contains(status)) 'acceptedAt': at(-35),
        if (const ['DRIVER_ARRIVED', 'STARTED', 'COMPLETED'].contains(status)) 'arrivedAt': at(-30),
        if (const ['STARTED', 'COMPLETED'].contains(status)) 'startedAt': at(-25),
        if (status == 'COMPLETED') 'completedAt': at(-1),
        if (status == 'CANCELLED') 'cancelledAt': at(-1),
      },
    };

const live = {
  'status': 'ACCEPTED', 'to': 'pickup', 'busy': false, //
  'car': {'lat': 24.73, 'lng': 46.66, 'heading': 90, 'speedKmh': 54, 'stale': false, 'ageSec': 3},
  'left': {'km': 6.4, 'minutes': 12, 'approx': false},
  'arriveAt': '2026-12-23T15:45:00Z',
};

const driverHome = {'todayTrips': 3, 'todayEarned': 1240, 'rating': 4.9, 'name': 'Abdullah', 'cityId': 'r', 'car': 'Toyota Camry 2024 · ABC 1234', 'routes': ['Riyadh → Dammam', 'Riyadh → Jeddah'], 'initialArea': olaya};

Map<String, Object?> _offer(String id) => {'id': id, 'scheduledAt': at(180), 'assignedAt': at(-2), 'acceptBy': at(8), 'tripType': 'STANDARD', 'km': 37.4, 'minutes': 42, 'fare': 85, 'stops': _stops, 'category': 'Business', 'services': ['Wi-Fi'], 'passenger': {'name': 'Sara', 'rating': 4.8, 'ratingCount': 12, 'phone': '+966512345678'}, 'arrival': {'mode': 'FLIGHT', 'ref': 'SV 1022', 'at': null}};

Map<String, Object?> feed(String availability, {bool busy = true}) => {
      'availability': availability, 'currentArea': 'Kingdom Centre', 'adminMode': !busy, //
      'active': availability == 'ON_TRIP' ? [{'id': 'ride1', 'stops': _stops}] : [],
      'offers': busy ? [_offer('o1')] : [],
      'assignments': busy ? [_offer('a1')] : [],
      'upcoming': busy ? [_offer('u1')] : [],
    };

const driverRoutes = {
  'acceptAnywhere': false,
  'routes': [
    {'points': ['Riyadh', 'Al Qassim', 'Madinah']},
    {'points': ['Riyadh', 'Dammam']},
  ],
};

const driverProfile = {'name': 'Abdullah Al Qahtani', 'car': 'Toyota Camry 2024', 'plate': 'ABC 1234', 'recentAvg': 4.9, 'recentCount': 50, 'trips': 212};

final earnings = {
  'totals': [
    {'label': 'Today', 'value': 240},
    {'label': 'This week', 'value': 1860.5},
    {'label': 'This month', 'value': 7420},
  ],
  'days': [for (var i = 0; i < 14; i++) {'label': 'Dec ${23 - i}', 'value': (i * 97) % 420}],
};

const public = {
  'riyadhMinLeadMin': 120, 'hourlyMinLeadMin': 120, 'intercityMinLeadMin': 1440, //
  'countries': [
    {'code': 'SA', 'name': 'Saudi Arabia', 'flag': '🇸🇦', 'dial': '966'},
    {'code': 'BD', 'name': 'Bangladesh', 'flag': '🇧🇩', 'dial': '880'},
  ],
};
