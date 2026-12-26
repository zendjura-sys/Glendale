import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';
import 'media_pick.dart';
import 'ui/big_text.dart';

// Турніри й челенджі серверів — як на сайті (/tournaments, App\Services\Servers\Tournaments):
// сітка на вибування й челендж із таблицею результатів. Створює турнір власник сервера на сайті;
// тут — реєстрація, сітка, таблиця, надсилання результату й керування для організатора.

String tournamentStatus(String? status) => switch (status) {
      'open' => tr('Реєстрація'),
      'running' => tr('Триває'),
      'finished' => tr('Завершено'),
      _ => tr('Скасовано'),
    };

String _when(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  return '${dt.day} ${monthsGenitive[dt.month - 1]}, ${clock(raw)}';
}

String _number(dynamic value) {
  final n = value is num ? value : num.tryParse('$value') ?? 0;
  return n == n.roundToDouble() ? n.toInt().toString() : n.toStringAsFixed(2).replaceFirst(RegExp(r'0$'), '');
}

class TournamentStatusPill extends StatelessWidget {
  const TournamentStatusPill({required this.status, super.key});
  final String? status;

  @override
  Widget build(BuildContext context) {
    final live = status == 'running';
    final open = status == 'open';
    return Pill(label: tournamentStatus(status), color: live ? primary : (open ? soft : muted));
  }
}

/// Рядок турніру в списку (сторінка сервера й розділ «Турніри»).
class TournamentTile extends StatelessWidget {
  const TournamentTile({required this.tournament, this.showServer = true, super.key});
  final Map<String, dynamic> tournament;
  final bool showServer;

  @override
  Widget build(BuildContext context) {
    final bracket = tournament['kind'] == 'bracket';
    final server = mapOf(tournament['server']);
    final count = bracket ? '${tournament['entries_count'] ?? 0}/${tournament['size'] ?? 0}' : '${tournament['entries_count'] ?? 0}';
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: () => context.push('/tournaments/${tournament['id']}'),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 9),
        child: ActionRow(leading: [
          if (showServer)
            Avatar(url: text(server['icon']), name: text(server['name']) ?? '?', size: 40, square: true)
          else
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)),
              child: Icon(bracket ? LucideIcons.trophy : LucideIcons.gauge, size: 19, color: soft),
            ),
          const SizedBox(width: 12),
        ], label: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(tournament['title']) ?? '', style: body(14.5, weight: FontWeight.w600)),
              const SizedBox(height: 2),
              FitText([if (showServer) text(server['name']), bracket ? tournamentFormatLabel(text(tournament['format']) ?? 'single') : tr('Челендж'), _when(tournament['starts_at'])].whereType<String>().join(' · '), style: body(12, color: muted)),
            ]), action: [
          if (!bigText(context)) const SizedBox(width: 8),
          Icon(LucideIcons.usersRound, size: 13, color: muted),
          const SizedBox(width: 3),
          Text(count, style: body(12, color: muted)),
          const SizedBox(width: 8),
          TournamentStatusPill(status: text(tournament['status'])),
        ]),
      ),
    );
  }
}

/// Розділ «Турніри»: активні й завершені.
class TournamentsScreen extends StatefulWidget {
  const TournamentsScreen({super.key});

  @override
  State<TournamentsScreen> createState() => _TournamentsScreenState();
}

class _TournamentsScreenState extends SafeState<TournamentsScreen> {
  String status = 'active';

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'tournaments', like: SkeletonLike.table,
      watch: status,
      load: () => api.get(Api.site(status == 'finished' ? '/tournaments?status=finished' : '/tournaments')),
      builder: (data, reload) {
        final list = maps(data['tournaments']);
        return ScreenScroll(onRefresh: reload, children: [
          PageTitle(tr('Турніри'), subtitle: tr('Сітки на вибування й челенджі серверів.')),
          const SizedBox(height: 14),
          Segmented(
            selected: status,
            options: [SegmentOption('active', tr('Активні')), SegmentOption('finished', tr('Завершені'))],
            onSelect: (v) => setState(() => status = v),
          ),
          const SizedBox(height: 14),
          if (list.isEmpty)
            EmptyState(
              icon: LucideIcons.trophy,
              title: status == 'active' ? tr('Зараз турнірів немає') : tr('Завершених турнірів ще немає'),
              text: tr('Коли сервер оголосить турнір чи челендж, він з’явиться тут.'),
            )
          else
            Glass(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              radius: 12,
              child: Column(children: [for (final t in list) TournamentTile(tournament: t)]),
            ),
        ]);
      },
    );
  }
}

/// Сторінка турніру.
class TournamentScreen extends StatelessWidget {
  const TournamentScreen({required this.id, super.key});
  final int id;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'tournament', like: SkeletonLike.server,
      load: () => api.get(Api.site('/tournaments/$id')),
      builder: (data, reload) => TournamentView(data: data, api: api, reload: reload),
    );
  }
}

class TournamentView extends StatelessWidget {
  const TournamentView({required this.data, required this.api, required this.reload, super.key});
  final Map<String, dynamic> data;
  final Api api;
  final Future<void> Function() reload;

  Future<bool> _act(BuildContext context, Future<dynamic> Function() action, {String? success}) async {
    final ok = await attempt(context, action, success: success);
    if (ok) await reload();
    return ok;
  }

