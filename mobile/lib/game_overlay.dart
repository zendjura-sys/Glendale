import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_overlay_window/flutter_overlay_window.dart';
import 'package:gc_overlay_picker/gc_overlay_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'overlay/overlay_controller.dart';
import 'overlay/overlay_layout.dart';
import 'overlay/overlay_views.dart';
import 'theme.dart';
import 'theme_controller.dart';
import 'widgets.dart';

export 'overlay/overlay_controller.dart' show OverlayApp;

/// Ігровий оверлей GameCon на Android (#17): крапля поверх гри, натиск — панель, у якій працює сам
/// застосунок GameCon (усі розділи й дії, як у звичайному вікні), а зверху — швидкі кнопки до
/// розділів, які людина обрала, «Готовий грати» й керування дзвінком.
/// Тут — вмикач і зв'язок із головним застосунком; стан оверлею — в overlay/overlay_controller.dart.
/// Лише якщо людина ввімкнула (і дала дозвіл «Поверх інших застосунків»).
///
/// Режими: «Лише в іграх» — GameCon іде у фон, служба чекає на гру (потрібен «Доступ до
/// використання») і показує краплю, доки гра на екрані; «Завжди у фоні» — щоразу, коли GameCon у
/// фоні. Повернулися в GameCon — крапля ховається, хіба що в ній триває розмова.
class GameOverlay {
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
        'family': tr('Сім’я'),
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

  static int _turn = 0;

  /// GameCon пішов у фон чи повернувся (викликає головний застосунок).
  static Future<void> onLifecycle(AppLifecycleState state) async {
    if (state == AppLifecycleState.resumed) {
      _turn++;
      return _back();
    }
    // Вибір фото чи камеру відкрив сам GameCon — людина нікуди не пішла.
    if (state != AppLifecycleState.paused || MediaPick.picking) return;
    final turn = ++_turn;
    if (!await enabled() || !await hasPermission()) return;
    // Дозвіл міг прийти від екрана, що миттєво повернув нас назад.
    await Future<void>.delayed(const Duration(milliseconds: 400));
    if (turn != _turn) return;
    await show();
  }

  /// Ми знову в GameCon: оверлей зайвий. Якщо в ньому триває розмова — лишається крапля з мікрофоном.
  static Future<void> _back() async {
    if (!await _active()) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.reload();
      if (prefs.getBool(OverlayController.callKey) == true) {
        await FlutterOverlayWindow.shareData({'in_app': true});
      } else {
        await FlutterOverlayWindow.closeOverlay();
      }
    } catch (_) {}
  }

  /// Застосунок запустили наново, а оверлей міг лишитися з минулого разу.
  static Future<void> onStart() => _back();

  /// Показати оверлей. [now] — одразу, навіть якщо гри немає (кнопка «Показати зараз»).
  static Future<bool> show({bool now = false}) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getString('token') == null) return false;
      if (await _active()) {
        await FlutterOverlayWindow.shareData(now ? {'show': true} : {'in_app': false});
        return true;
      }
      // Без «Доступу до використання» не дізнатися, що почалася гра, — службу не тримаємо.
      if (!now && await mode() == 'games' && !(await GcOverlayPicker.foreground()).allowed) return false;
      await prefs.setBool(nowKey, now);
      await FlutterOverlayWindow.showOverlay(
        height: OverlayLayout.bubble.toInt(),
        width: OverlayLayout.bubble.toInt(),
        alignment: OverlayAlignment.topLeft,
        enableDrag: true,
        positionGravity: PositionGravity.auto,
        overlayTitle: 'GameCon',
        overlayContent: tr('Оверлей поверх гри'),
        notificationIcon: 'ic_notification',
        flag: OverlayFlag.defaultFlag,
        visibility: NotificationVisibility.visibilitySecret,
        // Вікно з'являється невидимим: місце й розмір ставить сам оверлей.
        hidden: true,
        // Змахнути краплю вниз — прибрати до наступного виходу з GameCon.
        dismissConfig: const OverlayDismissConfig(size: 60, bottomMargin: 48, backgroundColor: Color(0xE6202124), activeBackgroundColor: Color(0xFFD6303A)),
      );
      return true;
    } catch (_) {
      return false; // Дозвіл забрали або Android не дав запустити службу з фону.
    }
  }

  /// Прибрати оверлей (вимкнули в налаштуваннях).
  static Future<void> close() async {
    try {
      await FlutterOverlayWindow.closeOverlay();
    } catch (_) {}
  }

  static const nowKey = 'game_overlay_now';

  static Future<bool> _active() async {
    try {
      return await FlutterOverlayWindow.isActive();
    } catch (_) {
      return false;
    }
  }
}

/// Точка входу оверлею (окремий рушій Flutter; назва має бути саме overlayMain — див. main.dart).
class GameOverlayApp extends StatefulWidget {
  const GameOverlayApp({required this.buildApp, this.controller, super.key});

  /// Збирає застосунок при першому відкритті панелі; аргумент — як відкрити розділ у самому GameCon.
  final Future<OverlayApp> Function(void Function(String path) openInApp) buildApp;
  final OverlayController? controller;

  @override
  State<GameOverlayApp> createState() => _GameOverlayAppState();
}

class _GameOverlayAppState extends SafeState<GameOverlayApp> {
  late final OverlayController c = widget.controller ?? OverlayController(buildApp: widget.buildApp);

  @override
  void initState() {
    super.initState();
    c.attach();
    MediaPick.beforeOverlayPick = c.beforePick;
    MediaPick.afterOverlayPick = c.afterPick;
    MediaPick.openApp = () => unawaited(c.openInApp());
    HardwareKeyboard.instance.addHandler(_key);
  }

  @override
  void dispose() {
    HardwareKeyboard.instance.removeHandler(_key);
    MediaPick.beforeOverlayPick = null;
    MediaPick.afterOverlayPick = null;
    MediaPick.openApp = null;
    if (widget.controller == null) c.dispose();
    super.dispose();
  }

  /// У вікна оверлею немає Activity, тож «Назад» приходить звичайною клавішею.
  bool _key(KeyEvent e) {
    if (e.logicalKey != LogicalKeyboardKey.goBack || c.phase != OverlayPhase.panel) return false;
    if (e is KeyDownEvent) c.back();
    return true;
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: ThemeController.instance.revision,
        builder: (context, _) => MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          home: Material(type: MaterialType.transparency, child: OverlayRoot(c)),
        ),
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
              Icon(LucideIcons.externalLink, color: soft, size: 30),
              const SizedBox(height: 12),
              Text(tr('Цей розділ відкрився в самому GameCon — плеєру й оплаті потрібне вікно застосунку.'), textAlign: TextAlign.center, style: body(14, color: soft)),
              const SizedBox(height: 16),
              PrimaryButton(label: tr('Назад в оверлей'), expand: false, onPressed: () => context.go('/feed')),
            ]),
          ),
        ),
      );
}
