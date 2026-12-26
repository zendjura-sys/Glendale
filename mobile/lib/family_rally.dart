import 'dart:async';

import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Збір змінився на цьому телефоні: усі відкриті смужки перечитують його.
final _changed = ValueNotifier<int>(0);

String _path(String slug, [String tail = '']) => Api.site('/f/$slug/rally$tail');

/// Скільки повних хвилин лишилося; 0 — збір уже закрито.
int rallyMinutes(Object? until, DateTime now) {
  final end = DateTime.tryParse('$until');
  if (end == null || !end.isAfter(now)) return 0;
  return (end.difference(now).inSeconds / 60).ceil().clamp(1, 15);
}

/// Терміновий збір сім’ї: куди їхати, хто їде, «Їду» / «Не можу». Збору немає — нічого не займає.
class RallyBar extends StatefulWidget {
  const RallyBar({required this.slug, this.padding = EdgeInsets.zero, super.key});
  final String slug;
  final EdgeInsets padding;

  @override
  State<RallyBar> createState() => _RallyBarState();
}

class _RallyBarState extends SafeState<RallyBar> {
  Map<String, dynamic>? rally;
  bool busy = false;
  Timer? timer;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    _changed.addListener(_load);
    // Відповіді інших видно самі собою, поки екран відкрито.
    timer = Timer.periodic(const Duration(seconds: 20), (_) => _load());
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void didUpdateWidget(RallyBar old) {
    super.didUpdateWidget(old);
    if (old.slug != widget.slug) _load();
  }

  @override
  void dispose() {
    _changed.removeListener(_load);
    timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    if (!mounted) return;
    try {
      final data = await api.get(_path(widget.slug));
      if (mounted) setState(() => rally = data['rally'] is Map ? mapOf(data['rally']) : null);
    } catch (_) {
      // Збір — доповнення: без нього екран працює так само. Хвилини перерахує наступний тик.
      if (mounted) setState(() {});
    }
  }

  Future<void> _post(String tail, [Map<String, dynamic> body = const {}]) async {
    if (busy) return;
    setState(() => busy = true);
    await attempt(context, () => api.post(_path(widget.slug, tail), body));
    if (mounted) setState(() => busy = false);
    _changed.value++;
  }

  @override
  Widget build(BuildContext context) {
    final r = rally;
    final minutes = rallyMinutes(r?['expires_at'], DateTime.now());
    if (r == null || minutes == 0) return const SizedBox.shrink();
    final id = intOf(r['id']);
    final going = maps(r['going']);
    final names = going.map((m) => text(m['name']) ?? '').join(', ');
    final my = text(r['my']);
    return Padding(
      padding: widget.padding,
      child: Semantics(
        liveRegion: true,
        child: Glass(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(LucideIcons.megaphone, size: 22, color: accent),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(tr('Терміновий збір · {name} · ще {n} хв', {'name': text(r['author']) ?? '', 'n': minutes}), style: body(12, color: muted)),
                  Text(text(r['place']) ?? '', style: body(16, weight: FontWeight.w700)),
                  if (text(r['note']) != null) Text(text(r['note'])!, style: body(13.5, color: soft)),
                ]),
              ),
              if (r['can_close'] == true) RoundIcon(icon: LucideIcons.x, tooltip: tr('Завершити'), onTap: busy ? null : () => unawaited(_post('/$id/close'))),
            ]),
            const SizedBox(height: 10),
            Semantics(
              label: going.isEmpty ? null : names,
              child: Row(children: [
                for (final m in going.take(5)) Padding(padding: const EdgeInsets.only(right: 4), child: Avatar(name: text(m['name']) ?? '', url: text(m['avatar_url']), size: 26)),
                const SizedBox(width: 4),
                Expanded(child: Text(going.isEmpty ? tr('Поки ніхто не їде') : tr('Їдуть: {n}', {'n': going.length}), style: body(13, color: soft))),
                if (r['on_map'] == true)
                  TextButton(
                    onPressed: () => context.push(text(r['href'])!),
                    child: Text(tr('На мапі'), style: body(13.5, weight: FontWeight.w600)),
                  ),
              ]),
            ),
            if (r['own'] != true) ...[
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                  child: my == 'cant'
                      ? GhostButton(label: tr('Їду'), onPressed: busy ? null : () => unawaited(_post('/$id/reply', {'going': true})))
                      : PrimaryButton(label: my == 'going' ? tr('Ви їдете') : tr('Їду'), icon: my == 'going' ? LucideIcons.check : null, onPressed: busy ? null : () => unawaited(_post('/$id/reply', {'going': true}))),
                ),
                const SizedBox(width: 8),
                Expanded(child: GhostButton(label: tr('Не можу'), icon: my == 'cant' ? LucideIcons.check : null, onPressed: busy ? null : () => unawaited(_post('/$id/reply', {'going': false})))),
              ]),
            ],
          ]),
        ),
      ),
    );
  }
}

