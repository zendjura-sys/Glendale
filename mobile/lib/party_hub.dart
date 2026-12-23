import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Грати з друзями»: хочу грати зараз, вільний час, тренування, виклики,
/// дошки тактик, гравці поруч, пошук друзів, ігрові ID і набір у склади.
class PartyHubScreen extends StatelessWidget {
  const PartyHubScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'party_hub', like: SkeletonLike.settings,
      load: () => api.get(Api.site('/party/hub')),
      builder: (data, reload) {
        final features = (data['features'] as List? ?? const []).whereType<String>().toSet();
        final games = maps(data['games']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Грати з друзями'), subtitle: tr('Зібрати паті за хвилину')),
            if (features.contains('play_now')) PlayNowCard(initial: mapOf(data['play_now']), games: games, onChanged: reload),
            if (features.contains('friends_playing')) _FriendsPlaying(rows: maps(data['friends_playing'])),
            if (features.contains('free_time') && data['hours'] != null) _Hours(hours: mapOf(data['hours']), onSaved: reload),
            if (features.contains('party_trainings')) _Trainings(rows: maps(data['trainings']), friends: maps(data['friends']), games: games, onChanged: reload),
            if (features.contains('friend_challenges'))
              _Challenges(
                rows: maps(data['challenges']),
                friends: maps(data['friends']),
                games: games,
                days: (data['challenge_days'] as List? ?? const [1, 3, 7, 14]).map((d) => intOf(d)).toList(),
                onChanged: reload,
              ),
            if (features.contains('tactic_board')) _Boards(rows: maps(data['boards']), mapsList: maps(data['maps'])),
            if (features.contains('players_nearby')) _Nearby(state: mapOf(data['nearby']), onChanged: reload),
            if (features.contains('friend_finder')) _Finder(platforms: maps(data['platforms'])),
            if (features.contains('game_accounts')) _Accounts(rows: maps(data['accounts']), platforms: maps(data['platforms']), onChanged: reload),
            if (features.contains('player_recruit') && data['recruit'] != null) _Recruit(recruit: mapOf(data['recruit']), onChanged: reload),
            if (features.contains('teammate_reputation') && data['reputation'] != null) _ReputationLine(rep: mapOf(data['reputation'])),
          ],
        );
      },
    );
  }
}

Future<List<int>?> _pickFriends(BuildContext context, List<Map<String, dynamic>> friends, {int max = 9}) {
  final picked = <int>{};
  return showGcSheet<List<int>>(
    context,
    title: tr('Кого кликати'),
    builder: (sheet) => StatefulBuilder(
      builder: (sheet, set) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (friends.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('Спершу додайте друзів.')),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final f in friends)
                SelectPill(
                  label: text(f['name']) ?? '',
                  selected: picked.contains(intOf(f['id'])),
                  onTap: () => set(() => picked.contains(intOf(f['id'])) ? picked.remove(intOf(f['id'])) : (picked.length < max ? picked.add(intOf(f['id'])) : null)),
                ),
            ],
          ),
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Готово'), icon: LucideIcons.check, onPressed: () => Navigator.of(sheet).pop(picked.toList())),
        ],
      ),
    ),
  );
}

Future<String?> _pickGame(BuildContext context, List<Map<String, dynamic>> games) {
  return showGcSheet<String>(
    context,
    title: tr('Гра'),
    builder: (sheet) => Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [for (final g in games) SelectPill(label: text(g['name']) ?? '', selected: false, onTap: () => Navigator.of(sheet).pop(text(g['slug'])))],
    ),
  );
}

/// «Хочу грати зараз»: черга на 3 хвилини, сервер сам збирає паті.
class PlayNowCard extends StatefulWidget {
  const PlayNowCard({required this.initial, required this.games, this.onChanged, super.key});
  final Map<String, dynamic> initial;
  final List<Map<String, dynamic>> games;
  final Future<void> Function()? onChanged;

  @override
  State<PlayNowCard> createState() => _PlayNowCardState();
}

