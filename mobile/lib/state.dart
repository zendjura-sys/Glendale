import 'dart:async';
import 'thumb.dart';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:just_audio/just_audio.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'account_store.dart';
import 'api.dart';
import 'app_login.dart' show appLoginIdFrom;
import 'nav_items.dart';
import 'subscription.dart';
import 'theme_controller.dart';
import 'i18n.dart';
import 'web_links.dart';

/// Під яким пальцем лежить головна дія; [off] — пошук і дія вгорі, як раніше.
enum ThumbSide { off, right, left }

class Session extends ChangeNotifier {
  Session(this.prefs, {this.embedded = false}) : api = Api(() => _token) {
    _token = prefs.getString('token');
    accounts = AccountVault.read(prefs);
    returnAccountId = prefs.getInt(AccountVault.returnKey);
    // Прапорець «додаємо акаунт» має сенс лише поки активної сесії немає.
    addingAccount = _token == null && (prefs.getBool(AccountVault.addingKey) ?? false);
    if (_token != null && prefs.getBool(AccountVault.addingKey) == true) unawaited(prefs.remove(AccountVault.addingKey));
    subscription = SubscriptionController(api, prefs);
  }

  final SharedPreferences prefs;
  final Api api;

  String? get localWallpaper => myId == null ? null : prefs.getString('wallpaper.$myId');

  Future<void> setLocalWallpaper(int account, String? path) async {
    final key = 'wallpaper.$account';
    final ok = path == null ? await prefs.remove(key) : await prefs.setString(key, path);
    if (!ok) throw StateError(tr('Не вдалося зберегти фон.'));
    if (myId == account) notifyListeners();
  }

  // Only mounted profile pages own a skin. Never persist it in appearance settings.
  final _skins = <Object, ({int epoch, String path, String? url})>{};

  String? skinFor(String path) => _skins.values.where((e) => e.epoch == shellEpoch && e.path == path).lastOrNull?.url;

  void setPageSkin(Object owner, String path, String? url) {
    final before = skinFor(path);
    _skins[owner] = (epoch: shellEpoch, path: path, url: url);
    if (before != skinFor(path)) notifyListeners();
  }