/// Вікно «Терміновий збір». [mark] — мітка мапи, до якої кличуть.
Future<void> askRally(BuildContext context, String slug, {Map<String, dynamic>? mark}) async {
  final api = AppScope.read(context).session.api;
  Map<String, dynamic>? state;
  if (!await attempt(context, () async {
    state = mapOf(await api.get(_path(slug)));
    return null;
  })) {
    return;
  }
  if (!context.mounted) return;
  final wait = rallyMinutes(state!['wait_until'], DateTime.now());
  final blocked = state!['rally'] is Map
      ? tr('Збір уже триває — натисніть «Їду».')
      : state!['can_call'] != true
          ? tr('Ваш ранг не може кликати на збір.')
          : wait > 0
              ? tr('Щойно був збір. Новий — за {n} хв.', {'n': wait})
              : null;
  if (blocked != null) {
    _changed.value++;
    return toast(context, blocked);
  }
  final called = await showGcSheet<int>(
    context,
    form: true,
    title: tr('Терміновий збір'),
    subtitle: tr('Сповіщення отримають лише ті, хто зараз у грі чи в голосовій. Збір закриється сам за 15 хвилин.'),
    builder: (_) => _RallyForm(slug: slug, mark: mark, places: maps(state!['places'])),
  );
  if (called == null) return;
  _changed.value++;
  if (context.mounted) toast(context, called > 0 ? tr('Покликали: {n}', {'n': called}) : tr('Зараз ніхто не грає й не в голосовій. Збір видно в сім’ї та її чаті.'));
}

class _RallyForm extends StatefulWidget {
  const _RallyForm({required this.slug, required this.places, this.mark});
  final String slug;
  final Map<String, dynamic>? mark;
  final List<Map<String, dynamic>> places;

  @override
  State<_RallyForm> createState() => _RallyFormState();
}

class _RallyFormState extends SafeState<_RallyForm> {
  late final place = TextEditingController(text: text(widget.mark?['title']) ?? '');
  final note = TextEditingController();
  late int? mark = widget.mark == null ? null : intOf(widget.mark!['id']);
  bool busy = false;

  @override
  void dispose() {
    place.dispose();
    note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (busy || !filled(context, {tr('Куди їхати'): place})) return;
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post(_path(widget.slug), {'place': place.text.trim(), 'note': note.text.trim(), 'mark': mark});
      if (mounted) Navigator.pop(context, intOf(data['called']));
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        GcField(controller: place, label: tr('Куди їхати'), onChanged: (_) => mark == null ? null : setState(() => mark = null)),
        if (widget.places.isNotEmpty) ...[
          const SizedBox(height: 10),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final p in widget.places)
              SelectPill(
                compact: true,
                label: text(p['title']) ?? '',
                icon: LucideIcons.mapPin,
                selected: mark == intOf(p['id']),
                onTap: () => setState(() {
                  place.text = text(p['title']) ?? '';
                  mark = intOf(p['id']);
                }),
              ),
          ]),
        ],
        const SizedBox(height: 10),
        GcField(controller: note, label: tr('Що сталося (необов’язково)')),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('Покликати'), icon: LucideIcons.megaphone, busy: busy, onPressed: busy ? null : () => unawaited(_send())),
      ]);
}
