import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'nav_items.dart' show navCatalog;
import 'newcomer_week.dart' show newcomerStep;
import 'own_view.dart';
import 'start_path.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'core/theme/arctic_glass_theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';

/// «Мій GameCon»: готовий режим або свій набір із цілей («Сім’я та RP», «Музика»…), плюс додаткові
/// функції поверх будь-якого з них. Залежності (сім’я → чати й події) додаються самі. Той самий
/// вибір, що й на сайті (/api/v1/site/settings/sections) — крок після реєстрації й Налаштування → Вигляд.
class SectionsPicker extends StatefulWidget {
  const SectionsPicker({this.onboarding = false, super.key});

  /// Крок після реєстрації: кнопка «Далі» активна й без змін (типовий режим теж вибір).
  final bool onboarding;

  @override
  State<SectionsPicker> createState() => _SectionsPickerState();
}

class _SectionsPickerState extends SafeState<SectionsPicker> with FirstLoad {
  Map<String, dynamic>? data;
  String mode = '';
  List<String> goals = [];
  List<String> extra = [];
  Set<String> hidden = {};
  String theme = 'auto';
  bool motion = true;

  /// Шлях новачка: поступово за сім днів і розділ, потрібний одразу.
  bool gradual = true;
  String? section;
  bool custom = false;
  bool busy = false;
  bool showExtra = false;
  String saved = '';

  static const _icons = {
    'gamepad-2': LucideIcons.gamepad2,
    'sparkles': LucideIcons.sparkles,
    'compass': LucideIcons.compass,
    'clapperboard': LucideIcons.clapperboard,
    'feather': LucideIcons.feather,
    'layers': LucideIcons.layers,
    'music-2': LucideIcons.music2,
    'users-round': LucideIcons.usersRound,
    'swords': LucideIcons.swords,
    'heart': LucideIcons.heart,
  };

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  String get _signature => '$mode|${goals.join(',')}|${extra.join(',')}|${hidden.join(',')}|$theme|$motion';

  Future<void> _load() async {
    try {
      final d = await AppScope.read(context).session.api.get(Api.site('/settings/sections'));
      if (!mounted) return;
      final choice = mapOf(d['choice']);
      setState(() {
        data = d;
        mode = text(choice['mode']) ?? '';
        goals = [for (final g in (choice['goals'] as List? ?? const [])) '$g'];
        extra = [for (final e in (choice['extra'] as List? ?? const [])) '$e'];
        hidden = {for (final e in (choice['hidden'] as List? ?? const [])) '$e'};
        final look = mapOf(choice['look']);
        theme = text(look['theme']) ?? 'auto';
        motion = look['motion'] != false;
        custom = mode == 'custom';
        saved = _signature;
      });
    } catch (e) {
      if (mounted) loadFailed(e, first: data == null);
    }
  }

  Map<String, List<String>> get _depends => {
        for (final e in mapOf(data?['depends']).entries) e.key: [for (final v in (e.value as List? ?? const [])) '$v'],
      };

  /// Що вже дає готовий режим — у «Додаткових» це позначено «вже є».
  List<String> get _base {
    final preset = maps(data?['presets']).where((p) => p['id'] == mode).firstOrNull;
    return [for (final m in (preset?['modules'] as List? ?? const [])) '$m'];
  }

  OwnView get _own => OwnView(goals: goals.toSet(), extra: extra.toSet(), hidden: {...hidden}, goalList: maps(data?['goals']), depends: _depends);

  void _change(void Function(OwnView own) act) => setState(() {
    final own = _own;
    act(own);
    goals = own.goals.toList();
    extra = own.extra.toList();
    hidden = own.hidden;
    mode = 'custom';
  });

  /// Шлях пропонуємо лише новачкові, який узяв «Усе включено».
  bool get _offerPath => widget.onboarding && mode == 'all' && data?['path'] is List;

