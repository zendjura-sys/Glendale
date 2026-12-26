// Порядок черги: перемішування без повторів, кінець черги, продовження з минулого місця.
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/state.dart';

Map<String, dynamic> _t(int id) => {'id': id, 'key': 'local:$id', 'source': 'local', 'title': 'T$id', 'url': 'https://example.com/$id.mp3', 'duration': 200};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('по черзі: кінець — це кінець, «Далі» й повтор — з початку', () {
    final player = TrackPlayer()..restore([_t(1), _t(2)], 1, Duration.zero);
    expect(player.upcoming(auto: true), isNull);
    expect(player.upcoming(auto: false), 0);
    player.repeatMode = 'all';
    expect(player.upcoming(auto: true), 0);
  });

  test('перемішування: обраний наперед трек не міняється, поки є в черзі', () {
    final player = TrackPlayer()..restore([for (var i = 1; i <= 8; i++) _t(i)], 0, Duration.zero);
    player.shuffle = true;
    final next = player.upcoming(auto: true)!;
    expect(next, isNot(0));
    for (var i = 0; i < 5; i++) {
      expect(player.upcoming(auto: true), next);
    }
  });

  test('продовження: плеєр на паузі на тому самому місці, перемотка без завантаження', () async {
    final player = TrackPlayer()..restore([_t(1), _t(2)], 1, const Duration(seconds: 73), from: const PlayFrom('Pixel 8'));
    expect(player.current?.title, 'T2');
    expect(player.position, const Duration(seconds: 73));
    expect(player.playing, isFalse);
    expect(player.waitingToResume, isTrue);
    await player.seek(const Duration(seconds: 90));
    expect(player.position, const Duration(seconds: 90));
    // Уже є що грати — старе місце не перебиває.
    player.restore([_t(3)], 0, Duration.zero);
    expect(player.current?.title, 'T2');
  });
}