  /// Ефір турніру: коментатор (нік GameCon) і посилання на Twitch чи YouTube.
  Future<void> _broadcast(BuildContext context, dynamic id, Map<String, dynamic>? broadcast) async {
    final commentator = TextEditingController(text: text(mapOf(broadcast?['commentator'])['username']) ?? '');
    final stream = TextEditingController(text: text(broadcast?['stream_url']) ?? '');
    Future<bool> send() async {
      return _act(context, () => api.post(Api.site('/tournaments/$id/broadcast'), {
        'commentator': commentator.text.trim().isEmpty ? null : commentator.text.trim(),
        'stream_url': stream.text.trim().isEmpty ? null : stream.text.trim(),
      }));
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Ефір турніру'),
      builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        GcField(controller: commentator, label: tr('Коментатор — нік на GameCon')),
        const SizedBox(height: 10),
        GcField(controller: stream, label: tr('Трансляція — посилання на Twitch чи YouTube'), keyboard: TextInputType.url),
        const SizedBox(height: 14),
        SendButton(label: tr('Зберегти'), send: send),
      ]),
    );
  }

  /// Кліп глядача в «Моменти» турніру.
  Future<void> _addMoment(BuildContext context, dynamic id) async {
    final url = await askText(context, tr('Кліп турніру'), hint: tr('Посилання на кліп: Twitch, YouTube, Medal…'), action: tr('Додати'));
    if (url == null || url.trim().isEmpty || !context.mounted) return;
    await _act(context, () => api.post(Api.site('/tournaments/$id/moments'), {'url': url.trim()}), success: tr('Момент додано в стрічку турніру.'));
  }

  /// Організатор вносить переможця; глядач — дає прогноз.
  Future<void> _pick(BuildContext context, Map<String, dynamic> match, dynamic id, Map<String, dynamic> me, bool manage, bool running) async {
    if (manage) return _report(context, id, match);
    final own = me['entry_id'];
    if (own != null && match['done'] == true && mapOf(data['tournament'])['disputable'] == true && [mapOf(match['a'])['id'], mapOf(match['b'])['id']].contains(own)) return _dispute(context, id, match);
    if (match['prediction'] is! Map) return;
    final mine = me['entry_id'];
    final a = mapOf(match['a']), b = mapOf(match['b']);
    final open = running && match['winner_id'] == null && mine != a['id'] && mine != b['id'];
    await showGcSheet<void>(context, title: tr('Прогноз на матч'), builder: (_) => MatchPrediction(tournamentId: id, match: match, open: open));
    await reload();
  }

  /// Учасник не згоден з результатом: причину побачить організатор.
  Future<void> _dispute(BuildContext context, dynamic id, Map<String, dynamic> match) async {
    if (match['dispute'] is Map) {
      toast(context, tr('Організатор уже розглядає. Відповідь прийде в сповіщення.'));
      return;
    }
    final reason = await askText(context, tr('Не згодні з результатом?'), hint: tr('Що сталося'), action: tr('Надіслати організатору'));
    if (reason == null || reason.trim().isEmpty || !context.mounted) return;
    await _act(context, () => api.post(Api.site('/tournaments/$id/matches/${match['id']}/dispute'), {'reason': reason.trim()}), success: tr('Організатор отримав ваше звернення.'));
  }

  /// Неявка: хто не прийшов на матч.
  Future<void> _noShow(BuildContext context, String url, Map<String, dynamic> a, Map<String, dynamic> b) async {
    final absent = await showGcSheet<String>(
      context,
      title: tr('Хтось не з’явився'),
      builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        for (final (key, label) in [('a', tr('Немає: {name}', {'name': text(a['name']) ?? ''})), ('b', tr('Немає: {name}', {'name': text(b['name']) ?? ''})), ('both', tr('Немає обох'))]) ...[
          GhostButton(label: label, onPressed: () => Navigator.pop(sheet, key)),
          const SizedBox(height: 8),
        ],
      ]),
    );
    if (absent == null || !context.mounted) return;
    await _act(context, () => api.post('$url/no-show', {'absent': absent}));
  }

  @override
  Widget build(BuildContext context) {
    final t = mapOf(data['tournament']);
    final id = t['id'];
    final me = mapOf(data['me']);
    final entries = maps(data['entries']);
    final rounds = data['rounds'] is List ? [for (final r in data['rounds'] as List) maps(r)] : <List<Map<String, dynamic>>>[];
    final leaderboard = maps(data['leaderboard']);
    final winner = data['winner'] is Map ? mapOf(data['winner']) : null;
    final families = maps(me['families']);
    final bracket = t['kind'] == 'bracket';
    final format = text(t['format']) ?? 'single';
    List<List<Map<String, dynamic>>> grid(dynamic raw) => raw is List ? [for (final r in raw) maps(r)] : <List<Map<String, dynamic>>>[];
    final lower = grid(data['lower']);
    final finalMatch = data['final'] is Map ? mapOf(data['final']) : null;
    final groups = maps(data['groups']);
    final standings = maps(data['standings']);
    final spectator = data['spectator'] == true;
    final broadcast = data['broadcast'] is Map ? mapOf(data['broadcast']) : null;
    final moments = maps(data['moments']);
    final mvp = data['mvp'] is Map ? mapOf(data['mvp']) : null;
    final liveMatches = [
      for (final r in [...rounds, ...lower]) ...r,
      ?finalMatch,
      for (final g in groups) ...maps(g['matches']),
    ].where((m) => m['live'] == true).toList();
    final status = text(t['status']);
    final open = status == 'open';
    final running = status == 'running';
    final manage = me['can_manage'] == true;
    final joined = me['entry_id'] != null;
    final full = bracket && entries.length >= intOf(t['size']);
    final canJoin = !joined && (open || (!bracket && running)) && !full && (t['entry'] != 'family' || families.isNotEmpty);
    final server = mapOf(t['server']);
    final confirmed = entries.where((e) => e['checked_in'] == true).length;

    return ScreenScroll(onRefresh: reload, children: [
      if (spectator && running) _LiveTicker(reload: reload),
      Row(children: [
        RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/servers/${server['slug']}')),
        const SizedBox(width: 8),
        Expanded(child: FitText(text(server['name']) ?? '', style: body(14, color: muted))),
      ]),
      const SizedBox(height: 14),
      Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
        TournamentStatusPill(status: status),
        Text(
          bracket ? '${tournamentFormatLabel(format)} · ${t['entry'] == 'family' ? tr('сім’ї') : tr('гравці')}' : tr('Челендж · {metric}', {'metric': text(t['metric']) ?? ''}),
          style: body(13, color: muted),
        ),
      ]),
      const SizedBox(height: 4),
      Text(text(t['ends_at']) != null ? '${_when(t['starts_at'])} — ${_when(t['ends_at'])}' : _when(t['starts_at']), style: body(13, color: muted)),
      const SizedBox(height: 8),
      Text(text(t['title']) ?? '', style: display(26)),
      const SizedBox(height: 8),
      Wrap(spacing: 14, runSpacing: 4, children: [
        _Meta(icon: LucideIcons.usersRound, label: bracket ? tr('{n} з {max} учасників', {'n': entries.length, 'max': t['size']}) : tr('Учасників: {n}', {'n': entries.length})),
        if (text(t['prize']) != null) _Meta(icon: LucideIcons.gift, label: text(t['prize'])!),
        if (t['organizer'] is Map) _Meta(icon: LucideIcons.user, label: tr('Організатор: {name}', {'name': text(mapOf(t['organizer'])['name']) ?? ''})),
      ]),
      if (text(t['description']) != null) ...[
        const SizedBox(height: 10),
        Text(text(t['description'])!, style: body(14, color: soft).copyWith(height: 1.45)),
      ],
      const SizedBox(height: 14),
      if (canJoin)
        ...[PrimaryButton(
          label: t['entry'] == 'family' ? tr('Записати сім’ю') : tr('Взяти участь'),
          icon: LucideIcons.flag,
          onPressed: () async {
            int? family;
            if (t['entry'] == 'family') {
              family = families.length == 1 ? intOf(families.first['id']) : await _pickFamily(context, families);
              if (family == null) return;
            }
            if (!context.mounted) return;
            await _act(context, () => api.post(Api.site('/tournaments/$id/join'), {'family_id': family}), success: tr('Ви в турнірі.'));
          },
        ), const SizedBox(height: 8)],
      if (joined && t['check_in'] == true) ...[
        if (me['checked_in'] == true)
          Row(children: [Icon(LucideIcons.check, size: 18, color: primary), const SizedBox(width: 8), Text(tr('Участь підтверджено'), style: body(14, weight: FontWeight.w600, color: primary))])
        else
          PrimaryButton(label: tr('Я буду'), icon: LucideIcons.check, onPressed: () => _act(context, () => api.post(Api.site('/tournaments/$id/check-in')), success: tr('Участь підтверджено'))),
        const SizedBox(height: 8),
      ],
      if (joined && open)
        GhostButton(label: tr('Вийти з турніру'), icon: LucideIcons.logOut, onPressed: () => _act(context, () => api.delete(Api.site('/tournaments/$id/join')))),
      if (manage && open && t['check_in'] == true && confirmed > 0 && confirmed < entries.length) ...[
        const SizedBox(height: 8),
        PrimaryButton(label: tr('Запустити з тими, хто підтвердив: {n}', {'n': confirmed}), icon: LucideIcons.play, onPressed: () => _act(context, () => api.post(Api.site('/tournaments/$id/start'), {'confirmed_only': true}), success: tr('Турнір запущено.'))),
      ],
      if (manage && (open || running)) ...[
        const SizedBox(height: 8),
        Row(children: [
          if (open)
            Expanded(
              child: GhostButton(
                label: bracket ? tr('Запустити') : tr('Відкрити челендж'),
                icon: LucideIcons.play,
                compact: true,
                onPressed: () => _act(context, () => api.post(Api.site('/tournaments/$id/start')), success: tr('Турнір запущено.')),
              ),
            ),
          if (running && !bracket)
            Expanded(
              child: GhostButton(label: tr('Завершити челендж'), icon: LucideIcons.flag, compact: true, onPressed: () => _act(context, () => api.post(Api.site('/tournaments/$id/finish')))),
            ),
          const SizedBox(width: 8),
          GhostButton(
            label: tr('Скасувати'),
            compact: true,
            expand: false,
            color: dangerSoft,
            onPressed: () async {
              if (await confirm(context, tr('Скасувати турнір?'), text: tr('Учасники отримають сповіщення.'), action: tr('Скасувати турнір'), danger: true) && context.mounted) {
                await _act(context, () => api.delete(Api.site('/tournaments/$id')));
              }
            },
          ),
        ]),
      ],
      if (spectator && manage && bracket) ...[
        const SizedBox(height: 8),
        GhostButton(label: tr('Ефір турніру'), icon: LucideIcons.settings2, compact: true, onPressed: () => _broadcast(context, id, broadcast)),
      ],
      if (spectator && (broadcast != null || liveMatches.isNotEmpty)) ...[
        SectionLabel(tr('Наживо')),
        _BroadcastCard(broadcast: broadcast, live: liveMatches),
      ],
      if (winner != null) ...[
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(12)),
          child: Row(children: [
            Icon(LucideIcons.trophy, color: primary, size: 26),
            const SizedBox(width: 12),
            Avatar(url: text(winner['avatar']), name: text(winner['name']) ?? '?', size: 40, square: winner['family'] == true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('Переможець'), style: body(12, color: muted)),
                FitText(text(winner['name']) ?? '', style: display(18)),
                if (text(t['prize']) != null) Text('${tr('Приз: {prize}', {'prize': text(t['prize'])!})} · ${t['prize_given'] == true ? tr('передано') : tr('ще не передано')}', style: body(12.5, color: soft)),
              ]),
            ),
          ]),
        ),
      ],
      if (manage && winner != null && text(t['prize']) != null && t['prize_given'] != true) ...[
        const SizedBox(height: 8),
        GhostButton(label: tr('Приз передано'), icon: LucideIcons.gift, onPressed: () => _act(context, () => api.post(Api.site('/tournaments/$id/prize')))),
      ],
      if (bracket && winner == null && status == 'finished') ...[
        const SizedBox(height: 12),
        Text(tr('Турнір завершено без переможця: у фінал ніхто не з’явився.'), style: body(13, color: muted)),
      ],
      if (bracket && groups.isNotEmpty) ...[
        SectionLabel(tr('Груповий етап')),
        for (final g in groups) ...[
          Glass(
            radius: 12,
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(tr('Група {letter}', {'letter': String.fromCharCode(64 + intOf(g['no']))}), style: body(14, weight: FontWeight.w700)),
              const SizedBox(height: 8),
              StageTable(rows: maps(g['table']), advance: 2),
              const SizedBox(height: 10),
              TournamentBracket(
                rounds: _byRound(maps(g['matches'])),
                label: (i, _) => tr('Тур {n}', {'n': i + 1}),
                onPick: (match) => _pick(context, match, id, me, manage, running),
              ),
            ]),
          ),
          const SizedBox(height: 10),
        ],
      ],
      if (bracket && rounds.isNotEmpty) ...[
        SectionLabel(switch (format) { 'swiss' => tr('Раунди'), 'groups' => tr('Плей-оф'), 'double' => tr('Верхня сітка'), _ => tr('Сітка') }),
        if (manage && running) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(tr('Торкніться матчу, щоб внести переможця.'), style: body(12, color: muted))),
        // Прогнози (№260): глядач торкається матчу — хто переможе; лише очки, без грошей.
        if (!manage && rounds.any((r) => r.any((m) => m['prediction'] is Map)))
          Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(tr('Торкніться матчу, щоб дати прогноз.'), style: body(12, color: muted))),
        if (format == 'swiss' && standings.isNotEmpty) ...[
          Glass(radius: 12, padding: const EdgeInsets.all(12), child: StageTable(rows: standings, buchholz: true)),
          Padding(
            padding: const EdgeInsets.only(top: 6, bottom: 10),
            child: Text(tr('Раунд {n} з {total}', {'n': rounds.length, 'total': t['swiss_rounds'] ?? rounds.length}), style: body(12, color: muted)),
          ),
        ],
        TournamentBracket(
          rounds: rounds,
          label: format == 'swiss' ? (i, _) => tr('Раунд {n}', {'n': i + 1}) : null,
          onPick: (match) => _pick(context, match, id, me, manage, running),
        ),
        if (lower.isNotEmpty) ...[
          SectionLabel(tr('Нижня сітка')),
          TournamentBracket(
            rounds: lower,
            label: (i, total) => i == total - 1 ? tr('Фінал нижньої сітки') : tr('Нижній раунд {n}', {'n': i + 1}),
            onPick: (match) => _pick(context, match, id, me, manage, running),
          ),
        ],
        if (finalMatch != null) ...[
          SectionLabel(tr('Гранд-фінал')),
          TournamentBracket(
            rounds: [
              [finalMatch],
            ],
            label: (_, _) => tr('Переможець верхньої проти переможця нижньої'),
            onPick: (match) => _pick(context, match, id, me, manage, running),
          ),
        ],
      ],
      if (spectator && mvp != null) ...[
        SectionLabel(tr('MVP турніру')),
        _MvpCard(tournamentId: id, mvp: mvp, entries: entries, myEntry: me['entry_id'], onChanged: reload),
      ],
      if (spectator && bracket && !open) ...[
        SectionLabel(tr('Моменти турніру'), trailing: tr('Додати кліп'), onTrailing: () => _addMoment(context, id)),
        if (moments.isEmpty)
          QuietEmpty(icon: LucideIcons.clapperboard, text: tr('Тут з’являться найкращі моменти матчів — додайте перший кліп.'))
        else
          for (final m in moments) _MomentRow(moment: m),
      ],
      if (bracket && rounds.isEmpty && groups.isEmpty) ...[
        SectionLabel(tr('Учасники')),
        if (entries.isEmpty)
          QuietEmpty(icon: LucideIcons.usersRound, text: tr('Поки ніхто не записався — будьте першими.'))
        else
          Glass(
            radius: 12,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            child: Column(children: [
              for (final e in entries)
                GestureDetector(
                  onTap: spectator ? () => context.push('/tournaments/$id/players/${e['id']}') : null,
                  child: Row(children: [
                    Expanded(child: _EntryRow(entry: e)),
                    if (e['checked_in'] == true && t['check_in'] == true) Icon(LucideIcons.check, size: 18, color: primary),
                    if (manage && open)
                      RoundIcon(icon: LucideIcons.x, tooltip: tr('Прибрати з турніру: {name}', {'name': text(e['name']) ?? ''}), onTap: () => _act(context, () => api.delete(Api.site('/tournaments/$id/entries/${e['id']}')))),
                  ]),
                ),
            ]),
          ),
      ],
      if (!bracket) ...[
        SectionLabel(tr('Таблиця')),
        Text(t['lower_is_better'] == true ? tr('Найкращий — найменший результат') : tr('Найкращий — найбільший результат'), style: body(12, color: muted)),
        const SizedBox(height: 8),
        if (leaderboard.isEmpty)
          QuietEmpty(icon: LucideIcons.listOrdered, text: tr('Тут з’являться результати після перевірки організатором.'))
        else
          Glass(
            radius: 12,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            child: Column(children: [
              for (final row in leaderboard)
                _EntryRow(
                  entry: mapOf(row['entry']),
                  place: intOf(row['place']),
                  trailing: _number(row['value']),
                  mine: mapOf(row['entry'])['id'] == me['entry_id'],
                ),
            ]),
          ),
        if (running) ...[
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Надіслати результат'), icon: LucideIcons.upload, onPressed: () => _submit(context, id, text(t['metric']))),
        ],
        if (maps(me['submissions']).isNotEmpty) ...[
          SectionLabel(tr('Мої результати')),
          Glass(
            radius: 12,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            child: Column(children: [
              for (final s in maps(me['submissions']))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(children: [
                    Text(_number(s['value']), style: body(14, weight: FontWeight.w700)),
                    const SizedBox(width: 10),
                    Expanded(child: Text(_when(s['created_at']), style: body(12, color: muted))),
                    Text(
                      switch (s['status']) { 'approved' => tr('Зараховано'), 'rejected' => tr('Відхилено'), _ => tr('На перевірці') },
                      style: body(12, color: s['status'] == 'approved' ? primary : (s['status'] == 'rejected' ? dangerSoft : muted)),
                    ),
                  ]),
                ),
            ]),
          ),
        ],
      ],
      if (manage && maps(data['pending']).isNotEmpty) ...[
        SectionLabel(tr('На перевірці: {n}', {'n': maps(data['pending']).length})),
        Glass(
          radius: 12,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          child: Column(children: [
            for (final s in maps(data['pending']))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  if (text(s['proof_url']) != null)
                    TapLabel(tr('Відкрити скріншот'), child: GestureDetector(
                      onTap: () => _proof(context, text(s['proof_url'])!),
                      child: ClipRRect(borderRadius: BorderRadius.circular(8), child: NetImage(text(s['proof_url']), width: 64, height: 44)),
                    ))
                  else
                    Container(width: 64, height: 44, alignment: Alignment.center, decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(8)), child: Icon(LucideIcons.imageOff, size: 16, color: muted)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      FitText(text(mapOf(s['entry'])['name']) ?? '', style: body(13.5, weight: FontWeight.w600)),
                      Text(_number(s['value']), style: body(13, weight: FontWeight.w700)),
                      if (text(s['note']) != null) FitText(text(s['note'])!, style: body(12, color: muted)),
                    ]),
                  ),
                  RoundIcon(icon: LucideIcons.check, onTap: () => _act(context, () => api.post(Api.site('/tournaments/$id/submissions/${s['id']}'), {'approve': true}))),
                  const SizedBox(width: 6),
                  RoundIcon(tooltip: tr('Відхилити'), icon: LucideIcons.x, onTap: () => _act(context, () => api.post(Api.site('/tournaments/$id/submissions/${s['id']}'), {'approve': false}))),
                ]),
              ),
          ]),
        ),
      ],
    ]);
  }

  Future<int?> _pickFamily(BuildContext context, List<Map<String, dynamic>> families) {
    return showGcSheet<int>(
      context,
      title: tr('Яку сім’ю записати?'),
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
        for (final f in families)
          ListTile(
            leading: const Icon(LucideIcons.crown),
            title: Text(text(f['name']) ?? '', style: body(15, weight: FontWeight.w600)),
            onTap: () => Navigator.pop(sheet, intOf(f['id'])),
          ),
      ]),
    );
  }

  Future<void> _report(BuildContext context, dynamic id, Map<String, dynamic> match) async {
    final a = match['a'] is Map ? mapOf(match['a']) : null;
    final b = match['b'] is Map ? mapOf(match['b']) : null;
    if (a == null || b == null) return;
    final score = TextEditingController(text: text(match['score']) ?? text(match['live_score']) ?? '');
    final spectator = data['spectator'] == true && match['done'] != true;
    final live = match['live'] == true;
    final winner = await showGcSheet<int>(
      context,
      form: true,
      title: tr('Хто переміг?'),
      builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        if (match['dispute'] is Map) ...[
          Text(tr('Результат оскаржено'), style: body(14, weight: FontWeight.w700)),
          if (text(mapOf(match['dispute'])['reason']) != null) Text(text(mapOf(match['dispute'])['reason'])!, style: body(13, color: soft)),
          const SizedBox(height: 8),
          GhostButton(label: tr('Лишити результат'), compact: true, onPressed: () => Navigator.pop(sheet, -6)),
          const SizedBox(height: 12),
        ],
        GcField(controller: score, label: tr('Рахунок, наприклад 2:1 (необов’язково)')),
        const SizedBox(height: 12),
        // Результат з Faceit (-3): посилання на кімнату, рахунок зарахується сам.
        if (data['faceit'] == true && match['done'] != true) ...[
          GhostButton(label: match['faceit'] == true ? tr('Faceit: чекаємо результат') : tr('Результат з Faceit'), icon: LucideIcons.link2, compact: true, onPressed: () => Navigator.pop(sheet, -3)),
          const SizedBox(height: 12),
        ],
        // Режим глядача: матч наживо з поточним рахунком (-1 — почати чи оновити, -2 — зняти з ефіру).
        if (spectator) ...[
          Row(children: [
            Expanded(child: PrimaryButton(label: live ? tr('Оновити рахунок наживо') : tr('Почати наживо'), icon: LucideIcons.radio, compact: true, onPressed: () => Navigator.pop(sheet, -1))),
            if (live) ...[const SizedBox(width: 8), GhostButton(label: tr('Зняти з ефіру'), compact: true, expand: false, onPressed: () => Navigator.pop(sheet, -2))],
          ]),
          const SizedBox(height: 12),
        ],
        for (final e in [a, b]) ...[
          GhostButton(label: text(e['name']) ?? '', icon: LucideIcons.crown, onPressed: () => Navigator.pop(sheet, intOf(e['id']))),
          const SizedBox(height: 8),
        ],
        if (match['done'] == true) ...[
          GhostButton(label: tr('Переграти матч'), icon: LucideIcons.rotateCcw, onPressed: () => Navigator.pop(sheet, -4)),
          const SizedBox(height: 8),
        ],
        GhostButton(label: tr('Хтось не з’явився'), icon: LucideIcons.userX, onPressed: () => Navigator.pop(sheet, -5)),
      ]),
    );
    if (winner == null || !context.mounted) return;
    final url = Api.site('/tournaments/$id/matches/${match['id']}');
    if (winner == -4) {
      await _act(context, () => api.post('$url/replay'), success: tr('Матч чекає перегравання.'));
      return;
    }
    if (winner == -5) return _noShow(context, url, a, b);
    if (winner == -6) {
      await _act(context, () => api.delete('$url/dispute'));
      return;
    }
    if (winner == -3) {
      final url = await askText(context, tr('Матч на Faceit'), hint: tr('Посилання на кімнату Faceit'), action: tr('Прив’язати'));
      if (url == null || url.trim().isEmpty || !context.mounted) return;
      await _act(context, () => api.post(Api.site('/tournaments/$id/matches/${match['id']}/faceit'), {'url': url.trim()}));
      return;
    }
    if (winner < 0) {
      await _act(context, () => api.post(Api.site('/tournaments/$id/matches/${match['id']}/live'), {'live': winner == -1, 'score': score.text.trim().isEmpty ? null : score.text.trim()}));
      return;
    }
    await _act(context, () => api.post(Api.site('/tournaments/$id/matches/${match['id']}'), {'winner_id': winner, 'score': score.text.trim().isEmpty ? null : score.text.trim()}));
  }

  Future<void> _submit(BuildContext context, dynamic id, String? metric) async {
    final value = TextEditingController();
    final note = TextEditingController();
    XFile? proof;
    Future<bool> send() async {
      final number = double.tryParse(value.text.trim().replaceAll(',', '.'));
      if (number == null) {
        toast(context, tr('Вкажіть результат числом.'), kind: ToastKind.error);
        return false;
      }
      final files = [if (proof != null) await http.MultipartFile.fromPath('proof', proof!.path, filename: proof!.name)];
      if (!context.mounted) return false;
      return _act(
        context,
        () => api.upload(Api.site('/tournaments/$id/submissions'), {'value': '$number', if (note.text.trim().isNotEmpty) 'note': note.text.trim()}, files),
        success: tr('Результат надіслано на перевірку.'),
      );
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Надіслати результат'),
      subtitle: tr('Організатор перевірить і зарахує результат.'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          GcField(controller: value, label: metric ?? tr('Результат'), keyboard: const TextInputType.numberWithOptions(decimal: true)),
          const SizedBox(height: 10),
          GcField(controller: note, label: tr('Коментар для організатора (необов’язково)')),
          const SizedBox(height: 10),
          GhostButton(
            label: proof == null ? tr('Скриншот-доказ') : tr('Скриншот додано'),
            icon: LucideIcons.image,
            onPressed: () async {
              final picked = await MediaPick.image(imageQuality: 88);
              if (picked != null) set(() => proof = picked);
            },
          ),
          const SizedBox(height: 14),
          SendButton(label: tr('Надіслати'), icon: LucideIcons.send, send: send),
        ]),
      ),
    );
  }

  void _proof(BuildContext context, String url) {
    showDialog<void>(
      context: context,
      builder: (dialog) => TapLabel(tr('Закрити'), child: GestureDetector(onTap: () => Navigator.pop(dialog), child: InteractiveViewer(child: NetImage(url, fit: BoxFit.contain)))),
    );
  }
}

