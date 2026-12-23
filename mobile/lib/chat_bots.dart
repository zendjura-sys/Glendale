import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'ui/flat_glass.dart' show GlassSurface, GlassTextField;
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Боти GameCon: картки, кнопки, «/команди» й панель ботів групи — як на сайті.

/// Плагін ботів розробників увімкнено (сайт: usePlugin('gc_bots')).
bool devBotsOn(BuildContext context) => AppScope.read(context).session.pluginOn('gc_bots');

Color? _embedColor(Object? value) {
  final n = value is int ? value : (value is num ? value.toInt() : null);
  return n == null ? null : Color(0xFF000000 | (n & 0xFFFFFF));
}

/// Рядок над відповіддю на команду: «Олег використав /roll».
class BotInteractionLine extends StatelessWidget {
  const BotInteractionLine({super.key, required this.interaction});

  final Map<String, dynamic> interaction;

  @override
  Widget build(BuildContext context) {
    final name = text(interaction['name']) ?? '';
    final user = text(interaction['user']) ?? '';
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(LucideIcons.cornerUpRight, size: 13, color: muted),
        const SizedBox(width: 4),
        Flexible(
          child: Text.rich(
            TextSpan(children: [
              TextSpan(text: user, style: body(12, color: ink, weight: FontWeight.w600)),
              TextSpan(text: ' ${tr('використав')} ', style: body(12, color: muted)),
              TextSpan(text: '/$name', style: body(12, color: primary, weight: FontWeight.w600)),
            ]),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ]),
    );
  }
}

/// «Бот думає…» — відповідь відкладена (тип 5).
class BotThinking extends StatelessWidget {
  const BotThinking({super.key, required this.name});

  final String name;

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        SizedBox(width: 12, height: 12, child: CircularProgressIndicator(strokeWidth: 1.6, color: muted)),
        const SizedBox(width: 8),
        Text(tr('{name} думає…', {'name': name}), style: body(13, color: muted)),
      ]);
}

/// Картки (embeds): смужка кольору, автор, заголовок, опис, поля, зображення, підвал.
class BotEmbeds extends StatelessWidget {
  const BotEmbeds({super.key, required this.embeds});

  final List<Map<String, dynamic>> embeds;

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      for (final e in embeds) _embed(e),
    ]);
  }

  Widget _embed(Map<String, dynamic> e) {
    final color = _embedColor(e['color']);
    final author = e['author'] is Map ? mapOf(e['author']) : null;
    final footer = e['footer'] is Map ? mapOf(e['footer']) : null;
    final image = e['image'] is Map ? text(mapOf(e['image'])['url']) : null;
    final thumb = e['thumbnail'] is Map ? text(mapOf(e['thumbnail'])['url']) : null;
    final title = text(e['title']);
    final url = text(e['url']);
    final description = text(e['description']);
    final fields = maps(e['fields']);
    return Container(
      constraints: const BoxConstraints(maxWidth: 300),
      margin: const EdgeInsets.only(top: 4, bottom: 4),
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 9),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (color != null) Padding(padding: const EdgeInsets.only(right: 6, top: 5), child: Icon(Icons.circle, color: color, size: 8)),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            if (author != null && text(author['name']) != null)
              Padding(padding: const EdgeInsets.only(bottom: 3), child: Text(text(author['name'])!, style: body(12, color: soft, weight: FontWeight.w600))),
            if (title != null)
              GestureDetector(
                onTap: url == null ? null : () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
                child: Text(title, style: body(14, color: url == null ? ink : primary, weight: FontWeight.w700)),
              ),
            if (description != null) Padding(padding: const EdgeInsets.only(top: 3), child: Text(_plain(description), style: body(13.5, color: soft).copyWith(height: 1.35))),
            if (fields.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Wrap(spacing: 14, runSpacing: 6, children: [
                  for (final f in fields)
                    SizedBox(
                      width: f['inline'] == true ? 120 : 260,
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(text(f['name']) ?? '', style: body(12, color: ink, weight: FontWeight.w700)),
                        Text(_plain(text(f['value']) ?? ''), style: body(12.5, color: soft)),
                      ]),
                    ),
                ]),
              ),
            if (image != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: ClipRRect(borderRadius: BorderRadius.circular(6), child: Image.network(image, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink())),
              ),
            if (footer != null && text(footer['text']) != null)
              Padding(padding: const EdgeInsets.only(top: 6), child: Text(text(footer['text'])!, style: body(11, color: muted))),
          ]),
        ),
        if (thumb != null) ...[
          const SizedBox(width: 8),
          ClipRRect(borderRadius: BorderRadius.circular(6), child: Image.network(thumb, width: 56, height: 56, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink())),
        ],
      ]),
    );
  }

  /// Markdown у картках показуємо без зірочок і підкреслень.
  static String _plain(String value) => value.replaceAll('**', '').replaceAll('__', '').replaceAll('`', '');
}

