import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show FocusManager, Size, Widget;
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../api.dart';
import '../game_overlay.dart';
import '../i18n.dart';
import '../push.dart' show streamerPrefKey;
import '../state.dart' show Session;
import '../voice_room.dart' show VoiceCall;
import 'overlay_layout.dart';
import 'overlay_window.dart';

/// Застосунок усередині оверлею: сесія, маршрути й готовий віджет (див. overlayMain у main.dart).
typedef OverlayApp = ({Session session, GoRouter router, Widget app});

/// hidden — служба чекає на гру, на екрані нічого; bubble — крапля; ring — картка дзвінка;
/// panel — відкрита панель; picking — панель сховано, бо поверх неї системний вибір файлів.
enum OverlayPhase { hidden, bubble, ring, panel, picking }

/// Стан ігрового оверлею. Живе в окремому рушії Flutter, який служба тримає між показами, тож усі
/// таймери й запити працюють лише від події shown до closed.
class OverlayController extends ChangeNotifier {
  OverlayController({required this.buildApp, OverlayWindow? window, http.Client? client, this.watchEvery = const Duration(seconds: 5)})
    : window = window ?? OverlayWindow.instance,
      _http = client ?? http.Client();

  static const base = String.fromEnvironment('GC_API', defaultValue: 'https://gamecon.online');
  static const leftKey = 'game_overlay_left', atKey = 'game_overlay_at', callKey = 'game_overlay_call';

  /// Стільки служба чекає на гру, якої немає: далі — до наступного виходу з GameCon.
  static const patience = Duration(minutes: 10);

  final Future<OverlayApp> Function(void Function(String path) openInApp) buildApp;
  final OverlayWindow window;
  final http.Client _http;
  final Duration watchEvery;
  final call = VoiceCall.instance;
  late final Api api = Api(() => token);

  OverlayPhase phase = OverlayPhase.hidden;

  /// Вікно саме змінює розмір: вміст невидимий, щоб не блимав у чужому розмірі.
  bool settling = false;
  bool running = false;
  Size screen = const Size(360, 720);
  bool left = false;
  double at = .3;
  double textScale = 1;

  String? token;
  bool gamesOnly = true;
  bool streamer = false;

  /// «Показати зараз» у налаштуваннях: крапля є й без гри.
  bool shownByHand = false;
  bool offline = false;

  /// Режим стримера: глядачі бачать екран, тож вміст панелі відкриваємо лише за згодою — щоразу наново.
  bool revealed = false;

  /// GameCon відкрито на екрані: крапля лишається тільки заради розмови, що триває.
  bool inApp = false;
  List<String> tabs = const [];
  Map<String, dynamic> pulse = const {};
  bool ready = false;
  String? notice;
  String view = 'app';
  String? shortcut;
  List<Map<String, dynamic>> incoming = const [];
  List<Map<String, dynamic>>? voiceGroups;
  String? familySlug, familyName;
  int? familyId;

  OverlayApp? app;
  bool building = false, buildFailed = false;
  String? _appToken;

  Timer? _pulseTimer, _ringTimer, _watchTimer, _turn;
  StreamSubscription<dynamic>? _messages;
  DateTime? _idleSince;
  int _misses = 0;
  bool _polling = false, _watching = false, _disposed = false;
  Future<void> _queue = Future.value();

  void attach() {
    window.listen(_onWindow);
    _messages = window.messages.listen((data) {
      if (data is! Map || !running) return;
      if (data['in_app'] is bool) {
        inApp = data['in_app'] as bool;
        unawaited(_leaveApp());
      }
      if (data['show'] == true && phase == OverlayPhase.hidden) unawaited(_go(OverlayPhase.bubble));
    });
    call.addListener(_onCall);
  }

  @override
  void dispose() {
    _disposed = true;
    window.listen(null);
    unawaited(_messages?.cancel());
    call.removeListener(_onCall);
    _stopTimers();
    super.dispose();
  }

  void changed() {
    if (!_disposed) notifyListeners();
  }