  Future<void> _apply() async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    final ok = await attempt(context, () => session.api.put(Api.site('/settings/sections'), {
      'mode': mode,
      'goals': goals,
      'extra': extra,
      if (mode == 'custom') ...{
        'hidden': hidden.toList(),
        'look': {'theme': theme, 'motion': motion},
      },
      if (_offerPath && gradual) ...{'path': true, 'section': section},
    }));
    if (ok) {
      saved = _signature;
      await session.refreshMe();
      if (mounted && !widget.onboarding) toast(context, tr('Збережено'));
    }
    if (mounted) setState(() => busy = false);
  }

  Widget _option({required IconData icon, required String title, String? subtitle, required bool on, required VoidCallback onTap}) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Material(
          color: on ? primary.withValues(alpha: palette.isLight ? 0.10 : 0.16) : fg.withValues(alpha: 0.035),
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: busy ? null : onTap,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Row(children: [
                Icon(icon, color: on ? primary : accent, size: 22),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: body(14.5, weight: FontWeight.w600)),
                    if (subtitle != null && subtitle.isNotEmpty) Text(subtitle, style: body(12, color: muted).copyWith(height: 1.35)),
                  ]),
                ),
                const SizedBox(width: 8),
                Icon(on ? LucideIcons.circleCheck : null, color: on ? primary : faint, size: 20),
              ]),
            ),
          ),
        ),
      );

  Widget _switchRow(String label, bool on, ValueChanged<bool>? onChanged, {String? note}) => MergeSemantics(
    child: InkWell(
      onTap: busy || onChanged == null ? null : () => onChanged(!on),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(label, style: body(14.5)),
              if (note != null) Text(note, style: body(12, color: muted)),
            ]),
          ),
          const SizedBox(width: 8),
          GcSwitch(value: on, onChanged: busy ? null : onChanged),
        ]),
      ),
    ),
  );

  static List<(String, List<String>)> get _groups => [
    (tr('Люди й розмови'), ['messages', 'people', 'phone', 'communities', 'discussions', 'events', 'feature:stories']),
    (tr('Ігри'), ['games', 'servers', 'families', 'clans', 'party', 'quests', 'feature:playing']),
    (tr('Дивитися, слухати, читати'), ['music', 'photos', 'moments', 'articles', 'feature:live']),
  ];

  /// «Зібрати свій»: швидкі набори, далі — кожен розділ окремим перемикачем, дрібниці й вигляд.
  List<Widget> _customParts(Map<String, dynamic> d, Map<String, String> names, Map<String, String> featureNames) {
    final own = _own;
    final shown = own.shown;
    final all = {
      for (final e in names.entries) if (!_core.contains(e.key)) e.key: tr(e.value),
      for (final e in featureNames.entries) 'feature:${e.key}': tr(e.value),
    };
    final known = {for (final (_, keys) in _groups) ...keys};
    Widget head(String title) => Padding(padding: const EdgeInsets.only(top: 14, bottom: 4), child: Text(title, style: body(13, color: soft, weight: FontWeight.w600)));
    return [
      head(tr('Почніть із того, що любите')),
      const SizedBox(height: 4),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final g in maps(d['goals']).where((e) => e['id'] != 'cinema'))
          SelectPill(label: tr(text(g['name']) ?? ''), icon: _icons[g['icon']], selected: goals.contains(g['id']), onTap: () => busy ? null : _change((o) => o.toggleGoal('${g['id']}'))),
      ]),
      for (final (title, keys) in [..._groups, (tr('Інше'), [for (final k in all.keys) if (!known.contains(k)) k])])
        if (keys.any(all.containsKey)) ...[
          head(title),
          for (final key in keys)
            if (all[key] case final label?)
              Builder(builder: (_) {
                final needed = [for (final n in own.neededBy(key)) ?all[n]];
                return _switchRow(label, shown.contains(key), needed.isEmpty ? (on) => _change((o) => o.toggle(key, on)) : null, note: needed.isEmpty ? null : tr('Потрібне для: {list}', {'list': needed.join(', ')}));
              }),
        ],
      if (maps(d['own_plugins']) case final plugins when plugins.isNotEmpty) ...[
        head(tr('Дрібниці в лобі й профілі')),
        for (final p in plugins) _switchRow(tr(text(p['name']) ?? ''), !hidden.contains('plugin:${p['key']}'), (on) => _change((o) => o.toggle('plugin:${p['key']}', on))),
      ],
      head(tr('Вигляд')),
      const SizedBox(height: 4),
      Segmented(
        options: [SegmentOption('auto', tr('Як у системі')), SegmentOption('light', tr('Світла')), SegmentOption('dark', tr('Темна'))],
        selected: theme,
        onSelect: (v) => setState(() {
          theme = v;
          mode = 'custom';
        }),
      ),
      _switchRow(tr('Анімації'), motion, (v) => setState(() {
        motion = v;
        mode = 'custom';
      })),
    ];
  }

  /// Під «Усе включено» в новачка: відкривати поступово, сім днів.
  Widget _path(Map<String, dynamic> d) => Padding(
    padding: const EdgeInsets.only(left: 4, right: 4, bottom: 12),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _switchRow(tr('Відкривати поступово'), gradual, (v) => setState(() => gradual = v), note: tr('Щодня з’являється кілька нових розділів, за тиждень — усі.')),
      if (gradual) ...[
        PathStrip(days: pathDays(d['path']), today: 0),
        const SizedBox(height: 14),
        Text(tr('Щось потрібне вже сьогодні?'), style: body(13, color: soft, weight: FontWeight.w600)),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final item in simpleSections(d['simple_sections']))
            SelectPill(label: tr(text(item['name']) ?? ''), selected: section == item['key'], onTap: () => setState(() => section = section == item['key'] ? null : '${item['key']}')),
        ]),
      ],
    ]),
  );

  static const _core = ['profile', 'feed', 'friends'];

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return firstLoad(const LoadingSkeleton(id: 'my_gamecon', like: SkeletonLike.board), _load);
    final names = {for (final e in mapOf(d['module_names']).entries) if(e.key != 'cinema') e.key: '${e.value}'};
    final featureNames = {for (final e in mapOf(d['feature_names']).entries) e.key: '${e.value}'};
    final base = _base;
    final options = [
      for (final e in names.entries)
        if (!_core.contains(e.key)) (e.key, tr(e.value), base.contains(e.key)),
      for (final e in featureNames.entries) ('feature:${e.key}', tr(e.value), false),
    ];
    final canApply = !busy && (widget.onboarding || _signature != saved) && (mode != 'custom' || _own.shown.isNotEmpty);

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Мій GameCon'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Змінити можна будь-коли в налаштуваннях.'), style: body(13, color: muted)),
        const SizedBox(height: 12),
        Segmented(
          options: [SegmentOption('ready', tr('Готові режими')), SegmentOption('custom', tr('Зібрати свій'))],
          selected: custom ? 'custom' : 'ready',
          onSelect: (id) => setState(() {
            custom = id == 'custom';
            if (custom) {
              mode = 'custom';
            } else if (mode == 'custom') {
              mode = '${maps(d['presets']).firstOrNull?['id'] ?? ''}';
            }
          }),
        ),
        const SizedBox(height: 12),
        if (custom)
          ..._customParts(d, names, featureNames)
        else ...[
          for (final p in maps(d['presets']).where((e)=>e['id']!='cinema')) ...[
            _option(
              icon: _icons[p['icon']] ?? LucideIcons.layers,
              title: tr(text(p['name']) ?? ''),
              subtitle: tr(text(p['description']) ?? ''),
              on: mode == p['id'],
              onTap: () => setState(() => mode = '${p['id']}'),
            ),
            if (p['id'] == 'all' && _offerPath) _path(d),
          ],
        const SizedBox(height: 4),
        InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => setState(() => showExtra = !showExtra),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(children: [
              Icon(showExtra ? LucideIcons.minus : LucideIcons.plus, size: 18, color: primary),
              const SizedBox(width: 8),
              Text(tr('Додаткові функції'), style: body(14, weight: FontWeight.w600)),
              if (extra.isNotEmpty) Text('  ${extra.length}', style: body(13, weight: FontWeight.w700, color: primary)),
              const Spacer(),
              Flexible(child: Text(tr('разом з обраним режимом'), style: body(11.5, color: faint), overflow: TextOverflow.ellipsis)),
            ]),
          ),
        ),
          if (showExtra)
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (key, label, included) in options)
              FilterChip(
                label: Text(label, style: body(12.5, color: included ? faint : ink)),
                selected: included || extra.contains(key),
                showCheckmark: true,
                onSelected: included || busy ? null : (_) => setState(() => extra.contains(key) ? extra.remove(key) : extra.add(key)),
              ),
          ]),
        ],
        const SizedBox(height: 12),
        PrimaryButton(label: widget.onboarding ? tr('Далі') : tr('Застосувати'), icon: widget.onboarding ? LucideIcons.arrowRight : LucideIcons.check, busy: busy, onPressed: canApply ? _apply : null),
      ]),
    );
  }
}