  void releasePageSkin(Object owner) {
    final removed = _skins.remove(owner);
    if (removed != null && removed.url != skinFor(removed.path)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (hasListeners) notifyListeners();
      });
    }
  }

  bool get singleWindow => prefs.getBool('layout.singleWindow') ?? false;

  void setSingleWindow(bool value) {
    unawaited(prefs.setBool('layout.singleWindow', value));
    notifyListeners();
  }

  /// Застосунок у ігровому оверлеї (окремий рушій поруч із головним): вхід і вихід — лише в самому
  /// GameCon, тож тут збій перевірки сесії не стирає токен, а підписку перевіряє головний застосунок.
  final bool embedded;
  static String? _token;

  /// GameCon+ цього акаунта: статус і покупка через Google Play Billing (див. subscription.dart, play_billing.dart).
  late final SubscriptionController subscription;

  static bool get hasToken => _token != null;

  String? get token => _token;
  Map<String, dynamic>? _me;
  Map<String, dynamic>? get me => _me;
  set me(Map<String, dynamic>? value) {
    _me = value;
    if (value?['thumb_ext'] case final String ext) Thumbs.ext = ext;
  }

  /// Сайт вимагає підтверджену пошту, а її ще не підтверджено — показуємо екран «Підтвердіть пошту».
  bool get needsEmailVerification => me?['email_verification_required'] == true && me?['email_verified'] == false;
  bool ready = false;
  Uri? handoff;
  String? notice;
  int spotifyStamp = 0;
  int unreadNotifications = 0;
  int unreadChats = 0;
  Timer? _poll;

  /// Що зробити при виході з акаунта (напр. стерти завантажену музику — приватність).
  final logoutHooks = <Future<void> Function()>[];

  /// Акаунти цього телефона (токени + картки). Порожньо, поки людину не додавали через перемикач.
  List<StoredAccount> accounts = [];

  /// Іде звичайний вхід, який додасть акаунт, а не замінить список.
  bool addingAccount = false;

  /// Куди повернутися, якщо додавання скасували.
  int? returnAccountId;

  /// Зростає при зміні активного акаунта — оболонка перебудовує екрани.
  int shellEpoch = 0;

  /// Профіль узято з телефону, бо на старті не було інтернету: оновиться, щойно зв’язок повернеться.
  bool _staleMe = false;

  String? get username => text(me?['username']);
  int? get myId => me?['id'] is int ? me!['id'] as int : int.tryParse('${me?['id']}');
  bool get isAdmin => me?['role'] == 'admin';

  /// Реакція на подвійний дотик; порожньо — вимкнено.
  String get quickReaction => me == null ? '' : (me!['quick_reaction'] as String? ?? '❤️');
  Future<void> setQuickReaction(String emoji) async {
    final before = quickReaction;
    me?['quick_reaction'] = emoji;
    notifyListeners();
    try {
      await api.put(Api.site('/settings/reaction'), {'emoji': emoji});
      _rememberMe();
    } catch (_) {
      me?['quick_reaction'] = before;
      notifyListeners();
      rethrow;
    }
  }

  /// «Живе скло»: вікна виростають з кнопок, шапка профілю стискається в капсулу. Для всіх — плагін (типово вимкнено);
  /// адміністратор може перевірити рух на своєму телефоні раніше: Налаштування → Центр вигляду.
  bool get glassMotion => pluginOn('glass_motion') || glassMotionTrial;
  bool get glassMotionTrial => isAdmin && prefs.getBool('glass.motion') == true;
  void setGlassMotionTrial(bool on) {
    unawaited(prefs.setBool('glass.motion', on));
    notifyListeners();
  }

  /// «Усе під великим пальцем»: з якого боку капсули головна дія. Діє на цьому телефоні, типово вимкнено.
  ThumbSide get thumbSide => ThumbSide.values.asNameMap()[prefs.getString('thumb.side')] ?? ThumbSide.off;
  void setThumbSide(ThumbSide side) {
    unawaited(prefs.setString('thumb.side', side.name));
    notifyListeners();
  }

  /// Команда: адміністратор або модератор (його розділи визначає сервер).
  bool get isStaff => isAdmin || me?['role'] == 'moderator';

  String get _navKey => 'nav.tabs.${myId ?? 0}';

  /// Розділи нижньої панелі, які обрав цей акаунт.
  /// Вибір зберігається в акаунті й однаковий на сайті та в застосунку; локальна копія —
  /// поки профіль ще не завантажився.
  /// Розділи, увімкнені для цього акаунта (режим соцмережі й адмінка); null — ще не відомо.
  /// Рік «Підсумків року», якщо зараз їхній сезон (грудень — січень).
  int? get wrappedYear => me?['wrapped'] is int ? me!['wrapped'] as int : null;

  /// Кнопки ШІ в чаті — за плагінами сайту `ai_writer` (ШІ-редактор) і `ai_summary` (підсумок бесіди).
  /// Функції-плагіни сайту, які показує й застосунок (напр. `gif_search`).
  bool pluginOn(String key) => me?['plugins'] is Map && (me!['plugins'] as Map)[key] == true;

  /// Перемикач акаунтів увімкнено на сайті (плагін `account_switcher` у профілі).
  bool get accountSwitcherOn => pluginOn('account_switcher');

  List<StoredAccount> get otherAccounts => [for (final account in accounts) if (account.id != myId) account];

  bool get canAddAccount => accountSwitcherOn && accounts.length < AccountVault.maxAccounts;

  StoredAccount? stored(int id) {
    for (final account in accounts) {
      if (account.id == id) return account;
    }
    return null;
  }

  bool aiOn(String key) => me?['ai'] is Map && (me!['ai'] as Map)[key] == true;

  Set<String>? get modules => me?['modules'] is List ? {for (final key in me!['modules'] as List) if (key != 'cinema') '$key'} : null;

  String get _layoutKey => 'home.layout.${myId ?? 0}';

  HomeNavigation get navigation {
    final cards = me?['android_carousel'];
    return HomeNavigation(
      visible: [
        ...visibleNav(modules, menuOrder),
        ...extraSections(modules, pluginOn),
        ...personalLinks(modules, pluginOn),
      ],
      tabs: navTabs,
      cards: cards is List ? cards.whereType<String>().toList() : const ['ready', 'party', 'servers', 'clans'],
      ready: pluginOn('ready_to_play'),
      tournaments: pluginOn('server_tournaments'),
      preferences: prefs.getStringList(_layoutKey) ?? const [],
    );
  }

  /// Своє розташування розділів на цьому телефоні; null — типове.
  List<String>? get homeLayout => prefs.getStringList(_layoutKey);

  Future<void> setHomeLayout(List<String>? layout) async {
    await (layout == null ? prefs.remove(_layoutKey) : prefs.setStringList(_layoutKey, layout));
    notifyListeners();
  }

  bool _savingNavigation = false;
  bool get savingNavigation => _savingNavigation;
  Future<void> placeSection(String path, NavZone destination, {int? index}) async {
    if (_savingNavigation) return;
    final layout = navigation;
    final current = layout.zones.entries.where((entry) => entry.value.contains(path)).firstOrNull?.key;
    if (current == null || current != destination && !layout.allows(path, destination)) return;
    if (current == NavZone.dock && destination != current && navTabs.length == 1) return;
    final key = _layoutKey;
    layout.zones[current]!.remove(path);
    final target = layout.zones[destination]!;
    if (destination == NavZone.quick && target.length == 5) {
      layout.zones[NavZone.more]!.insert(0, target.removeLast());
    }
    target.insert((index ?? target.length).clamp(0, target.length), path);
    final next = [
      for (final entry in layout.zones.entries)
        if (entry.key != NavZone.dock)
          for (final p in entry.value) '${entry.key.name}:$p',
      for (final old in prefs.getStringList(key) ?? const <String>[])
        if (!layout.items.containsKey(old.split(':').last)) old,
    ];
    _savingNavigation = true;
    notifyListeners();
    try {
      if (current == NavZone.dock || destination == NavZone.dock) {
        await setNavTabs(layout.zones[NavZone.dock]!);
      }
      await prefs.setStringList(key, next);
    } finally {
      _savingNavigation = false;
      notifyListeners();
    }
  }

  Future<void> resetNavigation() async {
    if (_savingNavigation) return;
    final key = _layoutKey;
    _savingNavigation = true;
    notifyListeners();
    try {
      final allowed = visibleNav(modules).map((item) => item.path).toSet();
      await setNavTabs(defaultNav.where(allowed.contains).toList());
      await prefs.remove(key);
    } finally {
      _savingNavigation = false;
      notifyListeners();
    }
  }

  List<String> get navTabs {
    final server = me?['nav_tabs'];
    final saved = server is List ? [for (final key in server) '/$key'] : prefs.getStringList(_navKey);
    final available = visibleNav(modules).map((item) => item.path).toSet();
    const previousDefault = ['/profile','/feed','/messages','/friends'];
    final standard = previousDefault.where(available.contains).toList();
    final paths = saved == null || listEquals(saved,standard) ? defaultNav : saved;
    final clean = cleanNav(paths.where(available.contains));
    if (clean.isNotEmpty) return clean;
    final fallback = defaultNav.where(available.contains).toList();
    return fallback.isNotEmpty ? fallback : ['/feed'];
  }

  /// Свій порядок розділів меню (ключі без «/»), спільний із сайтом і ПК.
  List<String> get menuOrder => me?['menu_order'] is List ? [for (final key in me!['menu_order'] as List) '$key'] : const [];

  Future<void> setMenuOrder(List<String> keys) async {
    final previous = me?['menu_order'];
    me?['menu_order'] = keys;
    notifyListeners();
    try {
      final res = await api.put(Api.site('/settings/navigation/order'), {'order': keys});
      if (res['menu_order'] is List) me?['menu_order'] = res['menu_order'];
    } catch (_) {
      me?['menu_order'] = previous;
      notifyListeners();
      rethrow;
    }
  }

  Future<void> setNavTabs(List<String> tabs) async {
    final clean = cleanNav(tabs);
    if (clean.isEmpty) return;
    final previous = me?['nav_tabs'];
    final previousLocal = prefs.getStringList(_navKey);
    Future<void> keep(List<String>? local) => local == null || listEquals(local, defaultNav) ? prefs.remove(_navKey) : prefs.setStringList(_navKey, local);

    me?['nav_tabs'] = [for (final path in clean) path.substring(1)];
    await keep(clean);
    notifyListeners();
    if (me == null) return;
    try {
      await api.put(Api.site('/settings/navigation'), {'tabs': me!['nav_tabs']});
    } catch (_) {
      me?['nav_tabs'] = previous;
      await keep(previousLocal);
      notifyListeners();
      rethrow;
    }
  }

  Future<void> boot() async {
    // Швидкий старт: є збережений профіль — перший екран одразу з нього, свіжий /me — у фоні.
    final cached = _token == null || embedded ? null : _cachedMe();
    if (cached != null) {
      me = cached;
      _startPolling();
      ready = true;
      notifyListeners();
      unawaited(_refreshAfterBoot());
      return;
    }
    if (_token != null) {
      try {
        me = await api.me();
        _rememberMe();
        accounts = await AccountVault.touch(prefs, _token!, me!);
        _syncTheme();
        _startPolling();
        if (!embedded) unawaited(subscription.refreshSubscriptionStatus());
      } catch (e) {
        final cached = _cachedMe();
        if (embedded) {
          me = cached;
          if (cached != null) _startPolling();
          ready = true;
          notifyListeners();
          return;
        }
        if (e is ApiException && e.status == null && cached != null) {
          // Немає інтернету: лишаємося в акаунті (завантажена музика грає офлайн).
          me = cached;
          _staleMe = true;
          _startPolling();
        } else {
          final dead = _token;
          await clear();
          if (dead != null) {
            final stale = accounts.where((a) => a.token == dead).toList();
            for (final account in stale) {
              accounts = await AccountVault.forget(prefs, account.id);
            }
            if (stale.isNotEmpty) notifyListeners();
          }
        }
      }
    }
    ready = true;
    notifyListeners();
  }

  /// Свіжий профіль після швидкого старту. Вихід — лише коли сервер не визнає токен
  /// (401) чи акаунт заблоковано (403); без мережі й при збоях сервера лишаємося в акаунті.
  Future<void> _refreshAfterBoot() async {
    final token = _token;
    try {
      await refreshMe();
      if (!embedded) unawaited(subscription.refreshSubscriptionStatus());
    } catch (e) {
      if (token == null || token != _token) return;
      if (e is ApiException && (e.status == 401 || e.status == 403)) {
        await clear();
        final stale = accounts.where((a) => a.token == token).toList();
        for (final account in stale) {
          accounts = await AccountVault.forget(prefs, account.id);
        }
        notifyListeners();
      } else {
        _staleMe = true;
      }
    }
  }

  Future<void> saveToken(String value, Map<String, dynamic>? user, {bool remember = true}) async {
    // Як на сайті: перший вхід сам по собі список не починає. Додавання або вже збережені акаунти — так.
    final keep = addingAccount || accounts.isNotEmpty;
    final previous = myId;
    _token = value;
    if (remember) {
      await prefs.setString('token', value);
    } else {
      await prefs.remove('token');
      await prefs.remove('me.cache');
    }
    me = user ?? await api.me();
    addingAccount = false;
    returnAccountId = null;
    await prefs.remove(AccountVault.addingKey);
    await prefs.remove(AccountVault.returnKey);
    if (remember && me != null) accounts = keep ? await AccountVault.remember(prefs, value, me!) : await AccountVault.touch(prefs, value, me!);
    _rememberMe();
    _syncTheme();
    _startPolling();
    unawaited(subscription.refreshSubscriptionStatus());
    if (previous != myId) shellEpoch++;
    notifyListeners();
  }

  Future<void> refreshMe() async {
    me = await api.me();
    _staleMe = false;
    _rememberMe();
    final token = _token;
    if (token != null && me != null) accounts = await AccountVault.touch(prefs, token, me!);
    _syncTheme();
    notifyListeners();
  }

  /// Запам’ятати поточний акаунт і піти на звичайний вхід по ще один (токен не відкликається).
  Future<void> prepareAddAccount() async {
    final token = _token;
    if (token != null && me != null) {
      accounts = await AccountVault.remember(prefs, token, me!);
      returnAccountId = myId;
      if (returnAccountId != null) await prefs.setInt(AccountVault.returnKey, returnAccountId!);
    }
    addingAccount = true;
    await prefs.setBool(AccountVault.addingKey, true);
    await _dropActive(forget: false);
  }

  /// Скасувати додавання й повернути акаунт, з якого пішли.
  Future<bool> cancelAdd() async {
    final id = returnAccountId ?? prefs.getInt(AccountVault.returnKey);
    if (id == null) {
      addingAccount = false;
      await prefs.remove(AccountVault.addingKey);
      notifyListeners();
      return false;
    }
    return switchTo(id);
  }

  /// Увійти в уже збережений акаунт: підмінити токен і профіль, перебудувати оболонку.
  /// false — токена більше немає (401/403): акаунт прибрано зі списку.
  Future<bool> switchTo(int id) async {
    final account = stored(id);
    if (account == null) return false;
    if (id == myId && _token == account.token && !addingAccount) return true;
    final leaving = _token != null && myId != null && myId != id;
    if (leaving) await _runLogoutHooks();
    _poll?.cancel();
    _poll = null;
    _token = account.token;
    await prefs.setString('token', account.token);
    me = Map<String, dynamic>.from(account.profile);
    unreadChats = 0;
    unreadNotifications = 0;
    addingAccount = false;
    returnAccountId = null;
    await prefs.remove(AccountVault.addingKey);
    await prefs.remove(AccountVault.returnKey);
    _staleMe = true;
    await subscription.reset();
    var ok = true;
    try {
      final loaded = await api.me();
      me = loaded;
      _staleMe = false;
      _rememberMe();
      accounts = await AccountVault.touch(prefs, account.token, loaded);
      _syncTheme();
    } catch (e) {
      if (e is ApiException && (e.status == 401 || e.status == 403)) {
        accounts = await AccountVault.forget(prefs, id);
        _token = null;
        me = null;
        await prefs.remove('token');
        await prefs.remove('me.cache');
        _staleMe = false;
        ok = false;
      } else {
        _rememberMe();
        _syncTheme();
      }
    }
    if (ok) {
      _startPolling();
      unawaited(subscription.refreshSubscriptionStatus());
    }
    shellEpoch++;
    notifyListeners();
    return ok;
  }

  /// Прибрати акаунт із телефона. Поточний — це вихід (токен відкликається).
  Future<void> removeAccount(int id) async {
    final account = stored(id);
    if (account == null) return;
    if (id == myId && _token != null) {
      try {
        await api.post('/api/v1/logout');
      } catch (_) {}
      await clear();
      return;
    }
    await Api.logoutToken(account.token);
    accounts = await AccountVault.forget(prefs, id);
    notifyListeners();
  }

  Future<void> clear() => _dropActive(forget: true);

  Future<void> _dropActive({required bool forget}) async {
    final id = myId;
    _poll?.cancel();
    _poll = null;
    _token = null;
    me = null;
    unreadChats = 0;
    unreadNotifications = 0;
    await prefs.remove('token');
    await prefs.remove('me.cache');
    _staleMe = false;
    await _runLogoutHooks();
    if (forget && id != null) accounts = await AccountVault.forget(prefs, id);
    if (forget) {
      addingAccount = false;
      returnAccountId = null;
      await prefs.remove(AccountVault.addingKey);
      await prefs.remove(AccountVault.returnKey);
    }
    await subscription.reset();
    shellEpoch++;
    notifyListeners();
  }

  Future<void> _runLogoutHooks() async {
    for (final hook in logoutHooks) {
      try {
        await hook();
      } catch (_) {}
    }
  }

  /// Режим стримера зараз: увімкнений вручну або сам — поки йде власний ефір (рахує сервер).
  bool get streamerMode {
    final p = me?['prefs'];
    return p is Map && (p['streamer_mode_active'] == true || p['streamer_mode'] == true);
  }

  void _rememberMe() {
    if (prefs.getString('token') == null) return;
    final value = me;
    if (value == null) return;
    unawaited(prefs.setBool('streamer.active', streamerMode));
    try {
      unawaited(prefs.setString('me.cache', jsonEncode(value)));
    } catch (_) {}
  }

  Map<String, dynamic>? _cachedMe() {
    try {
      final raw = jsonDecode(prefs.getString('me.cache') ?? '');
      return raw is Map ? Map<String, dynamic>.from(raw) : null;
    } catch (_) {
      return null;
    }
  }

  /// Тема з акаунта (та сама, що на сайті).
  void _syncTheme() {
    // Тема — частина режиму (група 1): «Кіноман» темний, поки діє режим; власний вибір не перезаписуємо.
    final look = me?['mode_look'];
    final forced = look is Map && (look['theme'] == 'dark' || look['theme'] == 'light') ? look['theme'] as String : null;
    final theme = forced ?? me?['theme'];
    if (theme is String && theme != ThemeController.instance.pref) ThemeController.instance.setPref(theme, save: forced == null);
  }

  /// Змінити тему: одразу тут і в акаунті (сайт підхопить при наступному відкритті).
  Future<void> setTheme(String value) async {
    ThemeController.instance.setPref(value);
    if (me != null) me!['theme'] = value;
    if (_token == null) return;
    try {
      await api.put(Api.site('/settings/theme'), {'theme': value});
    } catch (_) {
      // Немає мережі — вибір лишається на телефоні й піде на сервер наступного разу.
    }
  }

  /// Оверлей згорнуто в краплю — лічильники не опитуємо (крапля має свій легкий пульс).
  void pausePolling() => _poll?.cancel();

  void resumePolling() {
    if (me != null) _startPolling();
  }

  void _startPolling() {
    _poll?.cancel();
    refreshCounters();
    _poll = Timer.periodic(const Duration(seconds: 30), (_) => refreshCounters());
  }

  /// Лічильники для дзвіночка й вкладки «Чати» (на сайті їх оновлює Reverb).
  Future<void> refreshCounters() async {
    if (_token == null) return;
    // До підтвердження пошти сервер відмовляє в усьому, крім профілю.
    if (needsEmailVerification) return;
    try {
      final notes = await api.get('/api/v1/notifications');
      final chats = await api.get('/api/v1/messages');
      if (_staleMe) unawaited(refreshMe().catchError((_) {}));
      final n = int.tryParse('${notes['unread'] ?? 0}') ?? 0;
      final c = int.tryParse('${chats['unread'] ?? 0}') ?? 0;
      if (n != unreadNotifications || c != unreadChats) {
        unreadNotifications = n;
        unreadChats = c;
        notifyListeners();
      }
    } catch (_) {}
  }

  void takeLink(Uri uri) {
    if (uri.scheme != 'gamecon' && appLoginIdFrom(uri) == null && siteLinkPath(uri) == null) return;
    handoff = uri;
    notifyListeners();
  }

  void consumeLink() {
    handoff = null;
  }

  void noteSpotify() {
    spotifyStamp++;
    notifyListeners();
  }

  void toast(String message) {
    notice = message;
    notifyListeners();
  }

  @override
  void dispose() {
    _poll?.cancel();
    subscription.dispose();
    super.dispose();
  }
}

