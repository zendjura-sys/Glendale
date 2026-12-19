import 'package:flutter_tts/flutter_tts.dart';

/// Озвучення постів і статей голосом пристрою. Повторний виклик під час читання — зупинка.
class Speaker {
  Speaker._();
  static final FlutterTts _tts = FlutterTts();
  static bool _speaking = false;

  /// true — почали читати, false — зупинили (або нічого читати).
  static Future<bool> toggle(String text) async {
    if (_speaking) {
      await _tts.stop();
      _speaking = false;
      return false;
    }
    final clean = text.replaceAll(RegExp(r'https?://\S+'), '').replaceAll(RegExp(r'[#*_>`~]'), '').trim();
    if (clean.isEmpty) return false;
    await _tts.setLanguage('uk-UA');
    await _tts.setSpeechRate(0.5);
    _tts.setCompletionHandler(() => _speaking = false);
    _tts.setCancelHandler(() => _speaking = false);
    _speaking = true;
    await _tts.speak(clean);
    return true;
  }
}
