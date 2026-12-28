import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'kept_tabs.dart';
import 'tab_screens.dart';
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'account.dart';
import 'achievement_moment.dart';
import 'chat_reminders.dart';
import 'chrome.dart';
import 'connect.dart';
import 'alert_widget.dart';
import 'color_vision.dart';
import 'api.dart';
import 'app_login.dart' show appLoginIdFrom;
import 'family_widget.dart';
import 'offline.dart';
import 'pulse_widget.dart';
import 'seasonal.dart';
import 'player_view.dart';
import 'quick_actions.dart';
import 'share_in.dart';
import 'state.dart';
import 'backgrounds.dart';
import 'skeletons.dart';
import 'pause.dart';
import 'theme.dart';
import 'call_stage.dart';
import 'voice_live.dart';
import 'voice_room.dart';
import 'rail.dart';
import 'wear.dart';
import 'ui/thumb_bar.dart';
import 'widgets.dart';
import 'window_mode.dart';
import 'i18n.dart';
import 'web_links.dart';
import 'package:url_launcher/url_launcher.dart';
import 'ui/big_text.dart';

/// Переводить посилання сайту (`/f/black`, `/c/clan`, `/tonny.morales`) у маршрути застосунку.
String appPathFor(String? sitePath) {
  final raw = text(sitePath);
  if (raw == null) return '/feed';
  final uri = Uri.tryParse(raw);
  final path = uri?.path ?? raw;
  final query = uri != null && uri.hasQuery ? '?${uri.query}' : '';
  final parts = path.split('/').where((p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return '/feed';
  final head = parts.first;
  String rest(int from) => parts.length > from ? parts[from] : '';
  switch (head) {
    case 'f':
      final tab = rest(2);
      final mark = tab == 'map' ? int.tryParse(uri?.queryParameters['mark'] ?? '') : null;
      return '/families/${rest(1)}${tab.isEmpty ? '' : '?tab=$tab'}${mark == null ? '' : '&mark=$mark'}';
    case 'c':
      final sub = rest(2);
      if (sub == 'channels' && int.tryParse(rest(3)) != null) return '/communities/${rest(1)}/channels/${rest(3)}$query';
      if (sub == 'wiki') return '/communities/${rest(1)}/wiki${parts.length > 3 ? '/${rest(3)}' : ''}';
      return '/communities/${rest(1)}${['members', 'settings', 'photos', 'channels', 'calendar', 'log'].contains(sub) ? '/$sub' : ''}${sub == 'members' ? query : ''}';
    case 'messages':
      if (rest(1) == 'saved') return '/starred';
      return parts.length > 1 && int.tryParse(rest(1)) != null ? '/messages/${rest(1)}$query' : '/messages';
    case 'posts':
      return rest(1) == 'drafts' ? '/drafts' : '/posts/${rest(1)}';
    case 'phone':
      return '/phone$query';
    case 'moments':
    case 'quests':
    case 'season':
    case 'level':
    case 'rewards':
    case 'cards':
    case 'transparency':
    case 'wrapped':
    case 'saved':
    case 'invite':
    case 'later':
    case 'archive':
    case 'today':
    case 'alerts':
    case 'playing':
      return '/$head';
    case 'help':
      return path;
    case 'admin':
      // Чого немає в застосунку, те відкриває огляд адмінки.
      if (rest(1) == 'support' && int.tryParse(rest(2)) != null) return '/admin/support/${rest(2)}';
      return const ['moderation', 'users', 'verification', 'posts', 'system', 'support'].contains(rest(1)) ? '/admin/${rest(1)}' : '/admin';
    case 'season-events':
      return parts.length > 1 ? '/season-events/${rest(1)}' : '/season-events';
    case 'streams':
      return rest(1) == 'live' ? '/streams/live' : '/feed';
    case 'podcasts':
      return parts.length > 1 ? '/podcasts/${rest(1)}' : '/podcasts';
    case 'shows':
      return parts.length > 1 && RegExp(r'^\d+$').hasMatch(parts[1]) ? '/shows/${parts[1]}' : '/shows$query';
    case 'livecast':
      return parts.length > 1 && RegExp(r'^\d+$').hasMatch(parts[1]) ? '/livecast/${parts[1]}' : '/livecast';
    case 'ideas':
      return '/ideas';
    case 'status':
      return '/status';
    case 'memories':
      return '/memories';
    case 'map':
      return '/map';
    case 'journal':
      return parts.length > 1 ? '/journal/${rest(1)}' : '/journal';
    case 'series':
      return parts.length > 1 && RegExp(r'^\d+$').hasMatch(parts[1]) ? '/series/${parts[1]}' : '/feed';
    case 'configs':
      return '/configs$query';
    case 'game-nights':
      return parts.length > 1 && RegExp(r'^\d+$').hasMatch(parts[1]) ? '/game-nights/${parts[1]}' : '/game-nights';
    case 'duels':
      return '/duels';
    case 't':
      return parts.length > 1 ? '/t/${rest(1)}' : '/feed';
    case 'articles':
      return parts.length > 1 ? '/articles/${rest(1)}' : '/articles';
    case 'tools':
      return '/tools/nicknames';
    case 'memes':
      return '/memes/new';
    case 'tierlists':
      return parts.length > 1 && RegExp(r'^\d+$').hasMatch(parts[1]) ? '/tierlists/${parts[1]}' : '/tierlists';
    case 'support':
      return parts.length > 1 ? '/support/${rest(1)}' : '/support$query';
    case 'join':
      return '/join/${rest(1)}';
    case 'app-login':
      return '/app-login/${rest(1)}';
    case 'albums':
      return '/albums/${rest(1)}$query';
    case 'photos':
      return parts.length > 2 && rest(1) == 'u' ? '/photos?user=${rest(2)}' : '/photos';
    case 'screenshots':
      return '$path$query';
    case 'music':
      if (rest(1) == 'u' && parts.length > 2) return '/music?user=${rest(2)}';
      if (rest(1) == 'playlists' && parts.length > 2) return '/music/playlists/${rest(2)}';
      // Розділ у стилі Apple Music: ті самі шляхи, що на сайті.
      if (const {'new', 'radio', 'library', 'search', 'artist', 'album', 'mix', 'genre', 'charts', 'replay', 'rooms', 'quiz'}.contains(rest(1)) && parts.length <= 3) return '$path$query';
      // Старі вкладки ?tab=… ведуть у нові розділи (як OLD_TABS у MusicHubController).
      return switch (uri?.queryParameters['tab']) {
        'mine' => '/music/library/songs',
        'playlists' => '/music/library/playlists',
        'spotify' => '/music/library/spotify',
        'discover' => '/music/new',
        _ => '/music',
      };
    case 'cinema':
      return '/feed';
    case 'families':
      return rest(1) == 'create' ? '/families/create' : '/families';
    case 'watch':
      return '/feed';
    case 'listen':
      return '/listen/${rest(1)}';
    case 'events':
      return rest(1) == 'releases' ? '/events/releases' : '/events';
    case 'games' when rest(1) == 'steam-import':
      return '/games/steam-import';
    case 'games' when rest(1) == 'backlog' || rest(1) == 'deals':
      return path;
    case 'games' when rest(2) == 'guides':
      return path;
    case 'games':
    case 'clans':
      return parts.length > 2 && rest(1) != 'create' ? '/$head/${rest(1)}' : '$path$query';
    case 'party':
    case 'characters':
      return path;
    case 'tournaments':
      return parts.length > 1 ? '/tournaments/${rest(1)}' : '/tournaments';
    case 'servers':
    case 'communities':
    case 'friends':
    case 'people':
    case 'notifications':
    case 'feed':
      return '$path$query';
    case 'me':
      return rest(1) == 'author-stats' ? '/me/author-stats' : '/feed';
    case 'settings':
      if (['links', 'account-type', 'pixel-avatar', 'subscriptions', 'stream-schedule', 'reports'].contains(rest(1))) return '/settings/${rest(1)}';
      return rest(1) == 'keyword-alerts' ? '/keyword-alerts' : '/settings';
    case 'id':
      return '/feed';
    default:
      return rest(1) == 'card' ? '/u/$head/card' : '/u/$head';
  }
}

class AppShell extends StatefulWidget {
  const AppShell({required this.session, required this.player, required this.child, super.key});
  final Session session;
  final TrackPlayer player;
  final Widget child;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends SafeState<AppShell> {

  @override
  void initState() {
    super.initState();
    widget.session.addListener(_onSession);
    ShareIn.instance.addListener(_onShare);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _onSession();
      _onShare();
      // Новачок — спершу перші кроки (режим, ігри), як на сайті.
      if (mounted && text(widget.session.me?['onboarding']) != null) {
        context.go('/start');
      } else if (mounted && widget.session.me != null && !isWearFormFactor(context)) {
        showWhatsNew(context, widget.session.prefs);
      }
    });
  }

  @override
  void dispose() {
    widget.session.removeListener(_onSession);
    ShareIn.instance.removeListener(_onShare);
    super.dispose();
  }

  /// Надіслали з іншого застосунку: бесіду вже вибрано в системному меню — одразу туди, інакше — екран вибору.
  void _onShare() {
    final share = ShareIn.instance.pending;
    if (!mounted || share == null || widget.session.token == null || widget.session.embedded) return;
    if (share.chat case final chat?) {
      ShareIn.instance
        ..done()
        ..toChat(chat, share);
      // Бесіда може бути вже відкрита: новий екран забере надіслане.
      context.go('/feed');
      context.push('/messages/$chat');
    } else {
      context.push('/share-in');
    }
  }

  void _onSession() {
    final uri = widget.session.handoff;
    if (!mounted || uri == null) return;
    // Натискання на віджет «Моя сім'я» — відкриваємо сім'ю.
    // Вхід на сайт через застосунок: gamecon://app-login/{id}. Без акаунта посилання чекає входу.
    final login = appLoginIdFrom(uri);
    if (login != null) {
      widget.session.consumeLink();
      context.push('/app-login/$login');
      return;
    }
    // Ярлик іконки «Я в укритті»: ставимо статус і показуємо тривоги.
    if (uri.host == 'widget' && uri.path == '/shelter') {
      widget.session.consumeLink();
      unawaited(AlertWidget.shelter(widget.session.api, true)
          .then((_) => mounted ? toast(context, tr('Статус «В укритті» встановлено.')) : null, onError: (_) => null));
      context.push('/alerts');
      return;
    }
    // Ярлики іконки: «Хочу грати», «Звіт», «Камера в пост».
    if (uri.host == 'widget' && uri.path == '/ready') {
      widget.session.consumeLink();
      unawaited(widget.session.api.put(Api.site('/ready'), {'minutes': 60})
          .then((_) => mounted ? toast(context, tr('Ви готові грати — друзі бачать це годину.')) : null, onError: (_) => null));
      context.push('/party');
      return;
    }
    if (uri.host == 'widget' && uri.path == '/report') {
      widget.session.consumeLink();
      final slug = FamilyWidget.chosenFamily(widget.session.prefs);
      context.push(slug == null || slug.isEmpty ? '/families' : '/families/$slug?tab=reports');
      return;
    }
    // Швидка дія з розділом. Вимкнений відтоді розділ не відкриваємо.
    if (uri.host == 'widget' && uri.path == '/open') {
      widget.session.consumeLink();
      if (QuickActions.routeFor(widget.session, uri) case final path?) context.push(path);
      return;
    }
    // Ярлик бесіди на іконці застосунку.
    if (uri.host == 'widget' && uri.path == '/chat') {
      widget.session.consumeLink();
      if (int.tryParse(uri.queryParameters['id'] ?? '') case final id?) context.push('/messages/$id');
      return;
    }
    if (uri.host == 'widget' && uri.path == '/camera-post') {
      widget.session.consumeLink();
      context.push('/post/camera');
      return;
    }
    final fromWidget = FamilyWidget.routeFor(uri) ?? PulseWidget.routeFor(uri);
    if (fromWidget != null) {
      widget.session.consumeLink();
      context.push(fromWidget);
      return;
    }
    // Посилання сайту (https://gamecon.online/…): той самий екран тут, інакше — сторінка у вбудованому браузері.
    if (siteLinkPath(uri) != null) {
      widget.session.consumeLink();
      final route = appRouteForSiteLink(GoRouter.of(context), uri);
      if (route != null) {
        context.push(route);
      } else {
        unawaited(launchUrl(uri, mode: LaunchMode.inAppBrowserView));
      }
      return;
    }
    if (uri.host != 'spotify') return;
    widget.session.consumeLink();
    final failed = uri.queryParameters['error'];
    final ok = failed == null || failed.isEmpty;
    toast(context, ok ? tr('Spotify підключено.') : tr('Spotify не підключився.'));
    if (ok) widget.session.noteSpotify();
  }

  @override
  Widget build(BuildContext context) {
    // Wear OS / малий круглий екран — компаньйон замість повної оболонки.
    if (isWearFormFactor(context)) {
      Api.device = 'watch';
      return AppScope(
        session: widget.session,
        player: widget.player,
        child: WearHome(key: ValueKey(widget.session.myId), session: widget.session),
      );
    }
    final uri = GoRouterState.of(context).uri;
    final path = uri.path;
    // «Музика» — у тій самій оболонці, що й сайт: TopBar + IslandNav; розділи — пігулками в контенті.
    final inMusic = isMusicSection(uri);
    final topInset = MediaQuery.viewPaddingOf(context).top;
    final chatOpen = RegExp(r'^/messages/\d+').hasMatch(path);
    return AppScope(
      session: widget.session,
      player: widget.player,
      child: AchievementWatch(session: widget.session, child: Stage(
        child: ListenableBuilder(
          listenable: Listenable.merge([widget.player, widget.session, VoiceCall.instance, ?GameConnect.instance]),
          builder: (context, _) {
            final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
            final thumb = ThumbBar.paths.contains(path) && ThumbBar.onPhone(context) && widget.session.thumbSide != ThumbSide.off;
            final hideChrome = (chatOpen || thumb) && keyboard;
            // GameCon Connect: музика грає на іншому пристрої — міні-плеєр керує ним.
            final connect = GameConnect.instance;
            final remote = connect?.remote;
            final playing = (widget.player.current != null || remote != null) && !hideChrome && !widget.player.covered;
            final Widget mini = remote != null ? RemoteMiniPlayer(connect: connect!, device: remote) : (playing ? MiniPlayer(player: widget.player) : const SizedBox.shrink());
            // Широкий екран (планшет): як сайт на комп'ютері — шапка на всю ширину, ліворуч список розділів.
            // Телефон і вертикальний планшет: як сайт на телефоні — шапка й острів-меню внизу.
            final screen = MediaQuery.sizeOf(context);
            final wide = useSideNavigation(screen.width, widget.session.singleWindow);
            final tabletPortrait = !wide && screen.shortestSide >= 600;
            final contentWidth = wide ? tabletContentWidth : tabletPortraitWidth;
            final systemBottom = MediaQuery.viewPaddingOf(context).bottom;
            final inCall = VoiceCall.instance.active && !hideChrome;
            // Нижня панель — острів; плеєр і голосова кімната завжди над нею.
            final bottomBar = !hideChrome && !wide;
            final bottom = hideChrome ? 0.0 : systemBottom + (bottomBar ? islandExtent : 8) + (playing ? miniPlayerExtent : 0) + (inCall ? voiceBarExtent : 0);
            final contentLeft = wide ? sideNavWidth + 28 : 0.0;
            // Великий планшет (1280+ dp): третя колонка праворуч — друзі онлайн і бесіди.
            // Чати на планшеті й так у дві панелі — права колонка там зайва.
            final inChats = path.startsWith('/messages');
            final rail = wide && screen.width >= railScreenWidth && !inMusic && !inChats && !hideChrome;
            final contentRight = rail ? railWidth + 28 : (wide ? 16.0 : 0.0);
            // Сезон із профілю (App\Support\Seasons): прикраси тла, вмісту, шапки й аватарів.
            final season = text(widget.session.me?['season']);
            // Режим для дальтоників (me.prefs.color_vision) — до того, як збудуються екрани.
            final cvd = text((widget.session.me?['prefs'] as Map?)?['color_vision']) ?? 'none';
            if (colorVisionModes.contains(cvd)) colorVision = cvd;
            if (currentSeason.value != season) WidgetsBinding.instance.addPostFrameCallback((_) => currentSeason.value = season);
            // Новий акаунт — ті самі маршрути, але екрани з нуля (стрічка, чати, лічильники).
            // Закріплені вкладки доку зберігають стан (KeptTabs): повернення — миттєве, з тією ж прокруткою.
            final page = KeyedSubtree(
              key: ValueKey(widget.session.shellEpoch),
              child: KeptTabs(location: uri, tabs: widget.session.navTabs, screens: keptTabScreens, child: widget.child),
            );
            return ShellChrome(
              bottom: bottom,
              child: Scaffold(
                backgroundColor: Colors.transparent,
                resizeToAvoidBottomInset: true,
                // Усі скляні панелі екрана (шапка, док, плеєр, кнопки) — один спільний прохід розмиття
                // на GPU (BackdropGroup + BackdropFilter.grouped): 60/120 FPS на скролі.
                body: BackdropGroup(
                  child: Stack(
                  children: [
                    // Фон, обраний у Налаштування → Вигляд (або фірмовий з Адмінка → Дизайн).
                    Positioned.fill(child: UserBackdrop(session: widget.session, path: path)),
                    Positioned.fill(child: SeasonBackdrop(season: season)),
                    // Сніг, листя, кажани — під вмістом: скло карток м'яко їх розмиває.
                    Positioned.fill(child: SeasonOverlay(season: season)),
                    // Вогники, гірлянда й стрічка — теж за шапкою й картками: декор не закриває вмісту.
                    Positioned.fill(child: SeasonHeader(season: season, headerBottom: topInset + siteBarHeight)),
                    // Keep both scrollable panes and fixed controls outside the header.
                    Positioned.fill(
                      top: topInset + siteBarHeight + 4,
                      left: contentLeft,
                      right: contentRight,
                      child: ClipRect(
                        child: MediaQuery.removeViewPadding(
                          context: context,
                          removeTop: true,
                          child: Center(
                            child: ConstrainedBox(
                              // Чати займають усю ширину: є місце для двох панелей.
                              constraints: BoxConstraints(maxWidth: (wide || tabletPortrait) && !inChats ? contentWidth : double.infinity),
                              child: SizedBox.expand(child: page),
                            ),
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      top: 0,
                      left: 0,
                      right: 0,
                      child: GlassSurface(
                        radius: 0,
                        panel: true,
                        child: TopBar(session: widget.session, player: widget.player, wide: wide, topInset: topInset),
                      ),
                    ),
                    // Без мережі: «показуємо збережене», скільки чекає в черзі.
                    Positioned(top: topInset + siteBarHeight + 6, left: 0, right: 0, child: const Center(child: Column(mainAxisSize: MainAxisSize.min, children: [OfflinePill(), UpdateNoticePill()]))),
                    if (rail)
                      Positioned(
                        top: topInset + siteBarHeight + 10,
                        right: 12,
                        bottom: systemBottom + 8 + (playing ? miniPlayerExtent : 0),
                        width: railWidth,
                        child: RailPanel(session: widget.session),
                      ),
                    if (wide)
                      Positioned(
                        top: topInset + siteBarHeight + 10,
                        left: 12,
                        bottom: systemBottom + 8,
                        width: sideNavWidth,
                        child: SideList(session: widget.session, path: path),
                      ),
                    if (!hideChrome)
                      Positioned(
                        left: contentLeft,
                        right: contentRight,
                        bottom: bottomBar ? systemBottom + islandExtent : 0,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // Розмова в голосовій кімнаті — над плеєром, на всіх екранах.
                            if (!inCall && !widget.session.embedded)
                              Padding(
                                padding: EdgeInsets.only(bottom: !bottomBar && !playing ? systemBottom + 8 : 0),
                                child: Center(child: ConstrainedBox(constraints: BoxConstraints(maxWidth: wide || tabletPortrait ? contentWidth : double.infinity), child: const CallElsewhereBar())),
                              ),
                            if (inCall) const VoiceCaptionsOverlay(),
                            if (inCall)
                              Padding(
                                padding: EdgeInsets.only(bottom: !bottomBar && !playing ? systemBottom + 8 : 0),
                                child: Center(child: ConstrainedBox(constraints: BoxConstraints(maxWidth: wide || tabletPortrait ? contentWidth : double.infinity), child: VoiceBar())),
                              ),
                            if (playing && wide && !bottomBar)
                              Padding(
                                padding: EdgeInsets.only(bottom: systemBottom + 8),
                                child: Center(child: ConstrainedBox(constraints: BoxConstraints(maxWidth: contentWidth), child: mini)),
                              )
                            else if (playing && (wide || tabletPortrait))
                              Center(child: ConstrainedBox(constraints: BoxConstraints(maxWidth: contentWidth), child: mini))
                            else if (playing)
                              mini,
                          ],
                        ),
                      ),
                    // Відеодзвінок / демонстрація екрана поверх контенту.
                    if (inCall) const CallStage(),
                    // Острів — поверх усього, щоб розгорнуте меню й затемнення накривали екран.
                    if (!wide && !hideChrome) Positioned.fill(child: IslandNav(session: widget.session, path: path)),
                  ],
                ),
                ),
              ),
            );
          },
        ),
      )),
    );
  }
}

final _noticeKinds = <String, (IconData, Color)>{
  'post_like': (LucideIcons.heart, Color(0xFFF43F5E)),
  'post_comment': (LucideIcons.messageCircle, neonBlue),
  'comment_reply': (LucideIcons.messageCircle, neonBlue),
  'wall_post': (LucideIcons.squarePen, violet),
  'friend_request': (LucideIcons.userRoundPlus, Color(0xFF10B981)),
  'friend_accepted': (LucideIcons.userRoundCheck, Color(0xFF10B981)),
  'community_request': (LucideIcons.shield, indigo),
  'community_approved': (LucideIcons.shieldCheck, indigo),
  'photo_like': (LucideIcons.heart, Color(0xFFF43F5E)),
  'photo_comment': (LucideIcons.image, Color(0xFF38BDF8)),
  'family_application': (LucideIcons.userRoundPlus, Color(0xFFF59E0B)),
  'family_accepted': (LucideIcons.crown, Color(0xFFF59E0B)),
  'family_report': (LucideIcons.clipboardCheck, Color(0xFFF59E0B)),
  'family_review': (LucideIcons.clipboardCheck, Color(0xFF10B981)),
  'family_cashout': (LucideIcons.wallet, Color(0xFF10B981)),
  'family_bank': (LucideIcons.wallet, Color(0xFF10B981)),
  'family_sanction': (LucideIcons.gavel, Color(0xFFF43F5E)),
  'family_kicked': (LucideIcons.gavel, Color(0xFFF43F5E)),
  'family_warehouse': (LucideIcons.package, Color(0xFFF43F5E)),
  'family_event': (LucideIcons.calendarDays, indigo),
};

(IconData, Color) noticeKind(String kind) =>
    _noticeKinds[kind] ?? (kind.startsWith('family_') ? (LucideIcons.crown, Color(0xFFF59E0B)) : (LucideIcons.bell, primary));

/// Панель сповіщень (на телефоні сайт показує її на всю ширину під шапкою).
Future<void> showNotifications(BuildContext context, Session session) {
  return showGcSheet<void>(
    context,
    title: tr('Сповіщення'),
    height: MediaQuery.sizeOf(context).height * 0.78,
    builder: (sheet) => Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
        child: ListenableBuilder(listenable: session, builder: (_, _) => PausePicker(session: session)),
      ),
      Expanded(
        child: NotificationsList(session: session, onOpen: (path) {
          Navigator.pop(sheet);
          context.push(appPathFor(path));
        }),
      ),
    ]),
  );
}