/// Один трек у черзі програвача: локальний трек GameCon або інтернет-радіостанція (живий потік).
class QueueTrack {
  QueueTrack({
    required this.id,
    required this.url,
    required this.title,
    required this.artist,
    this.cover,
    this.album,
    this.genre,
    this.userId,
    this.hasLyrics = false,
    String? key,
    this.source = 'local',
    this.live = false,
    this.quality,
    this.seconds = 0,
    this.favorite = false,
    this.inLibrary = false,
    this.homepage,
    this.year,
    this.audio,
    this.plays = 0,
  }) : key = key ?? (id == null ? url : 'local:$id');

  /// id треку GameCon; у радіостанції — null (її id з іншої таблиці, див. [key]).
  final int? id;
  final String url;
  final String title;
  final String artist;
  final String? cover;
  final String? album;
  final String? genre;
  final int? userId;

  /// У треку є текст (караоке, якщо з мітками LRC).
  final bool hasLyrics;

  /// Унікальний ключ картки, як на сайті: `local:42`, `radio:7`.
  final String key;

  /// `local` — трек GameCon, `radio` — інтернет-радіо.
  final String source;

  /// Пряма трансляція: без тривалості й перемотування.
  final bool live;

  /// Якість файлу: lossy, lossless (без втрат) чи hires.
  final String? quality;
  final int seconds;

