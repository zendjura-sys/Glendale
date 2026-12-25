import 'dart:async';

import 'package:audio_session/audio_session.dart' show AndroidAudioAttributes, AndroidAudioContentType, AndroidAudioUsage;
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Те, чим грає голосове. Окремо — щоб перевіряти чергу, швидкість і музику без звуку.
abstract class VoiceEngine {
  Future<void> open(String url, Map<String, String> headers);
  Future<void> play();
  Future<void> pause();
  Future<void> seek(double part);
  Future<void> speed(double value);

  /// Біля вуха звук іде як розмова (динамік розмови), інакше — як мультимедіа.
  Future<void> ear(bool on);
  Future<void> dispose();
  void Function(bool playing)? onPlaying;
  void Function(double progress)? onProgress;
  void Function()? onDone;
}

class JustAudioVoice extends VoiceEngine {
  JustAudioVoice() {
    _player.playerStateStream.listen((state) {
      final done = state.processingState == ProcessingState.completed;
      onPlaying?.call(state.playing && !done);
      if (done && !_done) onDone?.call();
      _done = done;
    });
    _player.positionStream.listen((position) {
      final total = _player.duration?.inMilliseconds ?? 0;
      if (total > 0) onProgress?.call((position.inMilliseconds / total).clamp(0, 1).toDouble());
    });
  }

  // Без локального проксі just_audio: він працює через http://127.0.0.1, а Android блокує такий трафік.
  final _player = AudioPlayer(useProxyForRequestHeaders: false, androidApplyAudioAttributes: false);
  bool _done = false;

  @override
  Future<void> open(String url, Map<String, String> headers) => _player.setUrl(url, headers: headers);
  @override
  Future<void> play() => _player.play();
  @override
  Future<void> pause() => _player.pause();
  @override
  Future<void> seek(double part) async {
    final total = _player.duration;
    if (total != null) await _player.seek(total * part);
  }

  // Тон голосу лишається своїм: змінюється лише темп.
  @override
  Future<void> speed(double value) => _player.setSpeed(value);
  @override
  Future<void> ear(bool on) => _player.setAndroidAudioAttributes(
    AndroidAudioAttributes(contentType: AndroidAudioContentType.speech, usage: on ? AndroidAudioUsage.voiceCommunication : AndroidAudioUsage.media),
  );
  @override
  Future<void> dispose() => _player.dispose();
}

/// Одне голосове в черзі чату.
typedef VoiceItem = ({int message, String url});

/// Єдиний програвач голосових: грає одне, пам'ятає швидкість, сам вмикає наступне в чаті,
/// ставить музику на паузу й повертає її після голосових.
class VoicePlayer extends ChangeNotifier {
  VoicePlayer._() {
    _near.setMethodCallHandler((call) async {
      if (call.method == 'near') await _engine?.ear(call.arguments == true).catchError((_) {});
    });
  }
  static final instance = VoicePlayer._();

  static const speeds = [1.0, 1.5, 2.0];
  static const _native = MethodChannel('gamecon/app');
  static const _near = MethodChannel('gamecon/voice');

  @visibleForTesting
  static VoiceEngine Function() create = JustAudioVoice.new;

  VoiceEngine? _engine;
  SharedPreferences? prefs;
  int? current;
  bool playing = false;
  double progress = 0;

  /// Наступне голосове нижче в чаті; задає відкритий екран бесіди.
  VoiceItem? Function(int message)? next;

  /// Поставити музику на паузу: true — вона справді грала.
  bool Function()? pauseMusic;
  VoidCallback? resumeMusic;
  bool _music = false;
  Map<String, String> _headers = const {};

  double get speed {
    final saved = prefs?.getDouble('voice.speed') ?? 1;
    return speeds.contains(saved) ? saved : 1;
  }

  Future<void> cycleSpeed() async {
    final value = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    await prefs?.setDouble('voice.speed', value);
    notifyListeners();
    await _engine?.speed(value);
  }

  /// Дотик до кнопки: те саме голосове — пауза чи далі, інше — почати його.
  Future<void> toggle(VoiceItem item, Map<String, String> headers) async {
    _headers = headers;
    if (current != item.message) return _start(item);
    if (playing) {
      unawaited(_ear(false));
      return _engine?.pause();
    }
    _quietMusic();
    unawaited(_ear(true));
    await _engine?.play();
  }

  Future<void> seek(double part) async => _engine?.seek(part.clamp(0, 1).toDouble());

  Future<void> _start(VoiceItem item) async {
    final old = _engine;
    _engine = null;
    unawaited(old?.dispose());
    final engine = create();
    _engine = engine;
    current = item.message;
    progress = 0;
    playing = false;
    notifyListeners();
    engine
      ..onPlaying = (value) {
        if (_engine != engine || playing == value) return;
        playing = value;
        notifyListeners();
      }
      ..onProgress = (value) {
        if (_engine != engine) return;
        progress = value;
        notifyListeners();
      }
      ..onDone = () {
        if (_engine == engine) unawaited(_finished(item.message));
      };
    try {
      await engine.ear(false);
      await engine.open(item.url, _headers);
      if (_engine != engine) return;
      await engine.speed(speed);
      _quietMusic();
      unawaited(_ear(true));
      await engine.play();
    } catch (_) {
      // Перемкнули на інше голосове під час завантаження — це не помилка.
      if (_engine != engine) return;
      await stop();
      rethrow;
    }
  }

  Future<void> _finished(int message) async {
    final following = next?.call(message);
    if (following == null) return stop();
    try {
      await _start(following);
    } catch (_) {}
  }

  void _quietMusic() {
    if (pauseMusic?.call() == true) _music = true;
  }

  Future<void> _ear(bool on) async {
    try {
      await _native.invokeMethod<void>('voiceNear', on);
    } catch (_) {}
  }

  /// Кінець черги або вихід із чату: музика грає далі.
  Future<void> stop() async {
    final engine = _engine;
    _engine = null;
    current = null;
    playing = false;
    progress = 0;
    notifyListeners();
    unawaited(_ear(false));
    if (_music) {
      _music = false;
      resumeMusic?.call();
    }
    await engine?.dispose();
  }
}
