import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'admin.dart' show CountPill;
import 'api.dart';
import 'i18n.dart';
import 'shell.dart' show appPathFor;
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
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

class _LeadershipCardState extends SafeState<LeadershipCard> {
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
        kind == 'family' ? tr('Подайте заявку: RP-нік і Static ID з гри') : tr('Подайте заявку й скажіть кілька слів про себе'),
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

class _LeaderScreenState extends SafeState<LeaderScreen> {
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
          Segmented(
            scroll: true,
            options: [
              for (final g in groups)
                SegmentOption(
                  _key(g),
                  text(g['name']) ?? '',
                  leading: Avatar(name: text(g['name']) ?? '', url: text(g['image']), size: 24, square: true),
                  count: intOf(g['waiting']) == 0 ? null : intOf(g['waiting']),
                ),
            ],
            selected: _key(group),
            onSelect: (k) => setState(() => chosen = k),
          ),
          const SizedBox(height: 12),
        ],
        Swap(id: _key(group), child: LeaderDesk(group: group, reload: reload)),
      ]);
    },
  );
}

/// Одна група: спершу підсумок із чотирьох чисел, далі картки лише тих справ, які справді є.
class LeaderDesk extends StatefulWidget {
  const LeaderDesk({required this.group, required this.reload, super.key});
  final Map<String, dynamic> group;
  final Future<void> Function() reload;

  @override
  State<LeaderDesk> createState() => _LeaderDeskState();
}

class _LeaderDeskState extends SafeState<LeaderDesk> {
  final spots = {for (final k in const ['requests', 'queue', 'events', 'away']) k: GlobalKey()};

  Map<String, dynamic> get group => widget.group;
  String get base => '/leader/${group['kind']}/${group['id']}';
  String get href => text(group['href']) ?? '/';

