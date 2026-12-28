import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';

/// Швидкість запуску в реальних людей: час до першого екрана й до свіжої стрічки
/// (Адмінка → Швидкість). Лише 1 з 10 запусків, без акаунта й моделі телефона; вимикається
/// в «Налаштування → Застосунок». Надсилається після того, як усе відкрилося, — запуску не гальмує.
class StartSpeed {
  StartSpeed({required this.version, required this.platform, required this.send, Stopwatch? clock}) : _clock = clock ?? (Stopwatch()..start());

  static const prefKey = 'stats.start_speed';
  static const share = 10;
  static const maxMs = 60000;

  /// Процес уже жив до відкриття (розбудило сповіщення) — це не запуск з нуля, такий замір не беремо.
  static const coldMs = 5000;

  static StartSpeed? instance;

  final String version;
  final String platform;
  final Future<void> Function(Map<String, dynamic> body) send;
  final Stopwatch _clock;

  int? _before;
  int? _first;
  int? _fresh;
  String? _device;
  bool _done = false;
  Timer? _timer;

  /// Чи міряти цей запуск.
  static bool wanted(SharedPreferences prefs, {Random? random}) =>
      (prefs.getBool(prefKey) ?? true) && prefs.getString('token') != null && (random ?? Random()).nextInt(share) == 0;

  static Future<void> post(Map<String, dynamic> body) => http
      .post(Uri.parse('${Api.root}/api/v1/app/start'), headers: {'Content-Type': 'application/json', 'Accept': 'application/json'}, body: jsonEncode(body))
      .timeout(const Duration(seconds: 20));

  void watch() {
    instance = this;
    if (!Platform.isAndroid) {
      _before = 0;
      _device = Platform.numberOfProcessors <= 4 ? 'low' : (Platform.numberOfProcessors <= 8 ? 'mid' : 'high');
    }
    unawaited(WidgetsBinding.instance.waitUntilFirstFrameRasterized.then((_) => firstScreen()));
  }

  /// [age] — скільки мс живе процес; [memory] — пам’ять телефона, МБ (з MainActivity).
  void native({required int? age, required int? memory, required bool lowRam}) {
    if (age != null) _before = max(0, age - _clock.elapsedMilliseconds);
    // Телефони «на 4 ГБ» система показує як 3,6–3,8.
    if (memory != null) _device = lowRam || memory < 4096 ? 'low' : (memory < 7168 ? 'mid' : 'high');
    _maybeSend();
  }

  void firstScreen() {
    _first ??= _clock.elapsedMilliseconds;
    // Свіжих даних могло й не бути (немає мережі, відкрито інший екран) — надішлемо без них.
    if (!_done) _timer ??= Timer(const Duration(seconds: 30), _finish);
  }

  /// Стрічка показала свіже із сервера.
  void freshData() {
    if (_done || _fresh != null || _first == null) return;
    _fresh = _clock.elapsedMilliseconds;
    _maybeSend();
  }

  void _maybeSend() {
    if (_done || _fresh == null || _device == null || _before == null) return;
    _timer?.cancel();
    // Стрічка ще довантажує картинки — не забираємо в неї мережу.
    _timer = Timer(const Duration(seconds: 5), _finish);
  }

  void _finish() {
    if (_done) return;
    _done = true;
    _timer?.cancel();
    final before = _before, first = _first, device = _device;
    if (before == null || first == null || device == null || before > coldMs || before + first > maxMs) return;
    final fresh = _fresh == null ? null : before + _fresh!;
    unawaited(send({
      'platform': platform,
      'version': version,
      'device': device,
      'first_ms': max(1, before + first),
      if (fresh != null && fresh <= maxMs) 'fresh_ms': fresh,
    }).catchError((Object e) => debugPrint('StartSpeed: $e')));
  }
}