class _Meta extends StatelessWidget {
  const _Meta({required this.icon, required this.label});
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(icon, size: 14, color: muted),
      const SizedBox(width: 5),
      Flexible(child: Text(label, style: body(13, color: soft))),
    ]);
  }
}

class _EntryRow extends StatelessWidget {
  const _EntryRow({required this.entry, this.place, this.trailing, this.mine = false});
  final Map<String, dynamic> entry;
  final int? place;
  final String? trailing;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(children: [
        if (place != null) SizedBox(width: 26, child: Text('$place', style: body(13, weight: FontWeight.w800, color: place! <= 3 ? ink : muted))),
        Avatar(url: text(entry['avatar']), name: text(entry['name']) ?? '?', size: 32, square: entry['family'] == true),
        const SizedBox(width: 10),
        Expanded(child: FitText(text(entry['name']) ?? '', style: body(14, weight: FontWeight.w600, color: mine ? primary : null))),
        if (trailing != null) Text(trailing!, style: body(14, weight: FontWeight.w700)),
      ]),
    );
  }
}

String tournamentFormatLabel(String format) => switch (format) {
      'double' => tr('Подвійне вибування'),
      'swiss' => tr('Швейцарка'),
      'groups' => tr('Групи + плей-оф'),
      _ => tr('Вибування'),
    };