  /// Зірочка «Улюблене» й «у медіатеці» — міняються з плеєра.
  bool favorite;
  bool inLibrary;

  /// Сайт радіостанції.
  final String? homepage;

  /// Для «Відомостей про пісню»: рік, формат файлу {codec, sample_rate, bit_depth, bitrate, channels}
  /// і скільки разів слухали.
  final int? year;
  final Map<String, dynamic>? audio;
  final int plays;

  bool get local => source == 'local' && id != null;

  /// Картка (ті ж ключі, що віддає сервер): для листа редагування й меню треку.
  Map<String, dynamic> toCard() => {
        'id': id,
        'key': key,
        'source': source,
        'url': url,
        'title': title,
        'artist': artist,
        'album': album,
        'genre': genre,
        'cover_url': cover,
        'user_id': userId,
        'has_lyrics': hasLyrics,
        'quality': quality,
        'duration': seconds,
        'favorite': favorite,
        'in_library': inLibrary,
        'live': live,
        'homepage': homepage,
        'year': year,
        'audio': audio,
        'plays_count': plays,
      };

  static QueueTrack? fromJson(Map<String, dynamic> track) {
    final url = absolute(track['url']);
    if (url == null) return null;
    final source = text(track['source']) ?? 'local';
    if (source == 'spotify') return null;
    final radio = source == 'radio';
    int? number(dynamic v) => v is int ? v : int.tryParse('$v');
    return QueueTrack(
      id: radio ? null : number(track['id']),
      url: url,
      title: text(track['title']) ?? tr('Без назви'),
      artist: text(track['artist']) ?? '',
      cover: absolute(track['cover_url']),
      album: text(track['album']),
      genre: text(track['genre']),
      userId: number(track['user_id']),
      hasLyrics: track['has_lyrics'] == true,
      key: text(track['key']) ?? (radio ? 'radio:${track['id']}' : null),
      source: source,
      live: radio || track['live'] == true,
      quality: text(track['quality']),
      seconds: number(track['duration']) ?? 0,
      favorite: track['favorite'] == true,
      inLibrary: track['in_library'] == true,
      homepage: text(track['homepage']),
      year: number(track['year']),
      audio: track['audio'] is Map ? Map<String, dynamic>.from(track['audio'] as Map) : null,
      plays: number(track['plays_count']) ?? 0,
    );
  }

  QueueTrack copyWith({String? title, String? artist, String? cover, String? album, String? genre, bool? hasLyrics}) => QueueTrack(
        id: id,
        url: url,
        title: title ?? this.title,
        artist: artist ?? this.artist,
        cover: cover ?? this.cover,
        album: album,
        genre: genre,
        userId: userId,
        hasLyrics: hasLyrics ?? this.hasLyrics,
        key: key,
        source: source,
        live: live,
        quality: quality,
        seconds: seconds,
        favorite: favorite,
        inLibrary: inLibrary,
        homepage: homepage,
        year: year,
        audio: audio,
        plays: plays,
      );
}

/// «Грає з…» — звідки черга: альбом, плейлист, мікс, станція (підпис і маршрут застосунку).
class PlayFrom {
  const PlayFrom(this.label, [this.path]);
  final String label;

  /// Маршрут застосунку, куди веде дотик (у станції — немає).
  final String? path;
}

/// «Грає з…» для всього, що запускається всередині (напр. сторінка плейлиста з його назвою).
class PlaySource extends InheritedWidget {
  const PlaySource({required this.from, required super.child, super.key});
  final PlayFrom from;

