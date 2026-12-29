import 'dart:async';

import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

const _channel = MethodChannel('gamecon/app');

/// Що саме показати: знайдені ігри мінус прибрані плюс додані вручну. Видалених із телефона програм тут уже немає.
List<Map<String, dynamic>> pickPhoneGames(List<Map<String, dynamic>> apps, {required Set<String> known, required Set<String> added, required Set<String> hidden}) => [
  for (final app in apps)
    if (added.contains(app['package']) || (!hidden.contains(app['package']) && (app['game'] == true || known.contains(app['package'])))) app,
];

/// «Ігри на телефоні»: після згоди знаходимо ігри й відкриваємо їх звідси. Перелік програм лишається на телефоні;
/// на сервер ідуть лише обрані ігри й лише з увімкненим «Показувати друзям».
class PhoneGamesScreen extends StatefulWidget {
  const PhoneGamesScreen({super.key});

  @override
  State<PhoneGamesScreen> createState() => _PhoneGamesScreenState();
}

class _PhoneGamesScreenState extends SafeState<PhoneGamesScreen> {
  static const _allowed = 'phone_games.on', _added = 'phone_games.added', _hidden = 'phone_games.hidden', _known = 'game_packages';

  /// null — ще читаємо.
  List<Map<String, dynamic>>? apps;
  Set<String> known = {}, added = {}, hidden = {};
  Map<String, dynamic> friends = const {};
  bool allowed = false;
  bool shared = false;
  bool busy = false;

  Session get _session => AppScope.read(context).session;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final prefs = _session.prefs;
      setState(() {
        allowed = prefs.getBool(_allowed) ?? false;
        added = {...?prefs.getStringList(_added)};
        hidden = {...?prefs.getStringList(_hidden)};
        known = {...(prefs.getString(_known) ?? '').split(',')}..remove('');
      });
      if (allowed) unawaited(_load());
    });
  }

  List<Map<String, dynamic>> get _games => pickPhoneGames(apps ?? const [], known: known, added: added, hidden: hidden);

  Future<void> _load() async {
    // Телефон не віддав список — лишаємо попередній і нічого не міняємо в друзів.
    List<Map<String, dynamic>>? found;
    try {
      found = maps(await _channel.invokeMethod<List<dynamic>>('phoneApps'));
    } on PlatformException {
      found = null;
    } on MissingPluginException {
      found = null;
    }
    if (mounted) setState(() => apps = found ?? apps ?? const []);
    try {
      _take(await _session.api.get(Api.site('/phone/games')));
      // Встановили чи видалили гру — друзі бачать свіжий список.
      if (shared && found != null && found.isNotEmpty) await _share();
    } catch (_) {
      // Без мережі ігри однаково відкриваються.
    }
  }

  void _take(Map<String, dynamic> state) {
    if (!mounted) return;
    setState(() {
      known = {for (final p in (state['known'] as List? ?? const [])) '$p'};
      shared = state['shared'] == true;
      friends = mapOf(state['friends']);
    });
  }

  Future<void> _share() async => _take(await _session.api.put(Api.site('/phone/games'), {'packages': [for (final g in _games.take(200)) g['package']]}));

  Future<void> _allow() async {
    await _session.prefs.setBool(_allowed, true);
    if (!mounted) return;
    setState(() => allowed = true);
    await _load();
  }

  Future<void> _toggleShare(bool on) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      on ? await _share() : _take(await _session.api.delete(Api.site('/phone/games')));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _forget() async {
    if (!await confirm(context, tr('Забути ігри цього телефона?'), text: tr('Список зникне тут і в друзів. Самі ігри лишаться на телефоні.'), action: tr('Забути'))) return;
    if (!mounted) return;
    try {
      // Спершу сервер: без мережі список не має лишитися в друзів непоміченим.
      if (shared) _take(await _session.api.delete(Api.site('/phone/games')));
    } catch (e) {
      if (mounted) toast(context, e);
      return;
    }
    final prefs = _session.prefs;
    for (final key in const [_allowed, _added, _hidden]) {
      await prefs.remove(key);
    }
    if (mounted) {
      setState(() {
        allowed = false;
        apps = null;
        added = {};
        hidden = {};
      });
    }
  }

  Future<void> _open(Map<String, dynamic> game) async {
    final ok = await _channel.invokeMethod<bool>('phoneAppOpen', game['package']).catchError((_) => false);
    if (ok == true || !mounted) return;
    toast(context, tr('Цієї гри вже немає на телефоні'), kind: ToastKind.warning);
    unawaited(_load());
  }

  Future<void> _edit() async {
    await showGcSheet<void>(
      context,
      title: tr('Змінити список'),
      subtitle: tr('Позначте програми, які є іграми.'),
      height: MediaQuery.sizeOf(context).height * .8,
      builder: (_) => _Chooser(apps: apps ?? const [], chosen: {for (final g in _games) '${g['package']}'}, onChange: _choose),
    );
    if (!mounted || !shared) return;
    try {
      await _share();
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  void _choose(String package, bool on) {
    setState(() {
      added = {...added}..remove(package);
      hidden = {...hidden}..remove(package);
      (on ? added : hidden).add(package);
    });
    unawaited(_session.prefs.setStringList(_added, added.toList()));
    unawaited(_session.prefs.setStringList(_hidden, hidden.toList()));
  }

  @override
  Widget build(BuildContext context) {
    final games = _games;
    return ScreenScroll(onRefresh: allowed ? _load : null, children: [
      Row(children: [
        RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/games')),
        const SizedBox(width: 8),
        Expanded(child: Text(tr('Ігри на телефоні'), style: display(18))),
        if (allowed && apps != null) IconButton(tooltip: tr('Змінити список'), onPressed: _edit, icon: Icon(LucideIcons.listChecks, color: soft)),
      ]),
      const SizedBox(height: 12),
      if (!allowed)
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Icon(LucideIcons.gamepad2, size: 36, color: primary),
            const SizedBox(height: 12),
            Text(tr('Усі ігри телефона в одному списку'), textAlign: TextAlign.center, style: body(17, weight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text(
              tr('Щоб знайти ігри, GameCon прочитає, які програми є в меню телефона. Цей перелік лишиться на телефоні: ми його не отримуємо.'),
              textAlign: TextAlign.center,
              style: body(14, color: soft),
            ),
            const SizedBox(height: 16),
            PrimaryButton(label: tr('Дозволити й знайти ігри'), icon: LucideIcons.search, onPressed: _allow),
          ]),
        )
      else if (apps == null)
        const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
      else ...[
        Glass(
          padding: const EdgeInsets.all(8),
          child: games.isEmpty
              ? Column(children: [
                  QuietEmpty(icon: LucideIcons.gamepad2, text: tr('Ігор не знайшли. Додайте їх зі списку програм.')),
                  GhostButton(label: tr('Додати ігри'), icon: LucideIcons.plus, onPressed: _edit),
                  const SizedBox(height: 8),
                ])
              : Column(children: [for (final g in games) _row(g)]),
        ),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            MergeSemantics(
              child: Row(children: [
                Expanded(child: Text(tr('Показувати друзям'), style: body(15, weight: FontWeight.w700))),
                GcSwitch(value: shared, onChanged: busy ? null : _toggleShare),
              ]),
            ),
            const SizedBox(height: 4),
            Text(
              tr('Назви ігор із цього списку збережуться в GameCon. Друг побачить лише ті, що є і в нього, а ви — хто з друзів грає в те саме.'),
              style: body(13, color: muted),
            ),
          ]),
        ),
        const SizedBox(height: 12),
        GhostButton(label: tr('Забути ігри цього телефона'), icon: LucideIcons.trash2, onPressed: _forget),
      ],
    ]);
  }

  Widget _row(Map<String, dynamic> game) {
    final mates = maps(friends[game['package']]);
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: () => _open(game),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Row(children: [
          _AppIcon('${game['package']}', size: 46),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(game['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w600)),
              if (mates.isNotEmpty)
                Text(
                  tr('Є в друзів: {names}', {'names': mates.map((f) => text(f['alias']) ?? text(f['name']) ?? '').join(', ')}),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: body(12.5, color: muted),
                ),
            ]),
          ),
          const SizedBox(width: 8),
          Icon(LucideIcons.play, size: 18, color: primary, semanticLabel: tr('Грати')),
        ]),
      ),
    );
  }
}