List<List<Map<String, dynamic>>> _byRound(List<Map<String, dynamic>> matches) {
  final out = <int, List<Map<String, dynamic>>>{};
  for (final m in matches) {
    out.putIfAbsent(intOf(m['round']), () => []).add(m);
  }
  return [for (final k in out.keys.toList()..sort()) out[k]!];
}

/// Таблиця етапу: швейцарка або група (перемоги, поразки, Бухгольц).
class StageTable extends StatelessWidget {
  const StageTable({required this.rows, this.advance = 0, this.buchholz = false, super.key});
  final List<Map<String, dynamic>> rows;
  final int advance;
  final bool buchholz;

  @override
  Widget build(BuildContext context) {
    Widget cell(String v, {double width = 30, Color? color, bool bold = false}) =>
        SizedBox(width: width, child: Text(v, textAlign: TextAlign.right, style: body(12.5, color: color, weight: bold ? FontWeight.w700 : FontWeight.w500)));
    return Column(children: [
      Row(children: [
        SizedBox(width: 22, child: Text('#', style: body(11, color: muted))),
        Expanded(child: Text(tr('Учасник'), style: body(11, color: muted))),
        cell(tr('В'), color: muted),
        cell(tr('П'), color: muted),
        if (buchholz) cell(tr('Бух.'), width: 40, color: muted),
      ]),
      for (final (i, r) in rows.indexed)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(children: [
            SizedBox(width: 22, child: Text('${i + 1}', style: body(12, color: muted))),
            Expanded(
              child: Row(children: [
                Flexible(child: FitText(text(mapOf(r['entry'])['name']) ?? '—', style: body(13, color: advance > 0 && i >= advance ? muted : ink))),
                if (i < advance) ...[const SizedBox(width: 6), Text(tr('плей-оф'), style: body(10.5, color: primary, weight: FontWeight.w700))],
              ]),
            ),
            cell('${r['wins']}', bold: true),
            cell('${r['losses']}'),
            if (buchholz) cell('${r['buchholz']}', width: 40, color: muted),
          ]),
        ),
    ]);
  }
}