  static PlayFrom? of(BuildContext context) => context.getInheritedWidgetOfExactType<PlaySource>()?.from;

  @override
  bool updateShouldNotify(PlaySource oldWidget) => from.label != oldWidget.from.label || from.path != oldWidget.from.path;
}

/// Ключ картки треку з сервера (`local:42`, `radio:7`, `spotify:…`).
String trackKey(Map<String, dynamic> track) => text(track['key']) ?? '${text(track['source']) ?? 'local'}:${track['id']}';

class TrackPlayer extends ChangeNotifier {
  TrackPlayer() {
    _player.playerStateStream.listen((state) {
      playing = state.playing;
      if (state.processingState == ProcessingState.completed) unawaited(trackEnded());
      notifyListeners();
    });
    _player.positionStream.listen((value) {
      if (_resumeAt != null) return;
      position = value;
      _fadeTick();
      _prepareNext();
      notifyListeners();
    });
    _player.currentIndexStream.listen((value) {
      if (value == 1 && _ready != null) _advanced();
    });
    _player.durationStream.listen((value) {
      if (_resumeAt != null) return;
      duration = value ?? Duration.zero;
      notifyListeners();
    });
    // Обрив потоку (мережа заснула з вимкненим екраном, зміна Wi-Fi ↔ мобільний) — перепідключаємось.
    _player.playbackEventStream.listen((_) {}, onError: (Object _, StackTrace _) => unawaited(_recover()));
  }

  int _retries = 0;
  int _skipped = 0;

  /// Наступний трек, уже доданий у рушій: перехід на нього йде без паузи.
  QueueTrack? _ready;
  Future<void> _preparing = Future.value();
  static const _prepareAt = Duration(seconds: 25);

  /// Перемішування: що вже звучало в цьому колі, обраний наперед наступний і шлях назад.
  final _heard = <String>{};
  String? _planned;
  final _trail = <String>[];
  String? _extendedFor;

  /// З якого місця почати трек, який ще не відкривали (продовження з минулого разу чи іншого пристрою).
  Duration? _resumeAt;
  bool get waitingToResume => _resumeAt != null;

  /// Місце наступного треку; [auto] — попередній сам дограв, тоді кінець черги справді кінець (null).
  /// З перемішуванням кожен трек грає один раз, поки не зіграють усі.
  @visibleForTesting
  int? upcoming({required bool auto}) {
    if (queue.isEmpty) return null;
    final again = repeatMode == 'all' || !auto;
    if (!shuffle || queue.length == 1) return index + 1 < queue.length ? index + 1 : (again ? 0 : null);
    final planned = _planned == null ? -1 : queue.indexWhere((t) => t.key == _planned);
    if (planned >= 0 && planned != index) return planned;
    final others = [for (var i = 0; i < queue.length; i++) if (i != index) i];
    var pool = [for (final i in others) if (!_heard.contains(queue[i].key)) i];
    if (pool.isEmpty) {
      if (!again) return null;
      _heard.clear();
      pool = others;
    }
    final pick = pool[_random.nextInt(pool.length)];
    _planned = queue[pick].key;
    return pick;
  }

  /// Останні секунди треку: додаємо наступний у рушій; черга змінилась — прибираємо й обираємо знову.
  void _prepareNext() {
    final now = current;
    final near = now != null && !now.live && _player.audioSources.isNotEmpty && duration > Duration.zero && duration - position <= _prepareAt;
    final at = !near || repeat || sleepAfterTrack ? null : upcoming(auto: true);
    final next = at == null || queue[at].live ? null : queue[at];
    if (identical(next, _ready)) {
      if (near && at == null && !repeat && !sleepAfterTrack && _extendedFor != now.key) {
        _extendedFor = now.key;
        unawaited(_extend());
      }
      return;
    }
    final had = _ready != null;
    _ready = next;
    // По черзі: швидкі зміни черги не переплутають, що вже додано в рушій.
    _preparing = _preparing.then((_) async {
      try {
        if (had && _player.audioSources.length > 1) await _player.removeAudioSourceAt(1);
        if (next != null && identical(_ready, next)) await _player.addAudioSource(AudioSource.uri(Uri.parse(sourceFor(next))));
      } catch (_) {
        // Не вийшло підготувати — трек відкриється звичайно, коли цей дограє.
        if (identical(_ready, next)) _ready = null;
      }
    });
  }

  /// Рушій сам перейшов на підготовлений трек.
  void _advanced() {
    final next = _ready!;
    _ready = null;
    final at = queue.indexOf(next);
    if (at < 0) return;
    _leaveTrail();
    _enter(at, fadeIn: crossfade > 0);
    duration = _player.duration ?? Duration(seconds: next.seconds);
    notifyListeners();
    unawaited(_player.removeAudioSourceAt(0).catchError((_) {}));
  }

  void _leaveTrail() {
    final now = current;
    if (now == null) return;
    _trail.add(now.key);
    if (_trail.length > 200) _trail.removeAt(0);
  }

  void _resetOrder() {
    _heard.clear();
    _trail.clear();
    _planned = null;
  }

  /// Показати чергу на паузі з місця, де людина зупинилася: нічого не вантажиться, поки не натиснуть «Грати».
  void restore(List<Map<String, dynamic>> tracks, int start, Duration at, {PlayFrom? from}) {
    if (current != null || start < 0 || start >= tracks.length) return;
    final items = [for (final t in tracks) ?QueueTrack.fromJson(t)];
    final target = items.indexWhere((t) => t.key == trackKey(tracks[start]));
    if (target < 0) return;
    _resetOrder();
    _extendable = true;
    queue = items;
    index = target;
    station = null;
    this.from = from;
    position = at;
    duration = Duration(seconds: items[target].seconds);
    _resumeAt = at;
    notifyListeners();
  }

  /// Перепідключення до поточного треку з того самого місця (ефір — наживо): до 5 спроб із паузою.
  Future<void> _recover() async {
    final track = current;
    if (track == null) return;
    if (_retries >= 5) {
      // Одна зламана пісня не зупиняє чергу: інтернет є — йдемо далі.
      final next = _skipped < 3 ? upcoming(auto: true) : null;
      if (next != null && next != index) {
        _skipped++;
        _leaveTrail();
        return _start(next);
      }
      _skipped = 0;
      // Не вийшло — пауза (сервіс відпускає WakeLock), а не нескінченна «буферизація».
      await _player.pause().catchError((_) {});
      return;
    }
    _retries++;
    final at = track.live ? Duration.zero : position;
    await Future<void>.delayed(Duration(seconds: 2 * _retries));
    if (current?.key != track.key) return;
    _ready = null;
    try {
      await _player.setUrl(sourceFor(track), initialPosition: at);
      if (current?.key != track.key) return;
      unawaited(_player.play());
      _retries = 0;
      _skipped = 0;
    } catch (_) {
      unawaited(_recover());
    }
  }

  /// «Вирівнювання гучності»: LoudnessEnhancer Android (підсилення з обмежувачем піків) у ланцюжку just_audio.
  final _loudness = AndroidLoudnessEnhancer();
  late final _player = AudioPlayer(audioPipeline: AudioPipeline(androidAudioEffects: [_loudness]));
  final _random = Random();

