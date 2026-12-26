import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Кіно в застосунку немає, тож тут збираємо лише ігри.
bool eveningOn(Session session) => session.pluginOn('evening') && session.pluginOn('game_nights') && (session.modules?.contains('party') ?? false);

/// «Збери вечір»: хто вільний, спільна гра й час. Усе вже вибрано — лишається одне натискання.
Future<void> showEvening(BuildContext context) async {
  final href = await showGcSheet<String>(
    context,
    title: tr('Збери вечір'),
    subtitle: tr('Покличемо друзів, відкриємо кімнату й нагадаємо перед початком.'),
    height: MediaQuery.sizeOf(context).height * .86,
    builder: (_) => const EveningSheet(),
  );
  if (href != null && context.mounted) context.push(href);
}

/// «Зараз», «Сьогодні о 20:00», «Завтра о 19:00».
String eveningTime(String? at, {DateTime? now}) {
  final date = at == null ? null : DateTime.tryParse(at)?.toLocal();
  if (date == null) return tr('Зараз');
  final today = now ?? DateTime.now();
  final time = '${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}';
  return date.day == today.day ? tr('Сьогодні о {time}', {'time': time}) : tr('Завтра о {time}', {'time': time});
}

class EveningSheet extends StatefulWidget {
  const EveningSheet({super.key});

  @override
  State<EveningSheet> createState() => _EveningSheetState();
}

class _EveningSheetState extends SafeState<EveningSheet> {
  Map<String, dynamic>? data;
  Object? error;
  int? game;
  final friends = <int>{};
  String? at;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).session.api.get(Api.site('/evening'));
      if (!mounted) return;
      setState(() {
        data = r;
        if (maps(r['games']).firstOrNull case final first?) game = intOf(first['id']);
        friends.addAll([for (final f in maps(r['friends'])) if (f['picked'] == true) intOf(f['id'])]);
      });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _go() async {
    setState(() => busy = true);
    try {
      final r = await AppScope.read(context).session.api.post(Api.site('/evening'), {'kind': 'game', 'id': game, 'friends': friends.toList(), 'at': at});
      if (!mounted) return;
      toast(context, tr(text(r['message']) ?? ''));
      Navigator.pop(context, text(r['href']));
    } catch (e) {
      if (!mounted) return;
      toast(context, e);
      setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = data;
    if (error != null) {
      return Center(child: Text(tr('Не вдалося. Спробуйте ще раз.'), style: body(14, color: muted)));
    }
    if (state == null) return const Center(child: CircularProgressIndicator());
    final people = maps(state['friends']);
    final label = body(14, weight: FontWeight.w700);
    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            children: [
              Text(tr('Хто вільний'), style: label),
              const SizedBox(height: 4),
              if (people.isEmpty) Text(tr('Зараз ніхто з друзів не вільний. Зазирніть трохи згодом.'), style: body(13.5, color: muted)),
              for (final f in people)
                _row(
                  leading: Avatar(url: text(f['avatar_url']), name: text(f['name']) ?? '', size: 38, online: f['is_online'] == true),
                  title: text(f['alias']) ?? text(f['name']) ?? '',
                  hint: switch (f['why']) {
                    'ready' => tr('Готовий грати'),
                    'playing' => tr('Зараз грає'),
                    'hours' => tr('Вільний увечері'),
                    _ => tr('У мережі'),
                  },
                  on: friends.contains(intOf(f['id'])),
                  onTap: () => setState(() => friends.remove(intOf(f['id'])) ? null : friends.add(intOf(f['id']))),
                ),
              const SizedBox(height: 16),
              Text(tr('У що граємо'), style: label),
              const SizedBox(height: 4),
              for (final p in maps(state['games']))
                _row(
                  leading: ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: SizedBox.square(
                      dimension: 38,
                      child: text(p['image']) == null ? ColoredBox(color: activeGlass) : NetImage(text(p['image'])!, fit: BoxFit.cover),
                    ),
                  ),
                  title: text(p['title']) ?? '',
                  hint: _mates(p),
                  on: game == intOf(p['id']),
                  onTap: () => setState(() => game = intOf(p['id'])),
                ),
              const SizedBox(height: 16),
              Text(tr('Коли'), style: label),
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final t in (state['times'] as List? ?? const [null]))
                  SelectPill(label: eveningTime(text(t)), selected: at == text(t), onTap: () => setState(() => at = text(t))),
              ]),
            ],
          ),
        ),
        if (people.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: PrimaryButton(
              label: friends.isEmpty ? tr('Оберіть друзів') : '${tr('Покликати')} ${friends.length} ${plural(friends.length, 'друга', 'друзів', 'друзів')}',
              icon: LucideIcons.send,
              busy: busy,
              onPressed: friends.isEmpty || game == null ? null : _go,
            ),
          ),
      ],
    );
  }

  /// Скільки з обраних друзів теж грають у це.
  String? _mates(Map<String, dynamic> pick) {
    final n = [for (final id in (pick['friends'] as List? ?? const [])) if (friends.contains(intOf(id))) id].length;
    if (n == 0) return null;
    return tr('Спільна з друзями: {n}', {'n': '$n'});
  }

  Widget _row({required Widget leading, required String title, required String? hint, required bool on, required VoidCallback onTap}) => Semantics(
    button: true,
    selected: on,
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        child: Row(children: [
          leading,
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
              if (hint != null) Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: muted)),
            ]),
          ),
          Icon(on ? LucideIcons.circleCheck : LucideIcons.circle, size: 22, color: on ? primary : muted),
        ]),
      ),
    ),
  );
}
