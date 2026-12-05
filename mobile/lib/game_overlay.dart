import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_overlay_window/flutter_overlay_window.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'package:go_router/go_router.dart';

import 'api.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'state.dart' show Session;
import 'voice_room.dart' show VoiceCall;

/// Ігровий оверлей GameCon на Android (#17): крапля поверх гри, натиск — панель на весь екран,
/// у якій працює сам застосунок GameCon (усі розділи й дії, як у звичайному вікні), а зверху —
/// швидкі кнопки до розділів, які людина обрала, «Готовий грати» й керування дзвінком.
/// Лише якщо людина ввімкнула (і дала дозвіл «Поверх інших застосунків»).
///
/// Режими: «Лише в іграх» — крапля з’являється, коли GameCon іде у фон і на екрані гра
/// (визначає PlayingDetector, потрібен «Доступ до використання»); «Завжди у фоні» — щоразу,
/// коли GameCon у фоні. Повернулися в GameCon — крапля ховається.
class GameOverlay {
  static const _channel = MethodChannel('gamecon/app');

  static const enabledKey = 'game_overlay';
  static const modeKey = 'game_overlay_mode';
  static const sectionsKey = 'game_overlay_sections';

  /// Вкладка оверлею → модуль сайту, без якого її немає (null — є завжди). Порядок — як у панелі.
  static const sections = <String, String?>{
    'ready': null,
    'friends': 'friends',
    'playing': 'friends',
    'chats': 'messages',
    'family': 'families',
    'voice': null,
    'clans': 'clans',
    'notifications': null,
    'quests': 'quests',
  };

  static const defaults = ['ready', 'friends', 'chats', 'family', 'voice', 'notifications'];

  /// Назви вкладок (для налаштувань і самої панелі).
  static Map<String, String> labels() => {
        'ready': tr('«Готовий грати»'),
        'friends': tr('Друзі'),
        'playing': tr('Хто з друзів у грі'),
        'chats': tr('Чати'),
        'family': tr("Сім'я"),
        'voice': tr('Голосові кімнати'),
        'clans': tr('Клани'),
        'notifications': tr('Сповіщення'),
        'quests': tr('Завдання дня'),
      };

  static Future<bool> enabled() async => (await SharedPreferences.getInstance()).getBool(enabledKey) ?? false;

  /// 'games' (лише в іграх) або 'background' (завжди, коли GameCon у фоні).
  static Future<String> mode() async => (await SharedPreferences.getInstance()).getString(modeKey) ?? 'games';

  static Future<List<String>> chosen() async =>
      (await SharedPreferences.getInstance()).getStringList(sectionsKey) ?? defaults;

  static Future<bool> hasPermission() async {
    try {
      return await FlutterOverlayWindow.isPermissionGranted();
    } catch (_) {
      return false;
    }
  }

