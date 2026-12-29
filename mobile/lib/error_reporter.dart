import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Автоматичні звіти про помилки (Адмінка → Помилки застосунку).
///
/// Ловить помилки фреймворку ([FlutterError.onError]) і неперехоплені ([PlatformDispatcher.onError]),
/// складає їх у чергу на телефоні (до [maxQueue]) і надсилає пачкою, щойно є зв'язок. Без акаунта:
/// лише версія, платформа, система, розділ і текст помилки (особисте сервер ще й вичищає).
/// Мережеві збої й незавантажені картинки — не помилки застосунку, їх не надсилаємо.
class ErrorReporter {
  ErrorReporter({required this.prefs, required this.send, required this.version, required this.platform, this.route, bool? live}) : live = live ?? !kDebugMode;

  /// Чи надсилати звіти (у налагоджувальній збірці — лише друк).
  final bool live;

  final SharedPreferences prefs;

  /// Надсилання пачки: `POST /api/v1/app/errors` з `{reports: [...]}`.
  final Future<void> Function(List<Map<String, dynamic>> reports) send;
  final String version;
  final String platform;

  /// Поточний розділ (адреса роутера) — без параметрів.
  final String? Function()? route;

  static const queueKey = 'errors.queue';
  static const maxQueue = 20;

  /// Однакову помилку за запуск надсилаємо не більше стількох разів (решту рахує сервер не треба).
  static const perSession = 3;

  static ErrorReporter? instance;

  /// Модель телефона — з [recordExits]; допомагає побачити збій одного виробника.
  String? device;

  static const exitsKey = 'errors.exits_at';

  final _seen = <String, int>{};
  Timer? _flushTimer;
  bool _sending = false;

  /// Підключає перехоплювачі.
  void install() {
    instance = this;
    final previous = FlutterError.onError;
    FlutterError.onError = (details) {
      previous?.call(details);
      record(details.exception, details.stack, kind: 'error');
    };
    final previousPlatform = PlatformDispatcher.instance.onError;
    PlatformDispatcher.instance.onError = (error, stack) {
      record(error, stack, kind: 'crash');
      return previousPlatform?.call(error, stack) ?? true;
    };
    // Те, що лишилося з минулого запуску (застосунок упав до відправлення), — трохи згодом.
    _schedule(const Duration(seconds: 15));
  }

  /// Чи це помилка самого застосунку, а не мережі чи сервера.
  static bool worthReporting(Object error) {
    if (error is SocketException || error is HttpException || error is TimeoutException || error is HandshakeException) return false;
    final type = error.runtimeType.toString();
    const noise = ['ApiException', 'ClientException', 'NetworkImageLoadException', 'HttpExceptionWithStatus'];
    if (noise.any((n) => type.startsWith(n))) return false;
    final text = '$error';
    if (text.contains('Connection closed') || text.contains('Failed host lookup') || text.contains('Connection reset')) return false;
    return true;
  }

  /// Додає помилку в чергу (і за кілька секунд надсилає).
  void record(Object error, StackTrace? stack, {required String kind}) {
    if (!worthReporting(error)) return;
    final message = '${error.runtimeType}: $error';
    final key = message.length > 200 ? message.substring(0, 200) : message;
    final times = _seen.update(key, (n) => n + 1, ifAbsent: () => 1);
    if (times > perSession) return;
    final stackText = stack?.toString() ?? '';
    final report = <String, dynamic>{
      'platform': platform,
      'app_version': version,
      'kind': kind,
      'message': message.length > 4000 ? message.substring(0, 4000) : message,
      if (stackText.isNotEmpty) 'stack': stackText.length > 20000 ? stackText.substring(0, 20000) : stackText,
      'route': ?_route(),
      'os': _os(),
      'device': ?device,
    };
    final queue = _queue()..add(report);
    _save(queue.length > maxQueue ? queue.sublist(queue.length - maxQueue) : queue);
    if (!live) {
      debugPrint('ErrorReporter: $message');
      return;
    }
    _schedule(const Duration(seconds: 5));
  }

  /// Вильоти, яких Dart не бачить: система закрила застосунок (нативний збій, «не відповідає», брак пам’яті).
  /// [info] — відповідь `crashInfo` з MainActivity. Кожен випадок — один раз.
  void recordExits(Map<dynamic, dynamic> info) {
    device = '${info['device'] ?? ''}'.isEmpty ? null : '${info['device']}';
    final first = prefs.getInt(exitsKey) == null;
    unawaited(prefs.setInt(exitsKey, info['now'] is int ? info['now'] as int : DateTime.now().millisecondsSinceEpoch));
    // Перший запуск версії зі звітами: старі випадки належать попереднім збіркам.
    if (first) return;
    for (final exit in info['exits'] is List ? info['exits'] as List : const []) {
      if (exit is! Map) continue;
      final trace = '${exit['trace'] ?? ''}';
      record(SystemExit('${exit['reason']}', '${exit['description'] ?? ''}'), trace.isEmpty ? null : StackTrace.fromString(trace), kind: 'crash');
    }
  }

  /// Надсилає чергу пачками по 10. Немає зв'язку — лишає на потім.
  Future<void> flush() async {
    if (_sending || !live) return;
    _sending = true;
    try {
      var queue = _queue();
      while (queue.isNotEmpty) {
        final batch = queue.take(10).toList();
        await send(batch);
        queue = queue.skip(batch.length).toList();
        _save(queue);
      }
    } catch (_) {
      // Немає мережі чи сервер недоступний — спробуємо з наступною помилкою чи запуском.
    } finally {
      _sending = false;
    }
  }

  void _schedule(Duration delay) {
    _flushTimer?.cancel();
    _flushTimer = Timer(delay, () => unawaited(flush()));
  }

  String? _route() {
    try {
      final r = route?.call();
      if (r == null || r.isEmpty) return null;
      final path = r.split('?').first;
      return path.length > 120 ? path.substring(0, 120) : path;
    } catch (_) {
      return null;
    }
  }

  static String _os() {
    try {
      final os = '${Platform.operatingSystem} ${Platform.operatingSystemVersion}';
      return os.length > 60 ? os.substring(0, 60) : os;
    } catch (_) {
      return 'unknown';
    }
  }

  List<Map<String, dynamic>> _queue() {
    try {
      final raw = jsonDecode(prefs.getString(queueKey) ?? '[]');
      return raw is List ? [for (final item in raw) if (item is Map) Map<String, dynamic>.from(item)] : [];
    } catch (_) {
      return [];
    }
  }

  void _save(List<Map<String, dynamic>> queue) {
    unawaited(queue.isEmpty ? prefs.remove(queueKey) : prefs.setString(queueKey, jsonEncode(queue)));
  }
}

/// Закриття застосунку системою; текст — без розміру пам’яті, щоб однакові випадки лягали в одну групу.
class SystemExit {
  SystemExit(this.reason, this.description);
  final String reason;
  final String description;

  @override
  String toString() => description.isEmpty ? reason : '$reason: $description';
}