/// Сітка на вибування: раунди колонками, гортається вбік.
class TournamentBracket extends StatelessWidget {
  const TournamentBracket({required this.rounds, this.onPick, this.label, super.key});
  final List<List<Map<String, dynamic>>> rounds;
  final void Function(Map<String, dynamic> match)? onPick;

  /// Назва колонки (раунду); без неї — «Фінал», «Півфінал»…
  final String Function(int index, int total)? label;

  String _name(int index) {
    if (label != null) return label!(index, rounds.length);
    final left = rounds.length - index;
    if (left == 1) return tr('Фінал');
    if (left == 2) return tr('Півфінал');
    if (left == 3) return tr('Чвертьфінал');
    return tr('Раунд {n}', {'n': index + 1});
  }

  @override
  Widget build(BuildContext context) {
    const matchHeight = 76.0;
    const gap = 10.0;
    final first = rounds.fold<int>(0, (max, r) => r.length > max ? r.length : max);
    final height = first * matchHeight + (first - 1).clamp(0, 999) * gap + 26;
    return SizedBox(
      height: height,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: rounds.length,
        separatorBuilder: (_, _) => const SizedBox(width: 12),
        itemBuilder: (context, i) => SizedBox(
          width: 190,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(height: 22, child: Text(_name(i), style: body(12, color: muted))),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [for (final m in rounds[i]) _MatchBox(match: m, height: matchHeight, onTap: onPick == null ? null : () => onPick!(m))],
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

class _MatchBox extends StatelessWidget {
  const _MatchBox({required this.match, required this.height, this.onTap});
  final Map<String, dynamic> match;
  final double height;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final a = match['a'] is Map ? mapOf(match['a']) : null;
    final b = match['b'] is Map ? mapOf(match['b']) : null;
    final ready = a != null && b != null;
    final winner = match['winner_id'];
    Widget side(Map<String, dynamic>? e) {
      final won = e != null && e['id'] == winner;
      return SizedBox(
        height: height / 2,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 9),
          child: Row(children: [
            if (e != null) ...[
              Avatar(url: text(e['avatar']), name: text(e['name']) ?? '?', size: 20, square: e['family'] == true),
              const SizedBox(width: 7),
              Expanded(
                child: FitText(text(e['name']) ?? '', style: body(13, weight: won ? FontWeight.w700 : FontWeight.w500, color: winner != null && !won ? muted : ink)),
              ),
              if (won && text(match['score']) != null) Text(text(match['score'])!, style: body(11, color: muted)),
              if (won) ...[const SizedBox(width: 4), Icon(LucideIcons.check, size: 13, color: primary)],
            ] else
              Expanded(child: Text(match['done'] == true || (winner != null && !ready) ? tr('Вільний прохід') : tr('Очікується'), style: body(12.5, color: muted))),
          ]),
        ),
      );
    }

    final live = match['live'] == true && winner == null;
    final disputed = match['dispute'] is Map;
    return GestureDetector(
      onTap: ready ? onTap : null,
      child: Stack(clipBehavior: Clip.none, children: [
        Container(
          height: height,
          decoration: BoxDecoration(
            color: live || (ready && winner == null) ? activeGlass : raised,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Column(children: [side(a), Divider(height: 1, color: fg.withValues(alpha: 0.06)), Expanded(child: side(b))]),
        ),
        // Суперечка чи неявка — видно одразу на сітці.
        if (disputed || match['absent'] != null)
          Positioned(
            top: -8,
            right: 8,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(6)),
              child: Text(disputed ? tr('Оскаржено') : tr('Неявка'), style: body(10, weight: FontWeight.w800, color: disputed ? gold : soft)),
            ),
          ),
        if (live)
          Positioned(
            top: -8,
            right: 8,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(color: danger, borderRadius: BorderRadius.circular(6)),
              child: Text(['LIVE', ?text(match['live_score'])].join(' · '), style: body(10, weight: FontWeight.w800, color: Colors.white)),
            ),
          ),
      ]),
    );
  }
}


