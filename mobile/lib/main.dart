import 'kept_tabs.dart';
import 'tab_screens.dart';

import 'dart:async';
import 'dart:convert';
import 'dart:io' show HttpException;

import 'package:app_links/app_links.dart';
import 'package:audio_service/audio_service.dart';
import 'package:material_ui/material_ui.dart';

import 'start_speed.dart';
import 'data_saver.dart';

import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:home_widget/home_widget.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'ai_helpers.dart';
import 'package:http/http.dart' as http;
import 'api.dart';
import 'people/wishlist.dart';
import 'error_reporter.dart';
import 'account.dart' show whatsNewVersion;
import 'app_login.dart';
import 'audio.dart';
import 'full_player.dart' show showFullPlayer, fullPlayerOpen;
import 'auth_screen.dart';
import 'call_pip.dart';
import 'chat.dart';
import 'chat_bots.dart';
import 'hub.dart';
import 'clan_league.dart';
import 'group_features.dart';
import 'clans.dart';
import 'communities.dart';
import 'creator.dart';
import 'connect.dart';
import 'app_lock.dart';
import 'developer.dart';
import 'downloads.dart';
import 'families.dart';
import 'discussions.dart';
import 'leader.dart';
import 'i18n.dart';
import 'extras.dart';
import 'security_center.dart';
import 'site_parity.dart';
import 'platform.dart';
import 'community_ama.dart';
import 'community_growth.dart';
import 'community_forum.dart';
import 'community_meetup.dart';
import 'community_quiz.dart';
import 'family_widget.dart';
import 'game_card.dart';
import 'engagement.dart';
import 'fun.dart';
import 'awards.dart';
import 'gamecast.dart';
import 'live_cards.dart';
import 'livecast.dart';
import 'recordings.dart';
import 'game_extras.dart' show MyGameNewsScreen;
import 'pc_program.dart';
import 'phone_games.dart';
import 'game_guides.dart';
import 'game_reviews.dart';
import 'game_tools.dart';
import 'status.dart';
import 'alerts.dart';
import 'alert_widget.dart';
import 'pulse_widget.dart';
import 'feed.dart';
import 'characters.dart';
import 'games.dart';
import 'listen_together.dart';
import 'listen_rooms.dart';
import 'music.dart';
import 'music_home.dart';
import 'music_pages.dart';
import 'music_widget.dart';
import 'offline_music.dart';
import 'party.dart';
import 'party_hub.dart';
import 'tactic_board.dart';
import 'people.dart';
import 'profile_social.dart';
import 'photos.dart';
import 'screenshots.dart';
import 'parity.dart';
import 'play_extras.dart';
import 'links_data.dart';
import 'offline.dart';
import 'posts.dart' show CameraPostScreen, SeriesScreen;
import 'prefs.dart';
import 'privacy_check.dart';
import 'profile_preview.dart';
import 'start.dart';
import 'playing.dart';
import 'push.dart';
import 'boot_splash.dart';
import 'verify_email.dart';
import 'chrome.dart' show signOut;
import 'admin.dart';
import 'admin_moderation.dart';
import 'admin_people.dart';
import 'admin_support.dart';
import 'my_center.dart';
import 'gamify.dart';
import 'sound_fx.dart';
import 'season.dart';
import 'teammates.dart';
import 'tournaments.dart';
import 'server_community.dart';
import 'server_owner.dart';
import 'servers.dart';
import 'settings.dart';
import 'day_card.dart';
import 'recaps.dart';
import 'app_icon.dart';
import 'quick_actions.dart';
import 'share_in.dart';
import 'shell.dart';
import 'skeletons.dart';
import 'state.dart';
import 'streamer_media.dart';
import 'studio_remote.dart';
import 'phone.dart';
import 'storage.dart';
import 'theme.dart';
import 'track_edit.dart';
import 'support.dart';
import 'theme_controller.dart';
import 'visit_card.dart';
import 'widgets.dart';
import 'wrapped.dart';
import 'shake_report.dart';
import 'chat_bubble.dart' as chat_bubble;
import 'game_overlay.dart';
import 'media_pick.dart';
import 'wear_actions.dart';
import 'reports.dart';
import 'trash.dart';

/// Слухач життєвого циклу для ігрового оверлею (тримаємо посилання, щоб не зібрав GC).
// ignore: unused_element
AppLifecycleListener? _overlayLifecycle;
// ignore: unused_element
AppLifecycleListener? _iconLifecycle;

/// Точка входу ігрового оверлею (#17): flutter_overlay_window запускає її в окремому рушії.
@pragma('vm:entry-point')
void overlayMain() {
  WidgetsFlutterBinding.ensureInitialized();
  // Усередині оверлею — той самий застосунок (усі розділи й дії), лише вибір фото й файлів
  // іде через системний вибір, бо в рушії оверлею немає вікна застосунку.
  MediaPick.overlay = true;
  // Крапля й панель — тією самою темою і мовою, що й застосунок.
  unawaited(SharedPreferences.getInstance().then((prefs) async {
    ThemeController.instance.init(prefs);
    await I18n.restore(prefs);
    ThemeController.instance.revision.value++;
  }));
  runApp(
    GameOverlayApp(
      buildApp: (go) async {
        final prefs = await SharedPreferences.getInstance();
        await prefs.reload();
        SkeletonMemory.attach(prefs, whatsNewVersion);
        await I18n.restore(prefs);
        final session = Session(prefs, embedded: true);
        final player = TrackPlayer()..session = session;
        final downloads = Downloads(session: session);
        Downloads.instance = downloads;
        TrackPlayer.localFile = downloads.fileFor;
        try {
          await downloads.load();
        } catch (_) {}
        await session.boot();
        final router = buildRouter(session: session, player: player, initialLocation: '/feed', overlay: go);
        return (session: session, router: router, app: GameConApp(router: router, session: session, overlay: true));
      },
    ),
  );
}

/// Точка входу бесіди в «бульбашці» Android (BubbleActivity.kt).
@pragma('vm:entry-point')
Future<void> bubbleMain() => chat_bubble.bubbleMain();

