import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'family_tabs.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';
import 'ui/big_text.dart';

/// Вкладки сім’ї, як на сайті: «Статут», «Вікі», «Союзи й війни», «Історія».
/// Дані — ті самі props, що віддає сайт через міст (/api/v1/site/f/{slug}/…).

class CharterTab extends StatelessWidget {
  const CharterTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  Widget build(BuildContext context) {
    final text0 = text(ctx.data['text']);
    final quiz = maps(ctx.data['quiz']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Статут сім’ї'), icon: LucideIcons.scale),
        const SizedBox(height: 10),
        if (text0 == null)
          QuietEmpty(icon: LucideIcons.scale, text: tr('Лідер ще не написав статут'))
        else
          Text(text0, style: body(14, color: fg.withValues(alpha: 0.86)).copyWith(height: 1.5)),
        if (quiz.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text(tr('Перед заявкою кандидат проходить тест за статутом: {n} питань, потрібно {pass}% правильних.', {'n': quiz.length, 'pass': intOf(ctx.data['pass'])}), style: body(12, color: muted)),
        ],
        if (ctx.data['edit'] != null) ...[
          const SizedBox(height: 12),
          Text(tr('Редагувати статут і тест можна на сайті: Сім’я → Статут.'), style: body(12, color: muted)),
        ],
        if (maps(ctx.data['versions']).isNotEmpty) ...[
          const SizedBox(height: 16),
          CardTitle(tr('Історія версій'), icon: LucideIcons.history),
          const SizedBox(height: 6),
          for (final v in maps(ctx.data['versions']))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(text(v['author']) ?? tr('Без автора'), style: body(13, weight: FontWeight.w600)),
                    Text(
                      [if (text(v['at']) != null) ago(text(v['at'])!), tr('{n} знаків', {'n': intOf(v['chars'])}), if (text(v['note']) != null) tr(text(v['note'])!)].join(' · '),
                      style: body(11, color: muted),
                    ),
                  ]),
                ),
                if (v['current'] == true)
                  Pill(label: tr('Чинна'), color: green)
                else
                  TextButton(onPressed: () => _restore(context, v), child: Text(tr('Відновити'))),
              ]),
            ),
        ],
      ]),
    );
  }

  Future<void> _restore(BuildContext context, Map<String, dynamic> v) async {
    final ok = await confirm(context, tr('Відновити цю версію?'), text: tr('Повернути статут до цієї версії? Чинний текст лишиться в історії.'), action: tr('Відновити'));
    if (!ok || !context.mounted) return;
    await ctx.act(context, () => ctx.api.post(ctx.path('settings/charter/versions/${intOf(v['id'])}/restore'), {}));
  }
}

