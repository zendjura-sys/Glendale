import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_overlay_window/flutter_overlay_window.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'families.dart' show reportSummary;
import 'i18n.dart';
import 'voice_room.dart' show VoiceCall;

/// Ігровий оверлей GameCon на Android (#17): крапля поверх гри, натиск — панель з розділами,
/// які людина обрала (друзі онлайн, чати, «Готовий грати», хто з друзів у грі, завдання).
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

/// Точка входу оверлею (окремий рушій Flutter; назва має бути саме overlayMain — див. main.dart).
class GameOverlayApp extends StatelessWidget {
  const GameOverlayApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData(brightness: Brightness.dark, fontFamily: 'Onest', colorScheme: const ColorScheme.dark(primary: _accent)),
        home: const Material(type: MaterialType.transparency, child: _OverlayRoot()),
      );
}

const _accent = Color(0xFF6B8AFD);
const _text = TextStyle(color: Colors.white, fontSize: 13.5);
const _muted = TextStyle(color: Color(0xA6FFFFFF), fontSize: 12);

class _OverlayRoot extends StatefulWidget {
  const _OverlayRoot();

  @override
  State<_OverlayRoot> createState() => _OverlayRootState();
}

/// Панель оверлею: крапля → панель із вкладками, які людина обрала в налаштуваннях (лише з
/// увімкнених їй розділів). Кожна вкладка — живі дані з тих самих API, що й застосунок, і дії
/// просто з гри: відповісти в чат, «Готовий грати», забрати нагороду, прочитати сповіщення.
class _OverlayRootState extends State<_OverlayRoot> with WidgetsBindingObserver {
  static const base = String.fromEnvironment('GC_API', defaultValue: 'https://gamecon.online');
  static const bubbleSize = 168;
  bool open = false;
  String? token;
  int? meId;
  List<String> tabs = const [];
  String tab = 'home';
  Map<String, dynamic> pulse = const {};
  final data = <String, Object?>{};
  bool ready = false;
  Timer? timer;

  /// Вхідні дзвінки (опитування раз на 30 с і при відкритті панелі).
  List<Map<String, dynamic>> incoming = const [];

  /// Підвкладка «Сім'ї»: overview | reports | voice | chat.
  String familySub = 'overview';
  Map<String, dynamic>? reportsPage;
  bool reportFormOpen = false;
  String reportType = 'bizwar';
  int wins = 0, losses = 0, count = 1;
  String tier = 'light';
  final reportHours = <int>{};
  final amount = TextEditingController();
  final note = TextEditingController();
  bool reporting = false;
  String? flash;

  /// Голосові кімнати: [{owner: {type,id,name}, rooms: [...]}].
  List<Map<String, dynamic>> voiceGroups = const [];

  late final Api api = Api(() => token);
  final call = VoiceCall.instance;