/// Рядки кнопок і списків. Натискання → POST /messages/components/{id}; посилання відкриваються у браузері.
class BotComponents extends StatefulWidget {
  const BotComponents({super.key, required this.message, required this.onResult});

  final Map<String, dynamic> message;
  final ValueChanged<Map<String, dynamic>> onResult;

  @override
  State<BotComponents> createState() => _BotComponentsState();
}

class _BotComponentsState extends State<BotComponents> {
  String? busy;

  Color _style(int style) => switch (style) {
        1 => indigo,
        3 => green,
        4 => danger,
        _ => const Color(0xFF4E5058),
      };

  Future<void> _press(String customId, [List<String> values = const []]) async {
    final id = intOf(widget.message['id']);
    if (id <= 0 || busy != null) return;
    setState(() => busy = customId);
    try {
      final api = AppScope.read(context).session.api;
      final data = await api.post(Api.site('/messages/components/$id'), {'custom_id': customId, if (values.isNotEmpty) 'values': values});
      if (mounted) widget.onResult(data);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<void> _select(Map<String, dynamic> c) async {
    final options = maps(c['options']);
    final picked = await showGcSheet<String>(
      context,
      title: text(c['placeholder']) ?? tr('Оберіть'),
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
        for (final o in options)
          ListTile(
            title: Text(text(o['label']) ?? '', style: body(14.5, weight: FontWeight.w600)),
            subtitle: text(o['description']) == null ? null : Text(text(o['description'])!, style: body(12.5, color: muted)),
            onTap: () => Navigator.pop(sheet, text(o['value'])),
          ),
      ]),
    );
    if (picked != null) await _press(text(c['custom_id']) ?? '', [picked]);
  }

  @override
  Widget build(BuildContext context) {
    final rows = maps(widget.message['components']);
    final ephemeral = intOf(widget.message['id']) <= 0;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      for (final row in rows)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Wrap(spacing: 6, runSpacing: 6, children: [
            for (final c in maps(row['components']))
              if (intOf(c['type']) == 2)
                _button(c, ephemeral)
              else if (intOf(c['type']) == 3)
                OutlinedButton.icon(
                  onPressed: c['disabled'] == true || ephemeral ? null : () => _select(c),
                  icon: const Icon(LucideIcons.chevronDown, size: 16),
                  label: Text(text(c['placeholder']) ?? tr('Оберіть'), style: body(13)),
                ),
          ]),
        ),
    ]);
  }

  Widget _button(Map<String, dynamic> c, bool ephemeral) {
    final style = intOf(c['style']);
    final url = text(c['url']);
    final id = text(c['custom_id']) ?? '';
    final disabled = c['disabled'] == true || (url == null && ephemeral);
    final label = text(c['label']) ?? '';
    final emoji = c['emoji'] is Map ? text(mapOf(c['emoji'])['name']) : null;
    return Material(
      color: _style(style).withValues(alpha: disabled ? 0.45 : 1),
      borderRadius: BorderRadius.circular(6),
      child: InkWell(
        borderRadius: BorderRadius.circular(6),
        onTap: disabled
            ? null
            : url != null
                ? () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)
                : () => _press(id),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (busy == id && url == null)
              const SizedBox(width: 13, height: 13, child: CircularProgressIndicator(strokeWidth: 1.6, color: Colors.white))
            else if (emoji != null)
              Text(emoji, style: body(14)),
            if (busy == id || emoji != null) const SizedBox(width: 6),
            Text(label, style: body(13.5, color: Colors.white, weight: FontWeight.w600)),
            if (url != null) ...[const SizedBox(width: 6), const Icon(LucideIcons.externalLink, size: 13, color: Colors.white)],
          ]),
        ),
      ),
    );
  }
}

