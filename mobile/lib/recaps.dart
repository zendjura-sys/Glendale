import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Розумні сповіщення: зведення раз на день, «Що пропустили», «Цього дня», «Мій тиждень» — як на сайті.
class SmartNotifySettings extends StatefulWidget {
  const SmartNotifySettings({super.key});

  @override
  State<SmartNotifySettings> createState() => _SmartNotifySettingsState();
}

class _SmartNotifySettingsState extends State<SmartNotifySettings> {
  Map<String, dynamic>? data;
  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final d = await api.get(Api.site('/settings/notify-smart'));
        if (mounted) setState(() => data = mapOf(d));
      } catch (_) {}
    });
  }

  Widget _switch(String key, String title, String subtitle) => SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: data![key] == true,
        title: Text(title, style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(subtitle, style: body(12.5, color: muted)),
        onChanged: (v) async {
          setState(() => data![key] = v);
          if (!await attempt(context, () => api.patch(Api.site('/settings/notify-smart'), {key: v})) && mounted) setState(() => data![key] = !v);
        },
      );

  @override
  Widget build(BuildContext context) {
    if (data == null) return const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()));
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(tr('Розумні сповіщення'), style: display(17)),
      const SizedBox(height: 6),
      _switch('notify_digest', tr('Зведення раз на день'), tr('Реакції й коментарі — одним push о 19:00. Дзвінки, сім’я, запрошення в гру й близькі — одразу.')),
      _switch('missed_you', tr('Що пропустили'), tr('Після тижня без GameCon — push і лист з головним, не частіше разу на тиждень.')),
      _switch('memories_notify', tr('Цього дня'), tr('Нагадування про ваші записи цього дня минулих років.')),
      _switch('my_week', tr('Мій тиждень'), tr('Щонеділі ввечері — коротка історія тижня: ігри, друзі, моменти, XP.')),
    ]);
  }
}

void showSmartNotifySettings(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: popover,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (_) => SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(18, 16, 18, 12), child: const SmartNotifySettings())),
    );

/// «Мій тиждень»: дні в грі, нові друзі, моменти, записи, XP і ігри тижня.
class MyWeekScreen extends StatelessWidget {
  const MyWeekScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(
      load: () => api.get(Api.site('/my-week')),
      builder: (d, reload) {
        final week = d.containsKey('week') ? mapOf(d['week']) : d;
        final games = maps(week['games']);
        Widget tile(IconData icon, int value, String label) => Expanded(
              child: Glass(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(icon, size: 18, color: primary),
                  const SizedBox(height: 6),
                  Text('$value', style: display(24)),
                  Text(label, style: body(12, color: muted)),
                ]),
              ),
            );
        final gained = week['xp_gained'];
        return ScreenScroll(onRefresh: reload, children: [
          PageTitle(tr('Мій тиждень')),
          Row(children: [
            tile(LucideIcons.gamepad2, intOf(week['play_days']), tr('Днів у грі')),
            const SizedBox(width: 8),
            tile(LucideIcons.userPlus, intOf(week['friends']), tr('Нових друзів')),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            tile(LucideIcons.clapperboard, intOf(week['moments']), tr('Моментів')),
            const SizedBox(width: 8),
            tile(LucideIcons.penLine, intOf(week['posts']), tr('Записів')),
          ]),
          const SizedBox(height: 12),
          Glass(
            padding: const EdgeInsets.all(14),
            child: Row(children: [
              const Icon(LucideIcons.sparkles, size: 18, color: Color(0xFFFCD34D)),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  gained == null
                      ? tr('Рівень {level} · усього {xp} XP', {'level': intOf(week['level']), 'xp': intOf(week['xp'])})
                      : tr('Рівень {level} · +{gained} XP за тиждень', {'level': intOf(week['level']), 'gained': intOf(gained)}),
                  style: body(14, weight: FontWeight.w600),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 12),
          Text(tr('Ігри тижня'), style: body(14, weight: FontWeight.w600)),
          const SizedBox(height: 6),
          if (games.isEmpty) Text(tr('Цього тижня ігор не було.'), style: body(13, color: muted)),
          for (final (i, g) in games.indexed)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                SizedBox(width: 22, child: Text('${i + 1}', style: body(13, color: muted, weight: FontWeight.w700))),
                Expanded(child: Text(text(g['name']) ?? '', style: body(14))),
                Text(tr('{n} дн.', {'n': intOf(g['days'])}), style: body(12.5, color: muted)),
              ]),
            ),
          if (week['balance'] is Map) ...[
            const SizedBox(height: 14),
            _BalanceCard(initial: mapOf(week['balance'])),
          ],
          if (week['month'] is Map) ...[
            const SizedBox(height: 14),
            _MonthCard(month: mapOf(week['month'])),
          ],
        ]);
      },
    );
  }
}

