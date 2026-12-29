import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show ValueChanged, ValueNotifier;
import 'package:http/http.dart' as http;

import 'i18n.dart';
import 'offline.dart';

// Увімкнено тільки для телефонного APK з сайту. Play і Wear не одержують цей прапорець.
const directApk = bool.fromEnvironment('GC_DIRECT_APK') && !bool.fromEnvironment('GC_WEAR');

class ApiException implements Exception {
  ApiException(this.message, [this.status, this.hiddenSection]);
  final String message;

  /// Розділ схований режимом людини (сервер: code «section_hidden») — {key, name, description}.
  /// Екран показує «Додати розділ» замість помилки.
  final Map<String, dynamic>? hiddenSection;

  /// HTTP-статус відповіді сервера (null — немає зв’язку чи помилка до запиту).
  final int? status;
  @override
  String toString() => message;
}

class Listing {
  Listing(this.items, this.current, this.last, [this.total = 0]);
  final List<Map<String, dynamic>> items;
  final int current;
  final int last;
  final int total;
  bool get more => current < last;

  static Listing parse(dynamic block) {
    if (block is! Map) return Listing([], 1, 1);
    final raw = block['data'];
    final items = raw is List
        ? raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
        : <Map<String, dynamic>>[];
    return Listing(items, _int(block['current_page'], 1), _int(block['last_page'], 1), _int(block['total'], items.length));
  }
}

int _int(dynamic value, int fallback) {
  if (value is int) return value;
  if (value is num) return value.toInt();
  return int.tryParse('$value') ?? fallback;
}

List<Map<String, dynamic>> maps(dynamic value) {
  if (value is! List) return [];
  return value.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}

String? text(dynamic value) {
  if (value == null) return null;
  final s = '$value'.trim();
  if (s.isEmpty || s == 'null') return null;
  return s;
}

String hryvnia(dynamic minor) {
  final value = minor is int ? minor : int.tryParse('$minor') ?? 0;
  final negative = value < 0;
  final abs = value.abs();
  final whole = abs ~/ 100;
  final cents = abs % 100;
  final digits = whole.toString();
  final grouped = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) grouped.write(' ');
    grouped.write(digits[i]);
  }
  final tail = cents == 0 ? '' : ',${cents.toString().padLeft(2, '0')}';
  return '${negative ? '−' : ''}$grouped$tail ₴';
}

/// Коротка сума для плиток, як на сайті: 999 ₴, 1K ₴, 15,3K ₴, 1M ₴, 2,3B ₴.
String hryvniaShort(dynamic minor) {
  final value = minor is int ? minor : int.tryParse('$minor') ?? 0;
  final whole = value.abs() ~/ 100;
  if (whole < 1000) return hryvnia(value - value % 100);
  final (unit, suffix) = whole >= 1000000000 ? (1000000000, 'B') : (whole >= 1000000 ? (1000000, 'M') : (1000, 'K'));
  final scaled = whole / unit;
  final digits = scaled < 100 ? ((scaled * 10).floor() / 10).toString().replaceFirst(RegExp(r'\.0$'), '').replaceAll('.', ',') : '${scaled.floor()}';
  return '${value < 0 ? '−' : ''}$digits$suffix ₴';
}

String joinedLabel(dynamic iso) {
  final dt = DateTime.tryParse(text(iso) ?? '');
  if (dt == null) return '';
  final months = [tr('січня'), tr('лютого'), tr('березня'), tr('квітня'), tr('травня'), tr('червня'), tr('липня'), tr('серпня'), tr('вересня'), tr('жовтня'), tr('листопада'), tr('грудня')];
  return tr('В GameCon з {day} {v} {year} р.', {'day': dt.day, 'v': months[dt.month - 1], 'year': dt.year});
}

String? absolute(dynamic value) {
  final s = text(value);
  if (s == null) return null;
  if (s.startsWith('//')) return 'https:$s';
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.startsWith('/')) return 'https://gamecon.online$s';
  return s;
}

class Api {
  Api(this.token);
  final String? Function() token;

  // Для локальної перевірки збірки: --dart-define=GC_API=http://127.0.0.1:8123 (у релізі — gamecon.online).
  static const root = String.fromEnvironment('GC_API', defaultValue: 'https://gamecon.online');