  static Future<bool> requestPermission() async {
    try {
      return await FlutterOverlayWindow.requestPermission() ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Модулі людини (режими й вимкнені розділи) — оверлей показує лише доступне.
  static Future<void> saveModules(Set<String>? modules) async {
    final prefs = await SharedPreferences.getInstance();
    if (modules != null) await prefs.setStringList('game_overlay_modules', modules.toList());
  }

  /// GameCon пішов у фон чи повернувся (викликає головний застосунок).
  static Future<void> onLifecycle(AppLifecycleState state) async {
    if (state == AppLifecycleState.resumed) {
      if (await _active()) await FlutterOverlayWindow.closeOverlay();
      return;
    }
    if (state != AppLifecycleState.paused || !await enabled() || !await hasPermission()) return;
    if (await mode() == 'games') {
      // Гра встигає вийти на передній план — тоді питаємо, що на екрані.
      await Future<void>.delayed(const Duration(milliseconds: 1500));
      String? game;
      try {
        game = await _channel.invokeMethod<String>('foregroundGame');
      } catch (_) {}
      if (game == null) return;
    }
    await show();
  }

  /// Головний застосунок: оверлей просить відкрити розділ — виводимо GameCon наперед і переходимо.
  static void listen(void Function(String path) go) {
    FlutterOverlayWindow.overlayListener.listen((data) async {
      if (data is! Map || data['open'] is! String) return;
      try {
        await _channel.invokeMethod('bringToFront');
      } catch (_) {}
      go(data['open'] as String);
    });
  }

  /// Прибрати оверлей. [forever] — ще й вимкнути в налаштуваннях (увімкнути знову — в GameCon).
  static Future<void> close({bool forever = false}) async {
    if (forever) await (await SharedPreferences.getInstance()).setBool(enabledKey, false);
    await FlutterOverlayWindow.closeOverlay();
  }

  /// Розмір екрана (dp, коротка й довга сторони) — для повноекранної панелі оверлею. Рушій оверлею
  /// розміру дисплея не отримує, тож його запам’ятовує головний застосунок.
  static Future<void> rememberScreen() async {
    final view = WidgetsBinding.instance.platformDispatcher.views.firstOrNull;
    if (view == null || view.devicePixelRatio == 0) return;
    final size = view.physicalSize / view.devicePixelRatio;
    if (size.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble(screenShortKey, size.shortestSide);
    await prefs.setDouble(screenLongKey, size.longestSide);
  }

  static const screenShortKey = 'game_overlay_screen_short';
  static const screenLongKey = 'game_overlay_screen_long';

  static Future<void> show() async {
    if (await _active()) return;
    await rememberScreen();
    await FlutterOverlayWindow.showOverlay(
      height: 168,
      width: 168,
      alignment: OverlayAlignment.centerRight,
      enableDrag: true,
      positionGravity: PositionGravity.auto,
      overlayTitle: 'GameCon',
      overlayContent: tr('Оверлей поверх гри'),
      flag: OverlayFlag.defaultFlag,
      visibility: NotificationVisibility.visibilitySecret,
    );
    // Рушій оверлею кешується між показами й пам’ятає, що панель була відкрита (закрили з відкритою
    // панеллю чи повернулись у GameCon) — тоді у вікні краплі малювався шматок панелі. Скидаємо в краплю.
    try {
      await FlutterOverlayWindow.shareData({'reset': true});
    } catch (_) {}
  }

  static Future<bool> _active() async {
    try {
      return await FlutterOverlayWindow.isActive();
    } catch (_) {
      return false;
    }
  }
}


/// Застосунок усередині оверлею: сесія, маршрути й готовий віджет (див. overlayMain у main.dart).
typedef OverlayApp = ({Session session, GoRouter router, Widget app});

/// Точка входу оверлею (окремий рушій Flutter; назва має бути саме overlayMain — див. main.dart).
class GameOverlayApp extends StatelessWidget {
  const GameOverlayApp({required this.buildApp, super.key});

  /// Збирає застосунок при першому відкритті панелі; аргумент — як відкрити розділ у самому GameCon.
  final Future<OverlayApp> Function(void Function(String path) openInApp) buildApp;

  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData(brightness: Brightness.dark, fontFamily: 'Onest', colorScheme: const ColorScheme.dark(primary: _accent)),
        home: Material(type: MaterialType.transparency, child: _OverlayRoot(buildApp: buildApp)),
      );
}

/// Екран-заглушка в оверлеї для розділів, яким потрібне вікно застосунку (оплата, плеєри кіно):
/// сам розділ уже відкривається в GameCon.
class OverlayHandoff extends StatelessWidget {
  const OverlayHandoff({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.open_in_new_rounded, color: Colors.white70, size: 32),
              const SizedBox(height: 12),
              Text(tr('Цей розділ відкрився в самому GameCon — плеєру й оплаті потрібне вікно застосунку.'), textAlign: TextAlign.center, style: _text),
              const SizedBox(height: 16),
              FilledButton(onPressed: () => context.go('/feed'), child: Text(tr('Назад в оверлей'))),
            ]),
          ),
        ),
      );
}

const _accent = Color(0xFF6B8AFD);
const _text = TextStyle(color: Colors.white, fontSize: 13.5);
const _muted = TextStyle(color: Color(0xA6FFFFFF), fontSize: 12);

class _OverlayRoot extends StatefulWidget {
  const _OverlayRoot({required this.buildApp});
  final Future<OverlayApp> Function(void Function(String path) openInApp) buildApp;

  @override
  State<_OverlayRoot> createState() => _OverlayRootState();
}

/// Крапля → панель на весь екран. У панелі — справжній застосунок GameCon (той самий код і ті самі
/// екрани, що й у звичайному вікні: звіти з фото, чати з вкладеннями, сім'я, клани, налаштування…),
/// над ним — швидкі кнопки до обраних розділів, «Готовий грати», вхідні дзвінки й розмова.
class _OverlayRootState extends State<_OverlayRoot> with WidgetsBindingObserver {
  static const base = String.fromEnvironment('GC_API', defaultValue: 'https://gamecon.online');
  static const bubbleSize = 168;
  bool open = false;
  String? token;
  List<String> tabs = const [];
  Map<String, dynamic> pulse = const {};
  bool ready = false;
  Timer? timer;
  String? flash;

