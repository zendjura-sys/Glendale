// Розділ «Музика» в стилі Apple Music: вкладки й сторінки малюються з даних мосту сайту
// (відповіді сервера підставлені). Знімки — лише локально: GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/music_home.dart';
import 'package:gamecon/music_ui.dart' show stationLabel, stationTitle, StationTile;
import 'package:gamecon/music_pages.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

Map<String, dynamic> _track(int id, String title, String artist, {String? album, String? quality}) => {
      'source': 'local',
      'id': id,
      'key': 'local:$id',
      'title': title,
      'artist': artist,
      'album': album,
      'genre': 'Synthwave',
      'quality': quality,
      'has_lyrics': false,
      'duration': 200,
      'url': '/storage/$id.mp3',
      'cover_url': null,
      'user_id': 1,
      'in_library': true,
      'favorite': id.isEven,
    };

final _tracks = [
  _track(1, 'Neon Skyline', 'Nightdrive Kyiv', album: 'Нічне місто', quality: 'lossless'),
  _track(2, 'Північне сяйво', 'Aurora Lab'),
  _track(3, 'Хвиля', 'Nightdrive Kyiv', album: 'Нічне місто'),
  _track(4, 'Дорога додому', 'Океан'),
  _track(5, 'Тиша', 'Aurora Lab', album: 'Лід'),
];

Map<String, dynamic> _respond(Uri uri) {
  final path = uri.path.replaceFirst('/api/v1/site', '');
  return switch (path) {
    '/music/home' => {
        'home': {
          'top_picks': [
            {'kind': 'station', 'key': 'me', 'name': 'Тоні', 'colors': ['#2f7bff', '#22d3ee'], 'covers': []},
            {'kind': 'mix', 'key': 'favorites', 'colors': ['#2f7bff', '#1a2f7a'], 'covers': [], 'href': '/music/mix/favorites'},
          ],
          'recently_played': _tracks,
          'made_for_you': [
            {'kind': 'mix', 'key': 'discovery', 'colors': ['#3d63ff', '#0b1638'], 'covers': [], 'href': '/music/mix/discovery'},
            {'kind': 'mix', 'key': 'chill', 'colors': ['#a9c8ff', '#2f7bff'], 'covers': [], 'href': '/music/mix/chill'},
          ],
          'replay': {'year': 2026, 'tracks': _tracks},
          'friends': [],
          'stations': [
            {'kind': 'station', 'key': 'genre:Synthwave', 'name': 'Synthwave', 'colors': ['#22c4f0', '#2a6cff'], 'covers': []},
          ],
        },
      },
    '/music/radio' => {
        'data': {
          'my_station': {'kind': 'station', 'key': 'me', 'name': 'Тоні', 'colors': ['#2f7bff', '#22d3ee'], 'covers': []},
          'live': [
            {'source': 'radio', 'id': 1, 'key': 'radio:1', 'title': 'Хіт FM', 'artist': 'Хіти', 'url': 'https://radio.example/hit', 'cover_url': null, 'live': true, 'duration': 0},
          ],
          'by_genre': [],
          'genre_stations': [
            for (final name in ['Metal', 'Hip-Hop_Soundtrack_Soundtrack_Hip-Hop_So', 'Rock'])
              {'kind': 'station', 'key': 'genre:$name', 'name': name, 'colors': ['#4d9bff', '#123a8c'], 'covers': []},
          ],
        },
      },
    '/music/library' => {
        'data': {
          'counts': {'playlists': 2, 'artists': 3, 'albums': 2, 'songs': 5, 'favorites': 2, 'genres': 1},
          'recently_added': [
            {'kind': 'album', 'title': 'Нічне місто', 'subtitle': 'Nightdrive Kyiv', 'cover_url': null, 'href': '/music/album?artist=Nightdrive%20Kyiv&title=Нічне%20місто'},
            {'kind': 'track', 'title': 'Північне сяйво', 'subtitle': 'Aurora Lab', 'track': _tracks[1]},
          ],
        },
        'sections': ['playlists', 'artists', 'albums', 'songs', 'favorites', 'genres', 'spotify'],
      },
    '/music/artist' => {
        'artist': {
          'name': 'Nightdrive Kyiv',
          'cover_url': null,
          'genre': 'Synthwave',
          'tracks_count': 2,
          'listeners': 12,
          'top_songs': [_tracks[0], _tracks[2]],
          'albums': [
            {'kind': 'album', 'title': 'Нічне місто', 'artist': 'Nightdrive Kyiv', 'year': 2025, 'tracks_count': 2, 'cover_url': null, 'href': '/music/album'},
          ],
          'singles': [],
          'latest': _tracks[0],
          'similar': [
            {'kind': 'artist', 'name': 'Aurora Lab', 'tracks_count': 2, 'cover_url': null, 'href': '/music/artist?name=Aurora%20Lab'},
          ],
          'station': {'kind': 'station', 'key': 'artist:Nightdrive Kyiv', 'name': 'Nightdrive Kyiv', 'colors': ['#1d6fe0', '#22d3ee'], 'covers': []},
        },
      },
    '/music/artist/info' => {
        'info': {'bio': 'Київський синтвейв-проєкт: нічні дороги, неон і аналогові синтезатори.', 'bio_url': null, 'image_url': null, 'origin': 'Київ', 'born': null, 'formed': '2019', 'genres': ['synthwave'], 'followers': 15400, 'spotify_url': null},
      },
    _ => {},
  };
}

class _PreviewPlayer extends TrackPlayer {
  Duration? lastSeek;

  void previewPosition(Duration value) {
    position = value;
    notifyListeners();
  }

  @override
  Future<void> seek(Duration to) async {
    lastSeek = to;
    previewPosition(to);
  }
}

