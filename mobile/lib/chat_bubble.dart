import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_cache_manager/flutter_cache_manager.dart';
import 'package:gc_chat_bubbles/gc_chat_bubbles.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app_lock.dart';
import 'backgrounds.dart';
import 'chat.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'push.dart' show firebaseBackgroundHandler, streamerPrefKey;
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'theme_controller.dart';
import 'widgets.dart';

/// Особисті бесіди «бульбашками» Android поверх гри. Типово вимкнено; вмикає людина в налаштуваннях сповіщень.
///
/// Бульбашку показує сама система (Android 11+), тож дозвіл «поверх інших вікон» не потрібен — на відміну від
/// ігрового оверлею (game_overlay.dart): той — уся GameCon поверх гри, а тут одна бесіда, яку щойно написали.
/// Замок застосунку чи режим стримера — бульбашок немає зовсім: вона показала б листування повз PIN.
class ChatBubble {
  static const prefKey = 'chat_bubbles';

  /// Застосунок працює всередині бульбашки (ставить [bubbleMain]).
  static bool inside = false;

  static bool wanted(SharedPreferences prefs) => prefs.getBool(prefKey) == true && !AppLock.enabled(prefs) && prefs.getBool(streamerPrefKey) != true;

  /// Аватар співрозмовника файлом: у фоні чекаємо недовго — без фото буде літера.
  static Future<String?> avatar(Object? url) async {
    final link = absolute(url);
    if (link == null) return null;
    try {
      return (await DefaultCacheManager().getSingleFile(link).timeout(const Duration(seconds: 3))).path;
    } catch (_) {
      return null;
    }
  }

  /// Головне вікно: приймає перехід із бульбашки й прибирає її, коли показувати вже не можна.
  static Future<void> attachMain(Session session, void Function(String path) open) async {
    GcChatBubbles.listen((call) async {
      if (call.method == 'open' && call.arguments is String) open(call.arguments as String);
    });
    session.logoutHooks.add(GcChatBubbles.closeAll);
    final waiting = await GcChatBubbles.attachMain();
    if (waiting != null && session.token != null) open(waiting);
  }
}

/// Запуск бульбашки (точка входу — в main.dart): BubbleActivity.kt дає окремий рушій з адресою `/messages/{id}`.
Future<void> bubbleMain() async {
  WidgetsFlutterBinding.ensureInitialized();
  ChatBubble.inside = true;
  // image_picker тут немає: системний вибір відкриває GcOverlayPicker, як і в ігровому оверлеї.
  MediaPick.overlay = true;
  final prefs = await SharedPreferences.getInstance();
  await prefs.reload();
  ThemeController.instance.init(prefs);
  SkeletonMemory.attach(prefs, 'bubble');
  await I18n.restore(prefs);
  final session = Session(prefs, embedded: true);
  final player = TrackPlayer()..session = session;
  final id = int.tryParse(WidgetsBinding.instance.platformDispatcher.defaultRouteName.split('/').last) ?? 0;
  runApp(ChatBubbleApp(session: session, player: player, conversation: id));
  unawaited(session.boot());
  unawaited(_listenPush());
}

/// Поки бульбашка розгорнута, Android вважає застосунок відкритим і віддає push вікну, а не фоновому обробнику.
/// Головного вікна немає — показуємо сповіщення самі, інакше нове з інших чатів загубилося б.
Future<void> _listenPush() async {
  try {
    await Firebase.initializeApp();
    FirebaseMessaging.onMessage.listen((message) async {
      if (!await GcChatBubbles.mainAlive()) await firebaseBackgroundHandler(message);
    });
  } catch (e) {
    debugPrint('Push у бульбашці: $e');
  }
}

/// Одна бесіда на весь простір бульбашки. Усе інше — профіль, спільнота, посилання — відкриває сам GameCon.
class ChatBubbleApp extends StatefulWidget {
  const ChatBubbleApp({required this.session, required this.player, required this.conversation, super.key});
  final Session session;
  final TrackPlayer player;
  final int conversation;

  @override
  State<ChatBubbleApp> createState() => _ChatBubbleAppState();
}

class _ChatBubbleAppState extends SafeState<ChatBubbleApp> {
  late final String home = '/messages/${widget.conversation}';
  late final GoRouter router = GoRouter(
    initialLocation: home,
    onEnter: (_, _, next, _) {
      if (next.uri.path == home) return const Allow();
      unawaited(GcChatBubbles.openApp('${next.uri}'));
      return const Block.stop();
    },
    routes: [GoRoute(path: '/messages/:id', builder: (_, _) => _BubbleChat(session: widget.session, conversation: widget.conversation))],
  );

