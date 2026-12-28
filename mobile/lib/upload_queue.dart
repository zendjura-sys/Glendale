import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_background/flutter_background.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'i18n.dart';

/// Масове завантаження фото з телефона: черга зберігається на пристрої, файли йдуть по одному,
/// після обриву зв’язку — повтор із паузою, після перезапуску застосунку — продовження з місця зупинки.
/// Поки черга працює, Android тримає застосунок живим у фоні (foreground-сповіщення).
class UploadQueue extends ChangeNotifier {
  UploadQueue._();
  static final UploadQueue instance = UploadQueue._();
  static const _key = 'gc.upload.queue';

  Api? _api;
  final List<Map<String, dynamic>> _items = [];
  bool _running = false;
  int done = 0;
  String? lastError;

  int get pending => _items.length;
  bool get running => _running;

  /// Підключити API й продовжити незавершену чергу (виклик після входу).
  Future<void> attach(Api api) async {
    _api = api;
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw != null && _items.isEmpty) {
      try {
        _items.addAll([for (final e in jsonDecode(raw) as List) Map<String, dynamic>.from(e as Map)]);
      } catch (_) {}
    }
    if (_items.isNotEmpty) unawaited(_run());
  }

  /// Додати файли: [target] — шлях API (`/photos/upload` або `/albums/{id}/photos`).
  Future<void> add(List<String> paths, String target) async {
    for (final p in paths) {
      _items.add({'path': p, 'target': target, 'tries': 0});
    }
    await _save();
    notifyListeners();
    unawaited(_run());
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode(_items));
  }

  Future<void> _run() async {
    final api = _api;
    if (_running || api == null) return;
    _running = true;
    done = 0;
    lastError = null;
    notifyListeners();
    await _keepAlive(true);
    try {
      while (_items.isNotEmpty) {
        final item = _items.first;
        final path = '${item['path']}';
        if (!File(path).existsSync()) {
          _items.removeAt(0);
          await _save();
          continue;
        }
        try {
          final file = await http.MultipartFile.fromPath('photos[]', path, filename: path.split('/').last);
          await api.upload(Api.site('${item['target']}'), {}, [file]);
          _items.removeAt(0);
          done++;
          await _save();
          notifyListeners();
        } catch (e) {
          lastError = '$e';
          final tries = (item['tries'] as int? ?? 0) + 1;
          item['tries'] = tries;
          await _save();
          notifyListeners();
          final status = e is ApiException ? e.status : null;
          if (status != null && status >= 400 && status < 500 && status != 429) {
            // Файл відхилено (формат, розмір) — пропускаємо, щоб не блокувати чергу.
            _items.removeAt(0);
            await _save();
            continue;
          }
          // Обрив зв’язку чи сервер зайнятий — пауза й повтор (до 30 с).
          await Future<void>.delayed(Duration(seconds: (tries * 5).clamp(5, 30)));
        }
      }
    } finally {
      _running = false;
      notifyListeners();
      await _keepAlive(false);
    }
  }

  Future<void> _keepAlive(bool on) async {
    if (!Platform.isAndroid) return;
    try {
      if (on) {
        final ready = await FlutterBackground.initialize(
          androidConfig: FlutterBackgroundAndroidConfig(
            notificationTitle: 'GameCon',
            notificationText: tr('Завантажуємо фото…'),
            notificationIcon: const AndroidResource(name: 'ic_notification', defType: 'drawable'),
            shouldRequestBatteryOptimizationsOff: false,
          ),
        );
        if (ready && !FlutterBackground.isBackgroundExecutionEnabled) await FlutterBackground.enableBackgroundExecution();
      } else if (FlutterBackground.isBackgroundExecutionEnabled) {
        await FlutterBackground.disableBackgroundExecution();
      }
    } catch (_) {
      // Без фонового режиму черга продовжиться при наступному відкритті застосунку.
    }
  }
}