/// Прогноз на матч (№260), як на сайті: до результату — обрати переможця (змінити можна до кінця
/// матчу); після — частки прогнозів і чи влучили ви. Лише очки, без грошей.
class MatchPrediction extends StatefulWidget {
  const MatchPrediction({required this.tournamentId, required this.match, required this.open, super.key});
  final dynamic tournamentId;
  final Map<String, dynamic> match;
  final bool open;

  @override
  State<MatchPrediction> createState() => _MatchPredictionState();
}

class _MatchPredictionState extends SafeState<MatchPrediction> {
  late Map<String, dynamic> state = mapOf(widget.match['prediction']);

  Future<void> _pick(dynamic entryId) async {
    try {
      final r = await AppScope.read(context).session.api.post(Api.site('/tournaments/${widget.tournamentId}/matches/${widget.match['id']}/predict'), {'entry_id': entryId});
      if (mounted) setState(() => state = mapOf(r['prediction']));
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final entries = [mapOf(widget.match['a']), mapOf(widget.match['b'])];
    final counts = [intOf(state['a']), intOf(state['b'])];
    final total = counts[0] + counts[1];
    final mine = state['mine'];
    final winner = widget.match['winner_id'];
    final bool? hit = winner != null && mine != null ? mine == winner : null;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      for (var i = 0; i < 2; i++) ...[
        _PredictionBar(
          name: text(entries[i]['name']) ?? '?',
          pct: total == 0 ? 0 : (counts[i] * 100 / total).round(),
          mine: mine != null && mine == entries[i]['id'],
          onTap: widget.open ? () => _pick(entries[i]['id']) : null,
        ),
        const SizedBox(height: 8),
      ],
      Text(
        switch (hit) {
          true => tr('Ваш прогноз влучив: +10 очок'),
          false => tr('Прогноз не влучив'),
          null => widget.open
              ? (mine == null ? tr('Хто переможе? Прогнозів: {n}', {'n': total}) : tr('Прогноз прийнято · прогнозів: {n}', {'n': total}))
              : tr('Прогнозів: {n}', {'n': total}),
        },
        style: body(12.5, color: hit == true ? primary : muted),
      ),
    ]);
  }
}