  /// Чи дійшов останній запит до GameCon: false — немає інтернету (музика переходить на завантажене).
  static final online = ValueNotifier<bool>(true);

  /// Зв’язок є, але сайт саме оновлюється (кілька секунд): поводимося як без мережі, лише пояснюємо інакше.
  static bool updating = false;

  /// Коли сайт оновиться за розкладом (секунди Unix): сервер каже це в кожній відповіді, null — не заплановано.
  static final updateAt = ValueNotifier<int?>(null);

  /// 503 від `artisan down`. Інші 503 (дзвінки чи ШІ не налаштовані) мають свій текст і режиму не вмикають.
  static bool _maintenance(http.Response r) {
    if (r.statusCode != 503) return false;
    try {
      final json = jsonDecode(r.body);
      return json is Map && (json['message'] == 'Service Unavailable' || json['message'] == '');
    } catch (_) {
      return true;
    }
  }

  /// Чи сайт уже відкрився після оновлення.
  static Future<bool> awake() async {
    try {
      return (await http.get(Uri.parse('$root/up')).timeout(const Duration(seconds: 6))).statusCode < 500;
    } catch (_) {
      return false;
    }
  }

  /// Пристрій для «свого режиму» (група 1): phone чи watch — сервер обирає режим цього пристрою.
  static String device = 'phone';

  /// Розділ на екрані (перша частина адреси) — для анонімного рахунку «що відкривають» (без номерів і назв).
  static String screen = '';