/// Баланс гри й життя: години тижня, ціль («не більше 20 год»), дні та ігри, м’яке нагадування.
class _BalanceCard extends StatefulWidget {
  const _BalanceCard({required this.initial});
  final Map<String, dynamic> initial;

  @override
  State<_BalanceCard> createState() => _BalanceCardState();
}

class _BalanceCardState extends State<_BalanceCard> {
  late Map<String, dynamic> b = widget.initial;
  static const _goals = [5, 10, 15, 20, 25, 30, 40];

  String _hm(int m) => m >= 60 ? tr('{h} год {m} хв', {'h': m ~/ 60, 'm': m % 60}) : tr('{m} хв', {'m': m});

  Future<void> _save(Map<String, dynamic> patch) async {
    final api = AppScope.read(context).session.api;
    await attempt(context, () async {
      final next = await api.put(Api.site('/play-balance'), {
        'goal_hours': b['goal_hours'],
        'remind': b['remind'] == true,
        'enabled': b['enabled'] != false,
        ...patch,
      });
      if (mounted) setState(() => b = mapOf(next));
    }, success: tr('Збережено'));
  }

  @override
  Widget build(BuildContext context) {
    final title = Row(children: [
      const Icon(LucideIcons.heartPulse, size: 18, color: Color(0xFF6EE7B7)),
      const SizedBox(width: 8),
      Text(tr('Баланс гри й життя'), style: body(14, weight: FontWeight.w600)),
    ]);
    if (b['enabled'] == false) {
      return Glass(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          title,
          const SizedBox(height: 8),
          Text(tr('Облік часу в грі вимкнено.'), style: body(13, color: muted)),
          const SizedBox(height: 8),
          GhostButton(label: tr('Увімкнути'), onPressed: () => _save({'enabled': true})),
        ]),
      );
    }
    final minutes = intOf(b['minutes']);
    final previous = intOf(b['previous']);
    final goal = b['goal_hours'] == null ? null : intOf(b['goal_hours']);
    final percent = b['percent'] == null ? null : intOf(b['percent']);
    final days = maps(b['days']);
    final maxM = days.fold<int>(60, (m, d) => intOf(d['minutes']) > m ? intOf(d['minutes']) : m);
    final diff = minutes - previous;
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        title,
        const SizedBox(height: 8),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(_hm(minutes), style: display(24)),
          if (goal != null) Padding(padding: const EdgeInsets.only(left: 8, bottom: 3), child: Text(tr('з {goal} год', {'goal': goal}), style: body(13, color: muted))),
        ]),
        if (percent != null) ...[
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: (percent / 100).clamp(0, 1).toDouble(),
              minHeight: 8,
              backgroundColor: soft,
              color: percent >= 100 ? gold : const Color(0xFF34D399),
            ),
          ),
        ],
        if (previous > 0) ...[
          const SizedBox(height: 6),
          Text(diff <= 0 ? tr('На {t} менше, ніж минулого тижня', {'t': _hm(-diff)}) : tr('На {t} більше, ніж минулого тижня', {'t': _hm(diff)}), style: body(12, color: muted)),
        ],
        const SizedBox(height: 12),
        SizedBox(
          height: 84,
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (final d in days)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                    Container(
                      height: (intOf(d['minutes']) / maxM * 60).clamp(3, 60).toDouble(),
                      decoration: BoxDecoration(color: primary.withValues(alpha: .7), borderRadius: BorderRadius.circular(6)),
                    ),
                    const SizedBox(height: 4),
                    Text(_weekday(text(d['day']) ?? ''), style: body(10, color: muted)),
                  ]),
                ),
              ),
          ]),
        ),
        for (final g in maps(b['games']))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(children: [
              Expanded(child: Text(text(g['label']) ?? '', style: body(13.5), overflow: TextOverflow.ellipsis)),
              Text(_hm(intOf(g['minutes'])), style: body(12.5, color: muted)),
            ]),
          ),
        const Divider(height: 22),
        Row(children: [
          Expanded(child: Text(tr('Ціль на тиждень'), style: body(13.5))),
          DropdownButton<int>(
            value: goal ?? 0,
            underline: const SizedBox.shrink(),
            items: [
              DropdownMenuItem(value: 0, child: Text(tr('Без цілі'), style: body(13))),
              for (final g in _goals) DropdownMenuItem(value: g, child: Text(tr('не більше {h} год', {'h': g}), style: body(13))),
            ],
            onChanged: (v) => _save({'goal_hours': v == null || v == 0 ? null : v}),
          ),
        ]),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: b['remind'] == true,
          onChanged: goal == null ? null : (v) => _save({'remind': v}),
          title: Text(tr('М’яке нагадування'), style: body(13.5)),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(onPressed: () => _save({'enabled': false}), child: Text(tr('Не рахувати час'), style: body(12, color: muted))),
        ),
      ]),
    );
  }

  String _weekday(String day) {
    final d = DateTime.tryParse(day);
    if (d == null) return '';
    return [tr('Пн'), tr('Вт'), tr('Ср'), tr('Чт'), tr('Пт'), tr('Сб'), tr('Нд')][d.weekday - 1];
  }
}