/// Команди «/» ботів у бесіді.
Future<List<Map<String, dynamic>>> loadBotCommands(Api api, int conversationId) async {
  try {
    final data = await api.get(Api.site('/messages/$conversationId/commands'));
    return maps(data['commands']);
  } catch (_) {
    return const [];
  }
}

/// Команди, що підходять під введене «/ро…».
List<Map<String, dynamic>> slashMatches(List<Map<String, dynamic>> commands, String input) {
  if (!input.startsWith('/') || input.contains('\n')) return const [];
  final query = input.substring(1).split(' ').first.toLowerCase();
  if (input.contains(' ') && !commands.any((c) => c['name'] == query)) return const [];
  return [for (final c in commands) if ((text(c['name']) ?? '').startsWith(query)) c].take(8).toList();
}

/// Меню команд над полем введення.
class BotSlashMenu extends StatelessWidget {
  const BotSlashMenu({super.key, required this.commands, required this.onPick});

  final List<Map<String, dynamic>> commands;
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(maxHeight: 260),
      margin: const EdgeInsets.only(bottom: 6),
      child: GlassSurface(
        radius: 14,
        floating: true,
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.symmetric(vertical: 4), children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 4),
            child: Text(tr('Команди ботів').toUpperCase(), style: body(11, color: muted, weight: FontWeight.w700)),
          ),
          for (final c in commands)
            InkWell(
              onTap: () => onPick(c),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: Row(children: [
                  BotAvatar(bot: mapOf(c['bot']), size: 30),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text.rich(TextSpan(children: [
                        TextSpan(text: '/${c['name']}', style: body(14, color: ink, weight: FontWeight.w700)),
                        for (final o in maps(c['options'])) TextSpan(text: '  ${o['name']}${o['required'] == true ? '' : '?'}', style: body(12, color: muted)),
        ]),
      ),
                    if (text(c['description']) != null) Text(text(c['description'])!, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
                  ]),
                ),
                Text(text(mapOf(c['bot'])['name']) ?? '', style: body(11.5, color: faint)),
              ]),
            ),
          ),
      ])),
    );
  }
}

/// Аватар бота: картинка або значок робота.
class BotAvatar extends StatelessWidget {
  const BotAvatar({super.key, required this.bot, this.size = 32});

  final Map<String, dynamic> bot;
  final double size;

  @override
  Widget build(BuildContext context) {
    final url = text(bot['avatar']);
    return ClipRRect(
      borderRadius: BorderRadius.circular(size / 3),
      child: Container(
        width: size,
        height: size,
        color: indigo.withValues(alpha: 0.18),
        child: url != null
            ? Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => Icon(LucideIcons.bot, size: size * 0.55, color: violet))
            : Icon(LucideIcons.bot, size: size * 0.55, color: violet),
      ),
    );
  }
}

