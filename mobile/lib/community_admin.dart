import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'posts.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

// Керування спільнотою, як на сайті: черга записів на перевірку, правила й автомодерація,
// доступ і пароль, категорії каналів, вибір ролей у каналі, хто йде на подію, версії вікі.

/// Записи, що чекають дозволу керівника.
class PostQueueCard extends StatelessWidget {
  const PostQueueCard({required this.slug, required this.posts, required this.onChanged, super.key});
  final String slug;
  final List<Map<String, dynamic>> posts;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    Future<void> decide(Map<String, dynamic> post, bool approve) async {
      final path = Api.site('/c/$slug/queue/${post['id']}');
      if (!approve && !await confirm(context, tr('Відхилити запис?'), action: tr('Відхилити'), danger: true)) return;
      if (!context.mounted) return;
      if (await attempt(context, () => approve ? api.post(path) : api.delete(path))) await onChanged();
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(4, 0, 4, 10),
        child: CardTitle(tr('Чекають на перевірку: {n}', {'n': posts.length}), icon: LucideIcons.hourglass),
      ),
      for (final post in posts) ...[
        PostCard(key: ValueKey('queue-${post['id']}'), post: post),
        Row(children: [
          Expanded(child: PrimaryButton(label: tr('Опублікувати'), icon: LucideIcons.check, compact: true, onPressed: () => decide(post, true))),
          const SizedBox(width: 8),
          Expanded(child: GhostButton(label: tr('Відхилити'), icon: LucideIcons.x, compact: true, onPressed: () => decide(post, false))),
        ]),
        const SizedBox(height: 14),
      ],
    ]);
  }
}

/// Рядок-перемикач: увесь рядок натискається, назва читається разом зі станом.
Widget _toggle(String title, String? hint, bool value, ValueChanged<bool> onChanged) => SwitchListTile(
      contentPadding: EdgeInsets.zero,
      value: value,
      onChanged: onChanged,
      title: Text(title, style: body(14.5, weight: FontWeight.w600)),
      subtitle: hint == null ? null : Text(hint, style: body(12.5, color: muted)),
    );

String _slowLabel(int seconds) => seconds == 0
    ? tr('Без обмеження')
    : seconds < 3600
        ? tr('Раз на {minutes} хв', {'minutes': seconds ~/ 60})
        : tr('Раз на {hours} год', {'hours': seconds ~/ 3600});

/// Правила, вітання, заборонені слова, повільний режим і перевірка записів.
class CommunityRulesCard extends StatefulWidget {
  const CommunityRulesCard({required this.slug, required this.extras, required this.slowModes, required this.onSaved, super.key});
  final String slug;
  final Map<String, dynamic> extras;
  final List<int> slowModes;
  final Future<void> Function() onSaved;

  @override
  State<CommunityRulesCard> createState() => _CommunityRulesCardState();
}

class _CommunityRulesCardState extends SafeState<CommunityRulesCard> {
  late final fields = {
    for (final key in ['rules', 'handbook', 'welcome', 'banned_words', 'post_tags']) key: TextEditingController(text: text(widget.extras[key]) ?? ''),
  };
  late final flags = {
    for (final key in ['premoderation', 'rules_accept', 'wiki_open', 'weekly_digest']) key: widget.extras[key] == true,
  };
  late int slow = intOf(widget.extras['slow_mode']);
  bool busy = false;