Future<void> main() async {
  final clock = Stopwatch()..start();
  WidgetsFlutterBinding.ensureInitialized();
  if (isMobile) await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  final prefs = await SharedPreferences.getInstance();
  // Звіти про помилки (Адмінка → Помилки застосунку) — найпершими, щоб ловити й збої старту.
  GoRouter? reportRouter;
  ErrorReporter(
    prefs: prefs,
    version: whatsNewVersion,
    platform: isAndroid ? 'android' : 'pc',
    route: () => reportRouter?.state.matchedLocation,
    send: (reports) async {
      final response = await http.post(
        Uri.parse('${Api.root}/api/v1/app/errors'),
        headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
        body: jsonEncode({'reports': reports}),
      ).timeout(const Duration(seconds: 20));
      // Збій сервера — спробуємо пізніше; відхилений звіт (422) повторювати немає сенсу.
      if (response.statusCode >= 500 || response.statusCode == 429) throw HttpException('${response.statusCode}');
    },
  ).install();
  // Збій одного блоку не має лишати на екрані сіру пляму без пояснень.
  if (!kDebugMode) ErrorWidget.builder = (_) => const BrokenBlock();
  // Замір запуску — лише 1 з 10 і лише якщо людина не вимкнула статистику.
  final speed = !kDebugMode && StartSpeed.wanted(prefs)
      ? (StartSpeed(version: whatsNewVersion, platform: isAndroid ? 'android' : 'pc', send: StartSpeed.post, clock: clock)..watch())
      : null;
  if (isAndroid) {
    unawaited(const MethodChannel('gamecon/app').invokeMapMethod<String, dynamic>('crashInfo', {'since': prefs.getInt(ErrorReporter.exitsKey) ?? 0}).then((info) {
      if (info == null) return;
      if (info['sdk'] is int) unawaited(prefs.setInt(LiveCards.sdkKey, info['sdk'] as int));
      if (info['zone'] is String) Api.zone = info['zone'] as String;
      ErrorReporter.instance?.recordExits(info);
      speed?.native(
        age: (info['process_ms'] as num?)?.toInt(),
        memory: (info['memory_mb'] as num?)?.toInt(),
        lowRam: info['low_ram'] == true,
      );
      // Слабкий телефон: менше розпакованих картинок у пам’яті.
      if (info['low_ram'] == true) PaintingBinding.instance.imageCache.maximumSizeBytes = 40 << 20;
    }, onError: (_) {}));
  }
  // Тема до першого кадру (збережена на телефоні); з акаунта — після входу (Session).
  ThemeController.instance.init(prefs);
  SkeletonMemory.attach(prefs, whatsNewVersion);
  // Словник мови — до першого кадру (збережений на телефоні), свіжий — із сервера у фоні.
  await I18n.restore(prefs);
  final session = Session(prefs);
  final player = TrackPlayer()..session = session;
  // Музика на телефоні: плеєр бере файл, якщо трек завантажено; вихід з акаунта все стирає.
  final downloads = Downloads(session: session)..watchNetwork();
  Downloads.instance = downloads;
  TrackPlayer.localFile = downloads.fileFor;
  session.logoutHooks.add(player.resetAccount);
  session.logoutHooks.add(downloads.clearAll);
  session.logoutHooks.add(() => updateWearTiles({}));
  session.logoutHooks.add(ShareIn.clearChats);
  session.logoutHooks.add(QuickActions.clear);
  // Без мережі (група 14D): повідомлення й звіти чекають у черзі й ідуть, щойно з’явиться зв’язок.
  OfflineCache.setOwner(session.token);
  unawaited(Outbox.instance.attach(session.api, prefs).then((_) => Future.delayed(const Duration(seconds: 20), () => Storage.autoClean(prefs))));
  player.onStart = (track) => repairTrackMeta(session, track.toCard())
      .then((fixed) {
        if (fixed != null) player.updateMeta(fixed);
      })
      .catchError((_) {});
  // Усе незалежне — паралельно, щоб перший кадр не чекав кожного кроку по черзі:
  // завантажена музика, шторка/екран блокування й Android Auto (лише телефон), профіль
  // (з кешу — миттєво, свіжий — у фоні), звуки й стиль доку.
  await Future.wait<void>([
    downloads.load().catchError((_) {}),
    if (isMobile) GcAudioHandler.attach(player),
    session.boot(),
    GcSoundEngine.instance.init(),
  ]);
  // Лише для перевірки фонової музики на емуляторі в CI (.github/workflows/app-audio-check.yml):
  // збірка з --dart-define=GC_AUDIO_TEST_URL=… одразу вмикає трек. У звичайних збірках порожньо.
  const audioTestUrl = String.fromEnvironment('GC_AUDIO_TEST_URL');
  if (audioTestUrl.isNotEmpty) {
    debugPrint('GC_AUDIO_TEST failure=${GcAudioHandler.failure}');
    player.engine.playerStateStream.listen((s) => debugPrint('GC_AUDIO_TEST state=${s.processingState.name} playing=${s.playing}'));
    unawaited(player.play(audioTestUrl, 'GameCon CI', 'Background audio'));
  }
  // Віджети «Музика»: кнопки працюють і тоді, коли застосунок піднято лише заради них.
  MusicWidget.attach(player, session);
  unawaited(downloads.syncFavorites());
  // GameCon Connect: що грає на сайті й інших пристроях, керування й передача музики.
  GameConnect.instance = GameConnect(session, player)..start();
  // Віджет «Моя сім'я»: фонове оновлення й свіжі дані при кожному запуску.
  // Віджети робочого столу й оверлей Android — лише на телефоні (на ПК свої вікна й оверлей).
  if (isAndroid) {
    unawaited(HomeWidget.registerInteractivityCallback(familyWidgetBackground).then((_) => null, onError: (_) => null));
    // Віджети чекають, доки відкриється стрічка: на слабкому телефоні вони забирали мережу в першого екрана.
    unawaited(Future<void>.delayed(const Duration(seconds: 5), () {
      final api = session.token == null ? null : session.api;
      unawaited(FamilyWidget.refresh(api, prefs).then((_) => null, onError: (_) => null));
      // Віджет «Пульс GameCon»: непрочитане, друзі онлайн, завдання дня.
      unawaited(PulseWidget.refresh(api).then((_) => null, onError: (_) => null));
      unawaited(AlertWidget.refresh(api).then((_) => null, onError: (_) => null));
    }));
    // Ігровий оверлей (#17): GameCon у фоні (у грі) — крапля; повернулися — ховаємо. Оверлею —
    // модулі людини, щоб він не показував вимкнені розділи.
    _overlayLifecycle = AppLifecycleListener(onStateChange: (state) => unawaited(GameOverlay.onLifecycle(state)));
    unawaited(GameOverlay.onStart());
    unawaited(GameOverlay.saveModules(session.modules));
    session.addListener(() => unawaited(GameOverlay.saveModules(session.modules)));
    // Швидкі дії на значку: оновлюються з профілем, режимом, мовою й акаунтом.
    unawaited(QuickActions.sync(session));
    session.addListener(() => unawaited(QuickActions.sync(session)));
    _iconLifecycle = AppLifecycleListener(onStateChange: (state) async {
      if (await AppIcon.sync(session, state, busy: player.engine.playing)) await QuickActions.again(session);
    });
  }
  // «Поділитися» з інших застосунків.
  unawaited(ShareIn.instance.start());
  final links = AppLinks();
  links.uriLinkStream.listen(session.takeLink);
  final initial = await links.getInitialLink();
  if (initial != null) session.takeLink(initial);

  late final GoRouter router;
  router = buildRouter(
    session: session,
    player: player,
    // Без інтернету, але з завантаженою музикою — одразу в розділ музики.
    initialLocation: session.token == null ? '/login' : (!Api.online.value && !downloads.isEmpty ? '/music' : '/feed'),
  );
  reportRouter = router;

  unawaited(refreshLanguage(session.api));
  // Натиснули картку плеєра в шторці чи на заблокованому екрані — розгортаємо «Зараз грає».
  AudioService.notificationClicked.listen((clicked) {
    final context = router.routerDelegate.navigatorKey.currentContext;
    if (!clicked || context == null || player.current == null || fullPlayerOpen) return;
    unawaited(showFullPlayer(context, player, session: session));
  });
  // Економія трафіку сама вмикається в мобільній мережі.
  unawaited(DataSaver.watch());
  // Зміна мови перебудовує весь застосунок.
  runApp(
    ValueListenableBuilder<int>(
      valueListenable: I18n.revision,
      builder: (_, revision, _) => KeyedSubtree(
        key: ValueKey(revision),
        child: GameConApp(router: router, session: session),
      ),
    ),
  );
  // Після першого кадру: дозвіл на сповіщення й реєстрація пристрою для push.
  if (isMobile) unawaited(Push(session, router).start());
}