class NotificationsList extends StatefulWidget {
  const NotificationsList({required this.session, required this.onOpen, this.filters = false, super.key});
  final Session session;
  final ValueChanged<String?> onOpen;

  /// Повний екран: фільтри за розділами й «Прочитати розділ».
  final bool filters;

  @override
  State<NotificationsList> createState() => _NotificationsListState();
}

class _NotificationsListState extends SafeState<NotificationsList> {
  /// Вкладка «Відкладені» — поруч із розділами.
  static const _snoozed = 'snoozed';

  String section = '';
  List<Map<String, dynamic>> filters = const [];

  Widget _later(List<Map<String, dynamic>> items, Future<void> Function() reload) => items.isEmpty
      ? QuietEmpty(icon: LucideIcons.alarmClock, text: tr('Відкладених сповіщень немає.'))
      : ListView.separated(
          padding: EdgeInsets.fromLTRB(12, 0, 12, 20 + ShellChrome.bottomOf(context)),
          itemCount: items.length,
          separatorBuilder: (_, _) => const SizedBox(height: 2),
          itemBuilder: (context, i) {
            final item = items[i];
            final name = text(mapOf(item['actor'])['name']);
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
              child: Row(children: [
                Avatar(url: text(mapOf(item['actor'])['avatar_url']), name: name ?? 'GameCon', size: 42),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text([?name, ?text(item['text'])].join(' '), style: body(14)),
                    const SizedBox(height: 4),
                    Text(tr('Повернеться {time}', {'time': remindTime(item['remind_at'])}), style: body(12, color: muted)),
                  ]),
                ),
                IconButton(
                  tooltip: tr('Скасувати'),
                  onPressed: () async {
                    if (!await attempt(context, () => widget.session.api.delete(Api.site('/notifications/snoozed/${item['id']}')), success: tr('Сповіщення знову у списку.'))) return;
                    await reload();
                    await widget.session.refreshCounters();
                  },
                  icon: Icon(LucideIcons.x, size: 19, color: muted),
                ),
              ]),
            );
          },
        );

  @override
  Widget build(BuildContext context) {
    return Remote(id: 'notifications', like: SkeletonLike.activity,
      watch: section,
      load: () => widget.session.api.get(section == _snoozed ? Api.site('/notifications/snoozed') : section.isEmpty ? '/api/v1/notifications' : '/api/v1/notifications?section=${Uri.encodeQueryComponent(section)}'),
      builder: (data, reload) {
        final rows = maps(data['notifications']);
        final unread = section.isEmpty ? intOf(data['unread']) : rows.where((r) => r['read'] != true).length;
        final later = section == _snoozed;
        // «Відкладені» приходять без розділів — лишаємо попередні.
        if (widget.filters && !later) filters = [...maps(data['filters']), if (intOf(data['snoozed']) > 0) {'key': _snoozed, 'label': 'Відкладені'}];
        return Column(
          children: [
            if (filters.isNotEmpty)
              SizedBox(
                height: grow(context, 44),
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  children: [
                    for (final f in [<String, dynamic>{'key': '', 'label': 'Усі'}, ...filters])
                      Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: SelectPill(
                          label: tr(text(f['label']) ?? ''),
                          icon: switch (f['key']) { 'close' => LucideIcons.star, _snoozed => LucideIcons.alarmClock, _ => null },
                          selected: section == (text(f['key']) ?? ''),
                          onTap: () => setState(() => section = text(f['key']) ?? ''),
                        ),
                      ),
                  ],
                ),
              ),
            if (unread > 0)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: () async {
                    await attempt(context, () => section.isEmpty
                        ? widget.session.api.post('/api/v1/notifications/read')
                        : widget.session.api.post('/api/v1/notifications/read-section', {'section': section}));
                    await reload();
                    await widget.session.refreshCounters();
                  },
                  icon: Icon(LucideIcons.checkCheck, size: 16, color: primary),
                  label: Text(section.isEmpty ? tr('Прочитати всі') : tr('Прочитати розділ'), style: body(13, color: primary, weight: FontWeight.w600)),
                ),
              ),
            Expanded(
              child: later ? _later(maps(data['items']), reload) : rows.isEmpty
                  ? QuietEmpty(icon: LucideIcons.bell, text: tr('Сповіщень поки немає'))
                  : ListView.separated(
                      padding: EdgeInsets.fromLTRB(12, 0, 12, 20 + ShellChrome.bottomOf(context)),
                      itemCount: rows.length,
                      separatorBuilder: (_, _) => SizedBox(height: 2),
                      itemBuilder: (context, i) => Stack(children: [
                        Column(mainAxisSize: MainAxisSize.min, children: [
                          if (rows[i]['can_snooze'] == true)
                            Row(children: [
                              Expanded(child: NotificationRow(row: rows[i], onTap: () => widget.onOpen(text(rows[i]['url'])))),
                              IconButton(
                                tooltip: tr('Нагадати пізніше'),
                                onPressed: () async {
                                  if (!await snoozeNotification(context, '${rows[i]['id']}')) return;
                                  await reload();
                                  await widget.session.refreshCounters();
                                },
                                icon: Icon(LucideIcons.alarmClock, size: 18, color: muted),
                              ),
                            ])
                          else
                            NotificationRow(row: rows[i], onTap: () => widget.onOpen(text(rows[i]['url']))),
                          if (maps(rows[i]['actions']).isNotEmpty) NotificationActionsBar(session: widget.session, actions: maps(rows[i]['actions']), onDone: reload),
                        ]),
                        // Від близьких друзів чи сім’ї — зірочка (і такі непрочитані нагорі).
                        if (rows[i]['priority'] == true && rows[i]['read'] != true)
                          Positioned(top: 8, right: 8, child: Icon(LucideIcons.star, size: 13, color: const Color(0xFFFCD34D), semanticLabel: tr('Від близьких'))),
                      ]),
                    ),
            ),
          ],
        );
      },
    );
  }
}