  @override
  void dispose() {
    for (final c in fields.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.patch(Api.site('/c/${widget.slug}/settings/rules'), {
        for (final e in fields.entries) e.key: e.value.text.trim(),
        ...flags,
        'slow_mode': slow,
        // Анкету вступу редагують вище — тут лише не губимо її.
        'join_questions': text(widget.extras['join_questions']) ?? '',
      }),
    );
    if (ok) await widget.onSaved();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    Widget area(String key, String label, String hint, {int lines = 5}) => LabeledField(
          label: label,
          hint: hint,
          child: GcField(controller: fields[key]!, label: label, minLines: 2, maxLines: lines),
        );
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Правила й модерація'), icon: LucideIcons.scale),
        const SizedBox(height: 12),
        area('rules', tr('Правила'), tr('Розділ починайте рядком «# Назва».'), lines: 8),
        _toggle(tr('Погодитися з правилами при вступі'), null, flags['rules_accept']!, (v) => setState(() => flags['rules_accept'] = v)),
        const SizedBox(height: 8),
        area('handbook', tr('Довідник'), tr('Гайди, корисні посилання, відповіді на часті питання.'), lines: 8),
        area('welcome', tr('Вітання новачкам'), tr('Побачить кожен, хто щойно вступив.')),
        area('post_tags', tr('Теми записів'), tr('По одній у рядку.')),
        area('banned_words', tr('Заборонені слова'), tr('По одному в рядку. Запис із таким словом не опублікується.')),
        LabeledField(
          label: tr('Повільний режим'),
          child: GcSelect<int>(
            value: slow,
            expand: true,
            items: [for (final s in {...widget.slowModes, slow}) (s, _slowLabel(s))],
            onChanged: (v) => setState(() => slow = v ?? slow),
          ),
        ),
        _toggle(tr('Перевіряти записи до публікації'), tr('Запис учасника спершу побачать керівники.'), flags['premoderation']!, (v) => setState(() => flags['premoderation'] = v)),
        _toggle(tr('Вікі редагують усі учасники'), null, flags['wiki_open']!, (v) => setState(() => flags['wiki_open'] = v)),
        _toggle(tr('Підсумок тижня учасникам'), null, flags['weekly_digest']!, (v) => setState(() => flags['weekly_digest'] = v)),
        const SizedBox(height: 10),
        PrimaryButton(label: tr('Зберегти правила'), icon: LucideIcons.check, busy: busy, onPressed: _save),
      ]),
    );
  }
}

/// Хто знайде спільноту: каталог, перегляд гостями, гостьовий чат і пароль на вступ.
class CommunityAccessCard extends StatefulWidget {
  const CommunityAccessCard({required this.slug, required this.access, required this.closed, required this.onSaved, super.key});
  final String slug;
  final Map<String, dynamic> access;
  final bool closed;
  final Future<void> Function() onSaved;

  @override
  State<CommunityAccessCard> createState() => _CommunityAccessCardState();
}

class _CommunityAccessCardState extends SafeState<CommunityAccessCard> {
  late bool listed = widget.access['is_listed'] == true;
  late bool guests = widget.access['guest_view'] == true && !widget.closed;
  late int chat = intOf(widget.access['guest_chat_channel_id']);
  final password = TextEditingController();
  bool busy = false;

  @override
  void dispose() {
    password.dispose();
    super.dispose();
  }

  Future<void> _save({bool clear = false}) async {
    setState(() => busy = true);
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.put(Api.site('/c/${widget.slug}/settings/access'), {
        'is_listed': listed,
        'guest_view': guests,
        'guest_chat_channel_id': guests && chat > 0 ? chat : null,
        'password': password.text.trim().isEmpty ? null : password.text.trim(),
        'clear_password': clear,
      }),
    );
    if (ok) {
      password.clear();
      await widget.onSaved();
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final channels = maps(widget.access['channels']);
    final hasPassword = widget.access['has_password'] == true;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Хто може знайти й увійти'), icon: LucideIcons.eye),
        const SizedBox(height: 6),
        _toggle(tr('Показувати в каталозі'), tr('Вимкнено — знайдуть лише за посиланням.'), listed, (v) => setState(() => listed = v)),
        if (!widget.closed) _toggle(tr('Перегляд без реєстрації'), tr('Гості бачать стіну за посиланням.'), guests, (v) => setState(() => guests = v)),
        if (guests && widget.access['guest_chat_on'] == true && channels.isNotEmpty) ...[
          const SizedBox(height: 8),
          LabeledField(
            label: tr('Гостьовий чат'),
            child: GcSelect<int>(
              value: channels.any((c) => intOf(c['id']) == chat) ? chat : 0,
              expand: true,
              items: [(0, tr('Без чату')), for (final c in channels) (intOf(c['id']), '# ${c['name']}')],
              onChanged: (v) => setState(() => chat = v ?? 0),
            ),
          ),
        ],
        const SizedBox(height: 8),
        LabeledField(
          label: hasPassword ? tr('Новий пароль для вступу') : tr('Пароль для вступу'),
          hint: hasPassword ? tr('Зараз вступ — за паролем.') : tr('Порожньо — без пароля.'),
          child: GcField(controller: password, label: tr('Від 4 символів')),
        ),
        if (hasPassword) ...[
          GhostButton(label: tr('Прибрати пароль'), icon: LucideIcons.lockOpen, onPressed: busy ? null : () => _save(clear: true)),
          const SizedBox(height: 8),
        ],
        PrimaryButton(label: tr('Зберегти доступ'), icon: LucideIcons.check, busy: busy, onPressed: _save),
      ]),
    );
  }
}