class WikiTab extends StatelessWidget {
  const WikiTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _edit(BuildContext context, Map<String, dynamic>? page) async {
    final title = TextEditingController(text: text(page?['title']) ?? '');
    final bodyText = TextEditingController(text: text(page?['body']) ?? '');
    Future<bool> send() async {
      if (!filled(context, {tr('Назва'): title})) return false;
      return ctx.act(context, () => ctx.api.post(ctx.path('wiki'), {'slug': text(page?['slug']) ?? '', 'title': title.text.trim(), 'body': bodyText.text}));
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: page == null ? tr('Нова сторінка') : tr('Редагувати'),
      builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        GcField(controller: title, label: tr('Назва сторінки')),
        const SizedBox(height: 10),
        GcField(controller: bodyText, label: tr('Текст сторінки'), maxLines: 10, minLines: 5),
        const SizedBox(height: 12),
        SendButton(label: tr('Зберегти'), send: send),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pages = maps(ctx.data['pages']);
    final page = ctx.data['page'] is Map ? mapOf(ctx.data['page']) : null;
    final canEdit = ctx.data['can_edit'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (pages.isNotEmpty)
        SizedBox(
          height: grow(context, 40),
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final p in pages)
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: GestureDetector(
                  onTap: () => ctx.reload(extra: {'page': text(p['slug']) ?? ''}),
                  child: Pill(label: text(p['title']) ?? '', color: text(p['slug']) == text(page?['slug']) ? primary : muted),
                ),
              ),
          ]),
        ),
      const SizedBox(height: 8),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: CardTitle(text(page?['title']) ?? tr('Вікі сім’ї'), icon: LucideIcons.bookOpen)),
            if (canEdit) RoundIcon(icon: LucideIcons.plus, onTap: () => _edit(context, null)),
            if (canEdit && page != null) ...[const SizedBox(width: 6), RoundIcon(icon: LucideIcons.pencil, onTap: () => _edit(context, page))],
            if (ctx.allowed('settings.manage') && page != null) ...[
              const SizedBox(width: 6),
              RoundIcon(
                icon: LucideIcons.trash2,
                onTap: () async {
                  if (!await confirm(context, tr('Видалити сторінку «{title}»?', {'title': page['title']}), action: tr('Видалити'), danger: true) || !context.mounted) return;
                  await ctx.act(context, () => ctx.api.delete(ctx.path('wiki/${page['slug']}')));
                },
              ),
            ],
          ]),
          const SizedBox(height: 10),
          if (page == null)
            QuietEmpty(icon: LucideIcons.bookOpen, text: tr('Тут будуть гайди сім’ї: як подавати звіти, правила складу, корисні посилання.'))
          else
            Text(text(page['body']) ?? tr('Сторінка порожня.'), style: body(14, color: fg.withValues(alpha: 0.86)).copyWith(height: 1.5)),
        ]),
      ),
    ]);
  }
}

class RelationsTab extends StatelessWidget {
  const RelationsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _propose(BuildContext context) async {
    final candidates = maps(ctx.data['candidates']);
    var type = 'alliance';
    int? other;
    final note = TextEditingController();
    Future<bool> send() async {
      return ctx.act(context, () => ctx.api.post(ctx.path('relations'), {'type': type, 'other_family_id': other, 'note': note.text.trim()}));
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Новий союз чи війна'),
      subtitle: tr('Лише сім’ї вашого сервера. Союз діє, коли друга сім’я прийме пропозицію; війна починається одразу.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Segmented(
            options: [SegmentOption('alliance', tr('Союз'), icon: LucideIcons.handshake), SegmentOption('war', tr('Війна'), icon: LucideIcons.swords)],
            selected: type,
            onSelect: (v) => setSheet(() => type = v),
          ),
          const SizedBox(height: 10),
          GlassDropdown<int>(
            value: other,
            hint: Text(tr('Сім’я вашого сервера…')),
            items: [for (final c in candidates) DropdownMenuItem(value: intOf(c['id']), child: Text('[${text(c['tag'])}] ${text(c['name'])}'))],
            onChanged: (v) => setSheet(() => other = v),
          ),
          const SizedBox(height: 10),
          GcField(controller: note, label: tr('Умови чи причина (необов’язково)')),
          const SizedBox(height: 12),
          SendButton(label: type == 'war' ? tr('Оголосити війну') : tr('Запропонувати союз'), send: other == null ? null : send),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final relations = maps(ctx.data['relations']);
    final canManage = ctx.data['can_manage'] == true;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: CardTitle(tr('Союзи й війни'), icon: LucideIcons.handshake)),
          if (canManage && maps(ctx.data['candidates']).isNotEmpty) GhostButton(label: tr('Нова'), icon: LucideIcons.plus, compact: true, expand: false, onPressed: () => _propose(context)),
        ]),
        const SizedBox(height: 8),
        if (relations.isEmpty) QuietEmpty(icon: LucideIcons.handshake, text: tr('Ні союзів, ні воєн — поки що мир.')),
        for (final r in relations)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(children: [
              Icon(r['type'] == 'war' ? LucideIcons.swords : LucideIcons.handshake, color: r['type'] == 'war' ? dangerSoft : green, size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${r['type'] == 'war' ? tr('Війна') : tr('Союз')} · [${text(mapOf(r['family'])['tag'])}] ${text(mapOf(r['family'])['name'])}', style: body(14, weight: FontWeight.w600)),
                  Text(
                    r['status'] == 'pending'
                        ? (r['incoming'] == true ? tr('Пропонують вам союз') : tr('Чекаємо на відповідь'))
                        : r['status'] == 'ended'
                            ? tr('Завершено')
                            : tr('З {date}', {'date': shortStamp(r['started_at'])}),
                    style: body(12, color: muted),
                  ),
                ]),
              ),
              if (canManage && r['incoming'] == true) ...[
                PrimaryButton(label: tr('Прийняти'), compact: true, expand: false, onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('relations/${r['id']}/respond'), {'accept': true}))),
                IconButton(tooltip: tr('Відхилити'), icon: NeonIcon(LucideIcons.x, color: muted), onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('relations/${r['id']}/respond'), {'accept': false}))),
              ] else if (canManage && r['status'] == 'active')
                GhostButton(
                  label: r['type'] == 'war' ? tr('Завершити війну') : tr('Розірвати союз'),
                  compact: true,
                  expand: false,
                  onPressed: () async {
                    if (await confirm(context, r['type'] == 'war' ? tr('Завершити війну?') : tr('Розірвати союз?'), danger: true) && context.mounted) {
                      await ctx.act(context, () => ctx.api.post(ctx.path('relations/${r['id']}/end')));
                    }
                  },
                ),
            ]),
          ),
      ]),
    );
  }
}