void main() {
  testWidgets('Прямий ефір на вузькому екрані не показує перемотування і повтор', (tester) async {
    final player = _PreviewPlayer()
      ..queue = [QueueTrack(id: null, url: '', title: 'Радіо GameCon', artist: 'Прямий ефір', live: true, seconds: 240)]
      ..index = 0;
    await tester.pumpWidget(MaterialApp(
      theme: gameConTheme(),
      home: Scaffold(body: MediaQuery(
        data: const MediaQueryData(textScaler: TextScaler.linear(1.6)),
        child: SizedBox(width: 300, child: MusicNowPlaying(player: player)),
      )),
    ));
    await tester.pump();
    expect(find.text('LIVE'), findsOneWidget);
    expect(find.byType(Slider), findsNothing);
    expect(find.byTooltip('Повтор'), findsNothing);
    expect(find.byTooltip('Перемішати'), findsNothing);
  });

  final out = Platform.environment['GC_SHOTS'];

  setUpAll(() async {
    await loadTestFonts();
  });

  const repeated = 'Hip-Hop_Soundtrack_Soundtrack_Hip-Hop_So';
  test('station display deduplicates imported genres without changing source keys', () {
    final station = {'name': repeated, 'key': 'genre:$repeated'};
    expect(stationTitle(station).$1, 'Hip-Hop · Soundtrack · So: станція');
    expect(stationLabel(station['key']!),stationTitle(station).$1);
    expect(station['key'],'genre:$repeated');
    expect(stationLabel('artist:A_B'),contains('A_B'));
  });
  final screens = <(String, String, String)>[
    ('stations', '/music/radio', 'Станції за жанрами'),
    ('home', '/music', 'Нещодавно прослухане'),
    ('radio', '/music/radio', 'Прямий ефір'),
    ('library', '/music/library', 'Нещодавно додане'),
    ('artist', '/music/artist?name=Nightdrive%20Kyiv', 'Топ-пісні'),
  ];
  for (final (name, location, expected) in screens) {
    for (final light in [false, true]) {
      final label = '$name-${light ? 'light' : 'dark'}';
      testWidgets('музика малюється: $label', (tester) async {
        await http.runWithClient(() async {
          SharedPreferences.setMockInitialValues({'whats_new': whatsNewVersion});
          final prefs = await SharedPreferences.getInstance();
          palette = light ? arcticPalette : neonPalette;
          addTearDown(() => palette = neonPalette);
          final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'user'};
          final player = _PreviewPlayer()..session = session;
          if (name == 'home') {
            player.queue = _tracks.map((item) => QueueTrack(
              id: item['id'], url: item['url'], title: item['title'], artist: item['artist'], seconds: item['duration'],
            )).toList();
            player.index = 0;

          }
          tester.view.physicalSize = const Size(1170, 2532);
          tester.view.devicePixelRatio = 3;
          tester.view.padding = const FakeViewPadding(top: 120, bottom: 60);
          addTearDown(tester.view.reset);
          final router = GoRouter(initialLocation: location, routes: [
            ShellRoute(
              builder: (_, _, child) => AppShell(session: session, player: player, child: child),
              routes: [
                GoRoute(path: '/music', builder: (_, _) => const MusicHub(), routes: [
                  GoRoute(path: 'radio', builder: (_, _) => const MusicHub(tab: 'radio')),
                  GoRoute(path: 'library', builder: (_, _) => const MusicHub(tab: 'library')),
                  GoRoute(path: 'artist', builder: (_, state) => ArtistScreen(name: state.uri.queryParameters['name'] ?? '')),
                ]),
              ],
            ),
          ]);
          final key = GlobalKey();
          await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
          for (var i = 0; i < 6; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
          if (name == 'stations') {
            await tester.drag(find.byType(ListView).last, const Offset(0,-550));
            await tester.pump(const Duration(milliseconds:500));
            expect(find.byType(StationTile),findsWidgets);
            expect(find.text('Hip-Hop · Soundtrack · So: станція'),findsOneWidget);
          }
          expect(find.text(expected), findsWidgets);
          // TalkBack: кожне натискання на екрані має назву.
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          if (name == 'home') {
            final card = find.byType(MusicNowPlaying);
            Finder control(String label) => find.descendant(of: card, matching: find.byTooltip(label));
            await tester.tap(control('Перемішати'));
            await tester.pump();
            expect(player.shuffle, isTrue);
            for (final mode in ['all', 'one', 'off']) {
              await tester.tap(control('Повтор'));
              await tester.pump();
              expect(player.repeatMode, mode);
            }
            final slider = find.descendant(of: card, matching: find.byType(Slider));
            await tester.tap(slider);
            await tester.pump();
            expect(player.lastSeek!.inSeconds, closeTo(100, 1));
            final more = find.byKey(const ValueKey('music-history-toggle'));
            expect(find.text('Тиша'), findsNothing);
            await tester.tap(more);
            await tester.pump();
            expect(find.text('Тиша'), findsOneWidget);
            await tester.tap(more);
            player.previewPosition(const Duration(seconds: 84));
            await tester.pump();
            expect(find.text('Тиша'), findsNothing);
          }
          await expectReadable(tester);
          if (out != null) {
            await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 450)));
            await tester.pump(const Duration(milliseconds: 250));
            await tester.runAsync(() async {
              final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
              final image = await boundary.toImage(pixelRatio: 1);
              final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
              File('$out/music-$label.png').writeAsBytesSync(bytes!.buffer.asUint8List());
            });
          }
          await tester.pumpWidget(const SizedBox());
        }, () => MockClient((request) async => http.Response(jsonEncode(_respond(request.url)), 200, headers: {'content-type': 'application/json; charset=utf-8'})));
      });
    }
  }
}
