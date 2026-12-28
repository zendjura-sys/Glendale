import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show listEquals;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'nav_items.dart';
import 'platform.dart' show isAndroid;
import 'share_in.dart';
import 'state.dart';
import 'theme.dart';
import 'wear.dart';
import 'widgets.dart';

typedef QuickAction = ({String id, String title, IconData icon, Uri uri});

/// Швидкі дії за довгим натисканням на значок GameCon: спершу закріплені людиною, далі розділи, які вона відкриває
/// найчастіше, а решту місць займають типові дії. Вимкнених розділів тут немає. Чати системного «Поділитися» —
/// окремий список (ShareIn), вони йдуть після.
abstract final class QuickActions {
  /// Лаунчери показують чотири ярлики.
  static const limit = 4;

  /// Скільки разів відкрити розділ, щоб він вважався частим.
  static const often = 3;
  static String? _shown;

  static String _pinKey(Session session) => 'quick.pins.${session.myId ?? 0}';
  static String _useKey(Session session) => 'quick.used.${session.myId ?? 0}';

  static Uri _widget(String path, [Map<String, String>? query]) => Uri(scheme: 'gamecon', host: 'widget', path: '/$path', queryParameters: query);

  /// Усе, що можна закріпити: дії й розділи, доступні цій людині зараз.
  static Map<String, QuickAction> available(Session session) {
    final items = session.navigation.items;
    return {
      for (final action in <QuickAction>[
        if (session.pluginOn('ready_to_play') && items.containsKey('/party')) (id: 'ready', title: tr('Хочу грати'), icon: LucideIcons.gamepad2, uri: _widget('ready')),
        if (items.containsKey('/feed')) (id: 'camera', title: tr('Камера в пост'), icon: LucideIcons.camera, uri: _widget('camera-post')),
        if (session.pluginOn('air_alerts')) ...[
          (id: 'alerts', title: tr('Мапа тривог'), icon: LucideIcons.siren, uri: _widget('alerts')),
          (id: 'shelter', title: tr('Я в укритті'), icon: LucideIcons.shield, uri: _widget('shelter')),
        ],
        if (items.containsKey('/families')) (id: 'report', title: tr('Звіт'), icon: LucideIcons.filePlus, uri: _widget('report')),
        for (final item in items.values)
          // Головна відкривається й звичайним натисканням на значок.
          if (item.path != '/feed' && !HomeNavigation.carouselOnly.contains(item.path))
            (id: item.path, title: item.title, icon: item.icon, uri: _widget('open', {'path': item.path})),
      ])
        action.id: action,
    };
  }

  static List<String> pins(Session session) => session.prefs.getStringList(_pinKey(session)) ?? const [];

  static Future<void> setPins(Session session, List<String> ids) async {
    await session.prefs.setStringList(_pinKey(session), ids.toSet().take(limit).toList());
    await sync(session);
  }

  static Map<String, int> _used(Session session) {
    try {
      return Map<String, int>.from(jsonDecode(session.prefs.getString(_useKey(session)) ?? '{}') as Map);
    } catch (_) {
      return {};
    }
  }

  /// Людина відкрила розділ. Коли лічильник виріс, усі ділимо навпіл: старі звички поступаються новим.
  static Future<void> opened(Session session, String path) async {
    if (session.token == null || !available(session).containsKey(path)) return;
    var used = _used(session);
    used[path] = (used[path] ?? 0) + 1;
    if (used[path]! > 40) used = {for (final e in used.entries) if (e.value > 1) e.key: e.value ~/ 2};
    await session.prefs.setString(_useKey(session), jsonEncode(used));
    await sync(session);
  }

  static List<QuickAction> list(Session session) {
    final all = available(session);
    final used = _used(session).entries.where((e) => e.value >= often).toList()..sort((a, b) => b.value.compareTo(a.value));
    final ids = {...pins(session), for (final e in used) e.key, 'shelter', 'alerts', 'ready', 'report', 'camera', '/messages', '/friends'};
    return ids.map((id) => all[id]).nonNulls.take(limit).toList();
  }

  /// Віддати список системі. Без змін систему не турбуємо; без входу список порожній.
  static Future<void> sync(Session session) async {
    if (!isAndroid || (session.token != null && session.me == null)) return;
    final actions = session.token == null ? const <QuickAction>[] : list(session);
    final mark = [for (final a in actions) '${a.id}:${a.title}'].join('|');
    if (mark == _shown) return;
    _shown = mark;
    try {
      await ShareIn.channel.invokeMethod<void>('quick', [
        for (final a in actions) {'id': a.id, 'name': a.title, 'uri': '${a.uri}', 'icon': await icon(a.icon)},
      ]);
    } catch (_) {
      _shown = null;
    }
  }

  static Future<void> clear() async {
    _shown = '';
    if (!isAndroid) return;
    try {
      await ShareIn.channel.invokeMethod<void>('quick', const <Map<String, Object?>>[]);
    } catch (_) {}
  }

  /// Після зміни значка застосунку система прив’язує ярлики до нового: надсилаємо їх ще раз.
  static Future<void> again(Session session) {
    _shown = null;
    return sync(session);
  }

