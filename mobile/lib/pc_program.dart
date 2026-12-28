import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'pc_remote.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

/// «ПК-програма»: мої ігри з лаунчерів (і хто з друзів зараз у них), «Не турбувати» в грі, мій FPS, гарячі клавіші.
class PcProgramScreen extends StatelessWidget {
  const PcProgramScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'pc_program', like: SkeletonLike.stats,
      load: () => api.get(Api.site('/pc')),
      builder: (data, reload) {
        final library = data['library'] is Map ? mapOf(data['library']) : null;
        final focus = data['focus'] is Map ? mapOf(data['focus']) : null;
        final fps = maps(data['fps']);
        return ScreenScroll(onRefresh: reload, children: [
          Row(children: [
            RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/games')),
            const SizedBox(width: 8),
            Expanded(child: Text(tr('ПК-програма'), style: display(18))),
          ]),
          const SizedBox(height: 6),
          Text(tr('Усі ігри з лаунчерів, тиша під час гри, повтори й FPS — програма для Windows робить це сама.'), style: body(13, color: muted)),
          const SizedBox(height: 12),
          if (library != null) _Library(library: library, remote: data['remote'] == true),
          if (focus != null) ...[const SizedBox(height: 12), _Focus(focus: focus)],
          if (fps.isNotEmpty) ...[const SizedBox(height: 12), _Fps(rows: fps)],
          const SizedBox(height: 12),
          _Keys(replay: data['replay'] == true, hud: data['hud'] == true),
        ]);
      },
    );
  }
}

class _Library extends StatefulWidget {
  const _Library({required this.library, required this.remote});
  final Map<String, dynamic> library;
  final bool remote;

  @override
  State<_Library> createState() => _LibraryState();
}

class _LibraryState extends SafeState<_Library> {
  List<Map<String, dynamic>> _devices = const [];

  @override
  void initState() {
    super.initState();
    if (widget.remote) WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void didUpdateWidget(_Library old) {
    super.didUpdateWidget(old);
    if (widget.remote && old.library != widget.library) _load();
  }

  Future<void> _load() async {
    if (!mounted) return;
    try {
      final devices = await pcDevices(AppScope.read(context).session.api);
      if (mounted) setState(() => _devices = devices);
    } catch (_) {
      // Список ігор видно й без кнопок запуску.
    }
  }

  /// Комп’ютери, де є саме ця гра.
  List<Map<String, dynamic>> _with(String id) => [
        for (final d in _devices)
          if (maps(d['games']).any((g) => g['id'] == id)) {...d, 'games': [{'id': id}]},
      ];

  @override
  Widget build(BuildContext context) {
    final library = widget.library;
    final games = maps(library['games']);
    final launchers = mapOf(library['launchers']);
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Мої ігри на ПК'), style: body(15, weight: FontWeight.w700)),
        if ((library['playing_now'] as num? ?? 0) > 0)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(tr('Друзі зараз у {n} ваших іграх', {'n': '${library['playing_now']}'}), style: body(13, color: green)),
          ),
        if (widget.remote && games.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              _devices.isEmpty
                  ? tr('Щоб запускати ігри звідси, увімкніть «Дозволити запуск із телефона» у програмі на комп’ютері.')
                  : _devices.map((d) => '${text(d['name']) ?? tr('Комп’ютер')}: ${d['online'] == true ? tr('у мережі') : tr('не в мережі')}').join(' · '),
              style: body(12.5, color: faint),
            ),
          ),
        if (games.isEmpty)
          QuietEmpty(icon: LucideIcons.gamepad2, text: tr('Відкрийте ПК-програму: вона знайде ігри з лаунчерів і покаже їх тут.'))
        else
          for (final g in games)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: text(mapOf(g['game'])['cover']) != null
                      ? Image.network(text(mapOf(g['game'])['cover'])!, fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(LucideIcons.gamepad2))
                      : const ColoredBox(color: Colors.white10, child: Icon(LucideIcons.gamepad2, size: 18)),
                ),
              ),
              title: Text(text(mapOf(g['game'])['name']) ?? text(g['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
              subtitle: Text(
                [
                  text(launchers[g['launcher']]) ?? text(g['launcher']) ?? '',
                  if ((g['minutes'] as num? ?? 0) >= 60) tr('{h} год у грі', {'h': '${(g['minutes'] as num) ~/ 60}'}),
                  if ((g['friends_own'] as num? ?? 0) > 0) tr('є в {n} друзів', {'n': '${g['friends_own']}'}),
                  if (maps(library['devices']).length > 1 && g['devices'] is List && (g['devices'] as List).isNotEmpty) (g['devices'] as List).join(', '),
                ].join(' · '),
                style: body(12, color: faint),
              ),
              trailing: maps(g['friends_now']).isEmpty
                  ? PcLaunch(icon: true, devices: _with('${g['launcher']}:${g['key']}'))
                  : Row(mainAxisSize: MainAxisSize.min, children: [
                      for (final f in maps(g['friends_now']).take(3))
                        Padding(padding: const EdgeInsets.only(left: 2), child: Avatar(name: text(f['name']) ?? '?', url: text(f['avatar_url']), size: 24)),
                      const SizedBox(width: 6),
                      Text(tr('грають'), style: body(12, color: green)),
                      PcLaunch(icon: true, devices: _with('${g['launcher']}:${g['key']}')),
                    ]),
              onTap: text(mapOf(g['game'])['slug']) == null ? null : () => context.push('/games/${mapOf(g['game'])['slug']}'),
            ),
      ]),
    );
  }
}