/// Розділи простого старту; кіно в застосунку немає.
List<Map<String, dynamic>> simpleSections(dynamic raw) => maps(raw).where((e) => e['key'] != 'cinema').toList();

IconData _sectionIcon(String key) => navCatalog.where((n) => n.path == '/$key').firstOrNull?.icon ?? LucideIcons.layers;

/// Розділ із назвою й описом: натиснути — відкрити.
class SimpleSectionTile extends StatelessWidget {
  const SimpleSectionTile({required this.item, required this.onTap, super.key});
  final Map<String, dynamic> item;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: Material(
      color: fg.withValues(alpha: 0.05),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
          child: Row(children: [
            Icon(_sectionIcon('${item['key']}'), size: 22, color: ink),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr(text(item['name']) ?? ''), style: body(14.5, weight: FontWeight.w600)),
                if (text(item['description']) case final about?) Text(tr(about), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: muted)),
              ]),
            ),
            const SizedBox(width: 8),
            Icon(LucideIcons.plus, size: 20, color: muted),
          ]),
        ),
      ),
    ),
  );
}

/// Шлях новачка на головній: смуга семи днів, що зробити сьогодні й що відкрити не чекаючи.
class SimpleStartCard extends StatefulWidget {
  const SimpleStartCard({required this.data, required this.onAll, this.newcomer, super.key});
  final Map<String, dynamic> data;