  /// Що відкрито під швидкими кнопками: застосунок чи список голосових кімнат.
  String view = 'app';
  String? shortcut;

  /// Застосунок усередині оверлею (збирається при першому відкритті панелі).
  OverlayApp? app;
  bool building = false;

  /// Перша сім'я людини — для кнопок «Сім'я» і «Звіт».
  String? familySlug;
  int? familyId;
  String? familyName;

  /// Вхідні дзвінки (опитування раз на 6 с).
  List<Map<String, dynamic>> incoming = const [];

  /// Голосові кімнати: [{owner: {type,id,name}, rooms: [...]}].
  List<Map<String, dynamic>> voiceGroups = const [];

  late final Api api = Api(() => token);
  final call = VoiceCall.instance;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
    timer = Timer.periodic(const Duration(seconds: 30), (_) => _refresh());
    // Дзвінки частіше: щоб вхідний не чекав пів хвилини.
    ringTimer = Timer.periodic(const Duration(seconds: 6), (_) => _pollCalls());
    call.addListener(_onCall);
    WidgetsBinding.instance.addObserver(this);
    resetSub = FlutterOverlayWindow.overlayListener.listen((data) {
      if (data is Map && data['reset'] == true) _toBubble();
    });
    // Вибір фото з оверлею: панель ховаємо, щоб системний вибір було видно, потім повертаємо.
    MediaPick.beforeOverlayPick = () async {
      FocusManager.instance.primaryFocus?.unfocus();
      await FlutterOverlayWindow.updateFlag(OverlayFlag.defaultFlag);
      await FlutterOverlayWindow.resizeOverlay(1, 1, false);
    };
    MediaPick.afterOverlayPick = () async {
      if (!open) return;
      await _fitPanel();
      await FlutterOverlayWindow.updateFlag(OverlayFlag.focusPointer);
    };
    MediaPick.openApp = () => unawaited(_openInApp(_location ?? '/feed'));
  }

  /// Де стояла крапля до відкриття панелі — туди ж повертаємо, коли згортаємо.
  OverlayPosition? bubbleAt;

  /// Коротка й довга сторони екрана (dp) — з головного застосунку (див. [GameOverlay.rememberScreen]).
  double screenShort = 0, screenLong = 0;

  /// Ширина вікна оверлею (dp). Відкрита панель має ширину match_parent — тож це ширина екрана в
  /// поточній орієнтації: з неї й видно, портрет зараз чи ландшафт.
  double get _windowWidth {
    final view = ui.PlatformDispatcher.instance.views.firstOrNull;
    if (view == null || view.devicePixelRatio == 0) return 0;
    return view.physicalSize.width / view.devicePixelRatio;
  }

  /// Висота екрана в поточній орієнтації: ширина вікна ≈ коротка сторона → портрет (висота — довга).
  double get _screenHeight {
    if (screenShort <= 0 || screenLong <= 0) {
      final d = ui.PlatformDispatcher.instance.displays.firstOrNull;
      final h = d == null || d.devicePixelRatio == 0 ? 0.0 : d.size.height / d.devicePixelRatio;
      return h > 200 ? h : 640;
    }
    final w = _windowWidth;
    return (w - screenShort).abs() <= (w - screenLong).abs() ? screenLong : screenShort;
  }

  /// Відкрита панель — на весь екран поверх гри чи застосунку: ширина match_parent, висота — екрана.
  Future<void> _fitPanel() async {
    // Спершу ширина на весь екран — тоді ширина вікна покаже орієнтацію (у краплі вона 168 dp).
    if (_windowWidth < 300) {
      await FlutterOverlayWindow.resizeOverlay(-1, bubbleSize, false);
      for (var i = 0; i < 10 && _windowWidth < 300; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      }
    }
    final height = _screenHeight;
    fittedHeight = height;
    await FlutterOverlayWindow.moveOverlay(const OverlayPosition(0, 0));
    await FlutterOverlayWindow.resizeOverlay(-1, height.ceil(), false);
  }

  /// Висота, під яку вже підігнано вікно, і відкладене перемірювання після повороту.
  double? fittedHeight;
  Timer? refit;

  @override
  void didChangeMetrics() {
    // Поворот: ширина вікна (match_parent) змінюється сама; чекаємо кінця повороту (250 мс тиші) і
    // міняємо висоту раз — лише якщо орієнтація справді інша.
    if (!open) return;
    refit?.cancel();
    refit = Timer(const Duration(milliseconds: 250), () {
      if (!mounted || !open || _screenHeight == fittedHeight) return;
      unawaited(_fitPanel());
    });
  }

  /// Закрити оверлей повністю (розмова, якщо йде, завершується).
  Future<void> _shutdown({bool forever = false}) async {
    if (call.active) await call.leave();
    _toBubble();
    await GameOverlay.close(forever: forever);
  }

  StreamSubscription<dynamic>? resetSub;

  /// Стан краплі (без зміни розміру вікна): після нового показу оверлея чи перед закриттям.
  void _toBubble() {
    refit?.cancel();
    fittedHeight = null;
    FocusManager.instance.primaryFocus?.unfocus();
    app?.session.pausePolling();
    if (mounted) setState(() => open = false);
  }

  Timer? ringTimer;
  void _onCall() {
    if (mounted) setState(() {});
  }

  Future<void> _pollCalls() async {
    if (token == null) return;
    final d = await _get('/api/v1/calls/incoming');
    final list = [for (final c in (d?['calls'] as List? ?? const [])) if (c is Map) Map<String, dynamic>.from(c)];
    final fresh = list.isNotEmpty && incoming.isEmpty;
    incoming = list;
    // Дзвонять — розкриваємо панель, щоб відповісти просто з гри.
    if (fresh && !open && !call.active) await _toggle();
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    timer?.cancel();
    ringTimer?.cancel();
    refit?.cancel();
    resetSub?.cancel();
    call.removeListener(_onCall);
    WidgetsBinding.instance.removeObserver(this);
    MediaPick.beforeOverlayPick = null;
    MediaPick.afterOverlayPick = null;
    MediaPick.openApp = null;
    super.dispose();
  }

  Future<void> _load() async {
    await _readPrefs();
    if (mounted) setState(() {});
    await _refresh();
  }

  /// Вибір кнопок і токен — з налаштувань застосунку. Перечитуємо при кожному оновленні й відкритті:
  /// оверлей («Завжди у фоні») живе довго, а людина могла змінити їх у налаштуваннях.
  Future<void> _readPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final modules = prefs.getStringList('game_overlay_modules');
    final chosen = prefs.getStringList(GameOverlay.sectionsKey) ?? GameOverlay.defaults;
    token = prefs.getString('token');
    screenShort = prefs.getDouble(GameOverlay.screenShortKey) ?? 0;
    screenLong = prefs.getDouble(GameOverlay.screenLongKey) ?? 0;
    // Кнопку без свого модуля (вимкнено в режимі людини) не показуємо.
    tabs = [
      for (final s in GameOverlay.sections.keys)
        if (chosen.contains(s) && (GameOverlay.sections[s] == null || modules == null || modules.contains(GameOverlay.sections[s]))) s,
    ];
  }

  Map<String, String> get _headers => {'Accept': 'application/json', 'Authorization': 'Bearer $token', 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'};

  Future<Map<String, dynamic>?> _get(String path) async {
    try {
      final res = await http.get(Uri.parse('$base$path'), headers: _headers).timeout(const Duration(seconds: 12));
      if (res.statusCode != 200) return null;
      final body = jsonDecode(res.body);
      return body is Map ? Map<String, dynamic>.from(body) : null;
    } catch (_) {
      return null; // Немає мережі — оновимо пізніше.
    }
  }

  Future<bool> _send(String method, String path, [Object? body]) async {
    try {
      final req = http.Request(method, Uri.parse('$base$path'))..headers.addAll(_headers);
      if (body != null) req.body = jsonEncode(body);
      final res = await http.Response.fromStream(await req.send()).timeout(const Duration(seconds: 12));
      return res.statusCode < 400;
    } catch (_) {
      return false;
    }
  }

  /// Пульс — завжди (бейдж краплі); стан «Готовий грати» й сім'я — лише при відкритій панелі.
  Future<void> _refresh() async {
    await _readPrefs();
    if (token == null) {
      if (mounted) setState(() {});
      return;
    }
    final p = await _get('/api/v1/me/pulse-widget');
    if (p != null) pulse = p;
    if (open) {
      if (tabs.contains('ready')) ready = (await _get('/api/v1/site/ready'))?['mine'] is Map;
      if (familySlug == null && tabs.contains('family')) {
        final w = await _get('/api/v1/me/family-widget');
        final fam = (w?['families'] as List?)?.whereType<Map>().firstOrNull?['family'] as Map?;
        familySlug = fam?['slug'] as String?;
        familyId = (fam?['id'] as num?)?.toInt();
        familyName = fam?['name'] as String?;
      }
      if (view == 'voice') await _loadVoice();
    }
    if (mounted) setState(() {});
  }

  /// Застосунок у панелі: збираємо при першому відкритті (крапля в грі важить мінімум).
  Future<void> _ensureApp() async {
    if (app != null || building || token == null) return;
    building = true;
    try {
      app = await widget.buildApp((path) => unawaited(_openInApp(path)));
    } catch (e) {
      flash = '$e';
    }
    building = false;
    if (mounted) setState(() {});
  }

  /// Поточна сторінка застосунку в панелі.
  String? get _location => app?.router.routerDelegate.currentConfiguration.uri.toString();

  Future<void> _toggle() async {
    final next = !open;
    if (next) {
      try {
        bubbleAt = await FlutterOverlayWindow.getOverlayPosition();
      } catch (_) {
        bubbleAt = null;
      }
      await _fitPanel();
      // Відкрита панель приймає клавіатуру; крапля — ні, щоб не забирати фокус у гри.
      await FlutterOverlayWindow.updateFlag(OverlayFlag.focusPointer);
      app?.session.resumePolling();
    } else {
      FocusManager.instance.primaryFocus?.unfocus();
      app?.session.pausePolling();
      await FlutterOverlayWindow.updateFlag(OverlayFlag.defaultFlag);
      refit?.cancel();
      fittedHeight = null;
      await FlutterOverlayWindow.resizeOverlay(bubbleSize, bubbleSize, true);
      final at = bubbleAt;
      if (at != null) await FlutterOverlayWindow.moveOverlay(at);
    }
    setState(() => open = next);
    if (next) {
      unawaited(_ensureApp());
      unawaited(_refresh());
    }
  }

  /// Відкрити розділ у самому застосунку (GameCon виходить наперед, крапля ховається).
  Future<void> _openInApp(String path) async {
    await FlutterOverlayWindow.shareData({'open': path});
  }

  Future<void> _toggleReady() async {
    final ok = ready ? await _send('DELETE', '/api/v1/site/ready') : await _send('PUT', '/api/v1/site/ready', {'minutes': 60});
    if (ok) setState(() => ready = !ready);
  }

  /// Швидка кнопка: перейти в розділ застосунку (або список голосових кімнат).
  Future<void> _go(String key) async {
    if (key == 'ready') return _toggleReady();
    if (key == 'voice') {
      setState(() {
        view = 'voice';
        shortcut = key;
      });
      await _loadVoice();
      if (mounted) setState(() {});
      return;
    }
    final path = _paths(key);
    setState(() {
      view = 'app';
      shortcut = key;
    });
    if (path != null) app?.router.go(path);
  }

  String? _paths(String key) => switch (key) {
        'home' => '/feed',
        'friends' || 'playing' => '/friends?tab=online',
        'chats' => '/messages',
        'family' => familySlug == null ? '/families' : '/families/$familySlug',
        'report' => familySlug == null ? '/families' : '/families/$familySlug?tab=reports',
        'clans' => '/clans',
        'notifications' => '/notifications',
        'quests' => '/quests',
        _ => null,
      };

  int _int(String key) => (pulse[key] as num?)?.toInt() ?? 0;

  @override
  Widget build(BuildContext context) {
    final unread = _int('messages') + _int('notifications');
    return open ? _panel() : Align(alignment: Alignment.topRight, child: _bubble(unread));
  }

  Widget _bubble(int unread) => GestureDetector(
        onTap: _toggle,
        // Довге натискання — закрити краплю (з’явиться знову, коли наступного разу вийдете з GameCon).
        onLongPress: () => _shutdown(),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Stack(clipBehavior: Clip.none, children: [
            _glass(
              radius: 999,
              child: SizedBox(
                width: 52,
                height: 52,
                child: Center(
                  child: call.active
                      ? Icon(call.micOn ? Icons.mic_rounded : Icons.mic_off_rounded, color: call.micOn ? const Color(0xFF34D399) : const Color(0xFFFF7A7F), size: 24)
                      : const Text('G', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
                ),
              ),
            ),
            if (call.active)
              Positioned.fill(child: IgnorePointer(child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: const Color(0xFF34D399), width: 2))))),
            if (unread > 0)
              Positioned(
                right: -2,
                top: -2,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFFF5A5F), borderRadius: BorderRadius.circular(99)),
                  child: Text('$unread', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                ),
              ),
          ]),
        ),
      );

  static const _icons = <String, IconData>{
    'ready': Icons.sports_esports_rounded,
    'home': Icons.dashboard_rounded,
    'friends': Icons.people_alt_rounded,
    'playing': Icons.videogame_asset_rounded,
    'chats': Icons.chat_bubble_rounded,
    'family': Icons.family_restroom_rounded,
    'report': Icons.assignment_turned_in_rounded,
    'voice': Icons.headset_mic_rounded,
    'clans': Icons.shield_rounded,
    'notifications': Icons.notifications_rounded,
    'quests': Icons.flag_rounded,
  };

  /// Швидкі кнопки: «Головна», обрані розділи; після «Сім'ї» — одразу «Звіт».
  List<String> get _shortcuts => [
        'home',
        for (final t in tabs) ...[
          if (t != 'playing' || !tabs.contains('friends')) t,
          if (t == 'family') 'report',
        ],
      ];

  Widget _panel() {
    final labels = {...GameOverlay.labels(), 'home': tr('Головна'), 'report': tr('Звіт'), 'ready': ready ? tr('Готовий ✓') : tr('Готовий грати')};
    return _glass(
      radius: 0,
      child: SafeArea(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SizedBox(
            height: 46,
            child: Row(children: [
              Expanded(
                child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(10, 6, 4, 6), children: [
                  for (final t in _shortcuts)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: _Chip(
                        icon: _icons[t] ?? Icons.circle,
                        label: labels[t] ?? t,
                        selected: t == 'ready' ? ready : shortcut == t,
                        badge: _badge(t),
                        onTap: () => _go(t),
                      ),
                    ),
                ]),
              ),
              IconButton(onPressed: () => _openInApp(_location ?? '/feed'), icon: const Icon(Icons.open_in_new_rounded, color: Colors.white70, size: 19), tooltip: tr('Відкрити в GameCon')),
              IconButton(onPressed: _toggle, icon: const Icon(Icons.close_fullscreen_rounded, color: Colors.white70, size: 20), tooltip: tr('Згорнути')),
              // Закрити оверлей зовсім: до наступного виходу з GameCon або вимкнути в налаштуваннях.
              PopupMenuButton<String>(
                tooltip: tr('Закрити оверлей'),
                color: const Color(0xFF22252C),
                icon: const Icon(Icons.power_settings_new_rounded, color: Colors.white70, size: 20),
                onSelected: (v) => _shutdown(forever: v == 'off'),
                itemBuilder: (_) => [
                  PopupMenuItem(value: 'now', child: Text(tr('Закрити до наступного разу'), style: _text)),
                  PopupMenuItem(value: 'off', child: Text(tr('Вимкнути оверлей зовсім'), style: _text)),
                ],
              ),
            ]),
          ),
          for (final c in incoming) _incomingCall(c),
          if (call.active) _callBar(),
          if (flash != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 2, 14, 4),
              child: GestureDetector(onTap: () => setState(() => flash = null), child: Text(flash!, style: _muted.copyWith(color: const Color(0xFFFF9A9E)))),
            ),
          Expanded(child: _content()),
        ]),
      ),
    );
  }

  Widget _content() {
    if (token == null) {
      return Padding(padding: const EdgeInsets.all(16), child: Text(tr('Увійдіть у застосунок GameCon, щоб бачити друзів і чати.'), style: _muted));
    }
    if (view == 'voice') return _voice(voiceGroups);
    final a = app;
    if (a == null) return const Center(child: CircularProgressIndicator(strokeWidth: 2));
    // Сам застосунок: усі розділи й дії. Ключ — щоб після збирання не перебудовувався з нуля.
    return ClipRect(child: KeyedSubtree(key: const ValueKey('overlay-app'), child: a.app));
  }

  int _badge(String t) => switch (t) {
        'chats' => _int('messages'),
        'voice' => call.kind == 'room' ? 1 : 0,
        'notifications' => _int('notifications'),
        'friends' => _int('friends_online'),
        _ => 0,
      };

  Widget _list(List<Widget> children, {String? empty}) => children.isEmpty
      ? Padding(padding: const EdgeInsets.all(16), child: Text(empty ?? tr('Завантажуємо…'), style: _muted))
      : ListView(padding: const EdgeInsets.fromLTRB(14, 0, 14, 14), children: children);

  Future<void> _loadVoice() async {
    final groups = <Map<String, dynamic>>[];
    if (familyId == null) {
      final fam = ((await _get('/api/v1/me/family-widget'))?['families'] as List?)?.whereType<Map>().firstOrNull?['family'] as Map?;
      familyId = (fam?['id'] as num?)?.toInt();
      familyName = fam?['name'] as String?;
      familySlug ??= fam?['slug'] as String?;
    }
    if (familyId != null) {
      final d = await _get('/api/v1/voice/family/$familyId');
      if (d != null) groups.add({...d, 'owner': {'type': 'family', 'id': familyId, 'name': familyName}});
    }
    final clans = (await _get('/api/v1/site/clans'))?['mine'] as List? ?? const [];
    for (final c in clans.whereType<Map>().where((c) => c['pending'] != true).take(3)) {
      final d = await _get('/api/v1/voice/clan/${c['id']}');
      if (d != null) groups.add({...d, 'owner': {'type': 'clan', 'id': c['id'], 'name': c['display_name'] ?? c['name']}});
    }
    voiceGroups = groups;
  }

  Widget _voice(List<Map<String, dynamic>> groups) => _list([
        for (final g in groups) ...[
          Padding(padding: const EdgeInsets.only(top: 8, bottom: 2), child: Text('${(g['owner'] as Map)['name']}', style: _muted)),
          if (g['enabled'] == false) Text(tr('Голосові кімнати поки вимкнені.'), style: _muted),
          for (final r in (g['rooms'] as List? ?? const []))
            if (r is Map) _voiceRoom(Map<String, dynamic>.from(r), g['owner'] as Map),
        ],
      ], empty: tr('Голосових кімнат поки немає: вступіть у сім’ю чи клан.'));

  Widget _voiceRoom(Map<String, dynamic> r, Map owner) {
    final people = (r['participants'] as List? ?? const []).whereType<Map>().toList();
    final here = call.kind == 'room' && call.roomId == (r['id'] as num?)?.toInt() && call.active;
    return Container(
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
      decoration: BoxDecoration(color: here ? const Color(0x2234D399) : Colors.white.withValues(alpha: .05), borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        const Icon(Icons.volume_up_rounded, size: 17, color: Colors.white70),
        const SizedBox(width: 8),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${r['name']}', style: _text.copyWith(fontWeight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(people.isEmpty ? tr('Порожньо') : people.take(4).map((p) => p['name']).join(', ') + (people.length > 4 ? ' +${people.length - 4}' : ''), style: _muted, maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
        if (r['locked'] == true)
          const Padding(padding: EdgeInsets.all(8), child: Icon(Icons.lock_rounded, size: 16, color: Colors.white38))
        else
          TextButton(
            onPressed: here ? () => call.leave() : () => _joinRoom(r, owner),
            child: Text(here ? tr('Вийти') : tr('Зайти'), style: TextStyle(color: here ? const Color(0xFFFF7A7F) : const Color(0xFF34D399), fontWeight: FontWeight.w700)),
          ),
      ]),
    );
  }

  Future<void> _joinRoom(Map<String, dynamic> r, Map owner) async {
    await call.join(api, r, label: '${owner['name']}', route: owner['type'] == 'family' ? '/families' : '/clans', onError: (e) => setState(() => flash = '$e'));
    await _loadVoice();
    if (mounted) setState(() {});
  }

  Widget _incomingCall(Map<String, dynamic> c) {
    final caller = (c['caller'] as Map?) ?? const {};
    final title = (c['title'] ?? caller['name'] ?? tr('Дзвінок')).toString();
    return Container(
      margin: const EdgeInsets.fromLTRB(10, 4, 10, 4),
      padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
      decoration: BoxDecoration(color: const Color(0x3334D399), borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0x6634D399))),
      child: Row(children: [
        const Icon(Icons.ring_volume_rounded, color: Color(0xFF34D399), size: 20),
        const SizedBox(width: 10),
        Expanded(child: Text(tr('{v} дзвонить', {'v': title}), style: _text.copyWith(fontWeight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
        IconButton.filled(
          onPressed: () async {
            await _send('POST', '/api/v1/calls/${c['id']}/decline');
            setState(() => incoming = [for (final x in incoming) if (x['id'] != c['id']) x]);
          },
          style: IconButton.styleFrom(backgroundColor: const Color(0xFFE5484D)),
          icon: const Icon(Icons.call_end_rounded, size: 18, color: Colors.white),
          tooltip: tr('Відхилити'),
        ),
        const SizedBox(width: 4),
        IconButton.filled(
          onPressed: () async {
            setState(() => incoming = [for (final x in incoming) if (x['id'] != c['id']) x]);
            await call.answer(api, (c['id'] as num).toInt(), (c['conversation_id'] as num).toInt(), title, onError: (e) => setState(() => flash = '$e'));
          },
          style: IconButton.styleFrom(backgroundColor: const Color(0xFF30A46C)),
          icon: const Icon(Icons.call_rounded, size: 18, color: Colors.white),
          tooltip: tr('Відповісти'),
        ),
      ]),
    );
  }

  /// Розмова йде: назва, мікрофон, звук і «Завершити» — керування не виходячи з гри.
  Widget _callBar() => Container(
        margin: const EdgeInsets.fromLTRB(10, 4, 10, 4),
        padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
        decoration: BoxDecoration(color: Colors.white.withValues(alpha: .07), borderRadius: BorderRadius.circular(14)),
        child: Row(children: [
          Icon(call.kind == 'call' ? Icons.call_rounded : Icons.volume_up_rounded, color: const Color(0xFF34D399), size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(call.roomName, style: _text.copyWith(fontWeight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
              Text(call.status == 'connecting' ? tr('Підключаємося…') : call.label, style: _muted.copyWith(fontSize: 11), maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
          IconButton(
            onPressed: () {
              final hint = call.toggleMic();
              if (hint != null) setState(() => flash = hint);
            },
            icon: Icon(call.micOn ? Icons.mic_rounded : Icons.mic_off_rounded, size: 19, color: call.micOn ? Colors.white : const Color(0xFFFF7A7F)),
            tooltip: call.micOn ? tr('Вимкнути мікрофон') : tr('Увімкнути мікрофон'),
          ),
          IconButton(
            onPressed: () => call.toggleDeafen(),
            icon: Icon(call.deafened ? Icons.headset_off_rounded : Icons.headset_rounded, size: 19, color: call.deafened ? const Color(0xFFFF7A7F) : Colors.white),
            tooltip: call.deafened ? tr('Увімкнути звук') : tr('Вимкнути звук'),
          ),
          IconButton.filled(
            onPressed: () => call.leave(),
            style: IconButton.styleFrom(backgroundColor: const Color(0xFFE5484D)),
            icon: const Icon(Icons.call_end_rounded, size: 18, color: Colors.white),
            tooltip: tr('Завершити'),
          ),
        ]),
      );


  /// Безбарвне матове скло, як у веб-SDK: розмиття й графітова димка, видно гру.
  Widget _glass({required double radius, required Widget child}) => ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: BackdropFilter(
          filter: ui.ImageFilter.blur(sigmaX: 24, sigmaY: 24),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: const Color(0xD912141A),
              borderRadius: BorderRadius.circular(radius),
              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
            ),
            child: child,
          ),
        ),
      );
}

class _Chip extends StatelessWidget {
  const _Chip({required this.icon, required this.label, required this.selected, required this.badge, required this.onTap});
  final IconData icon;
  final String label;
  final bool selected;
  final int badge;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(99),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
          decoration: BoxDecoration(
            color: selected ? _accent.withValues(alpha: .22) : Colors.white.withValues(alpha: .05),
            borderRadius: BorderRadius.circular(99),
            border: Border.all(color: selected ? _accent.withValues(alpha: .6) : Colors.white.withValues(alpha: .08)),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 15, color: selected ? Colors.white : Colors.white70),
            const SizedBox(width: 6),
            Text(label, style: TextStyle(color: selected ? Colors.white : Colors.white70, fontSize: 12.5, fontWeight: FontWeight.w600)),
            if (badge > 0) ...[
              const SizedBox(width: 6),
              Text('$badge', style: const TextStyle(color: Color(0xFF8FA6FF), fontSize: 11.5, fontWeight: FontWeight.w800)),
            ],
          ]),
        ),
      );
}