  /// Куди веде ярлик розділу. Посилання може надіслати й чужий застосунок, тож лише доступні розділи.
  static String? routeFor(Session session, Uri uri) {
    if (uri.host != 'widget' || uri.path != '/open') return null;
    final path = uri.queryParameters['path'];
    return path != null && path.startsWith('/') && available(session).containsKey(path) ? path : null;
  }

  /// Адаптивний значок 108 dp: індиго-тло й символ розділу посередині.
  static Future<List<int>?> icon(IconData data) async {
    const size = 324.0;
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder)..drawColor(const Color(0xFF4F46E5), BlendMode.src);
    final glyph = TextPainter(
      textDirection: TextDirection.ltr,
      text: TextSpan(text: String.fromCharCode(data.codePoint), style: TextStyle(fontFamily: data.fontFamily, package: data.fontPackage, fontSize: size * 0.34, color: Colors.white)),
    )..layout();
    glyph.paint(canvas, Offset((size - glyph.width) / 2, (size - glyph.height) / 2));
    glyph.dispose();
    final picture = recorder.endRecording();
    final image = await picture.toImage(size.toInt(), size.toInt());
    picture.dispose();
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return bytes?.buffer.asUint8List();
  }
}

/// Налаштування → Меню: що показувати за довгим натисканням на значок GameCon.
class QuickActionsCard extends StatelessWidget {
  const QuickActionsCard({super.key});

  @override
  Widget build(BuildContext context) {
    if (!isAndroid || isWearFormFactor(context)) return const SizedBox.shrink();
    final session = AppScope.of(context).session;
    return StatefulBuilder(
      builder: (context, refresh) => ListenableBuilder(
        listenable: session,
        builder: (context, _) {
          final all = QuickActions.available(session);
          final saved = QuickActions.pins(session);
          final pins = [for (final id in saved) if (all.containsKey(id)) id];
          final shown = QuickActions.list(session);

          Future<void> save(List<String> next) async {
            // Закріплене з вимкненого зараз розділу не губимо: він може повернутися.
            await QuickActions.setPins(session, [...next, for (final id in saved) if (!all.containsKey(id)) id]);
            if (context.mounted) refresh(() {});
          }

          return Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                CardTitle(tr('Швидкі дії'), icon: LucideIcons.zap),
                const SizedBox(height: 8),
                Text(tr('З’являються, коли довго тримати значок GameCon на головному екрані. Закріпіть до чотирьох; вільні місця займуть розділи, які ви відкриваєте найчастіше.'), style: body(13, color: muted)),
                const SizedBox(height: 8),
                for (final action in shown)
                  Row(children: [
                    Padding(padding: const EdgeInsets.all(10), child: Icon(action.icon, size: 18, color: ink)),
                    Expanded(child: Text(action.title, style: body(14, weight: FontWeight.w600))),
                    IconButton(
                      tooltip: pins.contains(action.id) ? tr('Відкріпити: {name}', {'name': action.title}) : tr('Закріпити: {name}', {'name': action.title}),
                      icon: Icon(pins.contains(action.id) ? LucideIcons.pinOff : LucideIcons.pin, size: 18, color: pins.contains(action.id) ? primary : muted),
                      onPressed: () => unawaited(save(pins.contains(action.id) ? ([...pins]..remove(action.id)) : [...pins, action.id])),
                    ),
                  ]),
                const SizedBox(height: 8),
                GhostButton(
                  label: tr('Обрати дії'),
                  icon: LucideIcons.listChecks,
                  compact: true,
                  onPressed: () => showGcSheet<List<String>>(context, builder: (_) => _QuickPick(all: all.values.toList(), pins: pins)).then((next) => next == null || listEquals(next, pins) ? null : save(next)),
                ),
              ]),
            ),
          );
        },
      ),
    );
  }
}

class _QuickPick extends StatefulWidget {
  const _QuickPick({required this.all, required this.pins});
  final List<QuickAction> all;
  final List<String> pins;

  @override
  State<_QuickPick> createState() => _QuickPickState();
}

class _QuickPickState extends SafeState<_QuickPick> {
  late final pins = [...widget.pins];

  @override
  Widget build(BuildContext context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(tr('Швидкі дії'), style: display(18)),
            const SizedBox(height: 4),
            Text(tr('Закріплено {n} з {max}', {'n': '${pins.length}', 'max': '${QuickActions.limit}'}), style: body(13, color: muted)),
            const SizedBox(height: 8),
            Flexible(
              child: ListView(shrinkWrap: true, children: [
                for (final action in widget.all)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    secondary: Icon(action.icon, size: 20, color: ink),
                    title: Text(action.title, style: body(14.5, weight: FontWeight.w600)),
                    value: pins.contains(action.id),
                    onChanged: !pins.contains(action.id) && pins.length >= QuickActions.limit ? null : (on) => setState(() => on == true ? pins.add(action.id) : pins.remove(action.id)),
                  ),
              ]),
            ),
            const SizedBox(height: 10),
            PrimaryButton(label: tr('Зберегти'), onPressed: () => Navigator.pop(context, pins)),
          ]),
        ),
      );
}