class _PlayNowCardState extends State<PlayNowCard> {
  late Map<String, dynamic> state = widget.initial;
  String? game;
  int size = 2;
  bool busy = false;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    game = widget.games.isEmpty ? null : text(widget.games.first['slug']);
    _schedule();
  }

  void _schedule() {
    timer?.cancel();
    if (state['searching'] == true) timer = Timer.periodic(const Duration(seconds: 4), (_) => _poll());
  }

  Future<void> _poll() async {
    try {
      final next = await AppScope.read(context).session.api.get(Api.site('/party/play-now'));
      if (!mounted) return;
      setState(() => state = next);
      if (state['searching'] != true) timer?.cancel();
    } catch (_) {}
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _go(Future<Map<String, dynamic>> Function() call) async {
    setState(() => busy = true);
    try {
      final next = await call();
      if (!mounted) return;
      setState(() => state = next);
      _schedule();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    final party = mapOf(state['party']);
    final searching = state['searching'] == true;
    final sizes = (state['sizes'] as List? ?? const [1, 2, 3, 4]).map((s) => intOf(s)).toList();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(LucideIcons.zap, color: primary, size: 20),
                const SizedBox(width: 8),
                Expanded(child: Text(tr('Хочу грати зараз'), style: display(17))),
              ],
            ),
            const SizedBox(height: 8),
            if (party.isNotEmpty) ...[
              Text(tr('Паті зібрано: {title}', {'title': text(party['title']) ?? ''}), style: body(14)),
              const SizedBox(height: 10),
              PrimaryButton(label: tr('До паті'), icon: LucideIcons.users, onPressed: () => context.push(text(party['href']) ?? '/party')),
            ] else if (searching) ...[
              Text(tr('Шукаємо: {game}. У черзі: {n}', {'game': text(mapOf(state['game'])['name']) ?? '', 'n': '${intOf(state['waiting'])}'}), style: body(14)),
              const SizedBox(height: 10),
              GhostButton(label: tr('Скасувати'), icon: LucideIcons.x, onPressed: busy ? null : () => _go(() => api.delete(Api.site('/party/play-now')))),
            ] else ...[
              if (widget.games.isEmpty)
                Text(tr('Додайте ігри в профіль, щоб шукати паті.'), style: body(13, color: muted))
              else
                GcSelect<String>(value: game ?? '', items: [for (final g in widget.games) (text(g['slug']) ?? '', text(g['name']) ?? '')], onChanged: (v) => setState(() => game = v)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                children: [
                  for (final s in sizes) SelectPill(label: s == 1 ? tr('+1 гравець') : tr('+{n} гравці', {'n': '$s'}), selected: size == s, onTap: () => setState(() => size = s)),
                ],
              ),
              const SizedBox(height: 10),
              PrimaryButton(
                label: tr('Шукати'),
                icon: LucideIcons.zap,
                busy: busy,
                onPressed: game == null ? null : () => _go(() => api.post(Api.site('/party/play-now'), {'game': game, 'size': size})),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _FriendsPlaying extends StatelessWidget {
  const _FriendsPlaying({required this.rows});
  final List<Map<String, dynamic>> rows;

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) return const SizedBox.shrink();
    final api = AppScope.of(context).session.api;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Друзі грають')),
        for (final row in rows)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(text(mapOf(row['game'])['name']) ?? '', style: display(15)),
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 4,
                          children: [for (final f in maps(row['friends'])) Avatar(url: text(f['avatar_url']), name: text(f['name']) ?? '', size: 24)],
                        ),
                        if (intOf(row['now']) > 0) Text(tr('Зараз у грі: {n}', {'n': '${intOf(row['now'])}'}), style: body(12, color: green)),
                      ],
                    ),
                  ),
                  PrimaryButton(
                    label: tr('Покликати'),
                    compact: true,
                    expand: false,
                    icon: LucideIcons.megaphone,
                    onPressed: () async {
                      try {
                        final res = await api.post(Api.site('/party/friends-playing/${mapOf(row['game'])['slug']}'));
                        if (context.mounted) context.push(text(res['href']) ?? '/party');
                      } catch (e) {
                        if (context.mounted) toast(context, e);
                      }
                    },
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// Сітка вільних годин: день × година, спільні з друзями — нагорі.
class _Hours extends StatefulWidget {
  const _Hours({required this.hours, required this.onSaved});
  final Map<String, dynamic> hours;
  final Future<void> Function() onSaved;

  @override
  State<_Hours> createState() => _HoursState();
}

class _HoursState extends State<_Hours> {
  late final Set<String> slots = {
    for (final s in (widget.hours['mine'] as List? ?? const []))
      if (s is List && s.length == 2) '${intOf(s[0])}:${intOf(s[1])}',
  };
  int day = (DateTime.now().weekday - 1) % 7;
  bool dirty = false;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    final days = (widget.hours['days'] as List? ?? const []).map((d) => '$d').toList();
    final best = maps(widget.hours['best']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Вільний час')),
        Glass(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ChipRow(options: [for (var i = 0; i < days.length; i++) ('$i', tr(days[i]))], selected: '$day', onSelect: (v) => setState(() => day = int.parse(v))),
              const SizedBox(height: 8),
              Wrap(
                spacing: 4,
                runSpacing: 4,
                children: [
                  for (var h = 0; h < 24; h++)
                    SelectPill(
                      label: h.toString().padLeft(2, '0'),
                      selected: slots.contains('$day:$h'),
                      onTap: () => setState(() {
                        dirty = true;
                        slots.contains('$day:$h') ? slots.remove('$day:$h') : slots.add('$day:$h');
                      }),
                    ),
                ],
              ),
              if (dirty) ...[
                const SizedBox(height: 10),
                PrimaryButton(
                  label: tr('Зберегти'),
                  icon: LucideIcons.save,
                  onPressed: () async {
                    final list = [for (final s in slots) s.split(':').map(int.parse).toList()];
                    if (await attempt(context, () => api.put(Api.site('/party/hours'), {'slots': list}), success: tr('Збережено'))) await widget.onSaved();
                  },
                ),
              ],
              if (best.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text(tr('Коли всі вільні'), style: body(12, color: muted)),
                for (final b in best.take(5))
                  Text('${tr(text(b['day_label']) ?? '')} ${intOf(b['hour']).toString().padLeft(2, '0')}:00 · ${tr('друзів: {n}', {'n': '${intOf(b['count'])}'})}', style: body(13)),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _Trainings extends StatelessWidget {
  const _Trainings({required this.rows, required this.friends, required this.games, required this.onChanged});
  final List<Map<String, dynamic>> rows;
  final List<Map<String, dynamic>> friends;
  final List<Map<String, dynamic>> games;
  final Future<void> Function() onChanged;

  Future<void> _create(BuildContext context) async {
    final api = AppScope.read(context).session.api;
    final title = await askText(context, tr('Назва тренування'), initial: tr('Тренування'));
    if (title == null || title.trim().isEmpty || !context.mounted) return;
    final game = games.isEmpty ? null : await _pickGame(context, games);
    if (!context.mounted) return;
    final picked = await _pickFriends(context, friends);
    if (picked == null || !context.mounted) return;
    final now = DateTime.now();
    if (await attempt(
      context,
      () => api.post(Api.site('/party/trainings'), {'title': title.trim(), 'game': ?game, 'weekday': (now.weekday - 1) % 7, 'time': '20:00', 'friends': picked}),
      success: tr('Тренування створено'),
    )) {
      await onChanged();
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Тренування'), trailing: tr('Нове'), onTrailing: () => _create(context)),
        if (rows.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('Щотижневе тренування з друзями: серія росте, коли приходять усі.')),
        for (final t in rows)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Icon(LucideIcons.dumbbell, size: 18, color: primary),
                      const SizedBox(width: 8),
                      Expanded(child: Text(text(t['title']) ?? '', style: display(15))),
                      Pill(label: '🔥 ${intOf(t['streak'])}'),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text('${tr(text(t['day_label']) ?? '')} · ${text(t['time']) ?? ''}${text(t['game']) != null ? ' · ${t['game']}' : ''}', style: body(12, color: muted)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 4,
                    children: [
                      for (final m in maps(t['members']))
                        Opacity(
                          opacity: m['came'] == true ? 1 : 0.4,
                          child: Avatar(url: text(m['avatar_url']), name: text(m['name']) ?? '', size: 26),
                        ),
                    ],
                  ),
                  if (t['today'] == true && t['checked'] != true) ...[
                    const SizedBox(height: 8),
                    PrimaryButton(
                      label: tr('Я прийшов'),
                      icon: LucideIcons.check,
                      onPressed: () async {
                        if (await attempt(context, () => api.post(Api.site('/party/trainings/${t['id']}/checkin')))) await onChanged();
                      },
                    ),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _Challenges extends StatelessWidget {
  const _Challenges({required this.rows, required this.friends, required this.games, required this.days, required this.onChanged});
  final List<Map<String, dynamic>> rows;
  final List<Map<String, dynamic>> friends;
  final List<Map<String, dynamic>> games;
  final List<int> days;
  final Future<void> Function() onChanged;

  Future<void> _create(BuildContext context) async {
    final api = AppScope.read(context).session.api;
    final title = await askText(context, tr('Виклик'), hint: tr('Хто більше виграє за тиждень'));
    if (title == null || title.trim().isEmpty || !context.mounted) return;
    final game = games.isEmpty ? null : await _pickGame(context, games);
    if (!context.mounted) return;
    final picked = await _pickFriends(context, friends, max: 11);
    if (picked == null || picked.isEmpty || !context.mounted) return;
    if (await attempt(
      context,
      () => api.post(Api.site('/party/challenges'), {'title': title.trim(), 'game': ?game, 'days': days.contains(7) ? 7 : days.first, 'source': 'manual', 'friends': picked}),
      success: tr('Виклик кинуто'),
    )) {
      await onChanged();
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Виклики друзям'), trailing: tr('Кинути'), onTrailing: () => _create(context)),
        if (rows.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('Змагайтеся з друзями: хто більше виграє за тиждень.')),
        for (final c in rows)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Glass(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Icon(LucideIcons.trophy, size: 18, color: gold),
                      const SizedBox(width: 8),
                      Expanded(child: Text(text(c['title']) ?? '', style: display(15))),
                      if (c['closed'] == true) Pill(label: tr('Завершено')),
                    ],
                  ),
                  const SizedBox(height: 6),
                  for (final row in maps(c['table']))
                    Row(
                      children: [
                        Avatar(url: text(row['avatar_url']), name: text(row['name']) ?? '', size: 22),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(text(row['name']) ?? '', style: body(13, weight: row['me'] == true ? FontWeight.w700 : FontWeight.w400)),
                        ),
                        Text('${intOf(row['score'])}', style: display(14)),
                        if (row['me'] == true && c['closed'] != true && c['source'] == 'manual') ...[
                          IconButton(
                            icon: const Icon(LucideIcons.minus, size: 16),
                            tooltip: tr('Мінус'),
                            onPressed: () async {
                              if (await attempt(context, () => api.post(Api.site('/party/challenges/${c['id']}/score'), {'delta': -1}))) await onChanged();
                            },
                          ),
                          IconButton(
                            icon: const Icon(LucideIcons.plus, size: 16),
                            tooltip: tr('Плюс'),
                            onPressed: () async {
                              if (await attempt(context, () => api.post(Api.site('/party/challenges/${c['id']}/score'), {'delta': 1}))) await onChanged();
                            },
                          ),
                        ],
                      ],
                    ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _Boards extends StatelessWidget {
  const _Boards({required this.rows, required this.mapsList});
  final List<Map<String, dynamic>> rows;
  final List<Map<String, dynamic>> mapsList;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    Future<void> create() async {
      final key = await showGcSheet<String>(
        context,
        title: tr('Карта'),
        builder: (sheet) => Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [for (final m in mapsList) SelectPill(label: '${text(m['game']) ?? ''} ${text(m['name']) ?? ''}'.trim(), selected: false, onTap: () => Navigator.of(sheet).pop(text(m['key'])))],
        ),
      );
      if (key == null || !context.mounted) return;
      try {
        final board = await api.post(Api.site('/party/boards'), {'map': key});
        if (context.mounted) context.push('/party/boards/${board['id']}');
      } catch (e) {
        if (context.mounted) toast(context, e);
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Дошки тактик'), trailing: tr('Нова'), onTrailing: create),
        if (rows.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('Малюйте розкидки й заходи на карті разом із паті.')),
        for (final b in rows)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(LucideIcons.map, color: primary),
            title: Text(text(b['title']) ?? '', style: body(14)),
            subtitle: Text(text(b['map_label']) ?? '', style: body(12, color: muted)),
            onTap: () => context.push('/party/boards/${b['id']}'),
          ),
      ],
    );
  }
}

class _Nearby extends StatelessWidget {
  const _Nearby({required this.state, required this.onChanged});
  final Map<String, dynamic> state;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    final mine = mapOf(state['mine']);
    final people = maps(state['people']);
    Future<void> enable() async {
      final city = await askText(context, tr('Ваше місто'), initial: text(mine['city']) ?? '');
      if (city == null || city.trim().isEmpty || !context.mounted) return;
      final server = await askText(context, tr('Сервер (необовʼязково)'), initial: text(mine['server']) ?? '');
      if (!context.mounted) return;
      if (await attempt(context, () => api.put(Api.site('/party/nearby'), {'city': city.trim(), if ((server ?? '').trim().isNotEmpty) 'server': server!.trim(), 'meetups': mine['meetups'] == true}))) {
        await onChanged();
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(
          tr('Гравці поруч'),
          trailing: mine.isEmpty ? tr('Увімкнути') : tr('Вимкнути'),
          onTrailing: mine.isEmpty
              ? enable
              : () async {
                  if (await attempt(context, () => api.delete(Api.site('/party/nearby')))) await onChanged();
                },
        ),
        if (mine.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('Показуємо лише місто й сервер — ніякої точної локації.')),
        if (mine.isNotEmpty && people.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('Поки нікого з {city}.', {'city': text(mine['city']) ?? ''})),
        for (final p in people)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Avatar(url: text(p['avatar_url']), name: text(p['name']) ?? '', size: 36),
            title: Text(text(p['name']) ?? '', style: body(14)),
            subtitle: Text([text(p['city']), text(p['district']), text(p['server'])].whereType<String>().join(' · '), style: body(12, color: muted)),
            onTap: () => context.push('/u/${p['username']}'),
          ),
      ],
    );
  }
}

class _Finder extends StatefulWidget {
  const _Finder({required this.platforms});
  final List<Map<String, dynamic>> platforms;

  @override
  State<_Finder> createState() => _FinderState();
}

class _FinderState extends State<_Finder> {
  final handles = TextEditingController();
  String platform = 'discord';
  Map<String, dynamic>? result;
  bool busy = false;

  @override
  void dispose() {
    handles.dispose();
    super.dispose();
  }

  Future<void> _run(Future<Map<String, dynamic>> Function() call) async {
    setState(() => busy = true);
    try {
      final r = await call();
      if (mounted) setState(() => result = r);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    final found = maps(result?['found'] ?? result?['friends'] ?? result?['users']);
    final invite = text(result?['invite_url']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Знайти друзів')),
        Glass(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              GcSelect<String>(value: platform, items: [for (final p in widget.platforms) (text(p['key']) ?? '', text(p['name']) ?? '')], onChanged: (v) => setState(() => platform = v ?? platform)),
              const SizedBox(height: 8),
              GcField(controller: handles, label: tr('Ніки чи ID, через кому'), maxLines: 3, minLines: 1),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: PrimaryButton(
                      label: tr('Знайти'),
                      icon: LucideIcons.search,
                      busy: busy,
                      onPressed: () => _run(() => api.post(Api.site('/party/finder'), {'platform': platform, 'handles': handles.text})),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: GhostButton(label: 'Steam', icon: LucideIcons.gamepad2, onPressed: busy ? null : () => _run(() => api.get(Api.site('/party/finder/steam')))),
                  ),
                ],
              ),
              for (final u in found)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Avatar(url: text(u['avatar_url']), name: text(u['name']) ?? '', size: 34),
                  title: Text(text(u['name']) ?? '', style: body(14)),
                  subtitle: text(u['handle']) == null ? null : Text(text(u['handle'])!, style: body(12, color: muted)),
                  trailing: u['state'] == 'none' || u['state'] == null
                      ? IconButton(
                          icon: const Icon(LucideIcons.userPlus),
                          tooltip: tr('Додати в друзі'),
                          onPressed: () => attempt(context, () => api.post(Api.site('/friends/${u['username']}')), success: tr('Заявку надіслано')),
                        )
                      : null,
                  onTap: () => context.push('/u/${u['username']}'),
                ),
              if (result != null && found.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(tr('Нікого не знайшли.'), style: body(13, color: muted)),
                ),
              if (invite != null) ...[
                const SizedBox(height: 8),
                GhostButton(
                  label: tr('Запросити посиланням'),
                  icon: LucideIcons.share2,
                  onPressed: () => SharePlus.instance.share(ShareParams(text: invite)),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _Accounts extends StatelessWidget {
  const _Accounts({required this.rows, required this.platforms, required this.onChanged});
  final List<Map<String, dynamic>> rows;
  final List<Map<String, dynamic>> platforms;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    Future<void> add() async {
      final key = await showGcSheet<String>(
        context,
        title: tr('Платформа'),
        builder: (sheet) => Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [for (final p in platforms) SelectPill(label: text(p['name']) ?? '', selected: false, onTap: () => Navigator.of(sheet).pop(text(p['key'])))],
        ),
      );
      if (key == null || !context.mounted) return;
      final hint = text(platforms.firstWhere((p) => p['key'] == key, orElse: () => {})['hint']) ?? '';
      final value = await askText(context, tr('Ваш ID'), hint: hint);
      if (value == null || value.trim().isEmpty || !context.mounted) return;
      if (await attempt(context, () => api.put(Api.site('/settings/game-accounts'), {'platform': key, 'value': value.trim()}), success: tr('Збережено'))) await onChanged();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Мої ігрові ID'), trailing: tr('Додати'), onTrailing: add),
        if (rows.isEmpty) QuietEmpty(icon: LucideIcons.users, text: tr('UID, Friend code, Riot ID — друзі скопіюють в один дотик.')),
        for (final a in rows)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(LucideIcons.idCard, color: primary),
            title: Text(text(a['value']) ?? '', style: body(14)),
            subtitle: Text(text(a['name']) ?? '', style: body(12, color: muted)),
            trailing: IconButton(
              icon: const Icon(LucideIcons.trash2, size: 18),
              tooltip: tr('Видалити'),
              onPressed: () async {
                if (await attempt(context, () => api.delete(Api.site('/settings/game-accounts/${a['platform']}')))) await onChanged();
              },
            ),
          ),
      ],
    );
  }
}

class _Recruit extends StatelessWidget {
  const _Recruit({required this.recruit, required this.onChanged});
  final Map<String, dynamic> recruit;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    final on = recruit['on'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionLabel(tr('Набір у склад')),
        Glass(
          child: Row(
            children: [
              Expanded(child: Text(on ? tr('Ви в базі гравців: сімʼї й клани можуть кликати вас.') : tr('Покажіть, що шукаєте склад — вас знайдуть сімʼї й клани.'), style: body(13))),
              GcSwitch(
                value: on,
                onChanged: (v) async {
                  if (await attempt(context, () => api.put(Api.site('/party/recruit'), {'recruit': v, 'roles': recruit['roles'] ?? [], 'hours_week': recruit['hours_week']}))) await onChanged();
                },
              ),
            ],
          ),
        ),
        if ((recruit['targets'] as List? ?? const []).isNotEmpty) GhostButton(label: tr('Знайти гравців у склад'), icon: LucideIcons.users, onPressed: () => context.push('/party/recruits')),
      ],
    );
  }
}

class _ReputationLine extends StatelessWidget {
  const _ReputationLine({required this.rep});
  final Map<String, dynamic> rep;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: Row(
      children: [
        Icon(LucideIcons.star, size: 16, color: gold),
        const SizedBox(width: 6),
        Expanded(
          child: Text(tr('Репутація тімейта: {label}', {'label': text(rep['label']) ?? ''}), style: body(13, color: muted)),
        ),
      ],
    ),
  );
}

/// Гравці в базі набору — для тих, хто керує складом сімʼї чи клану.
class RecruitsScreen extends StatelessWidget {
  const RecruitsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'recruits', like: SkeletonLike.listing,
      load: () async => {'hub': await api.get(Api.site('/party/hub')), 'list': await api.get(Api.site('/party/recruits'))},
      builder: (data, reload) {
        final targets = maps(mapOf(mapOf(data['hub'])['recruit'])['targets']);
        final players = maps(mapOf(data['list'])['people']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Набір у склад')),
            if (players.isEmpty) EmptyState(icon: LucideIcons.users, title: tr('Поки нікого'), text: tr('Тут зʼявляться гравці, які шукають склад.')),
            for (final p in players)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Avatar(url: text(p['avatar_url']), name: text(p['name']) ?? '', size: 36),
                title: Text(text(p['name']) ?? '', style: body(14)),
                subtitle: Text(((p['roles'] as List?) ?? const []).join(', '), style: body(12, color: muted)),
                trailing: targets.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(LucideIcons.userPlus),
                        tooltip: tr('Запросити'),
                        onPressed: () async {
                          final t = targets.length == 1
                              ? targets.first
                              : await showGcSheet<Map<String, dynamic>>(
                                  context,
                                  title: tr('Куди кликати'),
                                  builder: (sheet) => Column(
                                    children: [for (final t in targets) ListTile(title: Text(text(t['name']) ?? ''), onTap: () => Navigator.of(sheet).pop(t))],
                                  ),
                                );
                          if (t == null || !context.mounted) return;
                          await attempt(context, () => api.post(Api.site('/party/recruits/${p['id']}'), {'kind': t['kind'], 'id': t['id']}), success: tr('Запрошення надіслано'));
                        },
                      ),
                onTap: () => context.push('/u/${p['username']}'),
              ),
          ],
        );
      },
    );
  }
}