class _PredictionBar extends StatelessWidget {
  const _PredictionBar({required this.name, required this.pct, required this.mine, this.onTap});
  final String name;
  final int pct;
  final bool mine;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: fg.withValues(alpha: 0.05),
      borderRadius: BorderRadius.circular(12),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Container(
          height: 46,
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), color: mine ? activeGlass : raised),
          child: Stack(children: [
            FractionallySizedBox(widthFactor: pct / 100, child: Container(color: primary.withValues(alpha: mine ? 0.28 : 0.14))),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(children: [
                Expanded(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: mine ? FontWeight.w700 : FontWeight.w500))),
                Text('$pct%', style: body(13, color: muted, weight: FontWeight.w600)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}


/// Поки турнір триває й відкритий режим глядача — тихо оновлює сторінку кожні 20 секунд.
class _LiveTicker extends StatefulWidget {
  const _LiveTicker({required this.reload});
  final Future<void> Function() reload;

  @override
  State<_LiveTicker> createState() => _LiveTickerState();
}

class _LiveTickerState extends SafeState<_LiveTicker> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 20), (_) => widget.reload());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}

/// Ефір: коментатор, трансляція й матчі, що йдуть просто зараз.
class _BroadcastCard extends StatelessWidget {
  const _BroadcastCard({required this.broadcast, required this.live});
  final Map<String, dynamic>? broadcast;
  final List<Map<String, dynamic>> live;

  @override
  Widget build(BuildContext context) {
    final commentator = broadcast?['commentator'] is Map ? mapOf(broadcast!['commentator']) : null;
    final stream = text(broadcast?['stream_url']);
    final livecast = broadcast?['livecast_id'];
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (commentator != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(children: [
              Avatar(url: text(commentator['avatar']), name: text(commentator['name']) ?? '?', size: 32),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(tr('Коментатор'), style: body(11.5, color: muted)),
                  FitText(text(commentator['name']) ?? '', style: body(14, weight: FontWeight.w700)),
                ]),
              ),
              if (livecast != null) GhostButton(label: tr('Слухати'), icon: LucideIcons.radio, compact: true, expand: false, onPressed: () => context.push('/livecast/$livecast')),
            ]),
          ),
        if (stream != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: PrimaryButton(label: tr('Дивитися трансляцію'), icon: LucideIcons.tv, compact: true, onPressed: () => launchUrl(Uri.parse(stream), mode: LaunchMode.externalApplication)),
          ),
        for (final m in live)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(children: [
              Container(width: 8, height: 8, decoration: BoxDecoration(color: danger, shape: BoxShape.circle)),
              const SizedBox(width: 8),
              Expanded(child: FitText('${text(mapOf(m['a'])['name']) ?? '?'} — ${text(mapOf(m['b'])['name']) ?? '?'}', style: body(13.5, weight: FontWeight.w600))),
              if (text(m['live_score']) != null) Text(text(m['live_score'])!, style: body(14, weight: FontWeight.w800)),
            ]),
          ),
      ]),
    );
  }
}

/// Момент турніру — кліп глядача; відкривається в застосунку платформи.
class _MomentRow extends StatelessWidget {
  const _MomentRow({required this.moment});
  final Map<String, dynamic> moment;

  @override
  Widget build(BuildContext context) {
    final user = mapOf(moment['user']);
    final url = text(moment['url']);
    final thumb = text(moment['thumbnail']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Glass(
        onTap: url == null ? null : () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
        child: Row(children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: SizedBox(
              width: 88,
              height: 50,
              child: thumb != null ? Image.network(thumb, fit: BoxFit.cover, errorBuilder: (_, _, _) => const ColoredBox(color: Colors.black26)) : const ColoredBox(color: Colors.black26, child: Icon(LucideIcons.play, size: 18)),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(moment['title']) ?? tr('Момент матчу'), style: body(13.5, weight: FontWeight.w600)),
              Text([text(user['name']), text(moment['provider'])].whereType<String>().join(' · '), style: body(11.5, color: muted)),
            ]),
          ),
          Icon(LucideIcons.externalLink, size: 16, color: muted),
        ]),
      ),
    );
  }
}

/// MVP турніру: тиждень після фіналу глядачі голосують, потім — звання й бейдж.
class _MvpCard extends StatelessWidget {
  const _MvpCard({required this.tournamentId, required this.mvp, required this.entries, required this.myEntry, required this.onChanged});
  final dynamic tournamentId;
  final Map<String, dynamic> mvp;
  final List<Map<String, dynamic>> entries;
  final dynamic myEntry;
  final Future<void> Function() onChanged;

