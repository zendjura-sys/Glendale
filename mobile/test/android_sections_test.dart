import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/chat_cards.dart';
import 'package:gamecon/cinema.dart';
import 'package:gamecon/lobby.dart';
import 'package:gamecon/music_home.dart';
import 'package:gamecon/posts.dart';
import 'package:gamecon/profile_social.dart';
import 'package:gamecon/servers.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  for (final light in [true, false]) {
    testWidgets('Вісім розділів, 320 dp, шрифт 160%, light=$light', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final session = Session(await SharedPreferences.getInstance());
      final player = TrackPlayer()
        ..queue = [
          QueueTrack(
            id: null,
            url: '',
            title: 'Нічне радіо',
            artist: 'GameCon',
            live: true,
          ),
        ]
        ..index = 0;
      final previous = palette;
      addTearDown(() => palette = previous);
      palette = light ? arcticPalette : neonPalette;
      const user = {'id': 2, 'name': 'Марк Шевченко', 'username': 'mark'};
      final sections = <Widget>[
        LobbyShortcuts(layout: session.navigation),
        const SizedBox(
          width: 150,
          child: PlayerCardTile(card: {'player': user}),
        ),
        PostCard(
          post: {
            'id': 1,
            'body': 'Перевірка стрічки',
            'author': user,
            'attachments': [],
            'created_at': DateTime.now().toIso8601String(),
          },
        ),
        const SizedBox(
          width: 210,
          child: ChatLinkCard(
            own: false,
            card: {
              'kind': 'game',
              'title': 'Довга назва гри',
              'href': '/games',
            },
          ),
        ),
        MusicNowPlaying(player: player),
        const PosterGrid(
          movies: [
            {'title': 'Назва фільму', 'year': 2026, 'type_label': 'Кіно'},
          ],
        ),
        const ServerCard(
          server: {
            'name': 'Сервер',
            'players_online': 125,
            'players_max': 1000,
            'families_count': 1567,
            'website': 'https://example.org',
            'discord': 'https://example.org',
          },
        ),
        const SettingsGroupLabel('Налаштування облікового запису'),
      ];
      await tester.pumpWidget(
        MaterialApp(
          theme: gameConTheme(),
          home: AppScope(
            session: session,
            player: player,
            child: Scaffold(
              body: MediaQuery(
                data: const MediaQueryData(
                  textScaler: TextScaler.linear(1.6),
                  size: Size(320, 700),
                ),
                child: SingleChildScrollView(
                  child: SizedBox(
                    width: 320,
                    child: Column(children: sections),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      for (final section in sections) {
        expect(find.byWidget(section), findsOneWidget);
      }
      expect(tester.takeException(), isNull);
    });
  }
}