/// Форма параметрів команди (аркуш знизу). Повертає значення або null, якщо скасували.
Future<Map<String, dynamic>?> askBotOptions(BuildContext context, Map<String, dynamic> command, {List<Map<String, dynamic>> people = const []}) {
  final options = maps(command['options']);
  if (options.isEmpty) return Future.value(<String, dynamic>{});
  final values = <String, dynamic>{};
  final controllers = {for (final o in options) '${o['name']}': TextEditingController()};
  return showGcSheet<Map<String, dynamic>>(
    context,
    title: '/${command['name']}',
    subtitle: text(command['description']),
    builder: (sheet) => StatefulBuilder(builder: (sheet, setSheet) {
      bool missing() => options.any((o) => o['required'] == true && (values['${o['name']}'] == null || '${values['${o['name']}']}'.isEmpty));
      return Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 12 + MediaQuery.viewInsetsOf(sheet).bottom),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          for (final (i, o) in options.indexed) ...[
            Text(
              '${o['name']}${o['required'] == true ? ' *' : ''}${text(o['description']) != null ? ' · ${o['description']}' : ''}',
              style: body(12.5, color: muted),
            ),
            const SizedBox(height: 4),
            _optionField(o, controllers['${o['name']}']!, values, people, i == 0, () => setSheet(() {})),
            const SizedBox(height: 10),
          ],
          PrimaryButton(
            label: tr('Надіслати команду'),
            icon: LucideIcons.send,
            onPressed: missing() ? null : () => Navigator.pop(sheet, {for (final e in values.entries) if (e.value != null && '${e.value}' != '') e.key: e.value}),
          ),
        ]),
      );
    }),
  ).whenComplete(() {
    for (final c in controllers.values) {
      c.dispose();
    }
  });
}

Widget _optionField(Map<String, dynamic> o, TextEditingController controller, Map<String, dynamic> values, List<Map<String, dynamic>> people, bool first, VoidCallback changed) {
  final name = '${o['name']}';
  final type = intOf(o['type']);
  final choices = maps(o['choices']);
  Widget pick(List<(String, Object)> items) => Wrap(spacing: 6, runSpacing: 6, children: [
        for (final (label, value) in items)
          ChoiceChip(
            label: Text(label),
            selected: values[name] == value,
            onSelected: (_) {
              values[name] = value;
              changed();
            },
          ),
      ]);
  if (type == 5) return pick([(tr('Так'), true), (tr('Ні'), false)]);
  if (type == 6 && people.isNotEmpty) return pick([for (final p in people) (text(p['name']) ?? '', '${p['id']}')]);
  if (choices.isNotEmpty) return pick([for (final c in choices) (text(c['name']) ?? '', c['value'] as Object)]);
  final number = type == 4 || type == 10;
  return GlassTextField(child: TextField(
    controller: controller,
    autofocus: first,
    keyboardType: number ? TextInputType.numberWithOptions(decimal: type == 10, signed: true) : TextInputType.text,
    onChanged: (v) {
      values[name] = number && v.trim().isNotEmpty ? (num.tryParse(v.trim()) ?? v.trim()) : v.trim();
      changed();
    },
    decoration: const InputDecoration(isDense: true),
  ));
}

/// Боти в групі (сім'я, клан/гільдія, спільнота) або в ЛС людини: список, команди, права, «Прибрати».
class GroupBotsCard extends StatefulWidget {
  const GroupBotsCard({super.key, required this.type, required this.id});

  /// family | clan | community | user
  final String type;
  final int id;

  @override
  State<GroupBotsCard> createState() => _GroupBotsCardState();
}