  /// «Тиждень новачка»: до трьох ще не зроблених кроків.
  final Map<String, dynamic>? newcomer;
  final VoidCallback onAll;

  @override
  State<SimpleStartCard> createState() => _SimpleStartCardState();
}

class _SimpleStartCardState extends SafeState<SimpleStartCard> {
  late List<Map<String, dynamic>> more = simpleSections(widget.data['more']);
  bool busy = false;
  bool showMore = false;

  @override
  void didUpdateWidget(SimpleStartCard old) {
    super.didUpdateWidget(old);
    if (old.data != widget.data) more = simpleSections(widget.data['more']);
  }

  Future<void> _run(Future<dynamic> Function(Api api) send, VoidCallback done) async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    if (await attempt(context, () => send(session.api))) {
      await session.refreshMe();
      if (mounted) done();
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final days = pathDays(widget.data['days']);
    final steps = maps(widget.newcomer?['steps']).where((e) => e['done'] != true).take(3);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(tr('День {day} з {days}', {'day': intOf(widget.data['day']), 'days': days.length}), style: body(16, weight: FontWeight.w700))),
          TextButton(
            onPressed: busy ? null : () => _run((api) => api.delete(Api.site('/settings/sections/simple')), widget.onAll),
            child: Text(tr('Відкрити все'), style: body(14, weight: FontWeight.w600, color: primary)),
          ),
        ]),
        PathStrip(days: days, today: intOf(widget.data['day'])),
        const SizedBox(height: 10),
        for (final step in steps) newcomerStep(context, step),
        if (more.isNotEmpty) ...[
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => setState(() => showMore = !showMore),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Row(children: [
                Icon(showMore ? LucideIcons.minus : LucideIcons.plus, size: 18, color: primary),
                const SizedBox(width: 8),
                Expanded(child: Text(tr('Відкрити розділ зараз'), style: body(14, weight: FontWeight.w600))),
              ]),
            ),
          ),
          if (showMore)
            for (final item in more)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: SimpleSectionTile(
                  item: item,
                  onTap: busy ? null : () => _run((api) => api.post(Api.site('/settings/sections/add'), {'key': item['key']}), () => setState(() => more.remove(item))),
                ),
              ),
        ],
      ]),
    );
  }
}