  /// Викликається на початку кожного треку (тут лагодять «сміттєві» назви).
  void Function(QueueTrack track)? onStart;

  /// Файл завантаженого треку на телефоні (див. downloads.dart) — грає без інтернету й без трафіку.
  static String? Function(int? id)? localFile;

  /// Що відкрити для [track]: локальний файл, якщо трек завантажено, інакше — адресу з сервера.
  static String sourceFor(QueueTrack track) {
    final path = track.local ? localFile?.call(track.id) : null;
    return path == null ? track.url : Uri.file(path).toString();
  }

  /// Рушій відтворення — для медіасесії в шторці (`GcAudioHandler`).
  AudioPlayer get engine => _player;
  Session? _session;
  Session? get session => _session;
  set session(Session? value) {
    _session = value;
    final prefs = value?.prefs;
    if (prefs == null) return;
    // Налаштування плеєра живуть на телефоні, як localStorage на сайті.
    autoplay = prefs.getBool('music.autoplay') ?? true;
    shuffle = prefs.getBool('music.shuffle') ?? false;
    repeatMode = prefs.getString('music.repeat') ?? 'off';
    volume = prefs.getDouble('music.volume') ?? 1;
    crossfade = prefs.getInt('music.crossfade') ?? 0;
    normalize = prefs.getBool('music.normalize') ?? false;
    lyricsTranslate = prefs.getBool('music.translate') ?? false;
    _applyVolume();
    unawaited(_applyNormalize());
  }

  List<QueueTrack> queue = [];
  int index = -1;
  bool playing = false;
  bool shuffle = false;

  /// Повтор: off, all (уся черга), one (один трек).
  String repeatMode = 'off';
  bool get repeat => repeatMode == 'one';

  /// ∞ — коли черга скінчилась, грати схожі треки (як автовідтворення в Apple Music).
  bool autoplay = true;

  /// Нескінченна станція, з якої підвантажуються наступні треки (me, genre:…, artist:…, track:…).
  String? station;

  /// «Грає з…» над чергою.
  PlayFrom? from;

  /// Плавні переходи між треками, секунди (0 — вимкнено).
  int crossfade = 0;

  /// «Вирівнювання гучності» (як Sound Check).
  bool normalize = false;

  /// Показувати переклад під рядками тексту пісні.
  bool lyricsTranslate = false;

  /// Таймер сну: коли зупинитися, або «наприкінці треку».
  DateTime? sleepUntil;
  bool sleepAfterTrack = false;
  Timer? _sleepTimer;

  /// Множник гучності під час переходу (1 — без затухання) і таймер появи нового треку з тиші.
  double _fade = 1;
  double _applied = -1;
  Timer? _fadeIn;

  /// Щойно зіграні треки («Історія» в черзі).
  final history = <QueueTrack>[];

  /// Гучність плеєра застосунку (0…1), окремо від системної.
  double volume = 1;
  Duration position = Duration.zero;
  Duration duration = Duration.zero;
  Future<bool>? _extending;
  bool _extendable = true;

  int _covers = 0;

  /// Міні-плеер прибрано з екрана (музика грає далі), поки відкрита форма, якій він заважає.
  bool get covered => _covers > 0;

  Future<T> coverWhile<T>(Future<T> Function() body) async {
    _covers++;
    notifyListeners();
    try {
      return await body();
    } finally {
      _covers--;
      notifyListeners();
    }
  }

  QueueTrack? get current => index >= 0 && index < queue.length ? queue[index] : null;
  String get title => current?.title ?? '';
  String get artist => current?.artist ?? '';

  bool isCurrent(dynamic id) => current != null && current!.id != null && '${current!.id}' == '$id';

  /// Чи це та сама картка, що грає зараз (за ключем: трек і радіостанція з однаковим id — різні).
  bool isCurrentCard(Map<String, dynamic> track) => current != null && current!.key == trackKey(track);

  /// Грає [tracks] з позиції [start]; повторне натискання на поточний трек — пауза.
  /// [station] — ключ нескінченної станції, з якої дописувати чергу; [extend] = false — без ∞
  /// (напр. «Слухати разом», де чергою керує кімната).
  /// [from] — «Грає з…»: альбом, плейлист, мікс тощо.
  Future<void> playList(List<Map<String, dynamic>> tracks, int start, {String? station, bool extend = true, PlayFrom? from}) async {
    final items = <QueueTrack>[];
    var target = 0;
    for (var i = 0; i < tracks.length; i++) {
      final item = QueueTrack.fromJson(tracks[i]);
      if (item == null) continue;
      if (i == start) target = items.length;
      items.add(item);
    }
    if (items.isEmpty) return;
    _extendable = extend;
    if (current != null && start < tracks.length && isCurrentCard(tracks[start])) {
      queue = items;
      index = target;
      this.station = station;
      this.from = from ?? this.from;
      await toggle();
      return;
    }
    _resetOrder();
    queue = items;
    this.station = station;
    this.from = from;
    await _start(target);
  }

  int _generation = 0;

  Future<bool> playStation(String key, {PlayFrom? from}) async {
    final generation = _generation;
    final token = session?.token;
    final api = session?.api;
    if (api == null) return false;
    final data = await api.get(Api.site('/music/station?${Uri(queryParameters: {'key': key}).query}'));
    if (generation != _generation || token != session?.token) return false;
    final tracks = maps(data['tracks']);
    if (tracks.isEmpty) return false;
    history.clear();
    await playList(tracks, 0, station: key, from: from);
    return true;
  }

  Future<void> play(String url, String nextTitle, String nextArtist) async {
    queue = [QueueTrack(id: null, url: url, title: nextTitle, artist: nextArtist)];
    station = null;
    from = null;
    _extendable = true;
    await _start(0);
  }

  /// [fadeIn] — новий трек з’являється з тиші (плавний перехід після попереднього).
  Future<void> _start(int i, {bool fadeIn = false, Duration? at}) async {
    _ready = null;
    _resumeAt = null;
    _enter(i, fadeIn: fadeIn);
    final track = queue[i];
    if (at != null) position = at;
    try {
      await _player.setUrl(sourceFor(track), initialPosition: at);
      // Порівнюємо за ключем: поки трек відкривався, могла уточнитися його назва (updateMeta).
      if (current?.key != track.key) return;
      unawaited(_player.play());
    } catch (_) {
      // Трек не відкрився (мережа) — пробуємо ще, а не обриваємо сесію у фоні.
      if (current?.key == track.key) unawaited(_recover());
    }
  }

  /// Новий поточний трек: історія, позначки, звіт «зараз грає».
  void _enter(int i, {bool fadeIn = false}) {
    final previous = current;
    if (previous != null && i != index) {
      history.remove(previous);
      history.insert(0, previous);
      if (history.length > 50) history.removeLast();
    }
    index = i;
    position = Duration.zero;
    duration = Duration.zero;
    notifyListeners();
    final track = queue[i];
    _startFade(fadeIn && crossfade > 0 && !track.live);
    onStart?.call(track);
    // Черга добігає кінця — заздалегідь дописуємо наступну порцію станції чи ∞.
    if (queue.length - i <= 3) unawaited(_extend());
    _retries = 0;
    _heard.add(track.key);
    _planned = null;
    if (track.local) {
      unawaited(session?.api.post('/api/v1/music/now-playing', {'track_id': track.id}).catchError((_) => <String, dynamic>{}));
    }
  }

