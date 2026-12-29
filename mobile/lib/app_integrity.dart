import 'dart:async';

import 'package:flutter/services.dart';

import 'api.dart';
import 'platform.dart';

/// Play Integrity: доказ для сервера, що запит надіслав справжній застосунок. Лише сигнал для антиспаму.
///
/// Повертає `{nonce, token}` або null. Null, тобто вимкнено на сервері, немає сервісів Google, повільна мережа
/// чи будь-яка інша невдача, не заважає: вхід і реєстрація просто йдуть без цього поля.
Future<Map<String, dynamic>?> integrityProof(
  Api api,
  String action,
  String subject, {
  Duration timeout = const Duration(seconds: 6),
}) async {
  if (!isAndroid) return null;
  Future<Map<String, dynamic>?> run() async {
    final start = await api.post('/api/v1/auth/integrity', {'action': action});
    final nonce = start['nonce'];
    if (start['enabled'] != true || nonce is! String) return null;
    // SHA-256 рахує нативний код; у Google потрапляє лише відбиток.
    final token = await const MethodChannel('gamecon/app').invokeMethod<String>('integrityToken', {
      'project': '${start['project']}',
      'data': '$action\n$subject\n$nonce',
    });
    return token == null || token.isEmpty ? null : {'nonce': nonce, 'token': token};
  }

  try {
    return await run().timeout(timeout);
  } catch (_) {
    return null;
  }
}