class HistoryTab extends StatelessWidget {
  const HistoryTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  Widget build(BuildContext context) {
    final achievements = maps(ctx.data['achievements']);
    final events = maps(ctx.data['events']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          CardTitle(tr('Досягнення'), icon: LucideIcons.trophy),
          const SizedBox(height: 8),
          for (final a in achievements)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 5),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Icon(a['done'] == true ? LucideIcons.award : LucideIcons.lock, size: 16, color: a['done'] == true ? gold : muted),
                  const SizedBox(width: 8),
                  Expanded(child: Text(tr(text(a['title']) ?? ''), style: body(13.5, weight: FontWeight.w600))),
                  Text('${intOf(a['progress']).clamp(0, intOf(a['target']))}/${intOf(a['target'])}', style: body(12, color: muted)),
                ]),
                const SizedBox(height: 4),
                LinearProgressIndicator(
                  value: intOf(a['target']) == 0 ? 0 : (intOf(a['progress']) / intOf(a['target'])).clamp(0, 1).toDouble(),
                  minHeight: 5,
                  borderRadius: BorderRadius.circular(9),
                  color: a['done'] == true ? gold : primary,
                  backgroundColor: fg.withValues(alpha: 0.08),
                ),
              ]),
            ),
        ]),
      ),
      const SizedBox(height: 10),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          CardTitle(tr('Шкала часу'), icon: LucideIcons.history),
          const SizedBox(height: 8),
          for (final e in events)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(e['kind'] == 'war' ? LucideIcons.swords : LucideIcons.flag, size: 16, color: primary),
                const SizedBox(width: 10),
                Expanded(child: Text(tr(text(e['text']) ?? ''), style: body(13.5))),
                Text(shortStamp(e['at']), style: body(12, color: muted)),
              ]),
            ),
        ]),
      ),
    ]);
  }
}