  Future<void> _vote(BuildContext context, dynamic entryId) async {
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.post(Api.site('/tournaments/$tournamentId/mvp'), {'entry_id': entryId}), success: tr('Голос за MVP враховано.'))) await onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final open = mvp['open'] == true;
    final votes = {for (final l in maps(mvp['leaders'])) l['entry_id']: l['votes']};
    final champion = entries.where((e) => e['id'] == mvp['mvp_id']).firstOrNull;
    final list = open ? entries : entries.where((e) => votes.containsKey(e['id'])).toList()
      ..sort((x, y) => ((votes[y['id']] ?? 0) as num).compareTo((votes[x['id']] ?? 0) as num));
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (champion != null) ...[
          Row(children: [
            Icon(LucideIcons.crown, size: 20, color: gold),
            const SizedBox(width: 8),
            Expanded(child: FitText(tr('MVP турніру: {name}', {'name': text(champion['name']) ?? ''}), style: body(15, weight: FontWeight.w800))),
          ]),
          const SizedBox(height: 8),
        ],
        Text(
          open ? tr('Голосування за MVP триває тиждень після фіналу · голосів: {n}', {'n': '${mvp['total'] ?? 0}'}) : tr('Голосів за MVP: {n}', {'n': '${mvp['total'] ?? 0}'}),
          style: body(12.5, color: muted),
        ),
        const SizedBox(height: 6),
        for (final e in list.take(open ? 32 : 5))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(children: [
              Avatar(url: text(e['avatar']), name: text(e['name']) ?? '?', size: 28, square: e['family'] == true),
              const SizedBox(width: 10),
              Expanded(child: FitText(text(e['name']) ?? '', style: body(13.5, weight: FontWeight.w600))),
              if (votes[e['id']] != null) Text('${votes[e['id']]}', style: body(13, weight: FontWeight.w700, color: muted)),
              if (open && e['id'] != myEntry) ...[
                const SizedBox(width: 8),
                mvp['mine'] == e['id']
                    ? Icon(LucideIcons.check, size: 18, color: primary)
                    : GhostButton(label: tr('Голос'), compact: true, expand: false, onPressed: () => _vote(context, e['id'])),
              ],
            ]),
          ),
      ]),
    );
  }
}

/// Сторінка гравця турніру: матчі, перемоги й поразки, MVP і його моменти.
class TournamentPlayerScreen extends StatelessWidget {
  const TournamentPlayerScreen({required this.tournamentId, required this.entryId, super.key});
  final int tournamentId;
  final int entryId;

  static String _stage(Map<String, dynamic> m) => switch (m['stage']) {
    'lower' => tr('Нижня сітка · раунд {n}', {'n': '${m['round']}'}),
    'final' => tr('Гранд-фінал'),
    'swiss' => tr('Швейцарка · раунд {n}', {'n': '${m['round']}'}),
    'group' => tr('Група {letter} · тур {n}', {'letter': String.fromCharCode(64 + ((m['group'] as num?)?.toInt() ?? 1)), 'n': '${m['round']}'}),
    _ => tr('Сітка · раунд {n}', {'n': '${m['round']}'}),
  };

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'tournament_player', like: SkeletonLike.stats,
      load: () => api.get(Api.site('/tournaments/$tournamentId/players/$entryId')),
      builder: (data, reload) {
        final t = mapOf(data['tournament']);
        final entry = mapOf(data['entry']);
        final stats = mapOf(data['stats']);
        final mvp = data['mvp'] is Map ? mapOf(data['mvp']) : null;
        final matches = maps(data['matches']);
        final moments = maps(data['moments']);
        return ScreenScroll(onRefresh: reload, children: [
          Row(children: [
            RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/tournaments/$tournamentId')),
            const SizedBox(width: 10),
            Expanded(child: FitText(text(t['title']) ?? '', style: body(14, color: muted))),
          ]),
          const SizedBox(height: 14),
          Glass(
            padding: const EdgeInsets.all(16),
            child: Column(children: [
              Avatar(url: text(entry['avatar']), name: text(entry['name']) ?? '?', size: 64, square: entry['family'] == true),
              const SizedBox(height: 10),
              FitText(text(entry['name']) ?? '', style: display(22)),
              const SizedBox(height: 6),
              Wrap(spacing: 6, alignment: WrapAlignment.center, children: [
                if (stats['champion'] == true) Chip(avatar: Icon(LucideIcons.trophy, size: 14, color: primary), label: Text(tr('Переможець турніру'))),
                if (mvp?['is_mvp'] == true) Chip(avatar: Icon(LucideIcons.crown, size: 14, color: gold), label: const Text('MVP')),
              ]),
              const SizedBox(height: 10),
              Row(children: [
                for (final (label, value) in [(tr('Матчів'), stats['played']), (tr('Перемог'), stats['wins']), (tr('Поразок'), stats['losses'])])
                  Expanded(
                    child: Column(children: [
                      Text('${value ?? 0}', style: display(20)),
                      Text(label, style: body(11.5, color: muted)),
                    ]),
                  ),
              ]),
            ]),
          ),
          if (mvp != null) ...[
            const SizedBox(height: 10),
            Glass(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                Icon(LucideIcons.crown, size: 18, color: gold),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    mvp['open'] == true ? tr('Голосування за MVP триває · голосів: {n}', {'n': '${mvp['votes']}'}) : tr('Голосів за MVP: {n}', {'n': '${mvp['votes']}'}),
                    style: body(13),
                  ),
                ),
                if (mvp['can_vote'] == true)
                  mvp['mine'] == true
                      ? Text(tr('Ваш MVP'), style: body(13, weight: FontWeight.w700, color: primary))
                      : GhostButton(
                          label: tr('Голосувати за MVP'),
                          compact: true,
                          expand: false,
                          onPressed: () async {
                            if (await attempt(context, () => api.post(Api.site('/tournaments/$tournamentId/mvp'), {'entry_id': entryId}), success: tr('Голос за MVP враховано.'))) await reload();
                          },
                        ),
              ]),
            ),
          ],
          SectionLabel(tr('Матчі')),
          if (matches.isEmpty)
            QuietEmpty(icon: LucideIcons.swords, text: tr('Матчі з’являться, коли турнір почнеться.'))
          else
            for (final m in matches)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Glass(
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(_stage(m), style: body(11.5, color: muted)),
                        FitText(m['opponent'] is Map ? tr('проти {name}', {'name': text(mapOf(m['opponent'])['name']) ?? ''}) : tr('без суперника'), style: body(14, weight: FontWeight.w600)),
                      ]),
                    ),
                    if (text(m['score']) != null) Padding(padding: const EdgeInsets.only(right: 8), child: Text(text(m['score'])!, style: body(14, weight: FontWeight.w800))),
                    Text(
                      switch (m['result']) {
                        'win' => tr('Перемога'),
                        'loss' => tr('Поразка'),
                        'bye' => tr('Вільний прохід'),
                        'live' => tr('Наживо'),
                        _ => tr('Попереду'),
                      },
                      style: body(12, weight: FontWeight.w700, color: switch (m['result']) {
                        'win' => green,
                        'loss' => danger,
                        'live' => danger,
                        _ => muted,
                      }),
                    ),
                  ]),
                ),
              ),
          if (moments.isNotEmpty) ...[
            SectionLabel(tr('Моменти турніру')),
            for (final m in moments) _MomentRow(moment: m),
          ],
        ]);
      },
    );
  }
}
