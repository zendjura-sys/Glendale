import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Панель лідера й зміна лідера: те саме для сім’ї, клану та спільноти, що й на сайті.

String _two(int v) => v.toString().padLeft(2, '0');

String _date(dynamic iso) {
  final t = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  return t == null ? '' : '${_two(t.day)}.${_two(t.month)}.${t.year}';
}

String _stamp(dynamic iso) {
  final t = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  return t == null ? '' : '${_two(t.day)}.${_two(t.month)} ${_two(t.hour)}:${_two(t.minute)}';
}

Widget _person(Map<String, dynamic> user, {double size = 38}) => Avatar(name: text(user['name']) ?? '', url: text(user['avatar_url']), size: size);

/// Пропозиція лідерства, прохання замінити зниклого лідера або вхід до панелі керівництва.
class LeadershipCard extends StatefulWidget {
  const LeadershipCard({required this.state, required this.onChanged, this.link = true, super.key});
  final dynamic state;
  final Future<void> Function() onChanged;
  final bool link;

  @override
  State<LeadershipCard> createState() => _LeadershipCardState();
}

class _LeadershipCardState extends State<LeadershipCard> {
  bool busy = false;

  Future<void> _send(String path) async {
    if (busy) return;
    setState(() => busy = true);
    await attempt(context, () => AppScope.read(context).session.api.post(Api.site(path)));
    if (!mounted) return;
    setState(() => busy = false);
    await widget.onChanged();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.state is! Map) return const SizedBox.shrink();
    final s = mapOf(widget.state);
    final request = s['request'] is Map ? mapOf(s['request']) : null;
    if (request == null && s['can_claim'] != true) {
      if (!widget.link || s['panel'] != true) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: GhostButton(label: tr('Панель лідера'), icon: LucideIcons.layoutDashboard, onPressed: () => context.push('/leader')),
      );
    }
    final user = mapOf(request?['user']);
    final name = text(user['name']) ?? '';
    final date = _date(request?['due_at']);
    final leader = s['is_leader'] == true;
    final mine = request?['mine'] == true;
    final offer = request?['type'] == 'offer';
    final (String title, String note) = request == null
        ? (tr('Лідера давно не було'), tr('Лідер не заходив понад 30 днів. Ви можете попросити лідерство: він отримає лист і матиме 7 днів, щоб повернутися.'))
        : offer
        ? mine
              ? (tr('Вам пропонують стати лідером'), tr('Якщо погодитеся, ви керуватимете всім: складом, правами й налаштуваннями. Відповісти можна до {date}.', {'date': date}))
              : (tr('Лідерство запропоновано: {name}', {'name': name}), tr('Поки людина не погодиться, лідер — ви. Пропозиція діє до {date}.', {'date': date}))
        : leader
        ? (tr('{name} просить замінити вас', {'name': name}), tr('Вас довго не було. Ви повернулися, тож лідерство лишається за вами — підтвердьте це кнопкою.'))
        : (tr('{name} просить лідерство', {'name': name}), tr('Лідер давно не заходив. Якщо він не повернеться до {date}, лідер зміниться.', {'date': date}));

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (request == null) Icon(LucideIcons.crown, size: 24, color: gold) else _person(user),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: display(15.5)),
                const SizedBox(height: 4),
                Text(note, style: body(13, color: muted).copyWith(height: 1.4)),
              ]),
            ),
          ]),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (request == null) PrimaryButton(label: tr('Попросити лідерство'), expand: false, compact: true, busy: busy, onPressed: () => _send('/leader/${s['kind']}/${s['id']}/claim')),
            if (offer && mine) ...[
              PrimaryButton(label: tr('Стати лідером'), expand: false, compact: true, busy: busy, onPressed: () => _send('/leader/requests/${request!['id']}/accept')),
              GhostButton(label: tr('Відмовитися'), expand: false, compact: true, onPressed: () => _send('/leader/requests/${request!['id']}/decline')),
            ],
            if (request != null && !offer && leader) PrimaryButton(label: tr('Залишаюся лідером'), expand: false, compact: true, busy: busy, onPressed: () => _send('/leader/requests/${request['id']}/cancel')),
            if (request != null && ((offer && leader) || (!offer && mine))) GhostButton(label: tr('Скасувати'), expand: false, compact: true, onPressed: () => _send('/leader/requests/${request['id']}/cancel')),
          ]),
        ]),
      ),
    );
  }
}