  /// Часовий пояс телефона («Europe/Warsaw») — нагадування й сповіщення називають час за ним.
  static String? zone;

  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) => _send('GET', path, null, headers);
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) => _send('POST', path, body);
  Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) => _send('PUT', path, body);
  Future<Map<String, dynamic>> patch(String path, Map<String, dynamic> body) => _send('PATCH', path, body);
  Future<Map<String, dynamic>> delete(String path, [Map<String, dynamic>? body]) => _send('DELETE', path, body);

  /// Дії сайту через міст `/api/v1/site/...` (ті самі шляхи, що в routes/web.php).
  static String site(String path) => '/api/v1/site${path.startsWith('/') ? path : '/$path'}';

  /// Multipart-запит. Для PATCH/PUT Laravel приймає `_method` у формі.
  Future<Map<String, dynamic>> upload(String path, Map<String, String> fields, List<http.MultipartFile> files, {String method = 'POST', ValueChanged<double>? onProgress}) async {
    final request = http.MultipartRequest('POST', Uri.parse('$root$path'));
    if (method != 'POST') request.fields['_method'] = method;
    request.headers['Accept'] = 'application/json';
    request.headers['User-Agent'] = 'GameCon/1.0 (Flutter)';
    request.headers['X-Locale'] = I18n.requested;
    request.headers['X-GameCon-Device'] = device;
    if (zone != null) request.headers['X-Timezone'] = zone!;
    final bearer = token();
    if (bearer != null) request.headers['Authorization'] = 'Bearer $bearer';
    request.fields.addAll(fields);
    final places = <String, int>{};
    for (final file in files) {
      final list = file.field.endsWith('[]');
      final name = list ? file.field.substring(0, file.field.length - 2) : file.field;
      final place = list ? (places[name] = (places[name] ?? -1) + 1) : null;
      if (file.length <= _partSize || !RegExp(r'^[a-z][a-z0-9_]*$').hasMatch(name)) {
        request.files.add(file);
        continue;
      }
      // Великий файл — частинами: обрив зв’язку продовжує його з того ж місця.
      final id = await _parts(file, onProgress);
      if (id == null) {
        throw ApiException(tr('Немає зв’язку з GameCon.'));
      }
      request.fields[place == null ? '_upload[$name]' : '_upload[$name][$place]'] = id;
    }
    late http.Response response;
    try {
      final streamed = await request.send().timeout(const Duration(seconds: 180));
      response = await http.Response.fromStream(streamed);
    } catch (e) {
      if (e is ApiException) rethrow;
      updating = false;
      online.value = false;
      throw ApiException(tr('Немає зв’язку з GameCon.'));
    }
    if (_maintenance(response)) {
      updating = true;
      online.value = false;
      throw ApiException(tr('Сайт оновлюється. Спробуйте за кілька секунд.'), 503);
    }
    updating = false;
    online.value = true;
    updateAt.value = int.tryParse(response.headers['x-site-update-at'] ?? '');
    if (response.statusCode >= 400) throw ApiException(_explain(response.body), response.statusCode);
    if (response.body.isEmpty) return {};
    final decoded = jsonDecode(response.body);
    if (decoded is Map<String, dynamic>) return decoded;
    if (decoded is Map) return Map<String, dynamic>.from(decoded);
    return {};
  }

  static const _partSize = 4 * 1024 * 1024;
  static const _pauses = [1, 2, 4, 8, 15, 20, 30, 30, 30, 30];

  /// Надсилає файл частинами й повертає його номер; null — зв’язку так і немає.
  Future<String?> _parts(http.MultipartFile file, ValueChanged<double>? onProgress) async {
    final started = await post(site('/uploads'), {'name': file.filename ?? 'file', 'size': file.length});
    final id = '${started['id']}';
    final uri = Uri.parse('$root${site('/uploads/$id')}');
    var sent = 0;
    // Потік файлу читається один раз, тож поточна частина лишається в пам’яті, доки не дійде.
    await for (final part in _blocks(file.finalize(), _partSize)) {
      final start = sent;
      final end = start + part.length;
      for (var tries = 0; sent < end;) {
        try {
          final response = await http.post(uri, headers: {
            'Accept': 'application/json',
            'User-Agent': 'GameCon/1.0 (Flutter)',
            'Content-Type': 'application/octet-stream',
            'Upload-Offset': '$sent',
            if (token() != null) 'Authorization': 'Bearer ${token()}',
          }, body: part.sublist(sent - start)).timeout(const Duration(seconds: 120));
          online.value = true;
          final answer = response.statusCode == 200 || response.statusCode == 409 ? jsonDecode(response.body) : null;
          final received = answer is Map && answer['received'] is int ? answer['received'] as int : -1;
          if (response.statusCode == 404 || response.statusCode == 401 || response.statusCode == 403) throw ApiException(_explain(response.body), response.statusCode);
          if (received > sent && received <= end) {
            sent = received;
            tries = 0;
            onProgress?.call(sent / file.length);
            continue;
          }
        } on ApiException {
          rethrow;
        } catch (_) {
          online.value = false;
        }
        if (tries >= _pauses.length) return null;
        await Future<void>.delayed(Duration(seconds: _pauses[tries++]));
      }
    }
    return id;
  }

  static Stream<Uint8List> _blocks(Stream<List<int>> source, int size) async* {
    var buffer = BytesBuilder(copy: false);
    await for (final piece in source) {
      buffer.add(piece);
      if (buffer.length < size) continue;
      final all = buffer.takeBytes();
      var at = 0;
      for (; all.length - at >= size; at += size) {
        yield Uint8List.sublistView(all, at, at + size);
      }
      buffer.add(Uint8List.sublistView(all, at));
    }
    if (buffer.isNotEmpty) yield buffer.takeBytes();
  }

  Future<Map<String, dynamic>> me() async {
    final json = await get('/api/v1/me');
    final user = json['user'];
    if (user is! Map) throw ApiException(tr('Профіль не повернувся.'));
    return Map<String, dynamic>.from(user);
  }

  Future<Map<String, dynamic>> _send(String method, String path, [Map<String, dynamic>? body, Map<String, String>? extra]) async {
    final bearer = token();
    final uri = Uri.parse('$root$path');
    final headers = {
      'Accept': 'application/json',
      'User-Agent': 'GameCon/1.0 (Flutter)',
      'X-Locale': I18n.requested,
      'X-GameCon-Device': device,
      if (screen.isNotEmpty) 'X-Screen': screen,
      'X-Timezone': ?zone,
      if (directApk && path.startsWith('/api/v1/direct/billing/')) 'X-GameCon-Distribution': 'direct-apk',
      if (body != null) 'Content-Type': 'application/json',
      if (bearer != null) 'Authorization': 'Bearer $bearer',
      ...?extra,
    };
    final encoded = body == null ? null : jsonEncode(body);
    late http.Response response;
    try {
      response = await switch (method) {
        'GET' => http.get(uri, headers: headers),
        'POST' => http.post(uri, headers: headers, body: encoded ?? '{}'),
        'PUT' => http.put(uri, headers: headers, body: encoded),
        'PATCH' => http.patch(uri, headers: headers, body: encoded),
        'DELETE' => http.delete(uri, headers: headers, body: encoded),
        _ => throw ApiException(tr('Невідомий метод.')),
      }.timeout(const Duration(seconds: 40));
    } catch (e) {
      if (e is ApiException) rethrow;
      updating = false;
      online.value = false;
      // Без мережі — останнє збережене (стрічка, чати, сім’я) з позначкою `_offline`.
      if (method == 'GET' && bearer == token()) {
        OfflineCache.setOwner(bearer);
        final cached = await OfflineCache.read(path);
        if (cached != null) return cached;
      }
      throw ApiException(tr('Немає зв’язку з GameCon.'));
    }
    if (_maintenance(response)) {
      updating = true;
      online.value = false;
      if (method == 'GET' && bearer == token()) {
        OfflineCache.setOwner(bearer);
        final cached = await OfflineCache.read(path);
        if (cached != null) return cached;
      }
      throw ApiException(tr('Сайт оновлюється. Спробуйте за кілька секунд.'), 503);
    }
    updating = false;
    online.value = true;
    updateAt.value = int.tryParse(response.headers['x-site-update-at'] ?? '');
    if (response.statusCode >= 400) {
      throw ApiException(_explain(response.body), response.statusCode, _hiddenSection(response.body));
    }
    if (response.body.isEmpty) return {};
    final decoded = jsonDecode(response.body);
    final json = decoded is Map<String, dynamic> ? decoded : (decoded is Map ? Map<String, dynamic>.from(decoded) : <String, dynamic>{});
    if (method == 'GET' && bearer == token() && OfflineCache.cacheable(path)) {
      OfflineCache.setOwner(bearer);
      unawaited(OfflineCache.save(path, json));
    }
    return json;
  }

  Map<String, dynamic>? _hiddenSection(String raw) {
    try {
      final json = jsonDecode(raw);
      if (json is Map && json['code'] == 'section_hidden' && json['section'] is Map) return Map<String, dynamic>.from(json['section'] as Map);
    } catch (_) {}
    return null;
  }

  String _explain(String raw) {
    try {
      final json = jsonDecode(raw);
      if (json is Map) {
        final errors = json['errors'];
        if (errors is Map && errors.isNotEmpty) {
          final first = errors.values.first;
          if (first is List && first.isNotEmpty) return '${first.first}';
          if (first is String) return first;
        }
        final message = text(json['message']);
        // Застосунок новіший за сайт: маршруту ще немає на сервері.
        if (message != null && RegExp(r'^The route .+ could not be found\.?$').hasMatch(message)) {
          return tr('Цей розділ запрацює після оновлення сайту. Спробуйте пізніше.');
        }
        // Збій на сервері: «Server Error» людині нічого не каже.
        if (message == 'Server Error') return tr('На сервері стався збій. Ми вже знаємо про нього — спробуйте за кілька хвилин.');
        if (message != null) return message;
      }
    } catch (_) {}
    return tr('Щось пішло не так. Спробуйте ще раз.');
  }

  /// Закрити чужу сесію, не підміняючи поточний токен (прибрати акаунт зі списку).
  static Future<void> logoutToken(String token) async {
    try {
      await http.post(Uri.parse('$root/api/v1/logout'), headers: {
        'Accept': 'application/json',
        'User-Agent': 'GameCon/1.0 (Flutter)',
        'Authorization': 'Bearer $token',
      }).timeout(const Duration(seconds: 8));
    } catch (_) {}
  }

  /// Завантаження файлу з авторизацією (докази звітів, вкладення чату).
  Future<List<int>> bytes(String path) async {
    final response = await http.get(Uri.parse(path.startsWith('http') ? path : '$root$path'), headers: {
      'User-Agent': 'GameCon/1.0 (Flutter)',
      if (token() != null) 'Authorization': 'Bearer ${token()}',
    });
    if (response.statusCode >= 400) throw ApiException(tr('Файл недоступний.'));
    return response.bodyBytes;
  }
}