/// Усі програми з меню: позначені — ігри.
class _Chooser extends StatefulWidget {
  const _Chooser({required this.apps, required this.chosen, required this.onChange});
  final List<Map<String, dynamic>> apps;
  final Set<String> chosen;
  final void Function(String package, bool on) onChange;

  @override
  State<_Chooser> createState() => _ChooserState();
}

class _ChooserState extends SafeState<_Chooser> {
  final query = TextEditingController();
  late final chosen = {...widget.chosen};

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final wanted = query.text.trim().toLowerCase();
    final list = [for (final a in widget.apps) if ('${a['title']}'.toLowerCase().contains(wanted)) a];
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
        child: GcField(controller: query, label: tr('Пошук'), icon: LucideIcons.search, dense: true, pill: true, onChanged: (_) => setState(() {})),
      ),
      Expanded(
        child: ListView.builder(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          itemCount: list.length,
          itemBuilder: (_, i) {
            final package = '${list[i]['package']}';
            return CheckboxListTile(
              key: ValueKey(package),
              value: chosen.contains(package),
              secondary: _AppIcon(package, size: 38),
              title: Text('${list[i]['title']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
              onChanged: (on) {
                setState(() => on == true ? chosen.add(package) : chosen.remove(package));
                widget.onChange(package, on == true);
              },
            );
          },
        ),
      ),
    ]);
  }
}

/// Значок програми з телефона.
class _AppIcon extends StatefulWidget {
  const _AppIcon(this.package, {required this.size});
  final String package;
  final double size;

  @override
  State<_AppIcon> createState() => _AppIconState();
}

class _AppIconState extends SafeState<_AppIcon> {
  static final _cache = <String, Future<Uint8List?>>{};

  static Future<Uint8List?> _read(String package) async {
    try {
      return await _channel.invokeMethod<Uint8List>('phoneAppIcon', package);
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: widget.size,
    child: FutureBuilder<Uint8List?>(
      future: _cache.putIfAbsent(widget.package, () => _read(widget.package)),
      builder: (_, icon) => icon.data == null
          ? DecoratedBox(decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)), child: Icon(LucideIcons.gamepad2, size: widget.size * .5, color: muted))
          : ExcludeSemantics(child: Image.memory(icon.data!, cacheWidth: 144)),
    ),
  );
}
