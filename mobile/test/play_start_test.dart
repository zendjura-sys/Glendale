import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';

/// Назву пісні часто уточнюємо, поки вона ще відкривається. Музика має заграти все одно.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('пісня починає грати, хоч її назва уточнилася під час завантаження', () async {
    final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    final calls = <String>[];
    var failures = 0;
    void listen(String channel, Future<Object?> Function(MethodCall call) reply) => messenger.setMockMethodCallHandler(MethodChannel(channel), reply);
    listen('com.ryanheise.audio_session', (_) async => null);
    listen('com.ryanheise.just_audio.methods', (call) async {
      if (call.method == 'init') {
        final id = (call.arguments as Map)['id'];
        for (final kind in ['events', 'data']) {
          listen('com.ryanheise.just_audio.$kind.$id', (_) async => null);
        }
        listen('com.ryanheise.just_audio.methods.$id', (call) async {
          calls.add(call.method);
          if (call.method != 'load') return <String, Object?>{};
          await Future<void>.delayed(const Duration(milliseconds: 30));
          if (failures-- > 0) throw PlatformException(code: '0', message: 'offline');
          await messenger.handlePlatformMessage(
            'com.ryanheise.just_audio.events.$id',
            const StandardMethodCodec().encodeSuccessEnvelope({
              'processingState': 3, 'updatePosition': 0, 'updateTime': 0, 'bufferedPosition': 0, 'duration': 1000000, //
            }),
            (_) {},
          );
          return {'duration': 1000000};
        });
      }
      return <String, Object?>{};
    });

    final player = TrackPlayer();
    const card = {'id': 1, 'title': 'track_01', 'url': 'https://example.org/1.mp3'};
    player.onStart = (_) => Future<void>.delayed(const Duration(milliseconds: 5), () => player.updateMeta({...card, 'title': 'Справжня назва'}));
    await player.playList(const [card], 0, extend: false);
    await Future<void>.delayed(const Duration(milliseconds: 200));
    expect(player.current?.title, 'Справжня назва');
    expect(player.engine.playing, isTrue);
    expect(calls, contains('load'));

    // Мережа зникла під час відкриття: друга спроба теж доводить до гри.
    await player.engine.pause();
    calls.clear();
    failures = 1;
    await player.playList([{...card, 'id': 2}], 0, extend: false);
    player.updateMeta({...card, 'id': 2, 'title': 'Друга назва'});
    await Future<void>.delayed(const Duration(milliseconds: 2400));
    expect(calls.where((m) => m == 'load').length, greaterThanOrEqualTo(2));
    expect(player.engine.playing, isTrue);
  });
}