/// Сім’я → Голосування: рішення й вибори з кворумом (таємні чи відкриті).
class PollsTab extends StatelessWidget {
  const PollsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _create(BuildContext context) async {
    final question = TextEditingController();
    final options = [TextEditingController(), TextEditingController()];
    final candidates = maps(ctx.data['candidates']);
    final picked = <int>{};
    var election = false;
    var secret = false;
    var quorum = 50;
    var hours = 48;
    Future<bool> send() async {
      if (!filled(context, {tr('Питання'): question})) return false;
      return ctx.act(
        context,
        () => ctx.api.post(ctx.path('polls'), {
          'kind': election ? 'election' : 'decision',
          'question': question.text.trim(),
          'options': [for (final o in options) o.text.trim()],
          'candidates': picked.toList(),
          'secret': secret,
          'quorum': quorum,
          'min_rank': 1,
          'hours': hours,
        }),
      );
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Нове голосування'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          SegmentedButton<bool>(
            segments: [ButtonSegment(value: false, label: Text(tr('Рішення'))), ButtonSegment(value: true, label: Text(tr('Вибори')))],
            selected: {election},
            onSelectionChanged: (v) => set(() => election = v.first),
          ),
          const SizedBox(height: 10),
          GcField(controller: question, label: tr('Питання')),
          const SizedBox(height: 10),
          if (!election) ...[
            for (var i = 0; i < options.length; i++) ...[
              GcField(controller: options[i], label: tr('Варіант {n}', {'n': i + 1})),
              const SizedBox(height: 8),
            ],
            if (options.length < 10)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(onPressed: () => set(() => options.add(TextEditingController())), child: Text(tr('+ варіант'))),
              ),
          ] else
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final c in candidates)
                FilterChip(
                  label: Text(text(c['name']) ?? ''),
                  selected: picked.contains(intOf(c['id'])),
                  onSelected: (on) => set(() => on ? picked.add(intOf(c['id'])) : picked.remove(intOf(c['id']))),
                ),
            ]),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(
              child: GlassDropdown<int>(
                value: quorum,
                label: tr('Кворум'),
                items: [for (final n in [0, 25, 33, 50, 66, 75]) DropdownMenuItem(value: n, child: Text(n == 0 ? tr('без кворуму') : '$n%'))],
                onChanged: (v) => set(() => quorum = v ?? 50),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: GlassDropdown<int>(
                value: hours,
                label: tr('Триває'),
                items: [
                  DropdownMenuItem(value: 6, child: Text(tr('6 годин'))),
                  DropdownMenuItem(value: 24, child: Text(tr('добу'))),
                  DropdownMenuItem(value: 48, child: Text(tr('2 дні'))),
                  DropdownMenuItem(value: 168, child: Text(tr('тиждень'))),
                ],
                onChanged: (v) => set(() => hours = v ?? 48),
              ),
            ),
          ]),
          SwitchListTile(contentPadding: EdgeInsets.zero, value: secret, onChanged: (v) => set(() => secret = v), title: Text(tr('Таємне голосування'))),
          SendButton(label: tr('Почати голосування'), send: send),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final polls = maps(ctx.data['polls']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        child: Row(children: [
          Expanded(child: CardTitle(tr('Голосування'), icon: LucideIcons.vote)),
          if (ctx.allowed('polls.manage')) RoundIcon(icon: LucideIcons.plus, onTap: () => _create(context)),
        ]),
      ),
      if (polls.isEmpty) ...[
        const SizedBox(height: 10),
        Glass(child: QuietEmpty(icon: LucideIcons.vote, text: tr('Голосувань ще не було'))),
      ],
      for (final p in polls) ...[const SizedBox(height: 10), _PollCard(ctx: ctx, poll: p)],
    ]);
  }
}

class _PollCard extends StatelessWidget {
  const _PollCard({required this.ctx, required this.poll});
  final FamilyContext ctx;
  final Map<String, dynamic> poll;