  Future<void> _do(Future<dynamic> Function(Api api) call) async {
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => call(api))) await widget.reload();
  }

  void _open(dynamic path) => context.push(appPathFor(text(path) ?? href));

  void _jump(String key) {
    final spot = spots[key]!.currentContext;
    if (spot == null) return;
    Scrollable.ensureVisible(
      spot,
      // Не під шапку: картка стає трохи нижче верху.
      alignment: 0.2,
      duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 360),
      curve: Curves.easeOutCubic,
    );
  }

  String _queue(String key) => switch (key) {
    'reports' => tr('Звіти учасників'),
    'cashouts' => tr('Запити на виплату'),
    'tasks' => tr('Прострочені справи'),
    'contributions' => tr('Внески в скарбницю'),
    _ => tr('Записи на перевірку'),
  };

  Widget _block(String key, IconData icon, String title, int count, List<Widget> rows) => Padding(
    key: spots[key],
    padding: const EdgeInsets.only(top: 12),
    child: Glass(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(icon, size: 18, color: soft),
          const SizedBox(width: 9),
          Expanded(child: Text(title, style: display(16))),
          CountPill(count),
        ]),
        const SizedBox(height: 4),
        for (final (i, row) in rows.indexed) ...[if (i > 0) Divider(height: 1, color: line), row],
      ]),
    ),
  );

  Widget _row({required Widget leading, required String title, String? note, Widget? trailing, VoidCallback? onTap}) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(12),
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Row(children: [
        leading,
        const SizedBox(width: 12),
        Expanded(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
            if (note != null && note.isNotEmpty) Text(note, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: muted)),
          ]),
        ),
        if (trailing != null) ...[const SizedBox(width: 8), trailing],
      ]),
    ),
  );

  Widget _request(Map<String, dynamic> r) {
    final user = mapOf(r['user']);
    void answer(bool accept) => unawaited(_do((api) => api.post(Api.site('$base/people/${user['id']}'), {'accept': accept})));
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _row(leading: _person(user), title: text(r['nickname']) ?? text(user['name']) ?? '', note: _stamp(r['at']), onTap: () => context.push('/u/${user['username']}')),
        if (text(r['note']) case final note?) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(note, style: body(13.5, color: soft).copyWith(height: 1.35))),
        for (final a in maps(r['answers']))
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Text.rich(TextSpan(children: [
              TextSpan(text: '${a['question']}\n', style: body(12.5, color: muted)),
              TextSpan(text: '${a['answer']}', style: body(13.5, color: soft)),
            ])),
          ),
        const SizedBox(height: 4),
        Row(children: [
          Expanded(child: PrimaryButton(label: tr('Прийняти'), icon: LucideIcons.check, compact: true, onPressed: () => answer(true))),
          const SizedBox(width: 8),
          Expanded(child: GhostButton(label: tr('Відхилити'), compact: true, onPressed: () => answer(false))),
        ]),
      ]),
    );
  }

  Future<void> _addBlocked() async {
    final nick = await askText(context, tr('Кого більше не приймати?'), hint: tr('Нік'), action: tr('Додати'));
    if (nick == null || nick.trim().isEmpty || !mounted) return;
    await _do((api) => api.post(Api.site('$base/blocks'), {'username': nick.trim().replaceFirst('@', '')}));
  }

  /// Чорний список потрібен рідко, тож живе в шторці, а не розтягує панель.
  Future<void> _blacklist(List<Map<String, dynamic>> people) async {
    final picked = await showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Чорний список'),
      subtitle: people.isEmpty ? tr('Порожньо: приймати можна всіх') : null,
      builder: (sheet) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final p in people)
            _row(leading: _person(p), title: text(p['name']) ?? '', trailing: GhostButton(label: tr('Прибрати'), expand: false, compact: true, onPressed: () => Navigator.pop(sheet, p))),
          const SizedBox(height: 10),
          PrimaryButton(label: tr('Додати людину'), icon: LucideIcons.plus, onPressed: () => Navigator.pop(sheet, const <String, dynamic>{})),
        ]),
      ),
    );
    if (picked == null || !mounted) return;
    if (picked.isEmpty) return _addBlocked();
    await _do((api) => api.delete(Api.site('$base/blocks/${picked['id']}')));
  }

  @override
  Widget build(BuildContext context) {
    final queue = [for (final q in maps(group['queue'])) if (intOf(q['count']) > 0) q];
    final events = maps(group['events']), away = maps(group['away']), requests = maps(group['requests']);
    final blocked = group['blocked'] is List ? maps(group['blocked']) : null;
    final checks = queue.fold(0, (sum, q) => sum + intOf(q['count']));
    final asks = intOf(group['requests_total']), asleep = intOf(group['away_total']), tasks = asks + checks;
    final kind = switch ('${group['kind']}') {
      'family' => tr('Сім’я'),
      'clan' => tr('Клан'),
      _ => tr('Спільнота'),
    };
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      LeadershipCard(state: group['leadership'], onChanged: widget.reload, link: false),
      Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          InkWell(
            onTap: () => _open(href),
            borderRadius: BorderRadius.circular(16),
            child: Row(children: [
              Avatar(name: text(group['name']) ?? '', url: text(group['image']), size: 56, square: true),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(group['name']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: display(18)),
                  const SizedBox(height: 3),
                  Text('$kind · ${tr('{n} учасників', {'n': group['members_count']})}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: muted)),
                ]),
              ),
              Icon(LucideIcons.chevronRight, size: 20, color: muted),
            ]),
          ),
          const SizedBox(height: 14),
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 6, children: [
              _Stat(icon: LucideIcons.userPlus, label: tr('Заявки'), value: asks, hot: true, onTap: () => _jump('requests')),
              _Stat(icon: LucideIcons.clipboardCheck, label: tr('Перевірка'), value: checks, hot: true, onTap: () => _jump('queue')),
              _Stat(icon: LucideIcons.calendarDays, label: tr('Події'), value: events.length, onTap: () => _jump('events')),
              _Stat(icon: LucideIcons.moon, label: tr('Сплять'), value: asleep, onTap: () => _jump('away')),
            ]),
          ),
          const SizedBox(height: 12),
          Row(children: [
            Icon(tasks == 0 ? LucideIcons.circleCheck : LucideIcons.inbox, size: 16, color: tasks == 0 ? green : gold),
            const SizedBox(width: 8),
            Expanded(child: Text(tasks == 0 ? tr('Усе зроблено, нових справ немає') : tr('Чекає вашого рішення: {n}', {'n': tasks}), style: body(13, color: soft))),
          ]),
        ]),
      ),
      if (requests.isNotEmpty) _block('requests', LucideIcons.userPlus, tr('Заявки'), asks, [for (final r in requests) _request(r)]),
      if (queue.isNotEmpty)
        _block('queue', LucideIcons.clipboardCheck, tr('Чекає перевірки'), checks, [
          for (final q in queue)
            _row(
              leading: Icon(LucideIcons.fileClock, size: 20, color: muted),
              title: _queue('${q['key']}'),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [Text('${q['count']}', style: display(16)), const SizedBox(width: 4), Icon(LucideIcons.chevronRight, size: 18, color: muted)]),
              onTap: () => _open(q['href']),
            ),
        ]),
      if (events.isNotEmpty)
        _block('events', LucideIcons.calendarDays, tr('Найближчі події'), events.length, [
          for (final e in events) _row(leading: _DateTile(e['starts_at']), title: text(e['title']) ?? '', note: _stamp(e['starts_at']), onTap: () => _open(e['href'])),
        ]),
      if (away.isNotEmpty)
        _block('away', LucideIcons.moon, tr('Давно не заходили'), asleep, [
          for (final a in away)
            _row(
              leading: _person(mapOf(a['user'])),
              title: text(mapOf(a['user'])['name']) ?? '',
              note: a['days'] == null ? tr('ще не заходить на сайт') : tr('{n} дн. без входу', {'n': a['days']}),
              trailing: GhostButton(label: tr('Нагадати'), expand: false, compact: true, onPressed: () => _do((api) => api.post(Api.site('$base/people/${mapOf(a['user'])['id']}/nudge')))),
            ),
        ]),
      const SizedBox(height: 12),
      MenuGroup(children: [
        MenuTile(icon: LucideIcons.usersRound, label: tr('Учасники'), hint: tr('{n} учасників', {'n': group['members_count']}), chevron: true, onTap: () => _open(group['members_href'])),
        if (blocked != null)
          MenuTile(
            icon: LucideIcons.ban,
            label: tr('Чорний список'),
            hint: blocked.isEmpty ? tr('Порожньо: приймати можна всіх') : '${blocked.length}',
            chevron: true,
            onTap: () => _blacklist(blocked),
          ),
      ]),
    ]);
  }
}