  void _onWindow(String event, Size? size) {
    switch (event) {
      case 'shown':
        unawaited(start(size));
      case 'screen':
        if (size == null) return;
        // Поворот приходить кількома подіями — ставимо вікно раз, коли він закінчився.
        _turn?.cancel();
        _turn = Timer(const Duration(milliseconds: 200), () {
          screen = size;
          unawaited(_go(phase));
        });
      case 'closed':
        stop();
    }
  }

  /// Вікно показали (воно ще невидиме).
  Future<void> start(Size? size) async {
    running = true;
    inApp = false;
    phase = OverlayPhase.hidden;
    notice = null;
    view = 'app';
    incoming = const [];
    _misses = 0;
    _idleSince = DateTime.now();
    await readPrefs();
    await (await SharedPreferences.getInstance()).setBool(callKey, call.active);
    if (!running) return;
    if (token == null) return close();
    screen = size ?? await _try<Size?>(window.screen) ?? screen;
    if (_appToken != token) _dropApp();
    _stopTimers();
    _watchTimer = Timer.periodic(watchEvery, (_) => watch());
    if (gamesOnly && !shownByHand) {
      await watch();
    } else {
      await _go(OverlayPhase.bubble);
    }
  }

  /// Вікно прибрали: змахнули краплю, закрили з меню або повернулися в GameCon.
  void stop() {
    running = false;
    settling = false;
    _stopTimers();
    FocusManager.instance.primaryFocus?.unfocus();
    app?.session.pausePolling();
    phase = OverlayPhase.hidden;
    incoming = const [];
    // Без вікна розмову нічим керувати — не лишаємо ввімкнений мікрофон.
    if (call.active) unawaited(call.leave());
    changed();
  }

  void _stopTimers() {
    for (final t in [_pulseTimer, _ringTimer, _watchTimer, _turn]) {
      t?.cancel();
    }
    _pulseTimer = _ringTimer = _watchTimer = _turn = null;
  }

  /// Прибрати оверлей. [forever] — ще й вимкнути в налаштуваннях.
  Future<void> close({bool forever = false}) async {
    if (forever) await (await SharedPreferences.getInstance()).setBool(GameOverlay.enabledKey, false);
    await _try(window.close);
    stop();
  }

  Future<T?> _try<T>(Future<T> Function() run) async {
    try {
      return await run();
    } catch (_) {
      return null; // Вікно щойно закрили або Android відмовив — наступна подія приведе стан до ладу.
    }
  }

  // ───────────────────────── Вікно ─────────────────────────

  /// Перехід між станами. Лише один за раз: подвійний натиск чи дзвінок посеред відкриття стають у чергу.
  Future<void> _go(OverlayPhase next) => _queue = _queue.then((_) => _apply(next)).catchError((Object _) {
    settling = false;
    changed();
  });

  Future<void> _apply(OverlayPhase next) async {
    if (!running) return;
    final from = phase;
    if (from == OverlayPhase.bubble && next != from) await _remember();
    final wasShown = from != OverlayPhase.hidden && from != OverlayPhase.picking;
    if (from != next) {
      settling = true;
      changed();
      if (from == OverlayPhase.panel) {
        FocusManager.instance.primaryFocus?.unfocus();
        if (next != OverlayPhase.picking) app?.session.pausePolling();
      }
    }
    final rect = switch (next) {
      OverlayPhase.bubble => OverlayLayout.bubbleRect(screen, left: left, at: at),
      OverlayPhase.ring => OverlayLayout.ringRect(screen, left: left, at: at, scale: textScale),
      OverlayPhase.panel => OverlayLayout.panelRect(screen, left: left),
      _ => null,
    };
    if (rect == null) {
      await window.visible(false);
    } else {
      await window.place(rect, drag: next == OverlayPhase.bubble, keyboard: next == OverlayPhase.panel);
      if (!wasShown) await window.visible(true);
    }
    if (!running) return;
    phase = next;
    settling = false;
    _timers();
    changed();
  }