class NotificationRow extends StatelessWidget {
  const NotificationRow({required this.row, required this.onTap, super.key});
  final Map<String, dynamic> row;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    if (mapOf(row['alert']).isNotEmpty) return AlertNoticeRow(row: row, onTap: onTap);
    final actor = mapOf(row['actor']);
    final kind = noticeKind(text(row['kind']) ?? '');
    final badge = Color.alphaBlend(kind.$2, popover);
    final read = row['read'] == true;
    // Згруповані лайки й коментарі: «Олена, Петро та ще 3 оцінили ваш запис» і дві аватарки.
    final count = intOf(row['count']);
    final actors = maps(row['actors']);
    final grouped = count > 1 && actors.length > 1;
    final shown = actors.take(2).map((a) => text(a['name']) ?? '').where((n) => n.isNotEmpty).toList();
    final name = grouped ? '${shown.join(', ')}${count - shown.length > 0 ? ' ${tr('та ще {n}', {'n': count - shown.length})}' : ''}' : (text(actor['name']) ?? '');
    final verb = grouped
        ? (switch (text(row['kind'])) {
            'post_like' => tr('оцінили ваш запис'),
            'photo_like' => tr('оцінили ваше фото'),
            'post_comment' => tr('прокоментували ваш запис'),
            _ => text(row['text']) ?? '',
          })
        : (text(row['text']) ?? '');
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(color: read ? Colors.transparent : raised, borderRadius: BorderRadius.circular(16)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                if (grouped)
                  SizedBox(
                    width: 42,
                    height: 42,
                    child: Stack(children: [
                      Positioned(left: 0, top: 0, child: Avatar(url: text(actors[1]['avatar_url']), name: text(actors[1]['name']) ?? '?', size: 28)),
                      Positioned(
                        right: 0,
                        bottom: 0,
                        child: Container(
                          decoration: BoxDecoration(shape: BoxShape.circle),
                          child: Avatar(url: text(actors[0]['avatar_url']), name: text(actors[0]['name']) ?? '?', size: 28),
                        ),
                      ),
                    ]),
                  )
                else
                  Avatar(url: text(actor['avatar_url']), name: name.isEmpty ? 'GameCon' : name, size: 42),
                Positioned(
                  right: -3,
                  bottom: -3,
                  child: Container(
                    width: 23,
                    height: 23,
                    decoration: BoxDecoration(color: badge, shape: BoxShape.circle),
                    child: Icon(kind.$1, size: 13, color: badgeForeground(badge)),
                  ),
                ),
              ],
            ),
            SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text.rich(
                    TextSpan(children: [
                      if (name.isNotEmpty) TextSpan(text: '$name ', style: body(14, weight: FontWeight.w700)),
                      TextSpan(text: verb, style: body(14, color: soft)),
                    ]),
                  ),
                  if (text(row['excerpt']) != null)
                    Padding(padding: EdgeInsets.only(top: 3), child: FitText('«${text(row['excerpt'])}»', style: body(12.5, color: muted), maxLines: 2)),
                  SizedBox(height: 4),
                  Text(ago(row['created_at']), style: body(11.5, color: faint)),
                ],
              ),
            ),
            if (!read) Container(margin: EdgeInsets.only(top: 6, left: 6), width: 8, height: 8, decoration: BoxDecoration(color: primary, shape: BoxShape.circle)),
          ],
        ),
      ),
    );
  }
}

