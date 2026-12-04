import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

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

class _SectionsPickerState extends State<SectionsPicker> {
  Map<String, dynamic>? data;
  String mode = '';
  List<String> goals = [];
  List<String> extra = [];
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

  String get _signature => '$mode|${goals.join(',')}|${extra.join(',')}';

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
        custom = mode == 'custom';
        saved = _signature;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Map<String, List<String>> get _depends => {
        for (final e in mapOf(data?['depends']).entries) e.key: [for (final v in (e.value as List? ?? const [])) '$v'],
      };

  /// Що вже дає основа (пресет чи цілі) — у «Додаткових» це позначено «вже є».
  (List<String>, List<String>) get _base {
    if (mode == 'custom') {
      final picked = maps(data?['goals']).where((g) => goals.contains(g['id']));
      final mods = <String>[for (final g in picked) for (final m in (g['modules'] as List? ?? const [])) '$m'];
      for (var i = 0; i < mods.length; i++) {
        for (final dep in _depends[mods[i]] ?? const <String>[]) {
          if (!mods.contains(dep)) mods.add(dep);
        }
      }
      return (mods, [for (final g in picked) for (final f in (g['features'] as List? ?? const [])) '$f']);
    }
    final preset = maps(data?['presets']).where((p) => p['id'] == mode).firstOrNull;
    return ([for (final m in (preset?['modules'] as List? ?? const [])) '$m'], const []);
  }

  Future<void> _apply() async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    final ok = await attempt(context, () => session.api.put(Api.site('/settings/sections'), {'mode': mode, 'goals': goals, 'extra': extra}));
    if (ok) {
      saved = _signature;
      await session.refreshMe();
      if (mounted && !widget.onboarding) toast(context, tr('Збережено'));
    }
    if (mounted) setState(() => busy = false);
  }

  Widget _tab(String label, bool on, VoidCallback onTap) => Expanded(
        child: Material(
          color: on ? primary : Colors.transparent,
          borderRadius: BorderRadius.circular(99),
          child: InkWell(
            borderRadius: BorderRadius.circular(99),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 9),
              child: Text(label, textAlign: TextAlign.center, style: body(13.5, weight: FontWeight.w600, color: on ? Colors.white : muted)),
            ),
          ),
        ),
      );

  Widget _option({required IconData icon, required String title, String? subtitle, required bool on, required VoidCallback onTap, bool check = false}) => Padding(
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
                Icon(on ? LucideIcons.circleCheck : (check ? LucideIcons.circle : null), color: on ? primary : faint, size: 20),
              ]),
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return const Glass(child: SizedBox(height: 80, child: Center(child: CircularProgressIndicator(strokeWidth: 2))));
    final names = {for (final e in mapOf(d['module_names']).entries) e.key: '${e.value}'};
    final featureNames = {for (final e in mapOf(d['feature_names']).entries) e.key: '${e.value}'};
    final (baseModules, baseFeatures) = _base;
    final direct = <String>[for (final g in maps(d['goals']).where((g) => goals.contains(g['id']))) for (final m in (g['modules'] as List? ?? const [])) '$m'];
    final auto = mode == 'custom' ? baseModules.where((m) => !direct.contains(m)).toList() : <String>[];
    const core = ['profile', 'feed', 'friends'];
    final options = [
      for (final e in names.entries)
        if (!core.contains(e.key)) (e.key, tr(e.value), baseModules.contains(e.key)),
      for (final e in featureNames.entries) ('feature:${e.key}', tr(e.value), baseFeatures.contains(e.key)),
    ];
    final canApply = !busy && (widget.onboarding || _signature != saved) && (mode != 'custom' || goals.isNotEmpty);

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Мій GameCon'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Готовий режим або свій набір розділів, плюс додаткові функції поверх. Нічого не видаляється — змініть будь-коли.'), style: body(13, color: muted)),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(color: fg.withValues(alpha: 0.06), borderRadius: BorderRadius.circular(99)),
          child: Row(children: [
            _tab(tr('Готові режими'), !custom, () => setState(() => custom = false)),
            _tab(tr('Зібрати свій'), custom, () => setState(() {
                  custom = true;
                  if (goals.isNotEmpty) mode = 'custom';
                })),
          ]),
        ),
        const SizedBox(height: 12),
        if (!custom)
          for (final p in maps(d['presets']))
            _option(
              icon: _icons[p['icon']] ?? LucideIcons.layers,
              title: tr(text(p['name']) ?? ''),
              subtitle: tr(text(p['description']) ?? ''),
              on: mode == p['id'],
              onTap: () => setState(() => mode = '${p['id']}'),
            )
        else ...[
          Text(tr('Для чого тобі GameCon? Обери одне чи кілька — потрібне до них додасться саме.'), style: body(13, color: soft)),
          const SizedBox(height: 10),
          for (final g in maps(d['goals']))
            _option(
              icon: _icons[g['icon']] ?? LucideIcons.layers,
              title: tr(text(g['name']) ?? ''),
              subtitle: tr(text(g['description']) ?? ''),
              on: goals.contains(g['id']),
              check: true,
              onTap: () => setState(() {
                final id = '${g['id']}';
                goals.contains(id) ? goals.remove(id) : goals.add(id);
                mode = 'custom';
              }),
            ),
          if (auto.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(children: [
                Icon(LucideIcons.sparkles, size: 14, color: primary),
                const SizedBox(width: 6),
                Expanded(child: Text('${tr('Додано автоматично')}: ${auto.map((m) => tr(names[m] ?? m)).join(', ')}', style: body(12, color: muted))),
              ]),
            ),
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
        const SizedBox(height: 12),
        PrimaryButton(label: widget.onboarding ? tr('Далі') : tr('Застосувати'), icon: widget.onboarding ? LucideIcons.arrowRight : LucideIcons.check, busy: busy, onPressed: canApply ? _apply : null),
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

class _MoreInGameConState extends State<MoreInGameCon> {
  List<Map<String, dynamic>>? items;
  String? busy;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final d = await AppScope.read(context).session.api.get(Api.site('/settings/sections'));
        if (mounted) setState(() => items = maps(d['catalog']));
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
      if (mounted) setState(() => items = maps(d['catalog']));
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
          Icon(LucideIcons.sparkles, size: 16, color: primary),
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