/// «Ще в GameCon» у меню: розділи, сховані режимом, — «Додати» вмикає розділ поверх режиму.
class MoreInGameCon extends StatefulWidget {
  const MoreInGameCon({super.key});

  @override
  State<MoreInGameCon> createState() => _MoreInGameConState();
}

class _MoreInGameConState extends SafeState<MoreInGameCon> {
  List<Map<String, dynamic>>? items;
  String? busy;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final d = await AppScope.read(context).session.api.get(Api.site('/settings/sections'));
        if (mounted) setState(() => items = maps(d['catalog']).where((e) => e['key'] != 'cinema').toList());
      } catch (_) {
        if (mounted) setState(() => items = const []);
      }
    });
  }

  Future<void> _add(String key) async {
    final session = AppScope.read(context).session;
    setState(() => busy = key);
    try {
      final d = await session.api.post(Api.site('/settings/sections/add'), {'key': key});
      await session.refreshMe();
      if (mounted) setState(() => items = maps(d['catalog']).where((e) => e['key'] != 'cinema').toList());
    } catch (e) {
      if (mounted) toast(context, e);
    }
    if (mounted) setState(() => busy = null);
  }

  @override
  Widget build(BuildContext context) {
    final list = items;
    if (list == null || list.isEmpty) return const SizedBox.shrink();
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(LucideIcons.layoutGrid, size: 16, color: primary),
          const SizedBox(width: 8),
          Text(tr('Ще в GameCon'), style: body(15, weight: FontWeight.w700)),
        ]),
        const SizedBox(height: 8),
        for (final item in list.take(8))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(tr(text(item['name']) ?? ''), style: body(14, weight: FontWeight.w600)),
                  if (text(item['description']) != null) Text(tr(text(item['description'])!), style: body(12, color: muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                ]),
              ),
              const SizedBox(width: 8),
              TextButton(
                onPressed: busy == null ? () => _add('${item['key']}') : null,
                child: Text(busy == item['key'] ? '…' : tr('Додати'), style: body(13, weight: FontWeight.w700, color: primary)),
              ),
            ]),
          ),
      ]),
    );
  }
}

/// Чому зараз саме цей режим (правило, пристрій, ручне перемикання) — як на сайті.
String? modeSourceLabel(Map<String, dynamic> s) {
  final until = text(s['until']);
  if (s['source'] == 'manual' && until != null) {
    final t = DateTime.tryParse(until)?.toLocal();
    final hm = t == null ? '' : '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
    return tr('Перемкнуто вручну до {time}', {'time': hm});
  }
  if (s['source'] == 'rule') return tr('Діє правило «Режим за обставинами»');
  if (s['source'] == 'device') return tr('Свій режим цього пристрою');
  return null;
}

