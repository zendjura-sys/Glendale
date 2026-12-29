import 'dart:async';

import 'package:audio_service/audio_service.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/audio.dart';
import 'package:gamecon/state.dart';
import 'package:just_audio/just_audio.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Engine extends Fake implements AudioPlayer {
  @override
  Stream<PlaybackEvent> get playbackEventStream => const Stream.empty();
  @override
  Stream<bool> get playingStream => const Stream.empty();
  @override
  Stream<Duration?> get durationStream => const Stream.empty();
  @override
  Duration? get duration => null;
  @override
  bool playing = true;
  @override
  ProcessingState get processingState => ProcessingState.ready;
  @override
  Duration get position => Duration.zero;
  @override
  Duration get bufferedPosition => Duration.zero;
  @override
  double get speed => 1;
  @override
  Future<void> pause() async {
    playing = false;
  }
}

Map<String, dynamic> song(int id) => {
  'id': id,
  'title': 'Song $id',
  'url': 'https://example.org/$id.mp3',
};

class _Api extends Fake implements Api {
  Future<List<Map<String, dynamic>>> songs = Future.value([song(1), song(2)]);
  @override
  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, String>? headers,
  }) async => {
    'songs': {'data': await songs},
    'tracks': await songs,
  };
}

class _Session extends Fake implements Session {
  @override
  String? token = 'one';
  @override
  late SharedPreferences prefs;
  @override
  final _Api api = _Api();
  @override
  Set<String>? modules = {'music'};
}

class _Player extends Fake with ChangeNotifier implements TrackPlayer {
  @override
  final _Engine engine = _Engine();
  @override
  final _Session session = _Session();
  @override
  List<QueueTrack> queue = [
    QueueTrack.fromJson(song(1))!,
    QueueTrack.fromJson(song(2))!,
  ];
  @override
  int index = 1;
  @override
  QueueTrack? get current => queue.isEmpty ? null : queue[index];
  @override
  bool get shuffle => false;
  @override
  String get repeatMode => 'off';
  @override
  bool isCurrentCard(Map<String, dynamic> card) =>
      current?.key == QueueTrack.fromJson(card)?.key;
  @override
  Future<void> toggle({bool forcePlay = false}) async {
    engine.playing = forcePlay || !engine.playing;
  }

  @override
  Future<void> playAt(int i) async {
    if (i == index) return toggle();
    index = i;
    engine.playing = true;
  }

  int? selected;
  @override
  Future<void> playList(
    List<Map<String, dynamic>> tracks,
    int start, {
    String? station,
    bool extend = true,
    PlayFrom? from,
  }) async {
    selected = tracks[start]['id'] as int;
    if (isCurrentCard(tracks[start])) await toggle();
  }

  void refresh() => notifyListeners();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _Player player;
  late GcAudioHandler handler;
  setUp(() {
    player = _Player();
    handler = GcAudioHandler(player);
    player.refresh();
  });
  test('Auto exposes folders and respects music module', () async {
    final root = await handler.getChildren(AudioService.browsableRootId);
    expect(root.map((m) => m.id), ['gc:queue', 'gc:favorites']);
    expect(root.every((m) => m.playable == false), isTrue);
    player.session.modules = {};
    expect(
      await handler.getChildren(AudioService.browsableRootId),
      hasLength(1),
    );
    expect(await handler.getChildren('gc:favorites'), isEmpty);
  });
  test('recent root resumes only current item', () async {
    expect(
      (await handler.getChildren(AudioService.recentRootId))
          .map((m) => m.title),
      ['Song 2'],
    );
  });
  test('clearing player removes stale queue', () async {
    player.queue.clear();
    player.refresh();
    expect(await handler.getChildren('gc:queue'), isEmpty);
  });
  test('selecting current queue item twice never pauses', () async {
    final id = handler.queue.value.first.id;
    await handler.playFromMediaId(id);
    expect(player.index, 0);
    await handler.playFromMediaId(id);
    expect(player.engine.playing, isTrue);
  });
  test('pause and play resume', () async {
    await handler.pause();
    expect(player.engine.playing, isFalse);
    await handler.play();
    expect(player.engine.playing, isTrue);
  });
  test('voice search selects requested favorite', () async {
    await handler.playFromSearch(' SONG 1 ');
    expect(player.selected, 1);
  });
  test('invalid favorite id cannot play an arbitrary song', () async {
    await handler.playFromMediaId('gc:fav:invalid');
    expect(player.selected, isNull);
  });
  test('favorite selection stays stable after reordering', () async {
    final first = (await handler.getChildren('gc:favorites')).first;
    player.session.api.songs = Future.value([song(2), song(1)]);
    await handler.getChildren('gc:favorites');
    await handler.playFromMediaId(first.id);
    expect(player.selected, 1);
  });
  test('logout hides favorites and ignores stale playback requests', () async {
    final first = (await handler.getChildren('gc:favorites')).first;
    player.session.token = null;
    await handler.playFromMediaId(first.id);
    expect(player.selected, isNull);
    expect(await handler.getChildren('gc:favorites'), isEmpty);
  });
  test('account switch discards pending favorites', () async {
    final pending = Completer<List<Map<String, dynamic>>>();
    player.session.api.songs = pending.future;
    final request = handler.getChildren('gc:favorites');
    player.session.token = 'two';
    pending.complete([song(1)]);
    expect(await request, isEmpty);
  });
  test('account switch discards pending station', () async {
    SharedPreferences.setMockInitialValues({});
    player.session.prefs = await SharedPreferences.getInstance();
    final real = TrackPlayer()..session = player.session;
    addTearDown(real.dispose);
    final pending = Completer<List<Map<String, dynamic>>>();
    player.session.api.songs = pending.future;
    final request = real.playStation('old');
    player.session.token = 'two';
    pending.complete([song(1)]);
    expect(await request, isFalse);
    expect(real.queue, isEmpty);
  });
  test('unknown voice query does not start unrelated music', () async {
    await handler.playFromSearch('unavailable artist');
    expect(player.selected, isNull);
  });
  test('current favorite is not paused by explicit play', () async {
    final songs = await handler.getChildren('gc:favorites');
    await handler.playFromMediaId(songs.last.id);
    expect(player.engine.playing, isTrue);
  });
  test('session advertises playback by id and search', () {
    expect(
      handler.playbackState.value.systemActions,
      containsAll([MediaAction.playFromMediaId, MediaAction.playFromSearch]),
    );
  });
  test('offline cache is scoped to active account', () async {
    await handler.getChildren('gc:favorites');
    player.session.api.songs = Future.error(ApiException('offline'));
    expect(await handler.getChildren('gc:favorites'), hasLength(2));
    player.session.token = 'another';
    player.session.api.songs = Future.error(ApiException('offline'));
    expect(await handler.getChildren('gc:favorites'), isEmpty);
  });
  test('reordering the same length queue updates Auto without changing current song', () async {
    player.queue = player.queue.reversed.toList();
    player.index = 0;
    player.refresh();
    final items = await handler.getChildren('gc:queue');
    expect(items.map((m) => m.title), ['Song 2', 'Song 1']);
    await handler.playFromMediaId(items.last.id);
    expect(player.current?.title, 'Song 1');
  });
}