/// Паті-пас: вхід за посиланням `/pp/{code}`.
class PartyPassScreen extends StatefulWidget {
  const PartyPassScreen({required this.code, super.key});
  final String code;

  @override
  State<PartyPassScreen> createState() => _PartyPassScreenState();
}

class _PartyPassScreenState extends State<PartyPassScreen> {
  Object? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _enter());
  }

  Future<void> _enter() async {
    try {
      final res = await AppScope.read(context).session.api.post(Api.site('/pp/${widget.code}'));
      if (mounted) context.go(text(res['href']) ?? '/party');
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) => ScreenScroll(
    children: [
      if (error == null)
        const LoadingSkeleton(like: SkeletonLike.server),
      if (error != null) EmptyState(icon: LucideIcons.ticket, title: tr('Паті-пас не спрацював'), text: '$error', action: tr('До паті'), onAction: () => context.go('/party')),
    ],
  );
}

/// Додатки до сторінки паті: картка-запрошення, паті-пас, дошка, повтор,
/// відгуки тімейтам і підсумок у стрічку.
class PartyExtrasPanel extends StatefulWidget {
  const PartyExtrasPanel({required this.partyId, required this.extras, super.key});
  final int partyId;
  final Map<String, dynamic> extras;

  @override
  State<PartyExtrasPanel> createState() => _PartyExtrasPanelState();
}