class _GroupBotsCardState extends State<GroupBotsCard> {
  List<Map<String, dynamic>>? bots;
  bool canManage = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_load()));
  }

  Future<void> _load() async {
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/bots/installed?type=${widget.type}&id=${widget.id}'));
      if (!mounted) return;
      setState(() {
        bots = maps(data['bots']);
        canManage = data['can_manage'] == true;
      });
    } catch (_) {
      if (mounted) setState(() => bots = const []);
    }
  }

  Future<void> _remove(Map<String, dynamic> bot) async {
    final ok = await confirm(context, tr('Прибрати бота {name}?', {'name': text(bot['name']) ?? ''}), text: tr('Бот більше не бачитиме чат і не відповідатиме на команди.'), action: tr('Прибрати'), danger: true);
    if (!ok || !mounted) return;
    try {
      await AppScope.read(context).session.api.delete(Api.site('/bot-installs/${bot['id']}'));
      if (!mounted) return;
      setState(() => bots = [for (final b in bots ?? const <Map<String, dynamic>>[]) if (b['id'] != bot['id']) b]);
      toast(context, tr('Бота прибрано'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!devBotsOn(context)) return const SizedBox.shrink();
    final list = bots;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(LucideIcons.bot, size: 18, color: primary),
          const SizedBox(width: 8),
          Expanded(child: Text(tr('Боти'), style: body(15.5, weight: FontWeight.w700))),
          TextButton.icon(
            onPressed: () => context.push('/bots'),
            icon: Icon(LucideIcons.search, size: 16, color: primary),
            label: Text(tr('Каталог'), style: body(13, color: primary, weight: FontWeight.w600)),
          ),
        ]),
        const SizedBox(height: 4),
        Text(
          widget.type == 'user'
              ? tr('Боти, яким ви дозволили писати вам в особисті повідомлення.')
              : tr('Команди через «/», картки й кнопки в чаті. Додати бота — за його посиланням-запрошенням.'),
          style: body(12.5, color: muted),
        ),
        const SizedBox(height: 10),
        if (list == null)
          const LinearProgressIndicator(minHeight: 2)
        else if (list.isEmpty)
          Text(tr('Ботів ще немає.'), style: body(13, color: faint))
        else
          for (final bot in list)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                BotAvatar(bot: bot, size: 38),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Flexible(child: Text(text(bot['name']) ?? '', style: body(14.5, weight: FontWeight.w700))),
                      if (bot['blocked'] == true) ...[const SizedBox(width: 6), Pill(label: tr('вимкнено'), color: danger)],
                    ]),
                    if (_names(bot['commands']).isNotEmpty)
                      Text(_names(bot['commands']).map((c) => '/$c').join(' '), style: body(12.5, color: primary)),
                    Text(maps(bot['permissions']).where((p) => p['on'] == true).map((p) => tr(text(p['label']) ?? '')).join(' · '), style: body(11.5, color: muted)),
                  ]),
                ),
                if (canManage)
                  IconButton(
                    tooltip: tr('Прибрати бота'),
                    onPressed: () => _remove(bot),
                    icon: Icon(LucideIcons.trash2, size: 18, color: muted),
                  ),
              ]),
            ),
      ]),
    );
  }
}

List<String> _names(Object? value) => value is List ? [for (final v in value) '$v'] : const [];

/// Додати бота за посиланням-запрошенням (/bots/{client}/install): куди (ЛС, сім'я, клан/гільдія, спільнота) і які права.
class BotInstallScreen extends StatefulWidget {
  const BotInstallScreen({super.key, required this.client, this.permissions});

  final String client;
  final String? permissions;

  @override
  State<BotInstallScreen> createState() => _BotInstallScreenState();
}