  @override
  Widget build(BuildContext context) {
    final open = poll['open'] == true;
    final canVote = poll['can_vote'] == true;
    final voted = intOf(poll['voted']);
    final options = maps(poll['options']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(poll['secret'] == true ? LucideIcons.lock : LucideIcons.vote, size: 16, color: open ? primary : muted),
          const SizedBox(width: 8),
          Expanded(child: Text(text(poll['question']) ?? '', style: body(14.5, weight: FontWeight.w700))),
          if (open && ctx.allowed('polls.manage'))
            TextButton(onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('polls/${intOf(poll['id'])}/close'), {})), child: Text(tr('Завершити'))),
        ]),
        const SizedBox(height: 4),
        Text(
          [
            poll['kind'] == 'election' ? tr('Вибори') : tr('Рішення'),
            tr('кворум {n}%', {'n': intOf(poll['quorum'])}),
            tr('проголосували {a} з {b}', {'a': voted, 'b': intOf(poll['eligible'])}),
          ].join(' · '),
          style: body(11.5, color: muted),
        ),
        const SizedBox(height: 8),
        for (var i = 0; i < options.length; i++)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: canVote ? () => ctx.act(context, () => ctx.api.post(ctx.path('polls/${intOf(poll['id'])}/vote'), {'option': i})) : null,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: intOf(poll['my_vote'], -1) == i || intOf(poll['winner'], -1) == i ? activeGlass : raised,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(children: [
                  if (intOf(poll['my_vote'], -1) == i) ...[Icon(LucideIcons.check, size: 15, color: primary), const SizedBox(width: 6)],
                  Expanded(child: Text(text(options[i]['label']) ?? '', style: body(13.5))),
                  if (options[i]['count'] != null) Text('${intOf(options[i]['count'])}', style: body(12, color: muted)),
                ]),
              ),
            ),
          ),
        if (text(poll['summary']) != null) ...[
          const SizedBox(height: 6),
          Text(tr(text(poll['summary'])!), style: body(12.5, color: poll['winner'] != null ? green : muted)),
        ],
      ]),
    );
  }
}

/// «Майно»: машини, будинки, бізнеси сім’ї. Є лише в сім’ях на підключеному до GameCon сервері.
class AssetsTab extends StatelessWidget {
  const AssetsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  static const _icons = {'car': LucideIcons.car, 'house': LucideIcons.house, 'business': LucideIcons.building2};