/// Усі маршрути застосунку. Ті самі для звичайного вікна й ігрового оверлею ([overlay] —
/// як відкрити розділ у самому GameCon, коли оверлею бракує вікна застосунку).
GoRouter buildRouter({required Session session, required TrackPlayer player, required String initialLocation, void Function(String path)? overlay}) {
  final router = GoRouter(
    refreshListenable: session,
    initialLocation: initialLocation,
    redirect: (context, state) {
      if (state.uri.pathSegments.firstOrNull case 'cinema' || 'watch') return '/feed';
      final logging = state.matchedLocation == '/login';
      if (session.token == null && !logging) return '/login';
      if (session.token != null && logging) return '/feed';
      // Пошту ще не підтверджено (Адмінка → Налаштування): лише екран підтвердження.
      final verifying = state.matchedLocation == '/verify-email';
      if (session.token != null && session.needsEmailVerification && !verifying) return '/verify-email';
      if (verifying && !session.needsEmailVerification) return session.token == null ? '/login' : '/feed';
      return null;
    },
    errorBuilder: (context, state) => _Lost(onHome: () => context.go(session.token == null ? '/login' : '/feed')),
    routes: [
      GoRoute(path: '/', redirect: (_, _) => '/feed'),
      GoRoute(path: '/overlay-handoff', builder: (_, _) => const OverlayHandoff()),
      GoRoute(
        path: '/login',
        builder: (_, _) => AuthScreen(session: session),
      ),
      GoRoute(
        path: '/verify-email',
        builder: (_, _) => VerifyEmailScreen(session: session, onSignOut: () => signOut(session, player)),
      ),
      // «Підсумки року» — на весь екран, без шапки й нижнього меню.
      GoRoute(path: '/wrapped', builder: (_, _) => const WrappedScreen()),
      // Вхід на сайт через застосунок — на весь екран: запит і сканер QR.
      GoRoute(
        path: '/app-login/:id',
        builder: (_, state) => AppLoginScreen(key: ValueKey(state.pathParameters['id']), api: session.api, id: state.pathParameters['id']!),
      ),
      GoRoute(path: '/scan-login', builder: (_, _) => const AppLoginScanScreen()),
      ShellRoute(
        // ПК — власна оболонка в стилі Windows 11 (Fluent, Mica); телефон і планшет — як було.
        builder: (_, _, child) => AppShell(session: session, player: player, child: child),
        routes: [
          GoRoute(path: '/home', builder: (_, _) => const FeedScreen()),
          GoRoute(path: '/feed', builder: (_, state) => TabSlot.route(state, '/feed', keptTabScreens['/feed']!)),
          GoRoute(path: '/share-in', builder: (_, _) => const ShareInScreen()),
          GoRoute(path: '/post/camera', builder: (_, _) => const CameraPostScreen()),
          GoRoute(path: '/photos/map', builder: (_, _) => const MemoryMapScreen()),
          GoRoute(
            path: '/search',
            builder: (_, state) => SearchScreen(initial: state.uri.queryParameters['q'] ?? ''),
          ),
          GoRoute(
            path: '/posts/:id',
            builder: (_, state) => PostScreen(id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(
            path: '/messages',
            builder: (_, state) => TabSlot.route(state, '/messages', keptTabScreens['/messages']!),
            routes: [
              // Планшет: бесіда відкривається праворуч від списку (дві панелі), телефон — окремим екраном.
              GoRoute(
                path: ':id',
                builder: (context, state) {
                  final id = int.tryParse(state.pathParameters['id']!) ?? 0;
                  final message = int.tryParse(state.uri.queryParameters['m'] ?? '');
                  final save = state.uri.queryParameters['save'] == '1';
                  return MessagesScreen.splits(context)
                      ? MessagesScreen(key: ValueKey('split-$id'), selected: id, message: message, save: save)
                      : ChatScreen(key: ValueKey(state.pathParameters['id']), id: id, message: message, save: save);
                },
              ),
            ],
          ),
          // Хаб: рейка просторів і кімнати; посилання зі сповіщення `/hub/{простір}?room=ID` відкриває бесіду.
          GoRoute(path: '/hub', builder: (_, _) => const HubScreen()),
          GoRoute(
            path: '/hub/:space',
            builder: (_, state) {
              final room = int.tryParse(state.uri.queryParameters['room'] ?? '');
              if (room != null) return ChatScreen(key: ValueKey('hub-$room'), id: room);
              final space = state.pathParameters['space']!;
              return HubScreen(space: space == 'dm' ? null : space);
            },
          ),
          GoRoute(
            path: '/friends',
            builder: (_, state) => TabSlot.route(state, '/friends', () => FriendsScreen(tab: state.uri.queryParameters['tab'] ?? 'all')),
          ),
          GoRoute(
            path: '/people',
            builder: (_, state) => TabSlot.route(state, '/people', () => PeopleScreen(initial: state.uri.queryParameters['q'] ?? '')),
          ),
          GoRoute(path: '/profile/edit', builder: (_, _) => const SettingsScreen.editProfile()),
          GoRoute(path: '/my-card', builder: (_, _) => const VisitCardScreen()),
          GoRoute(path: '/profile', builder: (_, state) => TabSlot.route(state, '/profile', keptTabScreens['/profile']!)),
          GoRoute(
            path: '/u/:username/card',
            builder: (_, state) => GameCardScreen(username: state.pathParameters['username']!),
          ),
          GoRoute(path: '/u/:username/wishlist', builder: (_, state) => WishlistScreen(username: state.pathParameters['username']!)),
          GoRoute(
            path: '/u/:username',
            builder: (_, state) => ProfileScreen(key: ValueKey(state.pathParameters['username']), username: state.pathParameters['username']),
          ),
          GoRoute(path: '/community-season', builder: (_, _) => const CommunitySeasonScreen()),
          GoRoute(
            path: '/communities',
            builder: (_, state) => TabSlot.route(state, '/communities', keptTabScreens['/communities']!),
            routes: [
              GoRoute(
                path: ':slug',
                builder: (_, state) => CommunityScreen(key: ValueKey(state.pathParameters['slug']), slug: state.pathParameters['slug']!),
                routes: [
                  GoRoute(
                    path: 'members',
                    builder: (_, state) => CommunityMembersScreen(slug: state.pathParameters['slug']!, tab: state.uri.queryParameters['tab'] ?? 'all'),
                  ),
                  GoRoute(
                    path: 'settings',
                    builder: (_, state) => CommunitySettingsScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'log',
                    builder: (_, state) => CommunityLogScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'photos',
                    builder: (_, state) => PhotosScreen(community: state.pathParameters['slug']),
                  ),
                  GoRoute(
                    path: 'channels',
                    builder: (_, state) => CommunityChannelsScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'channels/:channel',
                    builder: (_, state) => CommunityChannelScreen(
                      key: ValueKey(state.uri.toString()),
                      slug: state.pathParameters['slug']!,
                      channelId: int.tryParse(state.pathParameters['channel']!) ?? 0,
                      topicId: int.tryParse(state.uri.queryParameters['topic'] ?? ''),
                    ),
                  ),
                  GoRoute(
                    path: 'calendar',
                    builder: (_, state) => CommunityCalendarScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'events/:event/meetup',
                    builder: (_, state) => CommunityMeetupScreen(slug: state.pathParameters['slug']!, eventId: int.parse(state.pathParameters['event']!)),
                  ),
                  GoRoute(
                    path: 'growth',
                    builder: (_, state) => CommunityGrowthScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'ama',
                    builder: (_, state) => CommunityAmaScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'quiz',
                    builder: (_, state) => CommunityQuizScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'files',
                    builder: (_, state) => CommunityFilesScreen(slug: state.pathParameters['slug']!),
                  ),
                  GoRoute(
                    path: 'wiki',
                    builder: (_, state) => CommunityWikiScreen(slug: state.pathParameters['slug']!),
                    routes: [
                      GoRoute(
                        path: ':page',
                        builder: (_, state) => CommunityWikiScreen(key: ValueKey(state.pathParameters['page']), slug: state.pathParameters['slug']!, page: state.pathParameters['page']),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/photos',
            builder: (_, state) => TabSlot.route(state, '/photos', () => PhotosScreen(key: ValueKey(state.uri.queryParameters['user']), username: state.uri.queryParameters['user'])),
          ),
          GoRoute(
            path: '/screenshots',
            builder: (_, state) => ScreenshotsScreen(
              key: ValueKey(state.uri.query),
              game: state.uri.queryParameters['game'],
              sort: state.uri.queryParameters['sort'],
              page: int.tryParse(state.uri.queryParameters['page'] ?? ''),
            ),
          ),
          GoRoute(
            path: '/albums/:id',
            builder: (_, state) =>
                AlbumScreen(key: ValueKey(state.uri.toString()), id: int.tryParse(state.pathParameters['id']!) ?? 0, openPhoto: int.tryParse(state.uri.queryParameters['photo'] ?? '')),
          ),
          GoRoute(
            path: '/music',
            builder: (_, state) {
              // Аудіозаписи іншого користувача — старий екран; свій розділ — у стилі Apple Music.
              final user = state.uri.queryParameters['user'];
              if (user != null) return MusicScreen(key: ValueKey(user), username: user);
              final tab = MusicHub.tabFor(state.uri.queryParameters['tab']);
              return MusicHub(key: ValueKey('music-$tab'), tab: tab);
            },
            routes: [
              GoRoute(
                path: 'playlists/:id',
                builder: (_, state) => PlaylistScreen(id: int.tryParse(state.pathParameters['id']!) ?? 0),
              ),
              GoRoute(
                path: 'downloads',
                builder: (_, _) => const DownloadsScreen(),
                routes: [
                  GoRoute(
                    path: 'collection',
                    builder: (_, state) => DownloadedCollectionScreen(key: ValueKey(state.uri.toString()), collectionKey: state.uri.queryParameters['key'] ?? ''),
                  ),
                ],
              ),
              GoRoute(
                path: 'new',
                builder: (_, _) => const MusicHub(key: ValueKey('music-new'), tab: 'new'),
              ),
              GoRoute(
                path: 'radio',
                builder: (_, _) => const MusicHub(key: ValueKey('music-radio'), tab: 'radio'),
              ),
              GoRoute(path: 'quiz', builder: (_, _) => const MusicQuizScreen()),
              GoRoute(
                path: 'library',
                builder: (_, _) => const MusicHub(key: ValueKey('music-library'), tab: 'library'),
                routes: [
                  GoRoute(
                    path: ':section',
                    builder: (_, state) => LibrarySectionScreen(key: ValueKey(state.uri.toString()), section: state.pathParameters['section']!),
                  ),
                ],
              ),
              GoRoute(
                path: 'search',
                builder: (_, state) => MusicSearchScreen(initial: state.uri.queryParameters['q'] ?? ''),
              ),
              GoRoute(
                path: 'artist',
                builder: (_, state) => ArtistScreen(key: ValueKey(state.uri.toString()), name: state.uri.queryParameters['name'] ?? ''),
              ),
              GoRoute(
                path: 'album',
                builder: (_, state) => MusicAlbumScreen(key: ValueKey(state.uri.toString()), artist: state.uri.queryParameters['artist'] ?? '', title: state.uri.queryParameters['title'] ?? ''),
              ),
              GoRoute(
                path: 'mix/:key',
                builder: (_, state) => MixScreen(key: ValueKey(state.uri.toString()), mixKey: state.pathParameters['key']!),
              ),
              GoRoute(
                path: 'genre',
                builder: (_, state) => GenreScreen(key: ValueKey(state.uri.toString()), name: state.uri.queryParameters['name'] ?? ''),
              ),
              GoRoute(path: 'charts', builder: (_, _) => const ChartsScreen()),
              GoRoute(path: 'rooms', builder: (_, _) => const ListenRoomsScreen()),
              GoRoute(
                path: 'replay',
                builder: (_, _) => const ReplayScreen(),
                routes: [
                  GoRoute(
                    path: ':year',
                    builder: (_, state) => ReplayScreen(key: ValueKey(state.uri.toString()), year: int.tryParse(state.pathParameters['year']!)),
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/events',
            builder: (_, state) => TabSlot.route(state, '/events', keptTabScreens['/events']!),
            routes: [GoRoute(path: 'releases', builder: (_, _) => const ReleasesScreen())],
          ),
          GoRoute(path: '/moments', builder: (_, state) => TabSlot.route(state, '/moments', keptTabScreens['/moments']!)),
          GoRoute(path: '/media-kit', builder: (_, _) => const MediaKitScreen()),
          GoRoute(
            path: '/phone',
            builder: (_, state) => TabSlot.route(state, '/phone', () => PhoneScreen(key: ValueKey(state.uri.queryParameters['dial']), dial: state.uri.queryParameters['dial'])),
          ),
          GoRoute(path: '/quests', builder: (_, state) => TabSlot.route(state, '/quests', keptTabScreens['/quests']!)),
          GoRoute(path: '/phone-games', builder: (_, _) => const PhoneGamesScreen()),
          GoRoute(path: '/pc', builder: (_, _) => const PcProgramScreen()),
          GoRoute(path: '/discussions/families', builder: (_, _) => const DiscussionsScreen(familyForum: true)),
          GoRoute(path: '/discussions', builder: (_, state) => TabSlot.route(state, '/discussions', keptTabScreens['/discussions']!)),
          GoRoute(path: '/season', builder: (_, _) => const SeasonScreen()),
          GoRoute(path: '/level', builder: (_, _) => const LevelScreen()),
          GoRoute(path: '/rewards', builder: (_, _) => const LoginRewardsScreen()),
          GoRoute(path: '/cards', builder: (_, state) => TabSlot.route(state, '/cards', keptTabScreens['/cards']!)),
          GoRoute(path: '/season-events', builder: (_, _) => const SiteEventScreen()),
          GoRoute(
            path: '/season-events/:slug',
            builder: (_, state) => SiteEventScreen(slug: state.pathParameters['slug']),
          ),
          GoRoute(path: '/streams/live', builder: (_, _) => const LiveNowScreen()),
          GoRoute(path: '/transparency', builder: (_, _) => const TransparencyScreen()),
          GoRoute(path: '/games/steam-import', builder: (_, _) => const SteamImportScreen()),
          GoRoute(path: '/tournaments', builder: (_, _) => const TournamentsScreen()),
          GoRoute(
            path: '/tournaments/:id',
            builder: (_, state) => TournamentScreen(id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(
            path: '/tournaments/:id/players/:entry',
            builder: (_, state) => TournamentPlayerScreen(tournamentId: int.tryParse(state.pathParameters['id']!) ?? 0, entryId: int.tryParse(state.pathParameters['entry']!) ?? 0),
          ),
          GoRoute(path: '/saved', builder: (_, state) => TabSlot.route(state, '/saved', keptTabScreens['/saved']!)),
          GoRoute(path: '/later', builder: (_, _) => const ReadLaterScreen()),
          GoRoute(path: '/archive', builder: (_, _) => const PostArchiveScreen()),
          GoRoute(path: '/today', builder: (_, _) => const TodayScreen()),
          GoRoute(path: '/podcasts', builder: (_, _) => const PodcastsScreen()),
          GoRoute(
            path: '/shows',
            builder: (_, state) => GameCastScreen(key: ValueKey(state.uri.queryParameters['topic']), topic: state.uri.queryParameters['topic']),
          ),
          GoRoute(
            path: '/shows/:id',
            builder: (_, state) => GameCastShowScreen(key: ValueKey(state.pathParameters['id']), id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(
            path: '/recordings/:id',
            builder: (_, state) =>
                RecordingScreen(key: ValueKey(state.pathParameters['id']), id: int.tryParse(state.pathParameters['id']!) ?? 0, at: int.tryParse(state.uri.queryParameters['t'] ?? '')),
          ),
          GoRoute(path: '/livecast', builder: (_, _) => const LiveCastScreen()),
          GoRoute(path: '/livecast/remote', builder: (_, _) => const StudioRemoteScreen()),
          GoRoute(
            path: '/livecast/:id',
            builder: (_, state) => LiveCastShowScreen(key: ValueKey(state.pathParameters['id']), id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(path: '/ideas', builder: (_, _) => const IdeasScreen()),
          GoRoute(
            path: '/series/:id',
            builder: (_, s) => SeriesScreen(id: int.tryParse(s.pathParameters['id'] ?? '') ?? 0),
          ),
          GoRoute(
            path: '/configs',
            builder: (_, s) => ConfigsScreen(game: s.uri.queryParameters['game']),
          ),
          GoRoute(path: '/game-nights', builder: (_, _) => const GameNightsScreen()),
          GoRoute(path: '/journal', builder: (_, _) => const JournalScreen()),
          GoRoute(path: '/memories', builder: (_, _) => const MemoriesScreen()),
          GoRoute(path: '/my-week', builder: (_, _) => const MyWeekScreen()),
          GoRoute(path: '/day-recap', builder: (_, _) => const DayRecapScreen()),
          GoRoute(path: '/day-card', builder: (_, _) => const DayCardScreen()),
          GoRoute(path: '/capsules', builder: (_, _) => const CapsulesScreen()),
          GoRoute(path: '/map', builder: (_, _) => const PlayersMapScreen()),
          GoRoute(
            path: '/journal/:username',
            builder: (_, s) => JournalScreen(key: ValueKey(s.pathParameters['username']), username: s.pathParameters['username']),
          ),
          GoRoute(
            path: '/game-nights/:id',
            builder: (_, s) => GameNightScreen(id: int.tryParse(s.pathParameters['id'] ?? '') ?? 0),
          ),
          GoRoute(
            path: '/duels',
            builder: (_, state) => DuelsScreen(to: state.uri.queryParameters['to']),
          ),
          GoRoute(path: '/tierlists', builder: (_, _) => const TierListsScreen()),
          GoRoute(path: '/tierlists/new', builder: (_, _) => const TierListCreateScreen()),
          GoRoute(
            path: '/tierlists/:id/edit',
            builder: (_, state) => TierListCreateScreen(key: ValueKey('edit-${state.pathParameters['id']}'), id: int.tryParse(state.pathParameters['id']!)),
          ),
          GoRoute(path: '/settings/trash', builder: (_, _) => const TrashScreen()),
          GoRoute(path: '/settings/reports', builder: (_, _) => const MyReportsScreen()),
          GoRoute(path: '/settings/connections', builder: (_, _) => const ConnectionsScreen()),
          GoRoute(path: '/settings/my-look', builder: (_, _) => const MyLookScreen()),
          GoRoute(path: '/settings/household', builder: (_, _) => const HouseholdScreen()),
          GoRoute(path: '/settings/parental', builder: (_, _) => const ParentalScreen()),
          GoRoute(path: '/profile/preview', builder: (_, state) => ProfilePreviewScreen(kind: state.uri.queryParameters['as'] ?? 'member')),
          GoRoute(path: '/settings/privacy-check', builder: (_, _) => const PrivacyCheckScreen()),
          GoRoute(path: '/settings/security-check', builder: (_, _) => const SecurityCheckScreen()),
          GoRoute(path: '/recovery/vouch/:id', builder: (_, state) => RecoveryVouchScreen(id: int.tryParse(state.pathParameters['id'] ?? '') ?? 0)),
          GoRoute(path: '/settings/profile-look', builder: (_, _) => const ProfileLookScreen()),
          GoRoute(path: '/settings/notifications', builder: (_, _) => const NotifyPrefsScreen()),
          GoRoute(path: '/start', builder: (_, _) => const StartScreen()),
          GoRoute(
            path: '/t/:tag',
            builder: (_, state) => TopicScreen(key: ValueKey(state.pathParameters['tag']), tag: state.pathParameters['tag']!),
          ),
          GoRoute(path: '/articles', builder: (_, _) => const ArticlesScreen()),
          GoRoute(path: '/articles/new', builder: (_, _) => const ArticleEditScreen()),
          GoRoute(
            path: '/articles/:slug',
            builder: (_, state) => ArticleScreen(key: ValueKey(state.pathParameters['slug']), slug: state.pathParameters['slug']!),
          ),
          GoRoute(
            path: '/articles/:slug/edit',
            builder: (_, state) => ArticleEditScreen(key: ValueKey('edit-${state.pathParameters['slug']}'), slug: state.pathParameters['slug']),
          ),
          GoRoute(path: '/tools/nicknames', builder: (_, _) => const NicknamesScreen()),
          GoRoute(path: '/memes/new', builder: (_, _) => const MemeScreen()),
          GoRoute(path: '/settings/links', builder: (_, _) => const BioLinksScreen()),
          GoRoute(path: '/settings/social', builder: (_, _) => const SocialSettingsScreen()),
          GoRoute(path: '/settings/subscriptions', builder: (_, _) => const AuthorTiersScreen()),
          GoRoute(path: '/settings/stream-schedule', builder: (_, _) => const StreamScheduleScreen()),
          GoRoute(path: '/me/author-stats', builder: (_, _) => const AuthorStatsScreen()),
          GoRoute(path: '/settings/connected-apps', builder: (_, _) => const ConnectedAppsScreen()),
          GoRoute(path: '/bots', builder: (_, _) => const BotCatalogScreen()),
          GoRoute(path: '/bots/:client/install', builder: (_, state) => BotInstallScreen(client: state.pathParameters['client']!, permissions: state.uri.queryParameters['permissions'])),
          GoRoute(path: '/authenticator', builder: (_, _) => const AuthenticatorScreen()),
          GoRoute(path: '/settings/app-lock', builder: (_, _) => const AppLockSettingsScreen()),
          GoRoute(path: '/settings/storage', builder: (_, _) => const StorageScreen()),
          GoRoute(path: '/settings/account-type', builder: (_, _) => const AccountTypeScreen()),
          GoRoute(path: '/settings/pixel-avatar', builder: (_, _) => const PixelAvatarScreen()),
          GoRoute(
            path: '/tierlists/:id',
            builder: (_, state) => TierListScreen(key: ValueKey(state.pathParameters['id']), id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(
            path: '/podcasts/:id',
            builder: (_, state) => PodcastScreen(key: ValueKey(state.pathParameters['id']), id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(path: '/keyword-alerts', builder: (_, _) => const KeywordAlertsScreen()),
          GoRoute(path: '/help', builder: (_, _) => const HelpScreen()),
          GoRoute(path: '/status', builder: (_, _) => const StatusScreen()),
          GoRoute(path: '/alerts', builder: (_, _) => const AlertsScreen()),
          GoRoute(
            path: '/help/:category',
            builder: (_, state) => HelpCategoryScreen(key: ValueKey(state.pathParameters['category']), slug: state.pathParameters['category']!),
          ),
          GoRoute(
            path: '/help/:category/:article',
            builder: (_, state) => HelpArticleScreen(key: ValueKey(state.uri.path), category: state.pathParameters['category']!, slug: state.pathParameters['article']!),
          ),
          GoRoute(
            path: '/support',
            // Від помічника: звернення відкривається одразу з темою й розділом.
            builder: (_, state) => SupportScreen(category: state.uri.queryParameters['category'], subject: state.uri.queryParameters['subject']),
          ),
          GoRoute(
            path: '/support/:id',
            builder: (_, state) => SupportTicketScreen(key: ValueKey(state.pathParameters['id']), id: int.tryParse(state.pathParameters['id']!) ?? 0),
          ),
          GoRoute(path: '/drafts', builder: (_, _) => const DraftsScreen()),
          GoRoute(path: '/starred', builder: (_, _) => const SavedMessagesScreen()),
          GoRoute(path: '/invite', builder: (_, _) => const InviteScreen()),
          GoRoute(
            path: '/join/:token',
            builder: (_, state) => JoinInviteScreen(key: ValueKey(state.pathParameters['token']), token: state.pathParameters['token']!),
          ),
          GoRoute(path: '/playing', builder: (_, _) => const PlayingSettingsScreen()),
          GoRoute(
            path: '/listen/:code',
            builder: (_, state) => ListenScreen(key: ValueKey(state.pathParameters['code']), code: state.pathParameters['code']!),
          ),
          GoRoute(
            path: '/families',
            builder: (_, state) => TabSlot.route(state, '/families', keptTabScreens['/families']!),
            routes: [
              GoRoute(
                path: 'create',
                builder: (_, state) => CreateFamilyScreen(server: state.uri.queryParameters['server']),
              ),
              GoRoute(
                path: ':slug',
                builder: (_, state) => FamilyScreen(key: ValueKey(state.uri.toString()), slug: state.pathParameters['slug']!, tab: state.uri.queryParameters['tab'], mark: int.tryParse(state.uri.queryParameters['mark'] ?? '')),
              ),
            ],
          ),
          GoRoute(
            path: '/servers',
            builder: (_, state) => TabSlot.route(state, '/servers', keptTabScreens['/servers']!),
            routes: [
              GoRoute(
                path: 'compare',
                builder: (_, state) => ServerCompareScreen(a: state.uri.queryParameters['a'], b: state.uri.queryParameters['b']),
              ),
              GoRoute(path: 'seek', builder: (_, _) => const ServerSeekScreen()),
              GoRoute(
                path: ':slug',
                builder: (_, state) => ServerScreen(slug: state.pathParameters['slug']!),
              ),
              GoRoute(
                path: ':slug/manage',
                builder: (_, state) => ServerManageScreen(slug: state.pathParameters['slug']!, tab: state.uri.queryParameters['tab']),
              ),
            ],
          ),
          GoRoute(path: '/party', builder: (_, state) => TabSlot.route(state, '/party', keptTabScreens['/party']!)),
          GoRoute(path: '/party/match', builder: (_, _) => const TeammatesScreen()),
          GoRoute(path: '/party/hub', builder: (_, _) => const PartyHubScreen()),
          GoRoute(path: '/party/recruits', builder: (_, _) => const RecruitsScreen()),
          GoRoute(
            path: '/party/boards/:id',
            builder: (_, state) => TacticBoardScreen(key: ValueKey('board-${state.pathParameters['id']}'), id: state.pathParameters['id']!),
          ),
          GoRoute(
            path: '/pp/:code',
            builder: (_, state) => PartyPassScreen(code: state.pathParameters['code']!),
          ),
          GoRoute(
            path: '/party/:id',
            builder: (_, state) => PartyScreen(key: ValueKey(state.pathParameters['id']), id: state.pathParameters['id']!),
          ),
          GoRoute(
            path: '/characters/create',
            builder: (_, state) => CharacterEditScreen(server: state.uri.queryParameters['server']),
          ),
          GoRoute(
            path: '/characters/:id',
            builder: (_, state) => CharacterScreen(key: ValueKey(state.pathParameters['id']), id: state.pathParameters['id']!),
          ),
          GoRoute(
            path: '/characters/:id/edit',
            builder: (_, state) => CharacterEditScreen(id: state.pathParameters['id']),
          ),
          GoRoute(
            path: '/games',
            builder: (_, state) => TabSlot.route(state, '/games', keptTabScreens['/games']!),
            routes: [
              // Перед :slug — щоб «deals» і «backlog» не сприймались як гра.
              GoRoute(path: 'deals', builder: (_, _) => const DealsScreen()),
              GoRoute(path: 'news', builder: (_, _) => const MyGameNewsScreen()),
              GoRoute(path: 'trivia', builder: (_, _) => const TriviaScreen()),
              GoRoute(path: 'trailers', builder: (_, _) => const TrailersScreen()),
              GoRoute(
                path: 'awards',
                builder: (_, _) => const AwardsScreen(),
                routes: [
                  GoRoute(
                    path: ':year',
                    builder: (_, state) => AwardsScreen(key: ValueKey(state.pathParameters['year']), year: int.tryParse(state.pathParameters['year'] ?? '')),
                  ),
                ],
              ),
              GoRoute(
                path: 'backlog',
                builder: (_, _) => const BacklogScreen(),
                routes: [
                  GoRoute(
                    path: ':username',
                    builder: (_, state) => BacklogScreen(key: ValueKey(state.pathParameters['username']), username: state.pathParameters['username']),
                  ),
                ],
              ),
              GoRoute(
                path: ':slug',
                builder: (_, state) => GameScreen(key: ValueKey(state.pathParameters['slug']), slug: state.pathParameters['slug']!),
                routes: [
                  GoRoute(
                    path: 'guides',
                    builder: (_, state) => GameGuidesScreen(key: ValueKey(state.pathParameters['slug']), slug: state.pathParameters['slug']!),
                    routes: [
                      GoRoute(
                        path: ':id',
                        builder: (_, state) => GameGuideScreen(
                          key: ValueKey('${state.pathParameters['slug']}/${state.pathParameters['id']}'),
                          slug: state.pathParameters['slug']!,
                          id: int.tryParse(state.pathParameters['id'] ?? '') ?? 0,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          GoRoute(
            path: '/clans',
            builder: (_, state) => TabSlot.route(state, '/clans', () => ClansScreen(game: state.uri.queryParameters['game'])),
            routes: [
              GoRoute(
                path: 'create',
                builder: (_, state) => ClanCreateScreen(game: state.uri.queryParameters['game']),
              ),
              GoRoute(path: 'following', builder: (_, _) => const ClansFollowingScreen()),
              GoRoute(
                path: 'league',
                builder: (_, state) => ClanLeagueScreen(season: int.tryParse(state.uri.queryParameters['season'] ?? '')),
              ),
              GoRoute(
                path: ':slug',
                builder: (_, state) => ClanScreen(key: ValueKey(state.pathParameters['slug']), slug: state.pathParameters['slug']!, tab: state.uri.queryParameters['tab']),
              ),
            ],
          ),
          GoRoute(path: '/leader', builder: (_, _) => const LeaderScreen()),
          GoRoute(path: '/hall-of-fame', builder: (_, _) => const HallOfFameScreen()),
          // Адмінка: права перевіряє сервер, тут лише не показуємо порожніх екранів стороннім.
          GoRoute(
            path: '/admin',
            redirect: (_, _) => session.isStaff ? null : '/feed',
            builder: (_, _) => const AdminScreen(),
            routes: [
              GoRoute(path: 'moderation', builder: (_, state) => AdminModerationScreen(tab: state.uri.queryParameters['tab'])),
              GoRoute(path: 'users', builder: (_, _) => const AdminUsersScreen()),
              GoRoute(path: 'verification', builder: (_, _) => const AdminVerificationScreen()),
              GoRoute(path: 'posts', builder: (_, _) => const AdminPostsScreen()),
              GoRoute(path: 'system', builder: (_, _) => const AdminSystemScreen()),
              GoRoute(
                path: 'support',
                builder: (_, _) => const AdminSupportScreen(),
                routes: [GoRoute(path: ':id', builder: (_, state) => AdminTicketScreen(id: int.tryParse(state.pathParameters['id'] ?? '') ?? 0))],
              ),
            ],
          ),
          GoRoute(path: '/my-center', builder: (_, _) => MyCenterScreen(session: session)),
          GoRoute(path: '/notifications', builder: (_, _) => const NotificationsScreen()),
          GoRoute(
            path: '/settings',
            redirect: (_, state) => state.uri.queryParameters['tab'] == 'profile' ? '/profile/edit' : null,
            builder: (_, state) => SettingsScreen(initialTab: state.uri.queryParameters['tab']),
          ),
        ],
      ),
    ],
  );
  String? counted;
  router.routerDelegate.addListener(() {
    if (overlay != null) return;
    final path = router.routerDelegate.currentConfiguration.uri.path;
    if (path == counted) return;
    counted = path;
    unawaited(QuickActions.opened(session, path));
  });
  router.routerDelegate.addListener(() => Api.screen = router.routerDelegate.currentConfiguration.uri.pathSegments.firstOrNull ?? '');
  return router;
}

class _Lost extends StatelessWidget {
  const _Lost({required this.onHome});
  final VoidCallback onHome;

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.viewPaddingOf(context).top;
    return Stage(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: Padding(
          padding: EdgeInsets.fromLTRB(24, (top == 0 ? 28 : top) + 12, 24, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(tr('Сторінку не знайдено'), style: unbounded.copyWith(fontSize: 26)),
              const SizedBox(height: 8),
              Text(
                tr('Це посилання не веде на розділ GameCon.'),
                style: body(14, color: muted),
              ),
              const SizedBox(height: 20),
              PrimaryButton(label: tr('На головну'), onPressed: onHome),
            ],
          ),
        ),
      ),
    );
  }
}

class GameConApp extends StatelessWidget {
  const GameConApp({required this.router, required this.session, this.overlay = false, super.key});
  final GoRouter router;
  final Session session;

  /// В ігровому оверлеї: без заставки й «струснути — баг-репорт» (телефон трясеться в грі).
  final bool overlay;

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'GameCon',
      debugShowCheckedModeBanner: false,
      theme: gameConTheme(),
      // Календар, годинник і системні підписи — мовою застосунку.
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      supportedLocales: [for (final code in kMaterialSupportedLanguages) Locale(code)],
      locale: Locale(I18n.locale.split('-').first),
      scrollBehavior: const ArcticScrollBehavior(),
      routerConfig: router,
      builder: (context, child) {
        // Струснули телефон — баг-репорт зі знімком екрана (№286).
        final page = child ?? const SizedBox.shrink();
        final app = overlay
            ? AppLockGate(child: page)
            : BootSplash(
                child: AppLockGate(
                  child: ShakeToReport(router: router, child: page),
                ),
              );
        return ListenableBuilder(
          listenable: session,
          builder: (context, _) {
            final mq = MediaQuery.of(context);
            // Режим «Простий» (№280, той самий, що на сайті): крупніший текст і без анімацій.
            final simple = session.me?['simple_ui'] == true;
            // Вигляд режиму (група 1): «Мінімал» без анімацій.
            final still = (session.me?['mode_look'] as Map?)?['motion'] == false;
            return MediaQuery(
              // Розмір — той, що людина вибрала в телефоні, лише щільніший за типовий Android.
              data: mq.copyWith(textScaler: DenseTextScaler(mq.textScaler, simple ? 1.0 : 0.88), disableAnimations: simple || still || mq.disableAnimations),
              child: overlay ? app : CallPipFrame(child: app),
            );
          },
        );
      },
    );
  }
}