/// Тривога в сповіщеннях: червона — в укриття, жовта — увага; відбій — зелений.
/// «Я в укритті (AFK)» ставить статус, який бачать друзі й клан.
class AlertNoticeRow extends StatefulWidget {
  const AlertNoticeRow({required this.row, required this.onTap, super.key});
  final Map<String, dynamic> row;
  final VoidCallback onTap;

  @override
  State<AlertNoticeRow> createState() => _AlertNoticeRowState();
}

class _AlertNoticeRowState extends SafeState<AlertNoticeRow> {
  bool sheltered = false;
  bool busy = false;

  Future<void> _shelter() async {
    final session = AppScope.of(context).session;
    setState(() => busy = true);
    final ok = await attempt(context, () => session.api.put(Api.site('/alerts/preferences'), {'shelter': true}), success: tr('Статус «В укритті» видно друзям і родині.'));
    if (!mounted) return;
    setState(() {
      busy = false;
      sheltered = ok;
    });
  }

  @override
  Widget build(BuildContext context) {
    final alert = mapOf(widget.row['alert']);
    final ended = alert['ended'] == true || alert['severity'] == 'clear';
    final red = alert['severity'] != 'yellow' && !ended;
    // Колір за типом з сервера (AIR червоний/жовтий, артобстріл помаранчевий, бої салатові, хімічна фіолетова…).
    final hex = int.tryParse('${alert['accent'] ?? ''}'.replaceFirst('#', ''), radix: 16);
    final accent = hex != null ? Color(0xFF000000 | hex) : (ended ? const Color(0xFF10B981) : (red ? const Color(0xFFEF4444) : const Color(0xFFF59E0B)));
    final striped = alert['striped'] == true && !ended;
    final label = ended ? tr('Відбій') : (red ? tr('Небезпека · в укриття') : tr('Увага · підвищена небезпека'));
    final icon = ended
        ? LucideIcons.shieldCheck
        : switch (alert['type']) {
            'ARTILLERY' => LucideIcons.bomb,
            'URBAN_FIGHTS' => LucideIcons.swords,
            'CHEMICAL' => LucideIcons.biohazard,
            'NUCLEAR' => LucideIcons.radiation,
            'INFO' => LucideIcons.info,
            _ => red ? LucideIcons.siren : LucideIcons.triangleAlert,
          };
    return InkWell(
      onTap: widget.onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.fromLTRB(10, 10, 10, 10),
        decoration: BoxDecoration(
          color: accent.withValues(alpha: ended ? 0.07 : 0.12),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 42,
            height: 42,
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: accent.withValues(alpha: 0.22),
              shape: BoxShape.circle,
              // Радіаційна небезпека — жовта «зебра».
              gradient: striped
                  ? LinearGradient(
                      begin: Alignment.topLeft,
                      end: const Alignment(-0.6, -0.6),
                      tileMode: TileMode.repeated,
                      colors: [accent.withValues(alpha: 0.5), accent.withValues(alpha: 0.5), Colors.black54, Colors.black54],
                      stops: const [0, 0.5, 0.5, 1],
                    )
                  : null,
            ),
            child: Icon(icon, size: 20, color: striped ? Colors.white : accent),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: body(11.5, color: accent, weight: FontWeight.w700)),
              const SizedBox(height: 2),
              Text(text(widget.row['text']) ?? '', style: body(14, weight: FontWeight.w700)),
              if (text(widget.row['excerpt']) != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(text(widget.row['excerpt'])!, style: body(12.5, color: muted))),
              const SizedBox(height: 4),
              Text(ago(widget.row['created_at']), style: body(11.5, color: faint)),
              if (!ended) ...[
                const SizedBox(height: 8),
                GhostButton(
                  label: sheltered ? tr('Ви в укритті') : tr('Я в укритті (AFK)'),
                  icon: LucideIcons.shieldCheck,
                  compact: true,
                  expand: false,
                  onPressed: sheltered || busy ? null : _shelter,
                ),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Градієнтна маска під нерухомою панеллю: колір тла → прозорість (iOS 27, без «ряби» під склом).
/// Кнопки дій під сповіщенням: «Відповісти» (поле в аркуші), «Піду», «Підмінити».
class NotificationActionsBar extends StatelessWidget {
  const NotificationActionsBar({required this.session, required this.actions, required this.onDone, super.key});
  final Session session;
  final List<Map<String, dynamic>> actions;
  final Future<void> Function() onDone;

  Future<void> _run(BuildContext context, Map<String, dynamic> action) async {
    final input = text(action['input']);
    String? reply;
    if (input != null) {
      final controller = TextEditingController();
      reply = await showDialog<String>(
        context: context,
        builder: (context) => GlassAlert(
          title: Text(tr('Відповісти')),
          content: GlassTextField(child: TextField(controller: controller, autofocus: true, maxLength: 2000, minLines: 1, maxLines: 4, decoration: InputDecoration(hintText: tr('Ваша відповідь…')))),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Скасувати'))),
            FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: Text(tr('Надіслати'))),
          ],
        ),
      );
      if (reply == null || reply.isEmpty) return;
    }
    if (!context.mounted) return;
    final body = {...mapOf(action['body']), ?input: reply};
    final path = Api.site(text(action['path']) ?? '/');
    final ok = await attempt(context, () => switch (text(action['method'])) {
          'PATCH' => session.api.patch(path, body),
          'PUT' => session.api.put(path, body),
          'DELETE' => session.api.delete(path, body),
          _ => session.api.post(path, body),
        });
    if (ok && context.mounted) {
      toast(context, tr(text(action['done']) ?? 'Готово.'));
      await onDone();
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(66, 0, 12, 8),
        child: Wrap(spacing: 6, runSpacing: 6, children: [
          for (final a in actions)
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
              onPressed: () => _run(context, a),
              icon: Icon(switch (text(a['key'])) { 'going' => LucideIcons.calendarCheck, 'take_shift' => LucideIcons.repeat, _ => LucideIcons.reply }, size: 15),
              label: Text(tr(text(a['label']) ?? '')),
            ),
        ]),
      );
}