/// Число панелі: є справи — підсвічене, дотик веде до картки нижче.
class _Stat extends StatelessWidget {
  const _Stat({required this.icon, required this.label, required this.value, required this.onTap, this.hot = false});
  final IconData icon;
  final String label;
  final int value;
  final bool hot;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final lit = hot && value > 0;
    return Expanded(
      child: Semantics(
        button: value > 0,
        label: '$label: $value',
        excludeSemantics: true,
        child: Material(
          color: lit ? gold.withValues(alpha: palette.isLight ? 0.22 : 0.2) : raised,
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: value > 0 ? onTap : null,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(icon, size: 17, color: value > 0 ? ink : muted),
                const SizedBox(height: 5),
                Text(value > 99 ? '99+' : '$value', style: display(19, color: value > 0 ? ink : muted)),
                const SizedBox(height: 2),
                FittedBox(fit: BoxFit.scaleDown, child: Text(label, style: body(11.5, color: value > 0 ? soft : muted))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _DateTile extends StatelessWidget {
  const _DateTile(this.iso);
  final dynamic iso;

  @override
  Widget build(BuildContext context) => Container(
    width: 38,
    height: 38,
    alignment: Alignment.center,
    decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(11)),
    child: Text('${DateTime.tryParse('${iso ?? ''}')?.toLocal().day ?? ''}', style: display(16)),
  );
}