/// Підсумок місяця в кіно й музиці: скільки, ≈ годин, улюблені жанри.
class _MonthCard extends StatelessWidget {
  const _MonthCard({required this.month});
  final Map<String, dynamic> month;

  @override
  Widget build(BuildContext context) {
    final cinema = month['cinema'] is Map ? mapOf(month['cinema']) : null;
    final music = month['music'] is Map ? mapOf(month['music']) : null;
    Widget part(IconData icon, String label, String value, String sub, List<Map<String, dynamic>> genres) => Glass(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Icon(icon, size: 16, color: primary), const SizedBox(width: 6), Text(label, style: body(13, color: muted))]),
            const SizedBox(height: 6),
            Text(value, style: display(20)),
            Text(sub, style: body(12.5, color: muted)),
            if (genres.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final g in genres)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                    decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(99)),
                    child: Text(text(g['name']) ?? '', style: body(12)),
                  ),
              ]),
            ],
          ]),
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(tr('Підсумок місяця'), style: body(14, weight: FontWeight.w600)),
      const SizedBox(height: 8),
      if (cinema != null)
        part(LucideIcons.film, tr('Кіно'), tr('{n} переглянуто', {'n': intOf(cinema['watched'])}), tr('≈ {h} год', {'h': intOf(cinema['hours'])}), maps(cinema['genres'])),
      if (cinema != null && music != null) const SizedBox(height: 8),
      if (music != null)
        part(
          LucideIcons.music,
          tr('Музика'),
          tr('{n} прослуховувань', {'n': intOf(music['plays'])}),
          [tr('≈ {h} год', {'h': intOf(music['hours'])}), if (text(music['top_artist']) != null) tr('найчастіше — {artist}', {'artist': text(music['top_artist'])!})].join(' · '),
          maps(music['genres']),
        ),
    ]);
  }
}

/// Капсула часу: лист собі, другу чи сім’ї; до дня відкриття текст бачить лише автор.
class CapsulesScreen extends StatefulWidget {
  const CapsulesScreen({super.key});

  @override
  State<CapsulesScreen> createState() => _CapsulesScreenState();
}

class _CapsulesScreenState extends State<CapsulesScreen> {
  final body$ = TextEditingController();
  String to = 'self';
  int? toId;
  String when = 'year';
  DateTime? day;
  bool busy = false;

  @override
  void dispose() {
    body$.dispose();
    super.dispose();
  }

  String _date(String? iso) {
    final d = DateTime.tryParse(iso ?? '')?.toLocal();
    return d == null ? '' : '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}.${d.year}';
  }