/// Бали спільноти: додати або зняти.
Future<bool> grantCommunityPoints(BuildContext context, Api api, String slug, Map<String, dynamic> member) async {
  final typed = await askText(context, tr('Бали для {name}', {'name': member['name']}), hint: tr('Скільки балів додати (мінус — зняти)?'), initial: '10', action: tr('Зберегти'));
  if (typed == null || !context.mounted) return false;
  final points = int.tryParse(typed.trim().replaceAll('−', '-')) ?? 0;
  if (points == 0 || points.abs() > 1000) {
    toast(context, tr('Введіть число від −1000 до 1000, крім нуля.'));
    return false;
  }
  return attempt(context, () => api.post(Api.site('/c/$slug/points/${member['id']}'), {'points': points}), success: tr('Збережено.'));
}

/// Категорії каналів: додати, перейменувати, видалити (канали лишаються без категорії).
Future<void> editChannelCategories(BuildContext context, Api api, String slug, List<Map<String, dynamic>> categories, Future<void> Function() reload) async {
  final base = Api.site('/c/$slug/channel-categories');
  final choice = await showGcSheet<(String, Map<String, dynamic>?)>(
    context,
    title: tr('Категорії каналів'),
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final c in categories)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(text(c['name']) ?? '', style: body(15, weight: FontWeight.w600)),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              IconButton(tooltip: tr('Перейменувати'), icon: Icon(LucideIcons.pencil, size: 18, color: soft), onPressed: () => Navigator.pop(sheet, ('rename', c))),
              IconButton(tooltip: tr('Видалити'), icon: Icon(LucideIcons.trash2, size: 18, color: dangerSoft), onPressed: () => Navigator.pop(sheet, ('delete', c))),
            ]),
          ),
        const SizedBox(height: 8),
        PrimaryButton(label: tr('Нова категорія'), icon: LucideIcons.plus, onPressed: () => Navigator.pop(sheet, ('new', null))),
      ]),
    ),
  );
  if (choice == null || !context.mounted) return;
  final (action, category) = choice;
  if (action == 'delete') {
    if (!await confirm(context, tr('Видалити категорію «{name}»?', {'name': category!['name']}), text: tr('Канали з неї залишаться.'), action: tr('Видалити'), danger: true)) return;
    if (context.mounted && await attempt(context, () => api.delete('$base/${category['id']}'))) await reload();
    return;
  }
  final name = await askText(context, tr('Назва категорії'), initial: text(category?['name']) ?? '', action: tr('Зберегти'));
  if (name == null || name.trim().isEmpty || !context.mounted) return;
  if (await attempt(context, () => category == null ? api.post(base, {'name': name.trim()}) : api.patch('$base/${category['id']}', {'name': name.trim()}))) await reload();
}

const _pickEmoji = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎'];

/// Повідомлення «оберіть роль реакцією» в текстовий канал.
class RolePickSheet extends StatefulWidget {
  const RolePickSheet({required this.slug, required this.channels, super.key});
  final String slug;
  final List<Map<String, dynamic>> channels;

  @override
  State<RolePickSheet> createState() => _RolePickSheetState();
}