/// «Як вступити» — для того, хто ще не в складі.
class JoinGuide extends StatelessWidget {
  const JoinGuide({required this.kind, required this.mode, super.key});
  final String kind;

  /// open — одразу, closed — лише за запрошенням, інакше — заявка.
  final String mode;

  @override
  Widget build(BuildContext context) {
    final about = switch (kind) {
      'family' => tr('Сім’я — команда гравців одного GTA-сервера: спільні події, звіти, банк і чат.'),
      'clan' => tr('Клан — команда гравців однієї гри: збори, матчі, внески й спільний чат.'),
      _ => tr('Спільнота — люди зі спільним інтересом: записи, канали, голос і події.'),
    };
    final steps = switch (mode) {
      'closed' => [tr('Набір зараз закрито: попросіть запрошення в керівництва'), tr('Відкрийте посилання-запрошення — і ви в складі')],
      'open' => [tr('Натисніть «Вступити» — приймають одразу'), tr('Привітайтеся в чаті й загляньте в події')],
      _ => [
        kind == 'family' ? tr('Подайте заявку: RP-нікнейм і Static ID з гри') : tr('Подайте заявку й скажіть кілька слів про себе'),
        tr('Керівництво розгляне її — відповідь прийде у сповіщення'),
      ],
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('Як вступити'), style: display(15.5)),
          const SizedBox(height: 4),
          Text(about, style: body(13, color: muted).copyWith(height: 1.4)),
          for (final (i, step) in steps.indexed)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 24, child: Text('${i + 1}', style: display(15))),
                Expanded(child: Text(step, style: body(13.5).copyWith(height: 1.35))),
              ]),
            ),
        ]),
      ),
    );
  }
}

class LeaderScreen extends StatefulWidget {
  const LeaderScreen({super.key});

  @override
  State<LeaderScreen> createState() => _LeaderScreenState();
}

class _LeaderScreenState extends State<LeaderScreen> {
  String? chosen;

  String _key(Map<String, dynamic> g) => '${g['kind']}-${g['id']}';

  @override
  Widget build(BuildContext context) => Remote(id: 'leader', like: SkeletonLike.listing,
    load: () async => mapOf(await AppScope.read(context).session.api.get(Api.site('/leader'))),
    builder: (data, reload) {
      final groups = maps(data['groups']);
      if (groups.isEmpty) {
        return ScreenScroll(onRefresh: reload, children: [
          EmptyState(icon: LucideIcons.usersRound, title: tr('Ви ще нічим не керуєте'), text: tr('Створіть сім’ю, клан чи спільноту — і тут з’являться заявки, події та справи.')),
        ]);
      }
      final group = groups.firstWhere((g) => _key(g) == chosen, orElse: () => groups.first);
      return ScreenScroll(onRefresh: reload, children: [
        if (groups.length > 1) ...[
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Segmented(
              options: [for (final g in groups) SegmentOption(_key(g), text(g['name']) ?? '', count: intOf(g['waiting']) == 0 ? null : intOf(g['waiting']))],
              selected: _key(group),
              onSelect: (k) => setState(() => chosen = k),
            ),
          ),
          const SizedBox(height: 12),
        ],
        LeaderDesk(key: ValueKey(_key(group)), group: group, reload: reload),
      ]);
    },
  );
}

/// Одна група: заявки, перевірка, події, хто давно не заходив, чорний список.
class LeaderDesk extends StatelessWidget {
  const LeaderDesk({required this.group, required this.reload, super.key});
  final Map<String, dynamic> group;
  final Future<void> Function() reload;

