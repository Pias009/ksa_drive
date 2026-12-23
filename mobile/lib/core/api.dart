import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'config.dart';

/// A request failed: no connection, server error, or the session ended (status 401).
class ApiException implements Exception {
  final String message;
  final int status;
  ApiException(this.message, [this.status = 0]);
  bool get unauthorized => status == 401;
  @override
  String toString() => message;
}

typedef Json = Map<String, dynamic>;

/// Talks to the goti website. It sends the same session token the website keeps in its cookie, so the server
/// runs exactly the same code for the app as for the site.
class Api {
  Api._();
  static final Api I = Api._();

  static const cookieName = 'otg_session';
  static const _timeout = Duration(seconds: 25);
  http.Client _client = http.Client();

  @visibleForTesting
  set client(http.Client c) => _client = c;

  /// Where the API answers now. Starts as [apiBase] and follows the site if it moves between goti.site and
  /// www.goti.site (see [_moved]), so that never needs an app update.
  String _base = apiBase;

  @visibleForTesting
  String get base => _base;

  @visibleForTesting
  set base(String b) => _base = b;

  /// Current session token (null = logged out).
  String? token;

  /// Called when the server hands out a new token (login / sign-up) or ends the session.
  void Function(String? token)? onToken;

  /// Called when the server says the session is no longer valid.
  void Function()? onUnauthorized;

  Map<String, String> _headers([Map<String, String>? extra]) => {
        'x-goti-app': '1',
        'accept': 'application/json',
        if (token != null) 'cookie': '$cookieName=$token',
        ...?extra,
      };

  Uri uri(String path, [Map<String, String?>? query]) {
    final q = <String, String>{};
    query?.forEach((k, v) {
      if (v != null && v.isNotEmpty) q[k] = v;
    });
    final u = Uri.parse('$_base$path');
    return q.isEmpty ? u : u.replace(queryParameters: {...u.queryParameters, ...q});
  }

  /// Absolute URL for a path the server returned (photos, receipts).
  String absolute(String pathOrUrl) => pathOrUrl.startsWith('http') ? pathOrUrl : '$_base$pathOrUrl';

  /// Headers for images served by the API (driver photos are private files).
  Map<String, String> get imageHeaders => {if (token != null) 'cookie': '$cookieName=$token'};

  Future<Json> get(String path, {Map<String, String?>? query}) => _send(() => _client.get(uri(path, query), headers: _headers()));

  Future<Json> post(String path, Object? body, {Map<String, String?>? query}) => _send(
        () => _client.post(uri(path, query), headers: _headers({'content-type': 'application/json'}), body: jsonEncode(body ?? {})),
      );

  /// Calls one of the website's server actions (see app/api/v1/rpc/[name]/route.ts).
  /// [args] = the action's arguments in order; [form] = fields of a form action.
  Future<Json> rpc(String name, {List<Object?>? args, Map<String, Object?>? form}) =>
      post('/api/v1/rpc/$name', form != null ? {'form': form} : {'args': args ?? const []});

  /// Like [rpc], but an action answering `{ error }` (a rule said no) throws it as an [ApiException].
  Future<Json> act(String name, {List<Object?>? args, Map<String, Object?>? form}) async {
    final d = await rpc(name, args: args, form: form);
    final e = d['error'];
    if (e is String && e.isNotEmpty) throw ApiException(e, 422);
    return d;
  }

  /// Sends a file with a form action (document photos).
  Future<Json> upload(String name, Map<String, String> fields, String fileField, String filePath) => _send(() async {
        final req = http.MultipartRequest('POST', uri('/api/v1/rpc/$name'))
          ..headers.addAll(_headers())
          ..fields.addAll(fields)
          ..files.add(await http.MultipartFile.fromPath(fileField, filePath, filename: filePath.split('/').last));
        return http.Response.fromStream(await _client.send(req).timeout(const Duration(seconds: 90)));
      });