class _RolePickSheetState extends SafeState<RolePickSheet> {
  final message = TextEditingController(text: tr('Оберіть свої ролі реакцією під цим повідомленням.'));
  final pick = <int, String>{};
  late int channel = intOf(widget.channels.first['id']);
  List<Map<String, dynamic>>? roles;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final d = await AppScope.read(context).session.api.get(Api.site('/c/${widget.slug}/roles'));
        // Роль із правами реакцією не видають.
        if (mounted) setState(() => roles = [for (final r in maps(d['roles'])) if ((r['permissions'] as List? ?? const []).isEmpty) r]);
      } catch (_) {
        if (mounted) setState(() => roles = const []);
      }
    });
  }

  @override
  void dispose() {
    message.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() => busy = true);
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.post(Api.site('/c/${widget.slug}/channels/$channel/role-pick'), {
        'text': message.text.trim(),
        'items': [for (final e in pick.entries) {'role_id': e.key, 'emoji': e.value}],
      }),
    );
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final list = roles;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        LabeledField(
          label: tr('Канал'),
          child: GcSelect<int>(value: channel, expand: true, items: [for (final c in widget.channels) (intOf(c['id']), '# ${c['name']}')], onChanged: (v) => setState(() => channel = v ?? channel)),
        ),
        GcField(controller: message, label: tr('Текст повідомлення'), minLines: 2, maxLines: 4),
        const SizedBox(height: 12),
        if (list == null)
          Text(tr('Завантаження…'), style: body(13.5, color: muted))
        else if (list.isEmpty)
          Text(tr('Спершу створіть роль без прав у «Ролі й партнери».'), style: body(13.5, color: muted))
        else
          for (final role in list) ...[
            Text(text(role['name']) ?? '', style: body(14, weight: FontWeight.w600)),
            const SizedBox(height: 4),
            Wrap(spacing: 4, runSpacing: 4, children: [
              for (final emoji in _pickEmoji)
                ChoiceChip(
                  label: Text(emoji),
                  selected: pick[intOf(role['id'])] == emoji,
                  onSelected: (on) => setState(() {
                    // Одна реакція — одна роль.
                    pick.removeWhere((_, value) => value == emoji);
                    on ? pick[intOf(role['id'])] = emoji : pick.remove(intOf(role['id']));
                  }),
                ),
            ]),
            const SizedBox(height: 12),
          ],
        PrimaryButton(label: tr('Надіслати в канал'), icon: LucideIcons.send, busy: busy, onPressed: pick.isEmpty || message.text.trim().length < 2 ? null : _send),
      ]),
    );
  }
}

/// Хто відповів «Буду» й «Можливо» — для керівника події.
Future<void> showAttendees(BuildContext context, Api api, String slug, Map<String, dynamic> event) => showGcSheet<void>(
      context,
      title: tr('Хто йде'),
      subtitle: text(event['title']),
      builder: (sheet) => FutureBuilder<Map<String, dynamic>>(
        future: api.get(Api.site('/c/$slug/events/${event['id']}/attendees')),
        builder: (sheet, snap) {
          if (snap.hasError) return Padding(padding: const EdgeInsets.all(20), child: Text('${snap.error}', style: body(14, color: muted)));
          if (!snap.hasData) return Padding(padding: const EdgeInsets.all(20), child: Text(tr('Завантаження…'), style: body(14, color: muted)));
          final groups = [(tr('Підуть'), maps(snap.data!['going'])), (tr('Можливо'), maps(snap.data!['maybe']))];
          if (groups.every((g) => g.$2.isEmpty)) return Padding(padding: const EdgeInsets.all(20), child: QuietEmpty(icon: LucideIcons.usersRound, text: tr('Поки ніхто не відповів')));
          return Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              for (final (title, people) in groups)
                if (people.isNotEmpty) ...[
                  Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 4), child: Text('$title · ${people.length}', style: body(13, color: muted, weight: FontWeight.w600))),
                  for (final p in people) UserTile(user: mapOf(p['user']), subtitle: ago(p['at'])),
                ],
            ]),
          );
        },
      ),
    );

/// Попередні версії сторінки вікі: повернути будь-яку (поточна теж лишиться в історії).
class WikiHistory extends StatelessWidget {
  const WikiHistory({required this.slug, required this.page, required this.canEdit, required this.onChanged, super.key});
  final String slug;
  final Map<String, dynamic> page;
  final bool canEdit;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final revisions = maps(page['revisions']);
    if (revisions.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          CardTitle(tr('Попередні версії'), icon: LucideIcons.history),
          for (final r in revisions)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(text(r['title']) ?? '', style: body(14, weight: FontWeight.w600)),
              subtitle: Text([text(r['author']), ago(r['created_at'])].whereType<String>().join(' · '), style: body(12.5, color: muted)),
              trailing: canEdit
                  ? TextButton(
                      onPressed: () async {
                        if (!await confirm(context, tr('Повернути цю версію?'), text: tr('Поточна залишиться в історії.'), action: tr('Повернути')) || !context.mounted) return;
                        if (await attempt(context, () => AppScope.read(context).session.api.post(Api.site('/c/$slug/wiki/${page['slug']}/revert/${r['id']}')), success: tr('Збережено.'))) await onChanged();
                      },
                      child: Text(tr('Повернути')),
                    )
                  : null,
            ),
        ]),
      ),
    );
  }
}
