/// Where the goti website (and its API) runs. Override for testing:
///   flutter run --dart-define=API_BASE=http://10.0.2.2:3000
/// The www address: goti.site itself only redirects there.
const String apiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://www.goti.site');

/// Free vector map tiles (OpenFreeMap), the same light style the website uses.
const String mapStyleLight = String.fromEnvironment('MAP_STYLE_LIGHT', defaultValue: 'https://tiles.openfreemap.org/styles/positron');

/// Riyadh, where maps start when there is nothing to show.
const double riyadhLat = 24.7136;
const double riyadhLng = 46.6753;