  /// Downloads a file served to logged-in users (PDF receipts).
  Future<Uint8List> bytes(String path) async {
    try {
      final r = await _client.get(Uri.parse(absolute(path)), headers: _headers({'accept': '*/*'})).timeout(_timeout);
      if (r.statusCode == 401) {
        onUnauthorized?.call();
        throw ApiException('Please log in again.', 401);
      }
      if (r.statusCode >= 400) throw ApiException('Could not download the file.', r.statusCode);
      return r.bodyBytes;
    } on ApiException {
      rethrow;
    } catch (_) {
      throw ApiException(_offline);
    }
  }

  static const _offline = 'No connection. Check your internet and try again.';

  Future<Json> _send(Future<http.Response> Function() run) async {
    http.Response r;
    try {
      r = await run().timeout(_timeout);
      // dart:io follows a redirect for GET but not for POST: send the request again to the new address
      if (_moved(r)) r = await run().timeout(_timeout);
    } on TimeoutException {
      throw ApiException('The server took too long to answer. Try again.');
    } on SocketException {
      throw ApiException(_offline);
    } on http.ClientException {
      throw ApiException(_offline);
    } on HandshakeException {
      throw ApiException(_offline);
    }

    _readCookie(r.headers['set-cookie']);
    Json data;
    try {
      final decoded = r.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(r.bodyBytes));
      data = decoded is Map<String, dynamic> ? decoded : {'data': decoded};
    } catch (_) {
      throw ApiException(r.statusCode >= 500 ? 'Server error. Try again in a moment.' : 'Unexpected answer from the server.', r.statusCode);
    }

    if (data['token'] is String) _setToken(data['token'] as String);
    if (data['loggedOut'] == true) _setToken(null);

    if (r.statusCode == 401) {
      onUnauthorized?.call();
      throw ApiException(data['error']?.toString() ?? 'Please log in again.', 401);
    }
    if (r.statusCode >= 400) {
      throw ApiException(data['error']?.toString() ?? 'Something went wrong.', r.statusCode);
    }
    return data;
  }

  /// True when the answer says the API is at the same site with or without "www." (then [_base] is that address).
  /// Any other address is ignored: the session token must not leave the goti site.
  bool _moved(http.Response r) {
    if (r.statusCode != 307 && r.statusCode != 308) return false;
    final to = Uri.tryParse(r.headers['location'] ?? '');
    final from = Uri.parse(_base);
    if (to == null || to.scheme != 'https' || to.port != 443) return false;
    String bare(String host) => host.startsWith('www.') ? host.substring(4) : host;
    if (bare(to.host) != bare(from.host) || to.origin == from.origin) return false;
    _base = to.origin;
    return true;
  }

  /// The server may also send the session as a cookie (login, renewal); keep it.
  void _readCookie(String? setCookie) {
    if (setCookie == null) return;
    final m = RegExp('$cookieName=([^;,\\s]*)').firstMatch(setCookie);
    if (m == null) return;
    final v = m.group(1) ?? '';
    _setToken(v.isEmpty ? null : v);
  }

  void _setToken(String? t) {
    if (t == token) return;
    token = t;
    onToken?.call(t);
  }
}

/// Helpers for reading loosely typed JSON.
extension JsonX on Json {
  String? s(String k) => this[k]?.toString();
  num n(String k) => this[k] is num ? this[k] as num : num.tryParse('${this[k]}') ?? 0;
  num? nOrNull(String k) => this[k] is num ? this[k] as num : num.tryParse('${this[k] ?? ''}');
  bool b(String k) => this[k] == true;
  Json m(String k) => this[k] is Map ? Map<String, dynamic>.from(this[k] as Map) : <String, dynamic>{};
  Json? mOrNull(String k) => this[k] is Map ? Map<String, dynamic>.from(this[k] as Map) : null;
  List<Json> l(String k) => this[k] is List ? (this[k] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() : <Json>[];
  List<String> ls(String k) => this[k] is List ? (this[k] as List).map((e) => '$e').toList() : <String>[];
}