class _BotInstallScreenState extends State<BotInstallScreen> {
  Map<String, dynamic>? data;
  Object? error;
  String? target;
  final granted = <int>{};
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_load()));
  }

  Future<void> _load() async {
    final query = widget.permissions != null ? '?permissions=${Uri.encodeQueryComponent(widget.permissions!)}' : '';
    try {
      final next = await AppScope.read(context).session.api.get(Api.site('/bots/${Uri.encodeComponent(widget.client)}/install$query'));
      if (!mounted) return;
      final installed = _names(next['installed']).toSet();
      final free = maps(next['targets']).where((t) => !installed.contains('${t['type']}:${t['id']}'));
      setState(() {
        data = next;
        granted
          ..clear()
          ..addAll([for (final p in maps(next['permissions'])) if (p['on'] == true) intOf(p['bit'])]);
        target = free.isEmpty ? null : '${free.first['type']}:${free.first['id']}';
      });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _install() async {
    final picked = target;
    if (picked == null || busy) return;
    final parts = picked.split(':');
    setState(() => busy = true);
    try {
      await AppScope.read(context).session.api.post(Api.site('/bots/${Uri.encodeComponent(widget.client)}/install'), {
        'target_type': parts[0],
        'target_id': int.parse(parts[1]),
        'permissions': granted.toList(),
      });
      if (!mounted) return;
      toast(context, tr('Бота додано'));
      Navigator.of(context).maybePop();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return ScreenScroll(children: [
        PageTitle(tr('Додати бота')),
        if (error != null) Glass(child: Text(tr('Цього бота не можна встановити.'), style: body(14, color: muted))) else const LoadingSkeleton(id: 'bot_install', like: SkeletonLike.fields),
      ]);
    }
    final bot = mapOf(d['bot']);
    final installed = _names(d['installed']).toSet();
    return ScreenScroll(children: [
      Glass(
        child: Row(children: [
          BotAvatar(bot: bot, size: 52),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('Додати бота').toUpperCase(), style: body(11, color: muted, weight: FontWeight.w700)),
              Text(text(bot['name']) ?? '', style: body(22, weight: FontWeight.w800)),
              if (text(bot['description']) != null) Text(text(bot['description'])!, style: body(13, color: muted)),
            ]),
          ),
        ]),
      ),
      const SizedBox(height: 14),
      Text(tr('Куди додати'), style: body(14, weight: FontWeight.w700)),
      const SizedBox(height: 8),
      for (final t in maps(d['targets']))
        Builder(builder: (context) {
          final key = '${t['type']}:${t['id']}';
          final done = installed.contains(key);
          final on = target == key;
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Material(
              color: on ? primary.withValues(alpha: 0.12) : field,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: on ? primary : line)),
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: done ? null : () => setState(() => target = key),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(tr(text(t['name']) ?? ''), style: body(14.5, weight: FontWeight.w600)),
                        Text(tr(text(t['hint']) ?? ''), style: body(12, color: muted)),
                      ]),
                    ),
                    if (done) Pill(label: tr('уже додано'), color: green) else if (on) Icon(LucideIcons.check, size: 18, color: primary),
                  ]),
                ),
              ),
            ),
          );
        }),
      Text(tr('Додавати ботів у сім’ю, клан, гільдію чи спільноту можуть лише керівники.'), style: body(12, color: muted)),
      const SizedBox(height: 14),
      Text(tr('Права бота'), style: body(14, weight: FontWeight.w700)),
      for (final p in maps(d['permissions']))
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          controlAffinity: ListTileControlAffinity.leading,
          value: granted.contains(intOf(p['bit'])),
          onChanged: (v) => setState(() => v == true ? granted.add(intOf(p['bit'])) : granted.remove(intOf(p['bit']))),
          title: Text(tr(text(p['label']) ?? ''), style: body(14)),
        ),
      const SizedBox(height: 10),
      PrimaryButton(label: tr('Додати бота'), icon: LucideIcons.bot, busy: busy, onPressed: target == null ? null : _install),
      const SizedBox(height: 8),
      Text(tr('Бот бачить лише відкриті текстові канали й чат групи. Прибрати його можна будь-коли в налаштуваннях групи.'), style: body(12, color: muted)),
      if (bot['mine'] != true) ...[
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => _report(mapOf(d['report_reasons'])),
            icon: Icon(LucideIcons.flag, size: 16, color: muted),
            label: Text(bot['reported'] == true ? tr('Скаргу надіслано — змінити') : tr('Поскаржитися на бота'), style: body(13, color: muted)),
          ),
        ),
      ],
    ]);
  }

  /// Скарга на бота: причина й подробиці (одна відкрита на людину — повторна оновлює її).
  Future<void> _report(Map<String, dynamic> reasons) async {
    final note = TextEditingController();
    String? reason;
    final sent = await showGcSheet<bool>(
      context,
      title: tr('Що не так з ботом?'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Wrap(spacing: 8, runSpacing: 6, children: [
            for (final e in reasons.entries)
              ChoiceChip(label: Text(tr(text(e.value) ?? e.key)), selected: reason == e.key, onSelected: (_) => setSheet(() => reason = e.key)),
          ]),
          const SizedBox(height: 12),
          GcField(controller: note, label: tr('Подробиці (необов’язково)'), maxLines: 3),
          const SizedBox(height: 12),
          PrimaryButton(
            label: tr('Надіслати скаргу'),
            icon: LucideIcons.flag,
            onPressed: reason == null
                ? null
                : () async {
                    try {
                      await AppScope.read(context).session.api.post(Api.site('/bots/${Uri.encodeComponent(widget.client)}/report'), {'reason': reason, 'note': note.text});
                      if (sheet.mounted) Navigator.of(sheet).pop(true);
                    } catch (e) {
                      if (sheet.mounted) toast(sheet, e);
                    }
                  },
          ),
        ]),
      ),
    );
    note.dispose();
    if (sent == true && mounted) {
      toast(context, tr('Дякуємо! Скаргу отримали — модератори перевірять бота.'));
      unawaited(_load());
    }
  }
}