  @override
  void dispose() {
    router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AppScope(
        session: widget.session,
        player: widget.player,
        child: MaterialApp.router(
          title: 'GameCon',
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          localizationsDelegates: GlobalMaterialLocalizations.delegates,
          supportedLocales: [for (final code in kMaterialSupportedLanguages) Locale(code)],
          locale: Locale(I18n.locale.split('-').first),
          scrollBehavior: const ArcticScrollBehavior(),
          routerConfig: router,
          builder: (context, child) {
            final media = MediaQuery.of(context);
            return MediaQuery(
              data: media.copyWith(textScaler: DenseTextScaler(media.textScaler, .88)),
              child: AppLockGate(child: child ?? const SizedBox.shrink()),
            );
          },
        ),
      );
}

class _BubbleChat extends StatelessWidget {
  const _BubbleChat({required this.session, required this.conversation});
  final Session session;
  final int conversation;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: session,
        builder: (context, _) {
          final media = MediaQuery.of(context);
          final Widget page;
          if (!session.ready) {
            page = const Center(child: CircularProgressIndicator());
          } else if (session.token == null || session.me == null) {
            page = Center(
              child: EmptyState(
                icon: LucideIcons.logIn,
                title: tr('Відкрийте GameCon'),
                text: tr('Щоб читати бесіду тут, спершу зайдіть у застосунок.'),
                action: tr('Відкрити GameCon'),
                onAction: () => unawaited(GcChatBubbles.openApp('/messages/$conversation')),
              ),
            );
          } else {
            page = ChatScreen(key: ValueKey('bubble-$conversation'), id: conversation);
          }
          return ShellChrome(
            bottom: media.viewPadding.bottom + 8,
            child: Stage(
              child: Scaffold(
                backgroundColor: Colors.transparent,
                body: BackdropGroup(
                  child: Stack(children: [
                    Positioned.fill(child: UserBackdrop(session: session, path: '/messages')),
                    Positioned.fill(
                      top: media.viewPadding.top,
                      child: MediaQuery.removeViewPadding(context: context, removeTop: true, child: page),
                    ),
                  ]),
                ),
              ),
            ),
          );
        },
      );
}

/// Вимикач у налаштуваннях сповіщень. На телефонах без підтримки його немає — там звичайне сповіщення.
class ChatBubblesCard extends StatefulWidget {
  const ChatBubblesCard({super.key});

  @override
  State<ChatBubblesCard> createState() => _ChatBubblesCardState();
}

class _ChatBubblesCardState extends SafeState<ChatBubblesCard> {
  BubbleSupport support = BubbleSupport.unsupported;
  late final AppLifecycleListener _life;

  @override
  void initState() {
    super.initState();
    unawaited(_check());
    // Повернулися з налаштувань телефона — показуємо, що там тепер дозволено.
    _life = AppLifecycleListener(onResume: () => unawaited(_check()));
  }

  @override
  void dispose() {
    _life.dispose();
    super.dispose();
  }

  Future<void> _check() async {
    final now = await GcChatBubbles.support();
    if (mounted) setState(() => support = now);
  }

  Future<void> _set(SharedPreferences prefs, bool on) async {
    await prefs.setBool(ChatBubble.prefKey, on);
    if (!on) await GcChatBubbles.closeAll();
    if (!mounted) return;
    setState(() {});
    if (on && support != BubbleSupport.all) await GcChatBubbles.settings();
  }

  @override
  Widget build(BuildContext context) {
    if (support == BubbleSupport.unsupported) return const SizedBox.shrink();
    final prefs = AppScope.of(context).session.prefs;
    final locked = AppLock.enabled(prefs);
    final on = prefs.getBool(ChatBubble.prefKey) == true && !locked;
    final hint = locked
        ? tr('Недоступно, поки ввімкнено блокування застосунку: бульбашка показала б листування без PIN.')
        : switch (support) {
            BubbleSupport.off when on => tr('Телефон не дозволяє бульбашки для GameCon.'),
            BubbleSupport.selected when on => tr('Телефон показує бульбашки лише для вибраних бесід. Дозвольте всі або натисніть значок бульбашки на сповіщенні.'),
            _ => tr('Нове особисте повідомлення з’явиться кружечком поверх гри — відповісте, не виходячи.'),
          };
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: on,
            onChanged: locked ? null : (v) => unawaited(_set(prefs, v)),
            title: Text(tr('Чат поверх гри'), style: body(14.5, weight: FontWeight.w600)),
            subtitle: Text(hint, style: body(12.5, color: muted)),
          ),
          if (on && support != BubbleSupport.all) TextButton(onPressed: () => unawaited(GcChatBubbles.settings()), child: Text(tr('Відкрити налаштування телефона'))),
        ]),
      ),
    );
  }
}