  /// Пульс і дзвінки питаємо, лише коли є що показати.
  void _timers() {
    final seen = phase != OverlayPhase.hidden && phase != OverlayPhase.picking;
    if (!seen) {
      _pulseTimer?.cancel();
      _ringTimer?.cancel();
      _pulseTimer = _ringTimer = null;
      return;
    }
    if (_pulseTimer != null) return;
    _pulseTimer = Timer.periodic(const Duration(seconds: 30), (_) => refresh());
    _ringTimer = Timer.periodic(const Duration(seconds: 6), (_) => pollCalls());
    unawaited(refresh());
    unawaited(pollCalls());
  }

  /// Куди людина відтягнула краплю.
  Future<void> _remember() async {
    final p = await _try(window.position);
    if (p == null) return;
    final spot = OverlayLayout.anchor(screen, p);
    if (spot.left == left && (spot.at - at).abs() < .005) return;
    left = spot.left;
    at = spot.at;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(leftKey, left);
    await prefs.setDouble(atKey, at);
  }

  Future<void> openPanel() async {
    revealed = false;
    notice = null;
    await _go(OverlayPhase.panel);
    if (phase != OverlayPhase.panel) return;
    await readPrefs();
    if (token == null) return close();
    if (_appToken != token) _dropApp();
    app?.session.resumePolling();
    changed();
    unawaited(ensureApp());
    unawaited(refresh());
  }

  Future<void> collapse() => _go(incoming.isNotEmpty && !call.active ? OverlayPhase.ring : OverlayPhase.bubble);

  /// Системний вибір фото відкрито поверх гри: панель не має його затуляти.
  Future<void> beforePick() => _go(OverlayPhase.picking);
  Future<void> afterPick() async {
    if (phase == OverlayPhase.picking) await _go(OverlayPhase.panel);
  }

  // ───────────────────────── Гра на екрані ─────────────────────────

  Future<void> watch() async {
    if (!running || _watching) return;
    _watching = true;
    try {
      await _watch();
    } finally {
      _watching = false;
    }
  }

  Future<void> _watch() async {
    // Панель чи вибір файлів відкрила сама людина — не ховаємо з-під рук.
    if (phase == OverlayPhase.panel || phase == OverlayPhase.picking) return;
    if (phase == OverlayPhase.bubble) await _remember();
    final now = await _try(window.foreground);
    if (now == null || !running) return;
    if (!now.allowed) {
      // Без «Доступу до використання» не дізнатися, чи йде гра.
      if (gamesOnly && !shownByHand && !call.active) await close();
      return;
    }
    if (!gamesOnly || shownByHand) return;
    if (now.game != null) {
      _misses = 0;
      _idleSince = null;
      if (phase == OverlayPhase.hidden) await _go(OverlayPhase.bubble);
      return;
    }
    if (call.active) return;
    // Одна відповідь «не гра» буває між екранами самої гри (реклама, вхід), тож чекаємо другої.
    if (phase != OverlayPhase.hidden && ++_misses >= 2) {
      _idleSince = DateTime.now();
      await _go(OverlayPhase.hidden);
    } else if (phase == OverlayPhase.hidden && DateTime.now().difference(_idleSince ??= DateTime.now()) > patience) {
      await close();
    }
  }

  /// Повернулися в GameCon без розмови — оверлей зайвий.
  Future<void> _leaveApp() async {
    if (running && inApp && !call.active) await close();
  }

  // ───────────────────────── Дані ─────────────────────────