  Future<void> _do(BuildContext context, Future<dynamic> Function(Api api) call) async {
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => call(api))) await reload();
  }

  Widget _block(IconData icon, String title, int? count, String empty, List<Widget> rows, {Widget? footer}) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(title, icon: icon, trailing: count == null || count == 0 ? null : '$count'),
        if (rows.isEmpty) Text(empty, style: body(13, color: muted)) else ...rows,
        ?footer,
      ]),
    ),
  );

  String _queue(String key) => switch (key) {
    'reports' => tr('Звіти учасників'),
    'cashouts' => tr('Запити на виплату'),
    'contributions' => tr('Внески в скарбницю'),
    _ => tr('Записи на перевірку'),
  };

  @override
  Widget build(BuildContext context) {
    final base = '/leader/${group['kind']}/${group['id']}';
    final href = text(group['href']) ?? '/';
    final queue = [for (final q in maps(group['queue'])) if (intOf(q['count']) > 0) q];
    final blocked = group['blocked'] is List ? maps(group['blocked']) : null;
    return Column(children: [
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Glass(
          onTap: () => context.push(href),
          child: Row(children: [
            Avatar(name: text(group['name']) ?? '', url: text(group['image']), size: 46, square: true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(group['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: display(16)),
                Text(tr('{n} учасників', {'n': group['members_count']}), style: body(12.5, color: muted)),
              ]),
            ),
            Icon(LucideIcons.chevronRight, size: 18, color: muted),
          ]),
        ),
      ),
      LeadershipCard(state: group['leadership'], onChanged: reload, link: false),
      _block(LucideIcons.userPlus, tr('Заявки'), intOf(group['requests_total']), tr('Нових заявок немає'), [
        for (final r in maps(group['requests']))
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              InkWell(
                onTap: () => context.push('/u/${mapOf(r['user'])['username']}'),
                child: Row(children: [
                  _person(mapOf(r['user'])),
                  const SizedBox(width: 10),
                  Expanded(child: Text(text(r['nickname']) ?? text(mapOf(r['user'])['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600))),
                  Text(_stamp(r['at']), style: body(12, color: muted)),
                ]),
              ),
              if (text(r['note']) != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(text(r['note'])!, style: body(13, color: soft))),
              for (final a in maps(r['answers'])) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${a['question']} — ${a['answer']}', style: body(13, color: soft))),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: PrimaryButton(label: tr('Прийняти'), compact: true, onPressed: () => _do(context, (api) => api.post(Api.site('$base/people/${mapOf(r['user'])['id']}'), {'accept': true})))),
                const SizedBox(width: 8),
                Expanded(child: GhostButton(label: tr('Відхилити'), compact: true, onPressed: () => _do(context, (api) => api.post(Api.site('$base/people/${mapOf(r['user'])['id']}'), {'accept': false})))),
              ]),
            ]),
          ),
      ]),
      _block(LucideIcons.clipboardCheck, tr('Чекає перевірки'), null, tr('Усе перевірено'), [
        for (final q in queue)
          InkWell(
            onTap: () => context.push(href),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: Row(children: [
                Expanded(child: Text(_queue('${q['key']}'), style: body(14))),
                Text('${q['count']}', style: display(16)),
                Icon(LucideIcons.chevronRight, size: 18, color: muted),
              ]),
            ),
          ),
      ]),
      _block(LucideIcons.calendarDays, tr('Найближчі події'), null, tr('Подій не заплановано'), [
        for (final e in maps(group['events']))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(children: [
              Expanded(child: Text(text(e['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14))),
              const SizedBox(width: 8),
              Text(_stamp(e['starts_at']), style: body(12.5, color: muted)),
            ]),
          ),
      ]),
      _block(LucideIcons.bellRing, tr('Давно не заходили'), intOf(group['away_total']), tr('Усі на зв’язку'), [
        for (final a in maps(group['away']))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(children: [
              _person(mapOf(a['user'])),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(mapOf(a['user'])['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
                  Text(a['days'] == null ? tr('ще не заходить на сайт') : tr('{n} дн. без входу', {'n': a['days']}), style: body(12, color: muted)),
                ]),
              ),
              GhostButton(label: tr('Нагадати'), expand: false, compact: true, onPressed: () => _do(context, (api) => api.post(Api.site('$base/people/${mapOf(a['user'])['id']}/nudge')))),
            ]),
          ),
      ]),
      if (blocked != null)
        _block(LucideIcons.ban, tr('Чорний список'), blocked.length, tr('Порожньо: приймати можна всіх'), [
          for (final p in blocked)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Row(children: [
                _person(p),
                const SizedBox(width: 10),
                Expanded(child: Text(text(p['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14))),
                GhostButton(label: tr('Прибрати'), expand: false, compact: true, onPressed: () => _do(context, (api) => api.delete(Api.site('$base/blocks/${p['id']}')))),
              ]),
            ),
        ], footer: Padding(
          padding: const EdgeInsets.only(top: 10),
          child: GhostButton(
            label: tr('Додати людину'),
            icon: LucideIcons.plus,
            onPressed: () async {
              final nick = await askText(context, tr('Кого більше не приймати?'), hint: tr('Нік'), action: tr('Додати'));
              if (nick == null || nick.trim().isEmpty || !context.mounted) return;
              await _do(context, (api) => api.post(Api.site('$base/blocks'), {'username': nick.trim().replaceFirst('@', '')}));
            },
          ),
        )),
    ]);
  }
}