class _PartyExtrasPanelState extends State<PartyExtrasPanel> {
  late Map<String, dynamic> extras = widget.extras;

  Future<void> _apply(Future<Map<String, dynamic>> Function() call, {String? success}) async {
    try {
      final next = await call();
      if (!mounted) return;
      if (next.containsKey('inside')) setState(() => extras = next);
      if (success != null) toast(context, success);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    final id = widget.partyId;
    final card = mapOf(extras['invite_card']);
    final board = extras['board'] == null ? null : mapOf(extras['board']);
    final repeat = extras['repeat'] == null ? null : mapOf(extras['repeat']);
    final summary = extras['summary'] == null ? null : mapOf(extras['summary']);
    final review = extras['review'] == null ? null : mapOf(extras['review']);
    final tags = maps(review?['tags']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (card.isNotEmpty) ...[
          SectionLabel(tr('Картка-запрошення')),
          ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: AspectRatio(aspectRatio: 1200 / 630, child: NetImage(text(card['image']))),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: GhostButton(
                  label: tr('Поділитися'),
                  icon: LucideIcons.share2,
                  onPressed: () => SharePlus.instance.share(ShareParams(text: '${text(card['text']) ?? ''}\n${text(extras['pass_url']) ?? ''}'.trim())),
                ),
              ),
              if (extras['pass'] == true) ...[
                const SizedBox(width: 8),
                Expanded(
                  child: GhostButton(
                    label: tr('Паті-пас'),
                    icon: LucideIcons.ticket,
                    onPressed: () async {
                      try {
                        final url = text((await api.post(Api.site('/party/$id/pass')))['url']) ?? '';
                        await Clipboard.setData(ClipboardData(text: url));
                        if (context.mounted) toast(context, tr('Посилання скопійовано'));
                      } catch (e) {
                        if (context.mounted) toast(context, e);
                      }
                    },
                  ),
                ),
              ],
            ],
          ),
        ],
        if (board != null) ...[
          const SizedBox(height: 8),
          GhostButton(
            label: board['id'] == null ? tr('Відкрити дошку тактик') : tr('Дошка тактик'),
            icon: LucideIcons.map,
            onPressed: () async {
              var boardId = board['id'];
              if (boardId == null) {
                try {
                  boardId = (await api.post(Api.site('/party/boards'), {'map': 'blank', 'party': id}))['id'];
                } catch (e) {
                  if (context.mounted) toast(context, e);
                  return;
                }
              }
              if (context.mounted) context.push('/party/boards/$boardId');
            },
          ),
        ],
        if (repeat != null && repeat['possible'] == true)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(
              children: [
                Icon(LucideIcons.repeat, size: 18, color: muted),
                const SizedBox(width: 8),
                Expanded(child: Text(tr('Повторювати щотижня'), style: body(14))),
                GcSwitch(value: repeat['on'] == true, onChanged: (v) => _apply(() => api.put(Api.site('/party/$id/repeat'), {'on': v}))),
              ],
            ),
          ),
        if (review != null && maps(review['mates']).isNotEmpty) ...[
          SectionLabel(tr('Як зіграли разом?')),
          for (final mate in maps(review['mates']))
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                children: [
                  Avatar(url: text(mate['avatar_url']), name: text(mate['name']) ?? '', size: 28),
                  const SizedBox(width: 8),
                  Expanded(child: Text(text(mate['name']) ?? '', style: body(13))),
                  for (final tag in tags)
                    Padding(
                      padding: const EdgeInsets.only(left: 4),
                      child: SelectPill(
                        label: tr(text(tag['label']) ?? ''),
                        selected: (mate['given'] as List? ?? const []).contains(tag['key']),
                        onTap: () => _apply(() async {
                          await api.post(Api.site('/party/$id/review/${mate['id']}'), {
                            'tags': [tag['key']],
                          });
                          return api.get(Api.site('/party/$id/extras'));
                        }, success: tr('Дякуємо за відгук')),
                      ),
                    ),
                ],
              ),
            ),
        ],
        if (summary != null) ...[
          const SizedBox(height: 8),
          if (summary['post_id'] != null)
            GhostButton(label: tr('Підсумок у стрічці'), icon: LucideIcons.check, onPressed: () => context.push('/posts/${summary['post_id']}'))
          else if (summary['can_post'] == true)
            PrimaryButton(
              label: tr('Опублікувати підсумок'),
              icon: LucideIcons.megaphone,
              onPressed: () async {
                try {
                  final res = await api.post(Api.site('/party/$id/summary'), {});
                  if (context.mounted) context.push('/posts/${res['post_id']}');
                } catch (e) {
                  if (context.mounted) toast(context, e);
                }
              },
            )
          else if (summary['is_host'] != true)
            Row(
              children: [
                Expanded(child: Text(tr('Згадати мене в підсумку паті'), style: body(13))),
                GcSwitch(value: summary['consent'] == true, onChanged: (v) => _apply(() => api.put(Api.site('/party/$id/summary-consent'), {'ok': v}))),
              ],
            ),
        ],
      ],
    );
  }
}