  Future<void> _edit(BuildContext context, Map<String, dynamic>? asset) async {
    final kinds = mapOf(ctx.data['kinds']);
    final conditions = mapOf(ctx.data['conditions']);
    final members = maps(ctx.data['members']);
    final synced = asset?['from_server'] == true;
    final name = TextEditingController(text: text(asset?['name']) ?? '');
    final details = TextEditingController(text: text(asset?['details']) ?? '');
    final note = TextEditingController(text: text(asset?['note']) ?? '');
    var kind = text(asset?['kind']) ?? 'car';
    var condition = text(asset?['condition']) ?? 'good';
    int? owner = asset?['owner'] == null ? null : intOf(mapOf(asset!['owner'])['id']);
    Future<bool> send() async {
      if (!synced && !filled(context, {tr('Назва'): name})) return false;
      final payload = {
        'kind': kind,
        'name': name.text.trim(),
        'details': details.text.trim(),
        'condition': condition,
        'note': note.text.trim(),
        'owner_member_id': owner,
      };
      return ctx.act(context, () => asset == null ? ctx.api.post(ctx.path('assets'), payload) : ctx.api.patch(ctx.path('assets/${intOf(asset['id'])}'), payload));
    }

    final remove = false == await showGcSheet<bool>(
      context,
      form: true,
      title: asset == null ? tr('Нове майно') : tr('Редагувати майно'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          if (synced) ...[
            Text(tr('Назву й тип цього майна передає сервер. Тут можна закріпити його за людиною, змінити стан і примітку.'), style: body(12, color: muted)),
            const SizedBox(height: 10),
          ] else ...[
            GlassDropdown<String>(
              value: kind,
              label: tr('Тип'),
              items: [for (final e in kinds.entries) DropdownMenuItem(value: e.key, child: Text(tr('${e.value}')))],
              onChanged: (v) => set(() => kind = v ?? kind),
            ),
            const SizedBox(height: 10),
            GcField(controller: name, label: tr('Назва')),
            const SizedBox(height: 10),
            GcField(controller: details, label: tr('Номер, адреса чи деталі')),
            const SizedBox(height: 10),
          ],
          GlassDropdown<String>(
            value: condition,
            label: tr('Стан'),
            items: [for (final e in conditions.entries) DropdownMenuItem(value: e.key, child: Text(tr('${e.value}')))],
            onChanged: (v) => set(() => condition = v ?? condition),
          ),
          const SizedBox(height: 10),
          GlassDropdown<int>(
            value: owner,
            label: tr('Закріплено за'),
            items: [
              DropdownMenuItem<int>(value: null, child: Text(tr('Не закріплено — бере будь-хто'))),
              for (final m in members) DropdownMenuItem<int>(value: intOf(m['id']), child: Text(text(m['name']) ?? '')),
            ],
            onChanged: (v) => set(() => owner = v),
          ),
          const SizedBox(height: 10),
          GcField(controller: note, label: tr('Примітка')),
          const SizedBox(height: 12),
          SendButton(label: tr('Зберегти'), send: send),
          if (asset != null && !synced)
            TextButton(onPressed: () => Navigator.pop(sheet, false), child: Text(tr('Списати'), style: body(13, color: danger))),
        ]),
      ),
    );
    if (!remove || !context.mounted) return;
    await ctx.act(context, () => ctx.api.delete(ctx.path('assets/${intOf(asset!['id'])}'), {}));
  }

  @override
  Widget build(BuildContext context) {
    final assets = maps(ctx.data['assets']);
    final kinds = mapOf(ctx.data['kinds']);
    final conditions = mapOf(ctx.data['conditions']);
    final manage = ctx.allowed('assets.manage');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        child: Row(children: [
          Expanded(child: CardTitle(tr('Майно сім’ї'), icon: LucideIcons.keyRound)),
          if (manage) RoundIcon(icon: LucideIcons.plus, onTap: () => _edit(context, null)),
        ]),
      ),
      if (assets.isEmpty) ...[
        const SizedBox(height: 10),
        Glass(child: QuietEmpty(icon: LucideIcons.car, text: tr('Майна ще немає'))),
      ],
      for (final a in assets) ...[
        const SizedBox(height: 10),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(_icons[a['kind']] ?? LucideIcons.package, size: 20, color: primary),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(a['name']) ?? '', style: body(14.5, weight: FontWeight.w700)),
                  Text(
                    [
                      if (text(a['details']) != null) text(a['details'])!,
                      tr('${kinds[a['kind']] ?? ''}'),
                      tr('${conditions[a['condition']] ?? ''}'),
                      if (a['from_server'] == true) tr('З сервера'),
                    ].join(' · '),
                    style: body(11.5, color: a['condition'] == 'broken' ? danger : muted),
                  ),
                ]),
              ),
              if (manage) IconButton(icon: const Icon(LucideIcons.pencil, size: 17), tooltip: tr('Редагувати'), onPressed: () => _edit(context, a)),
            ]),
            const SizedBox(height: 6),
            if (a['owner'] != null) Text(tr('Закріплено за: {name}', {'name': text(mapOf(a['owner'])['name']) ?? ''}), style: body(12, color: muted)),
            Text(
              a['holder'] != null ? tr('Зараз у: {name}', {'name': text(mapOf(a['holder'])['name']) ?? ''}) : tr('Вільне'),
              style: body(12, color: a['holder'] != null ? gold : green),
            ),
            if (a['can_take'] == true || a['can_return'] == true) ...[
              const SizedBox(height: 8),
              Row(children: [
                if (a['can_take'] == true)
                  PrimaryButton(label: tr('Взяти'), onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('assets/${intOf(a['id'])}/take'), {}))),
                if (a['can_return'] == true)
                  TextButton(onPressed: () => ctx.act(context, () => ctx.api.post(ctx.path('assets/${intOf(a['id'])}/return'), {})), child: Text(tr('Повернути'))),
              ]),
            ],
            if (maps(a['history']).isNotEmpty)
              Theme(
                data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                child: ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text(tr('Історія'), style: body(12.5, color: primary)),
                  children: [
                    for (final h in maps(a['history']))
                      Align(
                        alignment: Alignment.centerLeft,
                        child: Text(
                          '${text(h['who']) ?? '—'} ${tr(text(h['label']) ?? '')}${text(h['target']) != null ? ' → ${text(h['target'])}' : ''}${text(h['note']) != null ? ' · ${text(h['note'])}' : ''}',
                          style: body(12, color: muted),
                        ),
                      ),
                  ],
                ),
              ),
          ]),
        ),
      ],
    ]);
  }
}