  // Відкрита бесіда у вкладці «Чати».
  Map<String, dynamic>? chat;
  List<Map<String, dynamic>> history = const [];
  final input = TextEditingController();
  bool sending = false;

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
  }

  /// Де стояла крапля до відкриття панелі — туди ж повертаємо, коли згортаємо.
  OverlayPosition? bubbleAt;

  /// Розмір екрана в dp (фізичний розмір дисплея — змінюється лише при повороті, а не коли ми
  /// самі міняємо розмір вікна оверлею).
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
    // міняємо висоту раз — лише якщо орієнтація справді інша. Наш же resize висоти ширину не міняє,
    // тож кола «перемірив → метрики змінились → перемірив» немає.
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
    amount.dispose();
    note.dispose();
    input.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    await _readPrefs();
    if (mounted) setState(() {});
    await _refresh();
  }

  /// Вибір вкладок і токен — з налаштувань застосунку. Перечитуємо при кожному оновленні й відкритті:
  /// оверлей («Завжди у фоні») живе довго, а людина могла змінити вкладки чи режим у налаштуваннях.
  Future<void> _readPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final modules = prefs.getStringList('game_overlay_modules');
    final chosen = prefs.getStringList(GameOverlay.sectionsKey) ?? GameOverlay.defaults;
    token = prefs.getString('token');
    screenShort = prefs.getDouble(GameOverlay.screenShortKey) ?? 0;
    screenLong = prefs.getDouble(GameOverlay.screenLongKey) ?? 0;
    // Вкладку без свого модуля (вимкнено в режимі людини) не показуємо.
    tabs = [
      for (final s in GameOverlay.sections.keys)
        if (chosen.contains(s) && (GameOverlay.sections[s] == null || modules == null || modules.contains(GameOverlay.sections[s]))) s,
    ];
    if (tab != 'home' && !tabs.contains(tab)) tab = 'home';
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

  /// Пульс — завжди (бейдж краплі); дані вкладки — лише відкритої.
  Future<void> _refresh() async {
    await _readPrefs();
    if (token == null) {
      if (mounted) setState(() {});
      return;
    }
    final p = await _get('/api/v1/me/pulse-widget');
    if (p != null) pulse = p;
    if (open) await _loadTab(tab);
    if (mounted) setState(() {});
  }

  Future<void> _loadTab(String key) async {
    switch (key) {
      case 'home':
        if (tabs.contains('ready')) ready = (await _get('/api/v1/site/ready'))?['mine'] is Map;
      case 'friends':
        data[key] = await _get('/api/v1/friends?tab=online');
      case 'chats':
        meId ??= (((await _get('/api/v1/me'))?['user'] as Map?)?['id'] as num?)?.toInt();
        data[key] = await _get('/api/v1/messages');
        if (chat != null) await _loadChat();
      case 'family':
        final w = await _get('/api/v1/me/family-widget');
        final first = (w?['families'] as List?)?.whereType<Map>().firstOrNull;
        // Сім'я в API — за slug (як на сайті), не за id.
        final slug = (first?['family'] as Map?)?['slug'];
        data[key] = {'widget': first, 'details': slug == null ? null : await _get('/api/v1/families/$slug')};
      case 'voice':
        await _loadVoice();
      case 'clans':
        data[key] = await _get('/api/v1/site/clans');
      case 'notifications':
        data[key] = await _get('/api/v1/notifications');
      case 'quests':
        data[key] = await _get('/api/v1/site/quests');
    }
  }

  Future<void> _loadChat() async {
    final id = chat?['id'];
    final h = await _get('/api/v1/messages/$id');
    history = [for (final m in (((h?['history'] as Map?)?['messages'] as List?) ?? const [])) if (m is Map) Map<String, dynamic>.from(m)];
    final last = history.isEmpty ? null : history.last['id'];
    if (last != null) unawaited(_send('POST', '/api/v1/messages/$id/read', {'message_id': last}));
  }

  Future<void> _select(String key) async {
    setState(() {
      tab = key;
      chat = null;
    });
    await _loadTab(key);
    if (mounted) setState(() {});
  }

  Future<void> _toggle() async {
    final next = !open;
    if (next) {
      try {
        bubbleAt = await FlutterOverlayWindow.getOverlayPosition();
      } catch (_) {
        bubbleAt = null;
      }
      await _fitPanel();
      // Відкрита панель приймає клавіатуру (відповідь у чат); крапля — ні, щоб не забирати фокус у гри.
      await FlutterOverlayWindow.updateFlag(OverlayFlag.focusPointer);
    } else {
      FocusManager.instance.primaryFocus?.unfocus();
      await FlutterOverlayWindow.updateFlag(OverlayFlag.defaultFlag);
      refit?.cancel();
      fittedHeight = null;
      await FlutterOverlayWindow.resizeOverlay(bubbleSize, bubbleSize, true);
      final at = bubbleAt;
      if (at != null) await FlutterOverlayWindow.moveOverlay(at);
    }
    setState(() => open = next);
    if (next) unawaited(_refresh());
  }

  /// Відкрити розділ у застосунку (GameCon виходить наперед, крапля ховається).
  Future<void> _openInApp(String path) async {
    await FlutterOverlayWindow.shareData({'open': path});
  }

  Future<void> _toggleReady() async {
    final ok = ready ? await _send('DELETE', '/api/v1/site/ready') : await _send('PUT', '/api/v1/site/ready', {'minutes': 60});
    if (ok) setState(() => ready = !ready);
  }

  Future<void> _reply() async {
    final body = input.text.trim();
    if (body.isEmpty || chat == null || sending) return;
    setState(() => sending = true);
    final ok = await _send('POST', '/api/v1/messages/${chat!['id']}', {'body': body});
    if (ok) {
      input.clear();
      await _loadChat();
    }
    if (mounted) setState(() => sending = false);
  }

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
    'home': Icons.dashboard_rounded,
    'friends': Icons.people_alt_rounded,
    'chats': Icons.chat_bubble_rounded,
    'family': Icons.family_restroom_rounded,
    'voice': Icons.headset_mic_rounded,
    'clans': Icons.shield_rounded,
    'notifications': Icons.notifications_rounded,
    'quests': Icons.flag_rounded,
  };

  /// Вкладки панелі: «Огляд» (готовність, хто в грі, лічильники) + окремі розділи.
  List<String> get _panelTabs => ['home', for (final t in tabs) if (_icons.containsKey(t) && t != 'home') t];

  Widget _panel() {
    final labels = {...GameOverlay.labels(), 'home': tr('Огляд')};
    // На весь екран: скло по всій площі, вміст — у безпечній зоні (виріз камери, панелі системи) і
    // не ширший за 720 dp, щоб у горизонтальному положенні рядки не розтягувались.
    return _glass(
      radius: 0,
      child: SafeArea(
        child: Center(
          child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 4, 0),
              child: Row(children: [
                const Text('GameCon', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800)),
                const Spacer(),
                IconButton(onPressed: () => _openInApp(tab == 'chats' && chat != null ? '/messages/${chat!['id']}' : _paths[tab] ?? '/feed'), icon: const Icon(Icons.open_in_new_rounded, color: Colors.white70, size: 19), tooltip: tr('Відкрити в GameCon')),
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
            SizedBox(
              height: 40,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 10), children: [
                for (final t in _panelTabs)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: _Chip(icon: _icons[t]!, label: labels[t] ?? t, selected: tab == t, badge: _badge(t), onTap: () => _select(t)),
                  ),
              ]),
            ),
            const SizedBox(height: 6),
            Expanded(
              child: token == null
                  ? Padding(padding: const EdgeInsets.all(16), child: Text(tr('Увійдіть у застосунок GameCon, щоб бачити друзів і чати.'), style: _muted))
                  : _body(),
            ),
          ]),
        ),
        ),
      ),
    );
  }

  static const _paths = {'home': '/feed', 'friends': '/friends', 'chats': '/messages', 'family': '/families', 'clans': '/clans', 'notifications': '/notifications', 'quests': '/quests'};

  int _badge(String t) => switch (t) {
        'chats' => _int('messages'),
        'voice' => call.kind == 'room' ? 1 : 0,
        'notifications' => _int('notifications'),
        'friends' => _int('friends_online'),
        _ => 0,
      };

  Widget _body() => switch (tab) {
        'friends' => _friends(),
        'chats' => chat == null ? _chats() : _chat(),
        'family' => _family(),
        'voice' => _voice(voiceGroups),
        'clans' => _clans(),
        'notifications' => _notifications(),
        'quests' => _quests(),
        _ => _home(),
      };

  Widget _list(List<Widget> children, {String? empty}) => children.isEmpty
      ? Padding(padding: const EdgeInsets.all(16), child: Text(empty ?? tr('Завантажуємо…'), style: _muted))
      : ListView(padding: const EdgeInsets.fromLTRB(14, 0, 14, 14), children: children);

  Widget _home() {
    final playing = (pulse['playing'] as List?) ?? const [];
    final quests = pulse['quests'];
    return _list([
      if (tabs.contains('ready'))
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: FilledButton.icon(
            onPressed: _toggleReady,
            style: FilledButton.styleFrom(backgroundColor: ready ? const Color(0x33FFFFFF) : _accent, foregroundColor: Colors.white),
            icon: Icon(ready ? Icons.pause_rounded : Icons.sports_esports_rounded, size: 18),
            label: Text(ready ? tr('Зняти «Готовий грати»') : tr('Готовий грати')),
          ),
        ),
      if (tabs.contains('friends')) _row(Icons.people_alt_rounded, tr('Друзі онлайн'), '${_int('friends_online')}', onTap: () => _select('friends')),
      if (tabs.contains('chats')) _row(Icons.chat_bubble_rounded, tr('Непрочитані чати'), '${_int('messages')}', onTap: () => _select('chats')),
      if (tabs.contains('notifications')) _row(Icons.notifications_rounded, tr('Нові сповіщення'), '${_int('notifications')}', onTap: () => _select('notifications')),
      if (tabs.contains('quests') && quests is Map) _row(Icons.flag_rounded, tr('Завдання дня'), '${quests['done']}/${quests['total']}', onTap: () => _select('quests')),
      if (tabs.contains('playing') && playing.isNotEmpty) ...[
        const SizedBox(height: 8),
        Text(tr('Друзі в грі'), style: _muted),
        for (final p in playing.take(6))
          if (p is Map) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${p['name']} — ${p['label'] ?? ''}', style: _text, maxLines: 1, overflow: TextOverflow.ellipsis)),
      ],
    ], empty: tr('Оберіть вкладки оверлею в налаштуваннях GameCon.'));
  }

  Widget _friends() {
    final d = data['friends'] as Map?;
    final users = ((d?['users'] as Map?)?['data'] as List?) ?? const [];
    final playing = {for (final p in (pulse['playing'] as List? ?? const [])) if (p is Map) p['name']: p['label']};
    return _list([
      for (final u in users)
        if (u is Map)
          _person(
            u,
            subtitle: playing[u['name']]?.toString() ?? tr('У мережі'),
            onTap: () => _openInApp('/u/${u['username'] ?? u['id']}'),
            trailing: IconButton(
              onPressed: () => _callFriend(u),
              icon: const Icon(Icons.call_rounded, size: 19, color: Color(0xFF34D399)),
              tooltip: tr('Подзвонити'),
            ),
          ),
    ], empty: d == null ? null : tr('Зараз ніхто з друзів не в мережі.'));
  }

  Widget _chats() {
    final d = data['chats'] as Map?;
    final list = (d?['conversations'] as List?) ?? const [];
    return _list([
      for (final c in list.take(30))
        if (c is Map)
          _tile(
            avatar: c['avatar_url'] as String?,
            name: (c['title'] ?? tr('Бесіда')).toString(),
            subtitle: ((c['last_message'] as Map?)?['preview'] ?? (c['last_message'] as Map?)?['body'] ?? '').toString(),
            trailing: ((c['unread'] as num?) ?? 0) > 0 ? _count((c['unread'] as num).toInt()) : null,
            onTap: () async {
              setState(() {
                chat = Map<String, dynamic>.from(c);
                history = const [];
              });
              await _loadChat();
              if (mounted) setState(() {});
            },
          ),
    ], empty: d == null ? null : tr('Ще немає бесід.'));
  }

  Widget _chat() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6),
          child: Row(children: [
            IconButton(onPressed: () => setState(() => chat = null), icon: const Icon(Icons.arrow_back_rounded, size: 19, color: Colors.white70), tooltip: tr('Назад')),
            Expanded(child: Text((chat!['title'] ?? '').toString(), style: _text.copyWith(fontWeight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
            IconButton(
              onPressed: () => _startCall((chat!['id'] as num).toInt(), (chat!['title'] ?? '').toString()),
              icon: const Icon(Icons.call_rounded, size: 19, color: Color(0xFF34D399)),
              tooltip: tr('Подзвонити'),
            ),
          ]),
        ),
        Expanded(
          child: ListView(reverse: true, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
            for (final m in history.reversed.take(40))
              Builder(builder: (_) {
                final mine = (m['user'] as Map?)?['id'] == meId;
                return Align(
                  alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.symmetric(vertical: 3),
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                    constraints: const BoxConstraints(maxWidth: 240),
                    decoration: BoxDecoration(color: mine ? _accent.withValues(alpha: .85) : Colors.white.withValues(alpha: .09), borderRadius: BorderRadius.circular(14)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      if (!mine && chat!['type'] != 'direct') Text(((m['user'] as Map?)?['name'] ?? '').toString(), style: _muted.copyWith(fontSize: 11)),
                      Text((m['body'] ?? m['preview'] ?? '…').toString(), style: _text),
                    ]),
                  ),
                );
              }),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 6, 8, 12),
          child: Row(children: [
            Expanded(
              child: TextField(
                controller: input,
                style: _text,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _reply(),
                decoration: InputDecoration(
                  hintText: tr('Повідомлення'),
                  hintStyle: _muted,
                  isDense: true,
                  filled: true,
                  fillColor: Colors.white.withValues(alpha: .07),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(99), borderSide: BorderSide.none),
                ),
              ),
            ),
            IconButton(onPressed: sending ? null : _reply, icon: const Icon(Icons.send_rounded, color: _accent), tooltip: tr('Надіслати')),
          ]),
        ),
      ]);

  /// «Сім'я» в оверлеї: огляд, звіти (подати просто з гри), голосові кімнати й чат сім'ї.
  Widget _family() {
    final d = data['family'] as Map?;
    final w = d?['widget'] as Map?;
    if (w == null) return _familyOverview();
    final chatId = (d?['details'] as Map?)?['chat_id'];
    final subs = <String, String>{
      'overview': tr('Огляд'),
      'reports': tr('Звіти'),
      'voice': tr('Голос'),
      if (chatId != null) 'chat': tr('Чат'),
    };
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(
        height: 34,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 14), children: [
          for (final e in subs.entries)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: ChoiceChip(
                label: Text(e.value, style: TextStyle(color: familySub == e.key ? Colors.white : Colors.white70, fontSize: 12)),
                selected: familySub == e.key,
                showCheckmark: false,
                visualDensity: VisualDensity.compact,
                backgroundColor: Colors.white.withValues(alpha: .05),
                selectedColor: _accent.withValues(alpha: .35),
                side: BorderSide(color: Colors.white.withValues(alpha: .1)),
                onSelected: (_) => e.key == 'chat' ? _openFamilyChat((chatId as num).toInt(), '${(w['family'] as Map?)?['name'] ?? ''}') : _familySub(e.key),
              ),
            ),
        ]),
      ),
      const SizedBox(height: 6),
      Expanded(
        child: switch (familySub) {
          'reports' => _familyReports(),
          'voice' => _voice([for (final g in voiceGroups) if ((g['owner'] as Map?)?['type'] == 'family') g]),
          _ => _familyOverview(),
        },
      ),
    ]);
  }

  String? get _familySlug => ((((data['family'] as Map?)?['widget'] as Map?)?['family']) as Map?)?['slug']?.toString();

  Future<void> _familySub(String sub, {bool form = false}) async {
    setState(() {
      familySub = sub;
      if (form) reportFormOpen = true;
      flash = null;
    });
    if (sub == 'reports') await _loadReports();
    if (sub == 'voice') await _loadVoice();
    if (mounted) setState(() {});
  }

  Future<void> _openFamilyChat(int id, String name) async {
    setState(() {
      tab = 'chats';
      chat = {'id': id, 'title': name, 'type': 'group'};
      history = const [];
    });
    await _loadChat();
    if (mounted) setState(() {});
  }

  Future<void> _loadReports() async {
    final slug = _familySlug;
    if (slug == null) return;
    reportsPage = await _get(Api.site('/f/$slug/reports'));
    final types = ((reportsPage?['config'] as Map?)?['types'] as Map?) ?? const {};
    if (types.isNotEmpty && !types.containsKey(reportType)) reportType = types.keys.first.toString();
  }

  Widget _familyReports() {
    final page = reportsPage;
    if (page == null) return _list([]);
    final config = (page['config'] as Map?) ?? const {};
    final types = (config['types'] as Map?) ?? const {};
    final reports = ((page['reports'] as Map?)?['data'] as List?) ?? (page['reports'] is List ? page['reports'] as List : const []);
    final statusLabel = {'pending': tr('Чекає'), 'approved': tr('Схвалено'), 'rejected': tr('Відхилено')};
    final statusColor = {'pending': const Color(0xFFF5C451), 'approved': const Color(0xFF34D399), 'rejected': const Color(0xFFFF7A7F)};
    return _list([
      if (flash != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(flash!, style: _text.copyWith(color: const Color(0xFF8FA6FF)))),
      if (!reportFormOpen)
        FilledButton.icon(
          onPressed: () => setState(() => reportFormOpen = true),
          style: FilledButton.styleFrom(backgroundColor: _accent, foregroundColor: Colors.white),
          icon: const Icon(Icons.add_task_rounded, size: 18),
          label: Text(tr('Здати звіт')),
        )
      else
        _reportForm(config, types),
      const SizedBox(height: 12),
      Text(tr('Мої звіти'), style: _muted),
      for (final r in reports.take(15))
        if (r is Map)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${types[r['type']] ?? r['type_label'] ?? r['type']}', style: _text.copyWith(fontWeight: FontWeight.w600)),
                  Text(reportSummary(Map<String, dynamic>.from(r)), style: _muted, maxLines: 1, overflow: TextOverflow.ellipsis),
                ]),
              ),
              Text(statusLabel[r['status']] ?? '${r['status']}', style: TextStyle(color: statusColor[r['status']] ?? Colors.white70, fontSize: 12, fontWeight: FontWeight.w700)),
            ]),
          ),
      if (reports.isEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(tr('Звітів ще немає — подайте перший'), style: _muted)),
    ]);
  }

  Widget _stepper(String label, int value, ValueChanged<int> set, {int min = 0, int max = 99}) => Row(children: [
        Expanded(child: Text(label, style: _text)),
        IconButton(onPressed: value > min ? () => setState(() => set(value - 1)) : null, icon: const Icon(Icons.remove_rounded, size: 18, color: Colors.white70), tooltip: tr('Менше')),
        Text('$value', style: _text.copyWith(fontWeight: FontWeight.w800)),
        IconButton(onPressed: value < max ? () => setState(() => set(value + 1)) : null, icon: const Icon(Icons.add_rounded, size: 18, color: Colors.white70), tooltip: tr('Більше')),
      ]);

  InputDecoration _field(String hint) => InputDecoration(
        hintText: hint,
        hintStyle: _muted,
        isDense: true,
        filled: true,
        fillColor: Colors.white.withValues(alpha: .07),
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
      );

  /// Звіт за себе на сьогодні. Скріншоти-докази додаються в застосунку (у грі немає доступу до галереї).
  Widget _reportForm(Map config, Map types) {
    final tiers = (config['tiers'] as Map?) ?? const {};
    final hours = [for (final h in (config['hours'] as List? ?? const [])) (h as num).toInt()];
    final needsProof = config['require_proof'] == true;
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: .05), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final e in types.entries)
            ChoiceChip(
              label: Text('${e.value}', style: TextStyle(color: reportType == e.key ? Colors.white : Colors.white70, fontSize: 12)),
              selected: reportType == e.key,
              showCheckmark: false,
              visualDensity: VisualDensity.compact,
              backgroundColor: Colors.white.withValues(alpha: .05),
              selectedColor: _accent.withValues(alpha: .35),
              onSelected: (_) => setState(() => reportType = '${e.key}'),
            ),
        ]),
        const SizedBox(height: 8),
        if (reportType == 'bizwar') ...[
          _stepper(tr('Перемоги'), wins, (v) => wins = v),
          _stepper(tr('Поразки'), losses, (v) => losses = v),
          if (hours.isNotEmpty)
            Wrap(spacing: 4, runSpacing: 4, children: [
              for (final h in hours)
                FilterChip(
                  label: Text('$h:00', style: const TextStyle(fontSize: 11, color: Colors.white)),
                  selected: reportHours.contains(h),
                  showCheckmark: false,
                  visualDensity: VisualDensity.compact,
                  backgroundColor: Colors.white.withValues(alpha: .05),
                  selectedColor: _accent.withValues(alpha: .35),
                  onSelected: (on) => setState(() => on ? reportHours.add(h) : reportHours.remove(h)),
                ),
            ]),
        ],
        if (reportType == 'contract') ...[
          Wrap(spacing: 6, children: [
            for (final e in tiers.entries)
              ChoiceChip(
                label: Text('${e.value}', style: TextStyle(color: tier == e.key ? Colors.white : Colors.white70, fontSize: 12)),
                selected: tier == e.key,
                showCheckmark: false,
                visualDensity: VisualDensity.compact,
                backgroundColor: Colors.white.withValues(alpha: .05),
                selectedColor: _accent.withValues(alpha: .35),
                onSelected: (_) => setState(() => tier = '${e.key}'),
              ),
          ]),
          _stepper(tr('Кількість'), count, (v) => count = v, min: 1, max: 20),
        ],
        if (reportType == 'investment') TextField(controller: amount, style: _text, keyboardType: TextInputType.number, decoration: _field(tr('Сума'))),
        const SizedBox(height: 8),
        TextField(controller: note, style: _text, maxLines: 2, minLines: 1, decoration: _field(tr('Коментар (необов’язково)'))),
        const SizedBox(height: 10),
        if (needsProof)
          OutlinedButton.icon(
            onPressed: () => _openInApp('/families/$_familySlug?tab=reports'),
            style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: BorderSide(color: Colors.white.withValues(alpha: .2))),
            icon: const Icon(Icons.image_rounded, size: 18),
            label: Text(tr('Потрібен скріншот — подати в застосунку')),
          )
        else
          FilledButton(
            onPressed: reporting ? null : _submitReport,
            style: FilledButton.styleFrom(backgroundColor: _accent, foregroundColor: Colors.white),
            child: Text(reporting ? tr('Надсилаємо…') : tr('Надіслати звіт')),
          ),
        TextButton(onPressed: () => setState(() => reportFormOpen = false), child: Text(tr('Скасувати'), style: _muted)),
      ]),
    );
  }

  Future<void> _submitReport() async {
    final slug = _familySlug;
    if (slug == null) return;
    final today = ((reportsPage?['config'] as Map?)?['today'] ?? DateTime.now().toIso8601String().substring(0, 10)).toString();
    final fields = <String, String>{
      'type': reportType,
      'for': 'self',
      'event_date': today.length >= 10 ? today.substring(0, 10) : today,
      if (note.text.trim().isNotEmpty) 'description': note.text.trim(),
      if (reportType == 'bizwar') ...{'wins': '$wins', 'losses': '$losses'},
      if (reportType == 'contract') ...{'tier': tier, 'count': '$count'},
      if (reportType == 'investment') 'amount': amount.text.trim().replaceAll(' ', ''),
    };
    var i = 0;
    if (reportType == 'bizwar') {
      for (final h in reportHours.toList()..sort()) {
        fields['hours[${i++}]'] = '$h';
      }
    }
    setState(() => reporting = true);
    try {
      final res = await api.upload(Api.site('/f/$slug/reports'), fields, const []);
      flash = (res['message'] ?? tr('Звіт надіслано.')).toString();
      reportFormOpen = false;
      wins = losses = 0;
      count = 1;
      reportHours.clear();
      amount.clear();
      note.clear();
      await _loadReports();
    } catch (e) {
      flash = '$e';
    }
    if (mounted) setState(() => reporting = false);
  }

  /// Голосові кімнати сім'ї та кланів: хто в кімнаті, зайти й говорити просто з гри.
  Future<void> _loadVoice() async {
    final groups = <Map<String, dynamic>>[];
    final fam = (((data['family'] as Map?)?['widget'] as Map?)?['family'] as Map?) ?? ((await _get('/api/v1/me/family-widget'))?['families'] as List?)?.whereType<Map>().firstOrNull?['family'] as Map?;
    if (fam != null) {
      final d = await _get('/api/v1/voice/family/${fam['id']}');
      if (d != null) groups.add({...d, 'owner': {'type': 'family', 'id': fam['id'], 'name': fam['name']}});
    }
    final clans = ((data['clans'] as Map?) ?? await _get('/api/v1/site/clans'))?['mine'] as List? ?? const [];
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

  /// Дзвінок другу: бесіда з ним (створюється, якщо ще немає) і дзвінок у неї.
  Future<void> _callFriend(Map u) async {
    try {
      final res = await api.post('/api/v1/messages/with/${u['id']}');
      await _startCall((res['id'] as num).toInt(), '${u['name']}');
    } catch (e) {
      setState(() => flash = '$e');
    }
  }

  Future<void> _startCall(int conversation, String title) => call.call(api, conversation, title, onError: (e) => setState(() => flash = '$e'));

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

  Widget _familyOverview() {
    final d = data['family'] as Map?;
    final w = d?['widget'] as Map?;
    if (d != null && w == null) {
      return _list([], empty: tr('Ви ще не в сім’ї. Знайдіть свою в розділі «Сім’ї».'));
    }
    if (w == null) return _list([]);
    final f = w['family'] as Map? ?? const {};
    final member = w['member'] as Map? ?? const {};
    final rating = w['rating'] as Map? ?? const {};
    final next = w['next_event'] as Map?;
    final events = ((d?['details'] as Map?)?['events'] as List?) ?? const [];
    final warns = (w['warns'] as num?)?.toInt() ?? 0;
    return _list([
      _tile(avatar: f['logo_url'] as String?, name: '${f['name']}${f['tag'] != null ? ' [${f['tag']}]' : ''}', subtitle: '${member['rank_title'] ?? ''} · ${member['display'] ?? ''}', onTap: () => _openInApp('/families/${f['slug'] ?? f['id']}')),
      const SizedBox(height: 6),
      Wrap(spacing: 8, runSpacing: 8, children: [
        _stat(tr('Баланс'), '${w['balance'] ?? 0}'),
        _stat(tr('За тиждень'), '${w['week_earned'] ?? 0}'),
        _stat(tr('Місце'), rating['place'] == null ? '—' : '${rating['place']}/${rating['of']}'),
        _stat(tr('Бали'), '${rating['points'] ?? 0}'),
        _stat(tr('Бізвари'), '${rating['bizwar_wins'] ?? 0}:${rating['bizwar_losses'] ?? 0}'),
        _stat(tr('Варни'), '$warns/${w['warn_limit'] ?? 3}', alert: warns > 0),
        if (w['treasury'] != null) _stat(tr('Казна'), '${w['treasury']}'),
        if (((w['pending_reports'] as num?) ?? 0) > 0) _stat(tr('Звіти чекають'), '${w['pending_reports']}'),
      ]),
      const SizedBox(height: 12),
      Text(tr('Події'), style: _muted),
      if (events.isEmpty && next != null) _event(next),
      for (final e in events.take(5)) if (e is Map) _event(e),
      if (events.isEmpty && next == null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(tr('Найближчих подій немає.'), style: _muted)),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: () => _familySub('reports', form: true),
        style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: BorderSide(color: Colors.white.withValues(alpha: .2))),
        icon: const Icon(Icons.add_task_rounded, size: 18),
        label: Text(tr('Здати звіт')),
      ),
    ]);
  }

  Widget _event(Map e) {
    final at = DateTime.tryParse('${e['starts_at']}')?.toLocal();
    final when = at == null ? '' : '${at.day.toString().padLeft(2, '0')}.${at.month.toString().padLeft(2, '0')} ${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}';
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(children: [
        const Icon(Icons.event_rounded, size: 16, color: Colors.white60),
        const SizedBox(width: 8),
        Expanded(child: Text('${e['title']}', style: _text, maxLines: 1, overflow: TextOverflow.ellipsis)),
        Text(when, style: _muted),
      ]),
    );
  }

  Widget _clans() {
    final d = data['clans'] as Map?;
    final mine = (d?['mine'] as List?) ?? const [];
    return _list([
      for (final c in mine)
        if (c is Map)
          _tile(
            avatar: c['logo_url'] as String?,
            name: '${c['display_name'] ?? c['name']}${c['tag'] != null ? ' [${c['tag']}]' : ''}',
            subtitle: '${c['type_label'] ?? ''} · ${tr('учасників')}: ${c['members_count'] ?? 0}${c['pending'] == true ? ' · ${tr('заявка на розгляді')}' : ''}',
            onTap: () => _openInApp('/clans/${c['slug'] ?? c['id']}'),
          ),
    ], empty: d == null ? null : tr('Ви ще не в клані.'));
  }

  Widget _notifications() {
    final d = data['notifications'] as Map?;
    final list = (d?['notifications'] as List?) ?? const [];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (_int('notifications') > 0)
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () async {
              if (await _send('POST', '/api/v1/notifications/read')) await _refresh();
            },
            child: Text(tr('Прочитати все')),
          ),
        ),
      Expanded(
        child: _list([
          for (final n in list.take(30))
            if (n is Map)
              _tile(
                avatar: (n['actor'] as Map?)?['avatar_url'] as String?,
                name: '${n['text']}',
                subtitle: (n['excerpt'] ?? '').toString(),
                dim: n['read_at'] != null,
                onTap: n['url'] is String ? () => _openInApp(Uri.tryParse(n['url'] as String)?.path ?? '/notifications') : null,
              ),
        ], empty: d == null ? null : tr('Поки тихо.')),
      ),
    ]);
  }

  Widget _quests() {
    final d = data['quests'] as Map?;
    final list = (d?['quests'] as List?) ?? const [];
    return _list([
      for (final q in list)
        if (q is Map)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 7),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text('${q['title']}', style: _text)),
                if (q['claimed'] == true)
                  const Icon(Icons.check_circle_rounded, size: 18, color: Color(0xFF34D399))
                else if (q['done'] == true)
                  TextButton(
                    onPressed: () async {
                      if (await _send('POST', '/api/v1/site/quests/${q['key']}/claim')) await _select('quests');
                    },
                    child: Text('+${q['xp']} XP'),
                  )
                else
                  Text('${q['progress']}/${q['target']}', style: _muted),
              ]),
              const SizedBox(height: 5),
              ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(
                  minHeight: 4,
                  value: ((q['progress'] as num?) ?? 0) / (((q['target'] as num?) ?? 1) == 0 ? 1 : (q['target'] as num)),
                  backgroundColor: Colors.white.withValues(alpha: .08),
                  color: q['done'] == true ? const Color(0xFF34D399) : _accent,
                ),
              ),
            ]),
          ),
    ], empty: d == null ? null : tr('Завдань на сьогодні немає.'));
  }

  Widget _person(Map u, {required String subtitle, VoidCallback? onTap, Widget? trailing}) =>
      _tile(avatar: u['avatar_url'] as String?, name: '${u['name']}', subtitle: subtitle, onTap: onTap, online: true, trailing: trailing);

  Widget _tile({String? avatar, required String name, String subtitle = '', Widget? trailing, VoidCallback? onTap, bool online = false, bool dim = false}) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
          child: Row(children: [
            Stack(children: [
              CircleAvatar(
                radius: 17,
                backgroundColor: Colors.white.withValues(alpha: .1),
                backgroundImage: avatar == null || avatar.isEmpty ? null : NetworkImage(avatar.startsWith('http') ? avatar : '$base$avatar'),
                child: avatar == null || avatar.isEmpty ? Text(name.isEmpty ? '?' : name.characters.first.toUpperCase(), style: _text) : null,
              ),
              if (online) Positioned(right: 0, bottom: 0, child: Container(width: 9, height: 9, decoration: BoxDecoration(color: const Color(0xFF34D399), shape: BoxShape.circle, border: Border.all(color: const Color(0xFF12141A), width: 1.5)))),
            ]),
            const SizedBox(width: 10),
            Expanded(
              child: Opacity(
                opacity: dim ? .6 : 1,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(name, style: _text.copyWith(fontWeight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                  if (subtitle.isNotEmpty) Text(subtitle, style: _muted, maxLines: 1, overflow: TextOverflow.ellipsis),
                ]),
              ),
            ),
            ?trailing,
          ]),
        ),
      );

  Widget _count(int n) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
        decoration: BoxDecoration(color: _accent, borderRadius: BorderRadius.circular(99)),
        child: Text('$n', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
      );

  Widget _stat(String label, String value, {bool alert = false}) => Container(
        width: 92,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(color: Colors.white.withValues(alpha: .06), borderRadius: BorderRadius.circular(12)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(value, style: TextStyle(color: alert ? const Color(0xFFFF7A7F) : Colors.white, fontSize: 15, fontWeight: FontWeight.w800)),
          Text(label, style: _muted.copyWith(fontSize: 11), maxLines: 1, overflow: TextOverflow.ellipsis),
        ]),
      );

  Widget _row(IconData icon, String label, String value, {VoidCallback? onTap}) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2),
          child: Row(children: [
            Icon(icon, size: 18, color: Colors.white70),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: _text)),
            Text(value, style: const TextStyle(color: Color(0xFF8FA6FF), fontSize: 14, fontWeight: FontWeight.w800)),
          ]),
        ),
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
