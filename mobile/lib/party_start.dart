import 'dart:async';

import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Зібрати паті»: гра, хто з друзів у мережі, одна кнопка.
/// Обрали друзів — кличемо їх; нікого — шукаємо гравців за хвилину.
class PartyStartCard extends StatefulWidget {
  const PartyStartCard({required this.start, required this.onLater, required this.onChanged, super.key});
  final Map<String, dynamic> start;
  final VoidCallback onLater;
  final Future<void> Function() onChanged;

  @override
  State<PartyStartCard> createState() => _PartyStartCardState();
}

class _PartyStartCardState extends SafeState<PartyStartCard> {
  late Map<String, dynamic> search = mapOf(widget.start['play_now']);
  late String? game = text(mapOf(search['game'])['slug']) ?? (maps(widget.start['games']).isEmpty ? null : text(maps(widget.start['games']).first['slug']));
  final picked = <int>{};
  int size = 2;
  bool busy = false;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    _schedule();
  }

  @override
  void didUpdateWidget(PartyStartCard old) {
    super.didUpdateWidget(old);
    if (old.start != widget.start) {
      search = mapOf(widget.start['play_now']);
      _schedule();
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  void _schedule() {
    timer?.cancel();
    if (search['searching'] == true) timer = Timer.periodic(const Duration(seconds: 4), (_) => _poll());
  }

  Future<void> _poll() async {
    try {
      final next = await AppScope.read(context).session.api.get(Api.site('/party/play-now'));
      if (!mounted) return;
      setState(() => search = next);
      if (search['searching'] != true) timer?.cancel();
    } catch (_) {
      // Наступна перевірка — за чотири секунди.
    }
  }

  Future<void> _run(Future<void> Function(Api api) work) async {
    setState(() => busy = true);
    try {
      await work(AppScope.read(context).session.api);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _go() => _run((api) async {
        if (picked.isEmpty) {
          final next = await api.post(Api.site('/party/play-now'), {'game': game, 'size': size});
          if (!mounted) return;
          setState(() => search = next);
          _schedule();
          return;
        }
        final r = await api.post(Api.site('/party/start'), {'game': game, 'friends': picked.toList()});
        if (!mounted) return;
        final invited = intOf(r['invited']);
        toast(context, invited > 0 ? tr('Запрошення надіслано: {n}', {'n': '$invited'}) : tr('Цих друзів ви вже кликали.'));
        setState(picked.clear);
        unawaited(widget.onChanged());
        context.push(text(r['href']) ?? '/party');
      });

  Future<void> _stop() => _run((api) async {
        final next = await api.delete(Api.site('/party/play-now'));
        if (!mounted) return;
        setState(() => search = next);
        _schedule();
      });

  @override
  Widget build(BuildContext context) {
    final games = maps(widget.start['games']);
    final friends = maps(widget.start['friends']);
    final found = mapOf(search['party']);
    final mine = maps(widget.start['mine']).where((p) => p['id'] != found['id']);
    final sizes = [for (final s in (search['sizes'] as List? ?? const [])) intOf(s)];
    final label = body(14, weight: FontWeight.w700);
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(tr('Зібрати паті'), style: display(22)),
          const SizedBox(height: 4),
          Text(tr('Оберіть гру й друзів. Без друзів — знайдемо гравців за хвилину.'), style: body(13, color: muted)),
          const SizedBox(height: 14),
          if (found.isNotEmpty) ...[
            Text('${tr('Паті зібрана!')} ${text(found['title']) ?? ''}', style: label),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: PrimaryButton(label: tr('До паті'), icon: LucideIcons.users, onPressed: () => context.push(text(found['href']) ?? '/party'))),
              const SizedBox(width: 8),
              Expanded(child: GhostButton(label: tr('Шукати ще'), onPressed: busy ? null : _stop)),
            ]),
            const SizedBox(height: 14),
          ],
          for (final party in mine)
            InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => context.push('/party/${party['id']}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(party['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: label),
                      Text('${party['mine'] == true ? tr('Ваше паті') : tr('Ви в цьому паті')} · ${intOf(party['count'])}/${intOf(party['slots'])}', style: body(13, color: muted)),
                    ]),
                  ),
                  Icon(LucideIcons.chevronRight, size: 18, color: muted),
                ]),
              ),
            ),
          Text(tr('Гра'), style: label),
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (final g in games)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: SelectPill(label: text(g['name']) ?? '', selected: game == g['slug'], onTap: () => setState(() => game = text(g['slug']))),
                ),
            ]),
          ),
          const SizedBox(height: 14),
          Text(tr('Друзі в мережі'), style: label),
          const SizedBox(height: 6),
          if (friends.isEmpty) Text(tr('Зараз нікого немає. Знайдемо інших гравців.'), style: body(13, color: muted)),
          for (final f in friends) _friend(f),
          const SizedBox(height: 14),
          if (search['searching'] == true) ...[
            Text(tr('Шукаємо: {game}. У черзі: {n}', {'game': text(mapOf(search['game'])['name']) ?? '', 'n': '${intOf(search['waiting'])}'}), style: body(14)),
            const SizedBox(height: 8),
            GhostButton(label: tr('Скасувати'), icon: LucideIcons.x, onPressed: busy ? null : _stop),
          ] else ...[
            if (picked.isEmpty && search.isNotEmpty) ...[
              Wrap(spacing: 6, children: [
                for (final s in sizes) SelectPill(label: s == 1 ? tr('+1 гравець') : tr('+{n} гравці', {'n': '$s'}), selected: size == s, onTap: () => setState(() => size = s)),
              ]),
              const SizedBox(height: 10),
            ],
            if (picked.isNotEmpty || search.isNotEmpty)
              PrimaryButton(
                label: picked.isEmpty ? tr('Знайти гравців зараз') : '${tr('Покликати')} ${picked.length} ${plural(picked.length, 'друга', 'друзів', 'друзів')}',
                icon: picked.isEmpty ? LucideIcons.zap : LucideIcons.swords,
                busy: busy,
                onPressed: picked.isEmpty && game == null ? null : _go,
              ),
            const SizedBox(height: 8),
            GhostButton(label: tr('Оголошення з часом і ролями'), icon: LucideIcons.calendarClock, onPressed: widget.onLater),
          ],
        ],
      ),
    );
  }

  Widget _friend(Map<String, dynamic> f) {
    final id = intOf(f['id']);
    final on = picked.contains(id);
    final playing = text(mapOf(f['playing'])['label']);
    return Semantics(
      button: true,
      selected: on,
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () => setState(() => on ? picked.remove(id) : (picked.length < 19 ? picked.add(id) : null)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 7),
          child: Row(children: [
            Avatar(url: text(f['avatar_url']), name: text(f['name']) ?? '', size: 38, online: f['is_online'] == true),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(f['alias']) ?? text(f['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
                if (playing != null) Text(playing, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: green)),
              ]),
            ),
            Icon(on ? LucideIcons.circleCheck : LucideIcons.circle, size: 22, color: on ? primary : muted),
          ]),
        ),
      ),
    );
  }
}