  /// Вибір кнопок, акаунт і режим стримера могли змінитися в застосунку, поки оверлей живе.
  Future<void> readPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final modules = prefs.getStringList('game_overlay_modules');
    final chosen = prefs.getStringList(GameOverlay.sectionsKey) ?? GameOverlay.defaults;
    token = prefs.getString('token');
    gamesOnly = (prefs.getString(GameOverlay.modeKey) ?? 'games') == 'games';
    shownByHand = prefs.getBool(GameOverlay.nowKey) == true;
    streamer = prefs.getBool(streamerPrefKey) == true;
    if (phase != OverlayPhase.bubble) {
      left = prefs.getBool(leftKey) ?? false;
      at = prefs.getDouble(atKey) ?? .3;
    }
    // Кнопку без свого модуля (вимкнено в режимі людини) не показуємо.
    tabs = [
      for (final s in GameOverlay.sections.keys)
        if (chosen.contains(s) && (GameOverlay.sections[s] == null || modules == null || modules.contains(GameOverlay.sections[s]))) s,
    ];
  }

  Map<String, String> get _headers => {
    'Accept': 'application/json',
    'Authorization': 'Bearer $token',
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };

  Future<Map<String, dynamic>?> _get(String path) async {
    try {
      final res = await _http.get(Uri.parse('$base$path'), headers: _headers).timeout(const Duration(seconds: 12));
      offline = false;
      if (res.statusCode != 200) return null;
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      return body is Map ? Map<String, dynamic>.from(body) : null;
    } catch (_) {
      offline = true;
      return null;
    }
  }

  Future<bool> _send(String method, String path, [Object? body]) async {
    try {
      final req = http.Request(method, Uri.parse('$base$path'))..headers.addAll(_headers);
      if (body != null) req.body = jsonEncode(body);
      final res = await http.Response.fromStream(await _http.send(req)).timeout(const Duration(seconds: 12));
      return res.statusCode < 400;
    } catch (_) {
      return false;
    }
  }

  int count(String key) => (pulse[key] as num?)?.toInt() ?? 0;

  /// Непрочитане на краплі. У режимі стримера її бачать глядачі — числа немає.
  int get unread => streamer ? 0 : count('messages') + count('notifications');

  Future<void> refresh() async {
    if (!running || token == null) return;
    final p = await _get('/api/v1/me/pulse-widget');
    if (p != null) pulse = p;
    if (phase == OverlayPhase.panel) {
      if (tabs.contains('ready')) ready = (await _get('/api/v1/site/ready'))?['mine'] is Map;
      if (tabs.contains('family')) await _family();
      if (view == 'voice') await loadVoice();
    }
    changed();
  }

  Future<void> _family() async {
    if (familyId != null) return;
    final fam = ((await _get('/api/v1/me/family-widget'))?['families'] as List?)?.whereType<Map>().firstOrNull?['family'] as Map?;
    familySlug = fam?['slug'] as String?;
    familyId = (fam?['id'] as num?)?.toInt();
    familyName = fam?['name'] as String?;
  }

  Future<void> loadVoice() async {
    final groups = <Map<String, dynamic>>[];
    await _family();
    if (familyId != null) {
      final d = await _get('/api/v1/voice/family/$familyId');
      if (d != null) {
        groups.add({...d, 'owner': {'type': 'family', 'id': familyId, 'name': familyName}});
      }
    }
    final clans = (await _get('/api/v1/site/clans'))?['mine'] as List? ?? const [];
    for (final c in clans.whereType<Map>().where((c) => c['pending'] != true).take(3)) {
      final d = await _get('/api/v1/voice/clan/${c['id']}');
      if (d != null) {
        groups.add({...d, 'owner': {'type': 'clan', 'id': c['id'], 'name': c['display_name'] ?? c['name']}});
      }
    }
    voiceGroups = groups;
    changed();
  }

  Future<void> toggleReady() async {
    final ok = ready ? await _send('DELETE', '/api/v1/site/ready') : await _send('PUT', '/api/v1/site/ready', {'minutes': 60});
    if (ok) {
      ready = !ready;
    } else {
      say(tr('Не вдалося. Перевірте зв’язок і спробуйте ще раз.'));
    }
    changed();
  }

  void say(Object? message) {
    notice = message == null ? null : '$message'.replaceFirst('Exception: ', '');
    changed();
  }

  // ───────────────────────── Дзвінки ─────────────────────────

  bool _hadCall = false;

  void _onCall() {
    if (call.active != _hadCall) {
      _hadCall = call.active;
      // Головний застосунок не прибирає краплю, доки в ній триває розмова.
      unawaited(SharedPreferences.getInstance().then((p) => p.setBool(callKey, _hadCall)));
      if (!_hadCall) unawaited(_leaveApp());
    }
    changed();
  }

  Future<void> pollCalls() async {
    if (!running || token == null || _polling) return;
    _polling = true;
    final d = await _get('/api/v1/calls/incoming');
    _polling = false;
    if (d == null || !running) return;
    incoming = [
      for (final c in (d['calls'] as List? ?? const []))
        if (c is Map) Map<String, dynamic>.from(c),
    ];
    await _ring();
  }

  /// Дзвонять — краплю змінює картка дзвінка; гру вона не закриває.
  Future<void> _ring() async {
    if (incoming.isNotEmpty && phase == OverlayPhase.bubble && !call.active) {
      await _go(OverlayPhase.ring);
    } else if (incoming.isEmpty && phase == OverlayPhase.ring) {
      await _go(OverlayPhase.bubble);
    } else {
      changed();
    }
  }

  String callTitle(Map<String, dynamic> c) => streamer ? tr('Дзвінок') : (c['title'] ?? (c['caller'] as Map?)?['name'] ?? tr('Дзвінок')).toString();

  Future<void> decline(Map<String, dynamic> c) async {
    incoming = [
      for (final x in incoming)
        if (x['id'] != c['id']) x,
    ];
    unawaited(_send('POST', '/api/v1/calls/${c['id']}/decline'));
    await _ring();
  }

  Future<void> answer(Map<String, dynamic> c) async {
    incoming = [
      for (final x in incoming)
        if (x['id'] != c['id']) x,
    ];
    await _ring();
    await call.answer(api, (c['id'] as num).toInt(), (c['conversation_id'] as num).toInt(), callTitle(c), onError: say);
  }

  Future<void> joinRoom(Map<String, dynamic> room, Map owner) async {
    await call.join(api, room, label: '${owner['name']}', route: owner['type'] == 'family' ? '/families' : '/clans', onError: say);
    await loadVoice();
  }

  // ───────────────────────── Застосунок у панелі ─────────────────────────

  /// Збираємо при першому відкритті панелі: крапля в грі має важити мінімум.
  Future<void> ensureApp() async {
    if (app != null || building || token == null) return;
    building = true;
    buildFailed = false;
    final mine = token;
    changed();
    try {
      final made = await buildApp((path) => unawaited(openInApp(path)));
      if (mine == token) {
        app = made;
        _appToken = mine;
      } else {
        made.session.dispose();
      }
    } catch (_) {
      buildFailed = true;
    }
    building = false;
    changed();
  }

  /// Увійшли в інший акаунт — старий застосунок у панелі показував би чужі чати.
  void _dropApp() {
    final old = app;
    app = null;
    _appToken = null;
    pulse = const {};
    voiceGroups = null;
    familyId = null;
    familySlug = familyName = shortcut = null;
    ready = false;
    old?.session.dispose();
  }

  String? get location => app?.router.routerDelegate.currentConfiguration.uri.toString();

  Future<void> openInApp([String? path]) async {
    final done = await _try(() => window.open('https://gamecon.online${path ?? location ?? '/feed'}'));
    if (done != true) say(tr('Не вдалося відкрити GameCon. Відкрийте застосунок самі.'));
  }

  Future<void> tap(String key) async {
    if (key == 'ready') return toggleReady();
    view = key == 'voice' ? 'voice' : 'app';
    shortcut = key;
    changed();
    if (key == 'voice') return loadVoice();
    app?.router.go(switch (key) {
      'friends' || 'playing' => '/friends?tab=online',
      'chats' => '/messages',
      'family' => familySlug == null ? '/families' : '/families/$familySlug',
      'report' => familySlug == null ? '/families' : '/families/$familySlug?tab=reports',
      'clans' => '/clans',
      'notifications' => '/notifications',
      'quests' => '/quests',
      _ => '/feed',
    });
  }

  /// «Назад» телефона в панелі: спершу екран назад, а з першого — згорнути.
  void back() {
    if (view == 'voice') {
      view = 'app';
      shortcut = null;
      return changed();
    }
    final router = app?.router;
    if (router != null && router.canPop()) {
      router.pop();
    } else {
      unawaited(collapse());
    }
  }
}