class _Focus extends StatefulWidget {
  const _Focus({required this.focus});
  final Map<String, dynamic> focus;

  @override
  State<_Focus> createState() => _FocusState();
}

class _FocusState extends SafeState<_Focus> {
  late Map<String, dynamic> settings = mapOf(widget.focus['settings']);

  Future<void> _save(String key, bool value) async {
    final api = AppScope.read(context).session.api;
    final prev = settings;
    setState(() => settings = {...settings, key: value});
    try {
      final res = mapOf(await api.put(Api.site('/pc/focus/settings'), {key: value}));
      if (mounted) setState(() => settings = mapOf(res['settings']));
    } catch (e) {
      if (!mounted) return;
      setState(() => settings = prev);
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.focus['state'] is Map ? mapOf(widget.focus['state']) : null;
    Widget toggle(String key, String title, String hint) => SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: settings[key] == true,
          onChanged: (v) => _save(key, v),
          title: Text(title, style: body(14, weight: FontWeight.w600)),
          subtitle: Text(hint, style: body(12, color: faint)),
        );
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('«Не турбувати» в грі'), style: body(15, weight: FontWeight.w700)),
        if (state != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(text(state['game']) != null ? tr('Зараз ви в грі: {game}', {'game': text(state['game'])!}) : tr('Зараз ви в грі'), style: body(13, color: gold)),
          ),
        toggle('focus_auto', tr('Вмикати в повноекранній грі'), tr('Сповіщення на ПК чекають, після гри — зведення.')),
        toggle('focus_phone', tr('Телефон теж мовчить'), tr('Поки йде гра на ПК, пуші на телефон не приходять.')),
        toggle('focus_close_calls', tr('Близькі проходять'), tr('Дзвінки й повідомлення від близьких друзів — одразу ({n} у списку).', {'n': '${widget.focus['close_friends'] ?? 0}'})),
      ]),
    );
  }
}

class _Fps extends StatelessWidget {
  const _Fps({required this.rows});
  final List<Map<String, dynamic>> rows;

  @override
  Widget build(BuildContext context) => Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Мій FPS у іграх'), style: body(15, weight: FontWeight.w700)),
          for (final r in rows)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(children: [
                Expanded(child: Text(text(r['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5))),
                Text('${r['avg_fps']} FPS${r['low_fps'] != null ? ' / ${r['low_fps']}' : ''}', style: body(13, weight: FontWeight.w600)),
                const SizedBox(width: 10),
                Text(text(r['day']) ?? '', style: body(12, color: faint)),
              ]),
            ),
        ]),
      );
}

class _Keys extends StatelessWidget {
  const _Keys({required this.replay, required this.hud});
  final bool replay;
  final bool hud;

  @override
  Widget build(BuildContext context) {
    final keys = [
      ('Ctrl+Shift+S', tr('Скриншот гри в альбом «Скріни з гри»')),
      if (replay) ('Ctrl+Shift+R', tr('Останні 30 секунд гри — кліпом у «Моменти»')),
      if (hud) ('Ctrl+Shift+F', tr('Показники в куті гри: FPS, пінг, процесор і відеокарта')),
      ('Ctrl+Shift+M', tr('Мікрофон у голосовій кімнаті')),
      ('Ctrl+Shift+G', tr('Показати GameCon')),
    ];
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Гарячі клавіші'), style: body(15, weight: FontWeight.w700)),
        for (final (key, label) in keys)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(color: Colors.white10, borderRadius: BorderRadius.circular(8)),
                child: Text(key, style: body(12, weight: FontWeight.w600)),
              ),
              const SizedBox(width: 10),
              Expanded(child: Text(label, style: body(13, color: soft))),
            ]),
          ),
      ]),
    );
  }
}