  Future<void> _send(Future<void> Function() reload) async {
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    final ok = await attempt(context, () => api.post(Api.site('/capsules'), {
          'to_type': to,
          'to_id': to == 'self' ? null : toId,
          'body': body$.text.trim(),
          'when': when == 'date' && day != null ? '${day!.year}-${day!.month.toString().padLeft(2, '0')}-${day!.day.toString().padLeft(2, '0')}' : when,
        }));
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) {
      body$.clear();
      toast(context, tr('Капсулу закрито. Відкриється в обраний день.'));
      await reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(
      load: () => api.get(Api.site('/capsules')),
      builder: (d, reload) {
        final friends = maps(d['friends']);
        final families = maps(d['families']);
        final received = maps(d['received']);
        final sent = maps(d['sent']);
        final waiting = intOf(d['waiting']);
        final ready = body$.text.trim().isNotEmpty && (to == 'self' || toId != null) && (when != 'date' || day != null);
        return ScreenScroll(onRefresh: reload, children: [
          PageTitle(tr('Капсула часу')),
          Text(tr('Напишіть лист у майбутнє. До дня відкриття його не прочитає ніхто, крім вас.'), style: body(13, color: muted)),
          const SizedBox(height: 10),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (key, label) in [('self', tr('Собі')), ('user', tr('Другу')), if (families.isNotEmpty) ('family', tr('Сім’ї'))])
              SelectPill(label: label, selected: to == key, onTap: () => setState(() {
                    to = key;
                    toId = null;
                    if (key != 'family' && when == 'anniversary') when = 'year';
                  })),
          ]),
          if (to != 'self') ...[
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              initialValue: toId,
              isExpanded: true,
              hint: Text(to == 'user' ? tr('Оберіть друга') : tr('Оберіть сім’ю')),
              items: [
                for (final item in to == 'user' ? friends : families)
                  DropdownMenuItem(value: intOf(item['id']), child: Text(to == 'user' ? (text(item['name']) ?? '') : '[${text(item['tag']) ?? ''}] ${text(item['name']) ?? ''}')),
              ],
              onChanged: (v) => setState(() => toId = v),
            ),
          ],
          const SizedBox(height: 8),
          TextField(
            controller: body$,
            maxLength: 2000,
            minLines: 4,
            maxLines: 8,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(hintText: tr('Привіт з минулого! Пам’ятаєш, як…')),
          ),
          Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            for (final (key, label) in [('month', tr('Через місяць')), ('year', tr('Через рік')), if (to == 'family') ('anniversary', tr('У річницю сім’ї')), ('date', tr('Свою дату'))])
              SelectPill(
                label: key == 'date' && day != null ? _date(day!.toIso8601String()) : label,
                selected: when == key,
                onTap: () async {
                  if (key == 'date') {
                    final now = DateTime.now();
                    final picked = await showDatePicker(context: context, firstDate: now.add(const Duration(days: 1)), lastDate: DateTime(now.year + 10), initialDate: day ?? now.add(const Duration(days: 30)));
                    if (picked == null) return;
                    day = picked;
                  }
                  setState(() => when = key);
                },
              ),
          ]),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: busy || !ready ? null : () => _send(reload),
            icon: const Icon(LucideIcons.lock, size: 16),
            label: Text(tr('Закрити капсулу')),
          ),
          const SizedBox(height: 18),
          Text(tr('Відкриті для мене'), style: body(15, weight: FontWeight.w700)),
          if (waiting > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Text(tr('Ще закритих для вас: {n}. Відкриються в свій день.', {'n': waiting}), style: body(12.5, color: const Color(0xFFFCD34D)))),
          const SizedBox(height: 6),
          if (received.isEmpty) Text(tr('Поки жодна капсула не відкрилася.'), style: body(13, color: muted)),
          for (final c in received)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Glass(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Avatar(url: text(mapOf(c['author'])['avatar_url']), name: text(mapOf(c['author'])['name']) ?? '?', size: 26),
                    const SizedBox(width: 8),
                    Expanded(child: Text(text(mapOf(c['author'])['name']) ?? '', style: body(13.5, weight: FontWeight.w600))),
                    Text(_date(text(c['open_at'])), style: body(12, color: muted)),
                  ]),
                  const SizedBox(height: 6),
                  Text(text(c['body']) ?? '', style: body(14)),
                ]),
              ),
            ),
          const SizedBox(height: 12),
          Text(tr('Мої капсули'), style: body(15, weight: FontWeight.w700)),
          const SizedBox(height: 6),
          if (sent.isEmpty) Text(tr('Ви ще не закривали капсул.'), style: body(13, color: muted)),
          for (final c in sent)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(c['opened'] == true ? LucideIcons.mail : LucideIcons.lock, color: c['opened'] == true ? const Color(0xFF6EE7B7) : muted),
              title: Text('${c['to_type'] == 'self' ? tr('Собі') : (text(c['to']) ?? '')} · ${text(c['body']) ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5)),
              subtitle: Text(c['opened'] == true ? tr('Відкрита') : tr('Відкриється {date}', {'date': _date(text(c['open_at']))}), style: body(12, color: muted)),
              trailing: c['opened'] == true
                  ? null
                  : IconButton(
                      tooltip: tr('Видалити капсулу'),
                      icon: const Icon(LucideIcons.trash2, size: 18),
                      onPressed: () async {
                        if (await attempt(context, () => api.delete(Api.site('/capsules/${c['id']}')))) await reload();
                      },
                    ),
            ),
        ]);
      },
    );
  }
}
