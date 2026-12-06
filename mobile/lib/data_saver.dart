import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';

/// Економія трафіку: увімкнено вручну або (якщо не вимкнено «Сама в мобільній мережі») телефон
/// на мобільному інтернеті. Тоді відео не грає саме, а голосові пишуться в нижчій якості.
class DataSaver {
  DataSaver._();

  /// Чи телефон зараз у мобільній мережі (без Wi‑Fi чи Ethernet).
  static final ValueNotifier<bool> cellular = ValueNotifier(false);
  static StreamSubscription<List<ConnectivityResult>>? _sub;

  static bool isCellular(List<ConnectivityResult> r) =>
      r.contains(ConnectivityResult.mobile) && !r.contains(ConnectivityResult.wifi) && !r.contains(ConnectivityResult.ethernet);

  /// Почати стежити за мережею (раз на запуск; у тестах плагіна немає — тоді просто «не мобільна»).
  static Future<void> watch() async {
    if (_sub != null) return;
    try {
      final c = Connectivity();
      cellular.value = isCellular(await c.checkConnectivity());
      _sub = c.onConnectivityChanged.listen((r) => cellular.value = isCellular(r));
    } catch (_) {
      cellular.value = false;
    }
  }

  /// Чи економити зараз, за налаштуваннями людини (`me.prefs`).
  static bool on(Object? prefs) {
    if (prefs is! Map) return cellular.value;
    if (prefs['data_saver'] == true) return true;
    return prefs['data_saver_auto'] != false && cellular.value;
  }

  /// Нічна стрічка відкрита (23:00–06:00) — відео самі не грають.
  static final ValueNotifier<bool> night = ValueNotifier(false);

  /// Без автоплею: економія трафіку або нічна стрічка.
  static bool noAutoplay(Object? prefs) => on(prefs) || night.value;

  /// Бітрейт голосових: в економії — удвічі менший.
  static int voiceBitrate(Object? prefs) => on(prefs) ? 24000 : 48000;
}