  /// Дописати в чергу наступну порцію: зі станції або «схожі на останній трек» (∞).
  Future<bool> _extend() {
    final generation = _generation;
    return _extending ??= _fetchMore().whenComplete(() {
      if (generation == _generation) _extending = null;
    });
  }

  Future<bool> _fetchMore() async {
    final generation = _generation;
    final token = session?.token;
    final api = session?.api;
    final now = current;
    if (api == null || now == null || !now.local || !_extendable) return false;
    final last = queue.lastWhere((t) => t.local, orElse: () => now);
    final key = station ?? (autoplay ? 'track:${last.id}' : null);
    if (key == null) return false;
    final exclude = [for (final t in queue) if (t.local) t.id!];
    final query = [
      'key=${Uri.encodeQueryComponent(key)}',
      for (final id in exclude.skip(exclude.length > 300 ? exclude.length - 300 : 0)) 'exclude[]=$id',
    ].join('&');
    try {
      final data = await api.get(Api.site('/music/station?$query'));
      if (generation != _generation || token != session?.token) return false;
      final known = {for (final t in queue) t.key};
      final more = [for (final t in maps(data['tracks'])) ?QueueTrack.fromJson(t)].where((t) => !known.contains(t.key)).toList();
      if (more.isEmpty) return false;
      queue = [...queue, ...more];
      notifyListeners();
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> toggle({bool forcePlay = false}) async {
    if (_player.playing && !forcePlay) {
      await _player.pause();
    } else if (_resumeAt != null) {
      await _start(index, at: _resumeAt);
    } else if (current != null) {
      await _player.play();
    }
  }

  /// Пауза (команда з іншого пристрою GameCon Connect чи передача музики туди).
  Future<void> pause() async {
    try {
      await _player.pause();
    } catch (_) {}
  }

  /// Трек дограв: таймер сну «наприкінці треку» зупиняє музику, інакше — наступний.
  Future<void> trackEnded() async {
    if (sleepAfterTrack) {
      sleepAfterTrack = false;
      notifyListeners();
      try {
        await _player.pause();
        await _player.seek(Duration.zero);
      } catch (_) {}
      return;
    }
    await next(auto: true);
  }

  Future<void> next({bool auto = false}) async {
    if (queue.isEmpty) return;
    if (auto && repeat) return _start(index);
    final fade = auto && crossfade > 0;
    var n = upcoming(auto: auto || repeatMode != 'all' && !shuffle);
    if (n == null) {
      // Кінець черги: станція чи ∞ дописують нові треки, «Далі» — з початку.
      final generation = _generation;
      if (await _extend()) n = upcoming(auto: true);
      if (generation != _generation || queue.isEmpty) return;
      if (n == null && auto) {
        await _player.pause();
        await _player.seek(Duration.zero);
        return;
      }
      n ??= 0;
    }
    _leaveTrail();
    await _start(n, fadeIn: fade);
  }

  Future<void> prev() async {
    if (queue.isEmpty) return;
    if (position.inSeconds > 3 && current?.live != true) return seek(Duration.zero);
    // Назад — туди, звідки прийшли (важливо для перемішування).
    var back = -1;
    while (_trail.isNotEmpty && back < 0) {
      final key = _trail.removeLast();
      back = queue.indexWhere((t) => t.key == key);
    }
    await _start(back >= 0 ? back : (index <= 0 ? queue.length - 1 : index - 1));
  }

  Future<void> seek(Duration to) async {
    // Пряму трансляцію не перемотати.
    if (current?.live == true) return;
    if (_resumeAt != null) {
      _resumeAt = position = to;
      notifyListeners();
      return;
    }
    await _player.seek(to);
    onSeek?.call(to);
  }

  /// Перемотування для трансляції (DLNA): телевізор чи колонка переходить у те саме місце.
  void Function(Duration to)? onSeek;

  Future<void> playAt(int i) async {
    if (i < 0 || i >= queue.length) return;
    if (i == index) return toggle();
    _leaveTrail();
    await _start(i);
  }

  /// Увімкнути трек з «Історії»: стає наступним і грає одразу.
  Future<void> replay(QueueTrack track) async {
    final at = queue.indexOf(track);
    if (at >= 0) return playAt(at);
    queue.insert(index + 1, track);
    await _start(index + 1);
  }

  /// Перетягування в черзі: [to] — нова позиція після вилучення з [from].
  void move(int from, int to) {
    if (from < 0 || from >= queue.length) return;
    to = to.clamp(0, queue.length - 1);
    if (to == from) return;
    final playingNow = current;
    // Нова черга сигналізує медіасесії про зміну порядку без зміни довжини.
    queue = [...queue];
    final item = queue.removeAt(from);
    queue.insert(to, item);
    index = playingNow == null ? index : queue.indexOf(playingNow);
    notifyListeners();
  }

  Future<void> removeAt(int i) async {
    if (i < 0 || i >= queue.length) return;
    if (queue.length == 1) return stop();
    final wasCurrent = i == index;
    queue.removeAt(i);
    if (i < index) index--;
    if (wasCurrent) {
      await _start(index.clamp(0, queue.length - 1));
    } else {
      notifyListeners();
    }
  }

  /// Повернути прибране з черги на те саме місце.
  void putBack(int i, QueueTrack track) {
    if (queue.contains(track) || queue.isEmpty) return;
    final at = i.clamp(0, queue.length);
    queue.insert(at, track);
    if (at <= index) index++;
    notifyListeners();
  }

  /// Очистити «Далі в черзі» (усе після поточного треку).
  void clearUpNext() {
    if (index < 0) return;
    queue = queue.sublist(0, index + 1);
    station = null;
    notifyListeners();
  }

  /// «Грати наступним» або «Грати останнім» (у кінці черги).
  Future<void> enqueue(Map<String, dynamic> track, {bool next = false}) async {
    final item = QueueTrack.fromJson(track);
    if (item == null) return;
    if (current == null) {
      queue = [item];
      station = null;
      from = null;
      _extendable = true;
      return _start(0);
    }
    final existing = queue.indexWhere((t) => t.key == item.key);
    if (existing == index) return;
    if (existing >= 0) {
      queue = [...queue];
      queue.removeAt(existing);
      if (existing < index) index--;
    }
    queue.insert(next ? index + 1 : queue.length, item);
    notifyListeners();
  }

  /// Підхоплює нові назву/виконавця/альбом після редагування треку.
  void updateMeta(Map<String, dynamic> card) {
    final id = card['id'] is int ? card['id'] as int : int.tryParse('${card['id']}');
    var changed = false;
    for (var i = 0; i < queue.length; i++) {
      final old = queue[i];
      if (id == null || old.id != id) continue;
      final next = old.copyWith(
        title: text(card['title']) ?? old.title,
        artist: text(card['artist']) ?? '',
        cover: absolute(card['cover_url']) ?? old.cover,
        album: text(card['album']),
        genre: text(card['genre']),
        hasLyrics: card['has_lyrics'] is bool ? card['has_lyrics'] as bool : old.hasLyrics,
      );
      if (card['favorite'] is bool) next.favorite = card['favorite'] as bool;
      if (card['in_library'] is bool) next.inLibrary = card['in_library'] as bool;
      if (!changed) queue = [...queue];
      queue[i] = next;
      changed = true;
    }
    if (changed) notifyListeners();
  }

  /// Зірочка й «у медіатеці» змінилися деінде (меню треку) — оновлюємо копію в черзі.
  void markTrack(int? id, {bool? favorite, bool? inLibrary}) {
    for (final t in queue) {
      if (id == null || t.id != id) continue;
      if (favorite != null) t.favorite = favorite;
      if (inLibrary != null) t.inLibrary = inLibrary;
    }
    notifyListeners();
  }

  void toggleShuffle() {
    shuffle = !shuffle;
    _planned = null;
    _heard
      ..clear()
      ..addAll([?current?.key]);
    unawaited(session?.prefs.setBool('music.shuffle', shuffle));
    notifyListeners();
  }

  /// Повтор по колу: вимкнено → уся черга → один трек.
  void toggleRepeat() => setRepeat(switch (repeatMode) { 'off' => 'all', 'all' => 'one', _ => 'off' });

  void setRepeat(String mode) {
    repeatMode = mode;
    unawaited(session?.prefs.setString('music.repeat', mode));
    notifyListeners();
  }

  void toggleAutoplay() {
    autoplay = !autoplay;
    unawaited(session?.prefs.setBool('music.autoplay', autoplay));
    notifyListeners();
  }

  Future<void> setVolume(double value) async {
    volume = value.clamp(0.0, 1.0);
    notifyListeners();
    _applyVolume();
    unawaited(session?.prefs.setDouble('music.volume', volume));
  }

  /// Гучність наприкінці треку при плавному переході: 1 → 0 за останні [crossfade] секунд
  /// (короткі треки — без затухання, як на сайті).
  static double fadeOutLevel(Duration position, Duration duration, int crossfade) {
    if (crossfade <= 0 || duration.inMilliseconds <= crossfade * 3000) return 1;
    final left = (duration - position).inMilliseconds / 1000;
    return left >= crossfade ? 1 : (left / crossfade).clamp(0.0, 1.0);
  }

  void _fadeTick() {
    final track = current;
    final out = track == null || track.live || repeat || sleepAfterTrack ? 1.0 : fadeOutLevel(position, duration, crossfade);
    if (out < 1) {
      _fadeIn?.cancel();
      _fade = out;
    } else if (_fadeIn?.isActive != true) {
      // Перемотали назад під час затухання — гучність повертається.
      _fade = 1;
    }
    _applyVolume();
  }

  /// Новий трек з’являється з тиші за половину тривалості переходу (або одразу на повній гучності).
  void _startFade(bool smooth) {
    _fadeIn?.cancel();
    _fade = smooth ? 0 : 1;
    _applyVolume();
    if (!smooth) return;
    final step = 50 / (crossfade * 1000 / 2);
    _fadeIn = Timer.periodic(const Duration(milliseconds: 50), (timer) {
      _fade = min(_fade + step, 1);
      if (_fade >= 1) timer.cancel();
      _applyVolume();
    });
  }

  /// Трансляція на телевізор чи колонку (DLNA): тут трек іде беззвучно, лише як таймлайн.
  bool get castMuted => _castMuted;
  bool _castMuted = false;
  set castMuted(bool value) {
    if (_castMuted == value) return;
    _castMuted = value;
    _applied = -1;
    _applyVolume();
    notifyListeners();
  }

  void _applyVolume() {
    final value = _castMuted ? 0.0 : volume * _fade;
    if ((value - _applied).abs() < 0.004) return;
    _applied = value;
    unawaited(_player.setVolume(value).catchError((_) {}));
  }

  /// Множник гучності переходу зараз (для тестів і медіасесії).
  double get fadeLevel => _fade;

  void setCrossfade(int seconds) {
    crossfade = seconds.clamp(0, 12);
    unawaited(session?.prefs.setInt('music.crossfade', crossfade));
    _fadeTick();
    notifyListeners();
  }

  void setNormalize(bool on) {
    normalize = on;
    unawaited(session?.prefs.setBool('music.normalize', on));
    unawaited(_applyNormalize());
    notifyListeners();
  }

  /// +4 дБ з обмежувачем — тихі треки підтягуються, гучні не «ріжуть» (як компресор сайту).
  Future<void> _applyNormalize() async {
    try {
      await _loudness.setTargetGain(normalize ? 4 : 0);
      await _loudness.setEnabled(normalize);
    } catch (_) {}
  }

  void setLyricsTranslate(bool on) {
    lyricsTranslate = on;
    unawaited(session?.prefs.setBool('music.translate', on));
    notifyListeners();
  }

  /// Таймер сну: [minutes] хвилин, [afterTrack] — наприкінці треку; без обох — вимкнути.
  void setSleep({int? minutes, bool afterTrack = false}) {
    _sleepTimer?.cancel();
    sleepAfterTrack = afterTrack;
    sleepUntil = minutes == null ? null : DateTime.now().add(Duration(minutes: minutes));
    if (minutes != null) {
      _sleepTimer = Timer(Duration(minutes: minutes), () {
        sleepUntil = null;
        notifyListeners();
        unawaited(_player.pause().catchError((_) {}));
      });
    }
    notifyListeners();
  }

  /// Скільки хвилин лишилося до зупинки (null — таймер на хвилини не заведено).
  int? get sleepMinutesLeft {
    final until = sleepUntil;
    if (until == null) return null;
    return max(0, (until.difference(DateTime.now()).inSeconds / 60).ceil());
  }

  Future<void> resetAccount() async {
    history.clear();
    setSleep();
    await stop();
  }

  Future<void> stop() async {
    _generation++;
    _extending = null;
    _ready = null;
    _resumeAt = null;
    _resetOrder();
    queue = [];
    index = -1;
    station = null;
    from = null;
    notifyListeners();
    await _player.stop();
  }

  @override
  void dispose() {
    _sleepTimer?.cancel();
    _fadeIn?.cancel();
    _player.dispose();
    super.dispose();
  }
}

/// Доступ до сесії й програвача з будь-якого екрана: `AppScope.of(context)`.
class AppScope extends InheritedWidget {
  const AppScope({required this.session, required this.player, required super.child, super.key});
  final Session session;
  final TrackPlayer player;

  static AppScope of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!;

  /// Закритий екран (запит завершився після виходу) отримує останню відому область, а не падіння.
  static AppScope read(BuildContext context) => context.mounted ? _last = context.getInheritedWidgetOfExactType<AppScope>()! : _last!;
  static AppScope? _last;

  @override
  bool updateShouldNotify(AppScope oldWidget) => session != oldWidget.session || player != oldWidget.player;
}