/// Ігрові ID і конфіги на профілі: копіювання в один дотик.
class PlayerCardPanel extends StatelessWidget {
  const PlayerCardPanel({required this.username, super.key});
  final String username;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'player_card', like: SkeletonLike.rows,
      load: () => api.get(Api.site('/u/$username/player-card')),
      builder: (data, _) {
        final accounts = maps(data['accounts']);
        final configs = maps(data['configs']);
        final rep = mapOf(data['reputation']);
        if (accounts.isEmpty && configs.isEmpty && rep.isEmpty) return const SizedBox.shrink();
        Future<void> copy(String value, {int? config}) async {
          await Clipboard.setData(ClipboardData(text: value));
          if (config != null) unawaited(api.post(Api.site('/configs/$config/copied')).catchError((_) => <String, dynamic>{}));
          if (context.mounted) toast(context, tr('Скопійовано'));
        }

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SectionLabel(tr('Картка гравця')),
            if (rep.isNotEmpty && rep['level'] != 'new')
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Pill(label: text(rep['label']) ?? '', icon: LucideIcons.star),
              ),
            for (final a in accounts)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: Icon(LucideIcons.idCard, color: primary),
                title: Text(text(a['value']) ?? '', style: body(14)),
                subtitle: Text(text(a['name']) ?? '', style: body(12, color: muted)),
                trailing: const Icon(LucideIcons.copy, size: 16),
                onTap: () => copy(text(a['value']) ?? ''),
              ),
            for (final c in configs)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: Icon(LucideIcons.gamepad2, color: muted),
                title: Text(text(c['title']) ?? '', style: body(14)),
                subtitle: Text([text(c['game']), text(c['kind'])].whereType<String>().join(' · '), style: body(12, color: muted)),
                trailing: const Icon(LucideIcons.copy, size: 16),
                onTap: () => copy(text(c['code']) ?? '', config: intOf(c['id'])),
              ),
          ],
        );
      },
    );
  }
}