/// Перемикач режиму (група 1): довге натискання на док. Під кожним режимом — що зміниться.
Future<void> showModeSwitch(BuildContext context) {
  final session = AppScope.read(context).session;
  final s = mapOf(session.me?['mode_switch']);
  if (maps(s['modes']).length < 2) return Future.value();
  HapticFeedback.mediumImpact();
  return showGcSheet<void>(
    context,
    title: tr('Режим'),
    subtitle: modeSourceLabel(s),
    builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (s['source'] == 'manual')
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            icon: const Icon(LucideIcons.rotateCcw, size: 16),
            label: Text(tr('За правилами')),
            onPressed: () async {
              Navigator.pop(sheet);
              if (await attempt(context, () => session.api.delete(Api.site('/settings/sections/switch')))) await session.refreshMe();
            },
          ),
        ),
      for (final m in maps(s['modes']).where((e)=>e['id']!='cinema'))
        Builder(builder: (_) {
          final active = m['id'] == s['current'];
          final gain = [for (final g in (m['gain'] as List? ?? const [])) tr('$g')];
          final lose = [for (final g in (m['lose'] as List? ?? const [])) tr('$g')];
          final look = mapOf(m['look']);
          final change = [if (gain.isNotEmpty) '+ ${gain.join(', ')}', if (lose.isNotEmpty) '− ${lose.join(', ')}'];
          final line = [
            active ? tr('Зараз · розділів: {n}', {'n': '${m['modules']}'}) : (change.isEmpty ? tr('Ті самі розділи') : change.join(' · ')),
            if (look['theme'] == 'dark') tr('Темна тема'),
            if (look['theme'] == 'light') tr('Світла тема'),
            if (look['motion'] == false) tr('без анімацій'),
          ].join(' · ');
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Material(
              color: active ? primary.withValues(alpha: palette.isLight ? 0.10 : 0.16) : fg.withValues(alpha: 0.035),
              borderRadius: BorderRadius.circular(16),
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () async {
                  Navigator.pop(sheet);
                  if (active) return;
                  if (await attempt(context, () => session.api.post(Api.site('/settings/sections/switch'), {'mode': m['id']}))) await session.refreshMe();
                },
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(tr(text(m['name']) ?? ''), style: body(14.5, weight: FontWeight.w600)),
                        Text(line, style: body(12, color: muted).copyWith(height: 1.35)),
                      ]),
                    ),
                    if (active) Icon(LucideIcons.circleCheck, color: primary, size: 20),
                  ]),
                ),
              ),
            ),
          );
        }),
    ]),
  );
}

/// Група 1 у «Мій GameCon»: режим за обставинами, свій режим для пристрою, підказка кращого пресета,
/// «тема й анімації — частина режиму», поділитися набором посиланням. Ті самі /settings/sections/*, що й сайт.
class ModeContextCard extends StatefulWidget {
  const ModeContextCard({this.importCode, super.key});

  /// Код із посилання «Поділитися режимом» (gamecon.online/settings/appearance?import=…).
  final String? importCode;

  @override
  State<ModeContextCard> createState() => _ModeContextCardState();
}

class _ModeContextCardState extends SafeState<ModeContextCard> {
  Map<String, dynamic>? data;
  List<Map<String, dynamic>> rules = [];
  bool busy = false;
  static const _days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  void _take(Map<String, dynamic> d) => setState(() {
        data = d;
        rules = [for (final r in maps(d['rules'])) Map<String, dynamic>.from(r)];
      });

  Future<void> _load() async {
    final code = widget.importCode;
    try {
      final d = await AppScope.read(context).session.api.get(Api.site('/settings/sections${code != null ? '?import=${Uri.encodeQueryComponent(code)}' : ''}'));
      if (mounted) _take(d);
    } catch (_) {}
  }