/// Каталог ботів (як на сайті /bots): пошук, категорії, популярні/нові, «Додати» — на екран встановлення.
class BotCatalogScreen extends StatefulWidget {
  const BotCatalogScreen({super.key});

  @override
  State<BotCatalogScreen> createState() => _BotCatalogScreenState();
}

class _BotCatalogScreenState extends State<BotCatalogScreen> {
  final search = TextEditingController();
  Map<String, dynamic>? data;
  Object? error;
  String category = '';
  String sort = 'popular';
  int page = 1;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_load()));
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> _load({int to = 1}) async {
    final q = search.text.trim();
    final query = [
      if (q.isNotEmpty) 'q=${Uri.encodeQueryComponent(q)}',
      if (category.isNotEmpty) 'category=$category',
      if (sort != 'popular') 'sort=$sort',
      if (to > 1) 'page=$to',
    ].join('&');
    try {
      final next = await AppScope.read(context).session.api.get(Api.site('/bots${query.isEmpty ? '' : '?$query'}'));
      if (!mounted) return;
      setState(() {
        error = null;
        page = to;
        final old = data;
        if (to > 1 && old != null) {
          final bots = mapOf(next['bots']);
          bots['data'] = [...maps(mapOf(old['bots'])['data']), ...maps(bots['data'])];
          next['bots'] = bots;
        }
        data = next;
      });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  void _filter(void Function() change) {
    setState(change);
    unawaited(_load());
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    final categories = d == null ? const <String, dynamic>{} : mapOf(d['categories']);
    final paged = d == null ? const <String, dynamic>{} : mapOf(d['bots']);
    final bots = maps(paged['data']);
    final more = intOf(paged['current_page']) < intOf(paged['last_page']);
    return ScreenScroll(onRefresh: _load, children: [
      PageTitle(tr('Каталог ботів'), subtitle: tr('Модерація, міні-ігри й сповіщення для вашої групи'), back: true),
      SearchField(controller: search, hint: tr('Пошук: назва чи що вміє бот'), onSearch: (_) => _filter(() {})),
      const SizedBox(height: 10),
      ChipRow(
        options: [('', tr('Усі')), for (final e in categories.entries) (e.key, tr('${e.value}'))],
        selected: category,
        onSelect: (v) => _filter(() => category = v),
      ),
      const SizedBox(height: 8),
      ChipRow(
        compact: true,
        options: [('popular', tr('Популярні')), ('new', tr('Нові'))],
        selected: sort,
        onSelect: (v) => _filter(() => sort = v),
      ),
      const SizedBox(height: 12),
      if (d == null)
        error != null ? Glass(child: Text(tr('Не вдалося завантажити каталог.'), style: body(14, color: muted))) : const LoadingSkeleton(id: 'bot_catalog', like: SkeletonLike.notes)
      else if (bots.isEmpty)
        EmptyState(
          icon: LucideIcons.bot,
          title: search.text.trim().isNotEmpty || category.isNotEmpty ? tr('Нічого не знайшли') : tr('У каталозі ще немає ботів'),
          text: search.text.trim().isNotEmpty || category.isNotEmpty ? tr('Спробуйте інше слово чи категорію.') : null,
        )
      else ...[
        for (final bot in bots)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  BotAvatar(bot: bot, size: 44),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(bot['name']) ?? '', style: body(15.5, weight: FontWeight.w700)),
                      Text(
                        [
                          if (categories[bot['category']] != null) tr('${categories[bot['category']]}'),
                          '${intOf(bot['installs'])} ${plural(intOf(bot['installs']), tr('група'), tr('групи'), tr('груп'))}',
                          if (bot['builder'] == true) tr('конструктор'),
                        ].join(' · '),
                        style: body(12, color: muted),
                      ),
                    ]),
                  ),
                ]),
                if (text(bot['description']) != null) ...[
                  const SizedBox(height: 8),
                  Text(text(bot['description'])!, style: body(13.5, color: soft), maxLines: 3, overflow: TextOverflow.ellipsis),
                ],
                if (_names(bot['commands']).isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(_names(bot['commands']).map((c) => '/$c').join('  '), style: body(12.5, color: primary), maxLines: 1, overflow: TextOverflow.ellipsis),
                ],
                const SizedBox(height: 10),
                PrimaryButton(
                  label: tr('Додати'),
                  icon: LucideIcons.plus,
                  compact: true,
                  onPressed: () => context.push('/bots/${Uri.encodeComponent(text(bot['client_id']) ?? '')}/install?permissions=${text(bot['permissions']) ?? ''}'),
                ),
              ]),
            ),
          ),
        if (more) GhostButton(label: tr('Показати ще'), onPressed: () => _load(to: page + 1)),
      ],
    ]);
  }
}