/// Дошка тактик: спільне малювання поверх карти, опитування кожні 1,5 с.
class TacticBoardScreen extends StatefulWidget {
  const TacticBoardScreen({required this.id, super.key});
  final String id;

  @override
  State<TacticBoardScreen> createState() => _TacticBoardScreenState();
}

class _TacticBoardScreenState extends State<TacticBoardScreen> {
  static const colors = ['#ff4d6d', '#6b8afd', '#34d399', '#fbbf24', '#ffffff'];
  static const tools = {'arrow': LucideIcons.arrowUpRight, 'line': LucideIcons.pencil, 'dot': LucideIcons.circle, 'grenade': LucideIcons.bomb, 'smoke': LucideIcons.cloud, 'flash': LucideIcons.sun};
  Map<String, dynamic>? board;
  Object? error;
  String tool = 'arrow';
  String color = colors.first;
  List<Offset> current = [];
  Timer? timer;

  @override
  void initState() {
    super.initState();
    _load();
    timer = Timer.periodic(const Duration(milliseconds: 1500), (_) => _load());
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final v = board == null ? '' : '?v=${board!['version']}';
      final res = await AppScope.read(context).session.api.get(Api.site('/party/boards/${widget.id}$v'));
      if (!mounted || res['same'] == true) return;
      setState(() => board = res);
    } catch (e) {
      if (mounted && board == null) setState(() => error = e);
    }
  }

  Future<void> _send(Future<Map<String, dynamic>> Function() call) async {
    try {
      final res = await call();
      if (mounted) setState(() => board = res);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    if (board == null) {
      return ScreenScroll(
        children: [
          if (error != null)
            EmptyState(icon: LucideIcons.map, title: tr('Дошка недоступна'), text: '$error')
          else
            const LoadingSkeleton(id: 'tactic_board', like: SkeletonLike.canvas),
        ],
      );
    }
    final b = board!;
    final canEdit = b['can_edit'] == true;
    final strokes = maps(b['strokes']);
    return ScreenScroll(
      children: [
        PageTitle(text(b['title']) ?? tr('Дошка тактик'), subtitle: text(b['map_label'])),
        AspectRatio(
          aspectRatio: 1,
          child: LayoutBuilder(
            builder: (context, box) {
              final size = box.biggest;
              Offset norm(Offset p) => Offset((p.dx / size.width).clamp(0, 1), (p.dy / size.height).clamp(0, 1));
              return ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: GestureDetector(
                  onPanStart: canEdit ? (d) => setState(() => current = [norm(d.localPosition)]) : null,
                  onPanUpdate: canEdit ? (d) => setState(() => current = [...current, norm(d.localPosition)]) : null,
                  onPanEnd: canEdit
                      ? (_) {
                          final pts = current.length > 200 ? [for (var i = 0; i < current.length; i += (current.length / 200).ceil()) current[i]] : current;
                          setState(() => current = []);
                          if (pts.isEmpty) return;
                          _send(
                            () => api.post(Api.site('/party/boards/${widget.id}/strokes'), {
                              'tool': tool,
                              'color': color,
                              'points': [
                                for (final p in pts) [p.dx, p.dy],
                              ],
                            }),
                          );
                        }
                      : null,
                  onTapUp: canEdit && (tool == 'dot' || tool == 'grenade' || tool == 'smoke' || tool == 'flash')
                      ? (d) => _send(
                          () => api.post(Api.site('/party/boards/${widget.id}/strokes'), {
                            'tool': tool,
                            'color': color,
                            'points': [
                              [norm(d.localPosition).dx, norm(d.localPosition).dy],
                            ],
                          }),
                        )
                      : null,
                  child: CustomPaint(
                    painter: TacticPainter(strokes: strokes, current: current, tool: tool, color: color),
                    size: size,
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
        if (canEdit) ...[
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [for (final t in tools.entries) SelectPill(label: tr(t.key), icon: t.value, selected: tool == t.key, onTap: () => setState(() => tool = t.key))],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              for (final c in colors)
                TapLabel(tr('Колір'), selected: color == c, child: GestureDetector(
                  onTap: () => setState(() => color = c),
                  child: Container(
                    width: 28,
                    height: 28,
                    margin: const EdgeInsets.only(right: 8),
                    decoration: BoxDecoration(
                      color: hexColor(c),
                      shape: BoxShape.circle,
                    ),
                    child: color == c ? Icon(Icons.check, size: 16, color: hexColor(c).computeLuminance() > .4 ? Colors.black : Colors.white) : null,
                  ),
                )),
              const Spacer(),
              IconButton(icon: const Icon(LucideIcons.undo2), tooltip: tr('Скасувати'), onPressed: () => _send(() => api.post(Api.site('/party/boards/${widget.id}/undo')))),
              IconButton(icon: const Icon(LucideIcons.trash2), tooltip: tr('Очистити'), onPressed: () => _send(() => api.delete(Api.site('/party/boards/${widget.id}/strokes')))),
            ],
          ),
          GhostButton(
            label: tr('Зберегти собі'),
            icon: LucideIcons.save,
            onPressed: () async {
              final title = await askText(context, tr('Назва'), initial: text(b['title']) ?? '');
              if (title == null || title.trim().isEmpty || !context.mounted) return;
              await attempt(context, () => api.post(Api.site('/party/boards/${widget.id}/save'), {'title': title.trim()}), success: tr('Збережено'));
            },
          ),
        ],
      ],
    );
  }
}

Color hexColor(String hex) => Color(int.tryParse('FF${hex.replaceFirst('#', '')}', radix: 16) ?? 0xFFFFFFFF);

class TacticPainter extends CustomPainter {
  TacticPainter({required this.strokes, required this.current, required this.tool, required this.color});
  final List<Map<String, dynamic>> strokes;
  final List<Offset> current;
  final String tool;
  final String color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF1B1E24));
    final grid = Paint()
      ..color = const Color(0x22FFFFFF)
      ..strokeWidth = 1;
    for (var i = 1; i < 10; i++) {
      canvas.drawLine(Offset(size.width * i / 10, 0), Offset(size.width * i / 10, size.height), grid);
      canvas.drawLine(Offset(0, size.height * i / 10), Offset(size.width, size.height * i / 10), grid);
    }
    for (final s in strokes) {
      final pts = [
        for (final p in (s['points'] as List? ?? const []))
          if (p is List && p.length == 2) Offset((p[0] as num).toDouble() * size.width, (p[1] as num).toDouble() * size.height),
      ];
      _draw(canvas, text(s['tool']) ?? 'line', hexColor(text(s['color']) ?? '#ffffff'), pts);
    }
    if (current.isNotEmpty) _draw(canvas, tool, hexColor(color), [for (final p in current) Offset(p.dx * size.width, p.dy * size.height)]);
  }

  void _draw(Canvas canvas, String tool, Color color, List<Offset> pts) {
    if (pts.isEmpty) return;
    final paint = Paint()
      ..color = color
      ..strokeWidth = 3
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    switch (tool) {
      case 'dot':
        canvas.drawCircle(pts.first, 7, paint..style = PaintingStyle.fill);
      case 'smoke':
        canvas.drawCircle(pts.first, 22, Paint()..color = color.withValues(alpha: 0.35));
      case 'flash':
        canvas.drawCircle(pts.first, 14, paint);
      case 'grenade':
        canvas.drawCircle(pts.first, 9, paint);
        canvas.drawCircle(pts.first, 3, Paint()..color = color);
      default:
        final path = Path()..moveTo(pts.first.dx, pts.first.dy);
        for (final p in pts.skip(1)) {
          path.lineTo(p.dx, p.dy);
        }
        canvas.drawPath(path, paint);
        if (tool == 'arrow' && pts.length > 1) {
          final end = pts.last;
          final from = pts[pts.length > 4 ? pts.length - 4 : 0];
          final d = end - from;
          if (d.distance > 0) {
            final u = d / d.distance;
            final n = Offset(-u.dy, u.dx);
            canvas.drawLine(end, end - u * 14 + n * 8, paint);
            canvas.drawLine(end, end - u * 14 - n * 8, paint);
          }
        }
    }
  }

  @override
  bool shouldRepaint(TacticPainter old) => true;
}