  Future<void> _send(String method, String path, Map<String, dynamic> body) async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    try {
      final d = method == 'PUT' ? await session.api.put(Api.site(path), body) : await session.api.post(Api.site(path), body);
      if (mounted) _take(d);
      await session.refreshMe();
    } catch (e) {
      if (mounted) toast(context, e);
    }
    if (mounted) setState(() => busy = false);
  }

  List<(String, String)> get _modes => [
        for (final p in maps(data?['presets']).where((e)=>e['id']!='cinema')) ('${p['id']}', tr(text(p['name']) ?? '')),
        if (mapOf(data?['choice'])['mode'] == 'custom') ('custom', tr('Мій GameCon')),
      ];

  Widget _select(String value, List<(String, String)> items, ValueChanged<String> onChanged) => GlassDropdown<String>(
        value: items.any((i) => i.$1 == value) ? value : null, expand: false,
            items: [for (final (id, name) in items) DropdownMenuItem(value: id, child: Text(name))],
        onChanged: busy ? null : (v) => v == null ? null : onChanged(v),
      );

  Future<void> _time(int i, String key) async {
    final parts = '${rules[i][key]}'.split(':');
    final picked = await pickGlassTime(context: context, initialTime: TimeOfDay(hour: int.tryParse(parts.first) ?? 9, minute: int.tryParse(parts.last) ?? 0));
    if (picked == null) return;
    setState(() => rules[i][key] = '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}');
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return const SizedBox.shrink();
    final modes = _modes;
    final hint = mapOf(d['hint']);
    final imported = mapOf(d['import']);
    final deviceModes = mapOf(d['device_modes']);
    final dirty = jsonEncode(rules) != jsonEncode(maps(d['rules']));
    final first = modes.isEmpty ? '' : modes.first.$1;
    String pick(String id) => modes.any((m) => m.$1 == id) ? id : first;

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (imported.isNotEmpty && widget.importCode != null) ...[
          Text(tr('Вам поділилися режимом: {name}', {'name': tr(text(imported['name']) ?? '')}), style: body(14.5, weight: FontWeight.w600)),
          Text([for (final m in (imported['modules'] as List? ?? const [])) tr('$m')].join(' · '), style: body(12, color: muted)),
          const SizedBox(height: 8),
          PrimaryButton(label: tr('Застосувати цей режим'), icon: LucideIcons.check, busy: busy, onPressed: () => _send('POST', '/settings/sections/import', {'code': widget.importCode})),
          const SizedBox(height: 16),
        ],
        if (hint.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(LucideIcons.lightbulb, color: AppColors.badge, size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(tr('Схоже, вам більше підійде режим «{name}»', {'name': tr(text(hint['name']) ?? '')}), style: body(13.5, weight: FontWeight.w600)),
                  Text(tr('У ньому вже є: {list}', {'list': [for (final c in (hint['covers'] as List? ?? const [])) tr('$c')].join(', ')}), style: body(12, color: muted)),
                  TextButton(onPressed: busy ? null : () => _send('POST', '/settings/sections/switch', {'mode': hint['mode']}), child: Text(tr('Перейти на «{name}»', {'name': tr(text(hint['name']) ?? '')}))),
                ]),
              ),
              IconButton(tooltip: tr('Не зараз'), icon: const Icon(LucideIcons.x, size: 18), onPressed: busy ? null : () => _send('POST', '/settings/sections/hint/dismiss', {})),
            ]),
          ),
          const SizedBox(height: 16),
        ],
        Text(tr('Режим за обставинами'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Перше правило, що підходить, вмикає свій режим. Перемкнути вручну з доку можна завжди — на 3 години.'), style: body(12.5, color: muted)),
        const SizedBox(height: 10),
        for (var i = 0; i < rules.length; i++)
          Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                _select('${rules[i]['when']}', [('game', tr('Коли я в грі')), ('time', tr('У години'))], (v) => setState(() => rules[i]['when'] = v)),
                const SizedBox(width: 8),
                Text('→', style: body(13, color: muted)),
                const SizedBox(width: 8),
                Expanded(child: _select(pick('${rules[i]['mode']}'), modes, (v) => setState(() => rules[i]['mode'] = v))),
                IconButton(tooltip: tr('Прибрати правило'), icon: const Icon(LucideIcons.trash2, size: 18), onPressed: () => setState(() => rules.removeAt(i))),
              ]),
              if (rules[i]['when'] == 'time') ...[
                Row(children: [
                  TextButton(onPressed: () => _time(i, 'from'), child: Text('${rules[i]['from']}')),
                  Text('–', style: body(13, color: muted)),
                  TextButton(onPressed: () => _time(i, 'to'), child: Text('${rules[i]['to']}')),
                ]),
                Wrap(spacing: 4, children: [
                  for (var k = 0; k < 7; k++)
                    Builder(builder: (_) {
                      final days = [for (final x in (rules[i]['days'] as List? ?? const [])) (x as num).toInt()];
                      final on = days.contains(k + 1);
                      return ChoiceChip(
                        label: Text(tr(_days[k]), style: body(11.5)),
                        selected: on,
                        visualDensity: VisualDensity.compact,
                        onSelected: (_) => setState(() => rules[i]['days'] = on ? (days..remove(k + 1)) : ([...days, k + 1]..sort())),
                      );
                    }),
                ]),
              ],
            ]),
          ),
        Wrap(spacing: 8, children: [
          if (rules.length < 6) ...[
            TextButton.icon(icon: const Icon(LucideIcons.plus, size: 16), label: Text(tr('У грі')), onPressed: () => setState(() => rules.add({'when': 'game', 'mode': pick('gamer'), 'days': [1, 2, 3, 4, 5, 6, 7], 'from': '09:00', 'to': '18:00'}))),
            TextButton.icon(icon: const Icon(LucideIcons.plus, size: 16), label: Text(tr('У години')), onPressed: () => setState(() => rules.add({'when': 'time', 'mode': pick('minimal'), 'days': [1, 2, 3, 4, 5], 'from': '09:00', 'to': '18:00'}))),
          ],
        ]),
        if (dirty) PrimaryButton(label: tr('Зберегти правила'), icon: LucideIcons.check, busy: busy, onPressed: () => _send('PUT', '/settings/sections/rules', {'rules': rules})),
        const SizedBox(height: 16),
        Text(tr('Свій режим для пристрою'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Наприклад, на годиннику — лише чати й пульс. Без вибору — як усюди.'), style: body(12.5, color: muted)),
        for (final e in mapOf(d['devices']).entries)
          Row(children: [
            Expanded(child: Text(tr('${e.value}'), style: body(14))),
            _select(text(deviceModes[e.key]) ?? '', [('', tr('Як усюди')), ...modes], (v) => _send('PUT', '/settings/sections/devices', {...deviceModes, e.key: v.isEmpty ? null : v})),
          ]),
        const SizedBox(height: 12),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: mapOf(d['look'])['on'] == true,
          title: Text(tr('Тема й анімації — частина режиму'), style: body(14)),
          subtitle: Text(tr('«Мінімал» без анімацій.'), style: body(12, color: muted)),
          onChanged: busy ? null : (v) => _send('PUT', '/settings/sections/look', {'on': v}),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            icon: const Icon(LucideIcons.link2, size: 16),
            label: Text(tr('Поділитися режимом посиланням')),
            onPressed: () async {
              try {
                final r = await AppScope.read(context).session.api.get(Api.site('/settings/sections/share'));
                await Clipboard.setData(ClipboardData(text: '${r['url']}'));
                if (context.mounted) toast(context, tr('Посилання скопійовано'));
              } catch (e) {
                if (context.mounted) toast(context, e);
              }
            },
          ),
        ),
      ]),
    );
  }
}