/// Особиста бесіда з ботом: видно, що це бот, і його можна вимкнути —
/// тоді він більше не пише й не надсилає сповіщень (як на сайті).
class DirectBotBar extends StatefulWidget {
  const DirectBotBar({super.key, required this.conversationId, required this.bot, required this.onChanged});

  final int conversationId;
  final Map<String, dynamic> bot;
  final VoidCallback onChanged;

  @override
  State<DirectBotBar> createState() => _DirectBotBarState();
}

class _DirectBotBarState extends State<DirectBotBar> {
  bool busy = false;

  Future<void> _toggle() async {
    final enabled = widget.bot['enabled'] == true;
    setState(() => busy = true);
    try {
      final res = await AppScope.read(context).session.api.put(Api.site('/messages/${widget.conversationId}/bot'), {'enabled': !enabled});
      if (!mounted) return;
      toast(context, text(res['message']) ?? tr('Готово'));
      widget.onChanged();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bot = widget.bot;
    final enabled = bot['enabled'] == true;
    final name = text(bot['name']) ?? tr('Бот');
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
      child: Glass(
        padding: const EdgeInsets.fromLTRB(10, 8, 6, 8),
        child: Row(children: [
          BotAvatar(bot: bot, size: 26),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              enabled
                  ? tr('Це бот «{name}». Він може писати вам і надсилати сповіщення.', {'name': name})
                  : tr('Ви вимкнули бота «{name}»: він не пише вам і не надсилає сповіщень.', {'name': name}),
              style: body(12, color: muted),
            ),
          ),
          const SizedBox(width: 6),
          TextButton.icon(
            onPressed: busy ? null : _toggle,
            icon: const Icon(LucideIcons.power, size: 15),
            label: Text(enabled ? tr('Вимкнути бота') : tr('Увімкнути'), style: body(12, weight: FontWeight.w600)),
          ),
        ]),
      ),
    );
  }
}
