import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';
import 'media_pick.dart';
import 'ui/glass_controls.dart';

/// Спільнота сервера: петиції власнику, баг-репорти, історія сервера й оцінка адміністрації.
class ServerCommunityPanel extends StatefulWidget {
  const ServerCommunityPanel({required this.slug, super.key});
  final String slug;

  @override
  State<ServerCommunityPanel> createState() => _ServerCommunityPanelState();
}

class _ServerCommunityPanelState extends SafeState<ServerCommunityPanel> {
  Map<String, dynamic>? hub;
  String tab = 'petitions';

  String get _base => '/servers/${widget.slug}';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).session.api.get(Api.site('$_base/community'));
      if (mounted) setState(() => hub = mapOf(r));
    } catch (_) {}
  }

  Future<bool> _post(String path, Map<String, dynamic> body, {String? success}) async {
    final api = AppScope.read(context).session.api;
    final ok = await attempt(context, () => api.post(Api.site('$_base$path'), body), success: success);
    if (ok) await _load();
    return ok;
  }

  Future<void> _form(String title, List<(String, String, int)> fields, Future<bool> Function(Map<String, String> v) onSend, {String action = 'Надіслати', String required = 'title'}) async {
    final controllers = {for (final f in fields) f.$1: TextEditingController()};
    Future<bool> send() async {
      final needed = fields.firstWhere((f) => f.$1 == required);
      if (!filled(context, {needed.$2: controllers[required]!})) return false;
      return onSend({for (final e in controllers.entries) e.key: e.value.text.trim()});
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: title,
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final f in fields) ...[
          GcField(controller: controllers[f.$1]!, label: f.$2, maxLines: f.$3, minLines: f.$3 > 1 ? 2 : null),
          const SizedBox(height: 8),
        ],
        SendButton(label: tr(action), send: send),
      ]),
    );
  }

  Future<void> _newPetition() async {
    await _form(tr('Петиція власнику'), [('title', tr('Що пропонуєте змінити'), 1), ('body', tr('Чому це важливо для гравців'), 4)],
        (v) => _post('/petitions', v, success: tr('Петицію створено.')), action: 'Подати петицію');
  }

  Future<void> _answer(Map<String, dynamic> p) async {
    String status = 'accepted';
    final answer = TextEditingController();
    Future<bool> send() async {
      if (!filled(context, {tr('Відповідь'): answer})) return false;
      return _post('/petitions/${p['id']}/answer', {'status': status, 'answer': answer.text.trim()}, success: tr('Відповідь опубліковано.'));
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Офіційна відповідь'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Segmented(
            options: [SegmentOption('accepted', tr('Прийнято')), SegmentOption('rejected', tr('Відхилено')), SegmentOption('answered', tr('Відповідь'))],
            selected: status,
            onSelect: (v) => set(() => status = v),
          ),
          const SizedBox(height: 8),
          GcField(controller: answer, label: tr('Офіційна відповідь'), maxLines: 4, minLines: 2),
          const SizedBox(height: 10),
          SendButton(label: tr('Опублікувати відповідь'), send: send),
        ]),
      ),
    );
  }

  Future<void> _newBug() async {
    final title = TextEditingController();
    final bodyCtrl = TextEditingController();
    final coords = TextEditingController();
    XFile? shot;
    Future<bool> send() async {
      if (!filled(context, {tr('Що зламалось'): title})) return false;
      final api = AppScope.read(context).session.api;
      final files = shot == null ? <http.MultipartFile>[] : [await http.MultipartFile.fromPath('image', shot!.path)];
      if (!mounted) return false;
      final sent = await attempt(
        context,
        () => api.upload(Api.site('$_base/bugs'), {'title': title.text.trim(), 'body': bodyCtrl.text.trim(), 'coords': coords.text.trim()}, files),
        success: tr('Дякуємо! Власник побачить звіт.'),
      );
      if (sent) await _load();
      return sent;
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Повідомити про баг'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          GcField(controller: title, label: tr('Що зламалося')),
          const SizedBox(height: 8),
          GcField(controller: bodyCtrl, label: tr('Як відтворити'), maxLines: 4, minLines: 2),
          const SizedBox(height: 8),
          GcField(controller: coords, label: tr('Координати чи місце (X, Y, Z)')),
          const SizedBox(height: 8),
          GhostButton(
            label: shot == null ? tr('Додати скриншот') : tr('Скриншот додано'),
            icon: shot == null ? LucideIcons.imagePlus : LucideIcons.check,
            onPressed: () async {
              final picked = await MediaPick.image(imageQuality: 85, maxWidth: 1920);
              if (picked != null) set(() => shot = picked);
            },
          ),
          const SizedBox(height: 10),
          SendButton(label: tr('Надіслати'), send: send),
        ]),
      ),
    );
  }

  Future<void> _bugStatus(Map<String, dynamic> b, Map<String, dynamic> statuses) async {
    final note = TextEditingController();
    final picked = await showGcSheet<String>(
      context,
      form: true,
      title: tr('Статус звіту'),
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: note, label: tr('Коментар гравцю (необов’язково)')),
        const SizedBox(height: 8),
        for (final e in statuses.entries.where((e) => e.key != b['status']))
          Padding(padding: const EdgeInsets.only(bottom: 6), child: GhostButton(label: '${e.value}', onPressed: () => Navigator.pop(sheet, e.key))),
      ]),
    );
    if (picked != null) await _post('/bugs/${b['id']}/status', {'status': picked, 'note': note.text.trim()});
  }

  Future<void> _newChronicle(Map<String, dynamic> kinds, bool manage) async {
    String kind = 'event';
    DateTime date = DateTime.now();
    final title = TextEditingController();
    final bodyCtrl = TextEditingController();
    Future<bool> send() async {
      if (!filled(context, {tr('Що сталося'): title})) return false;
      return _post('/chronicle', {
        'kind': kind,
        'title': title.text.trim(),
        'body': bodyCtrl.text.trim(),
        'happened_on': '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}',
      }, success: manage ? tr('Додано в історію.') : tr('Надіслано на перевірку.'));
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: manage ? tr('Додати подію') : tr('Запропонувати подію'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final e in kinds.entries) ChoiceChip(label: Text('${e.value}'), selected: kind == e.key, onSelected: (_) => set(() => kind = e.key)),
          ]),
          const SizedBox(height: 8),
          GhostButton(
            label: '${date.day.toString().padLeft(2, '0')}.${date.month.toString().padLeft(2, '0')}.${date.year}',
            icon: LucideIcons.calendar,
            onPressed: () async {
              final d = await pickGlassDate(context: context, initialDate: date, firstDate: DateTime(2010), lastDate: DateTime.now());
              if (d != null) set(() => date = d);
            },
          ),
          const SizedBox(height: 8),
          GcField(controller: title, label: tr('Що сталося')),
          const SizedBox(height: 8),
          GcField(controller: bodyCtrl, label: tr('Подробиці'), maxLines: 3, minLines: 2),
          const SizedBox(height: 10),
          SendButton(label: tr('Зберегти'), send: send),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final h = hub;
    if (h == null) return const SizedBox.shrink();
    final manage = h['can_manage'] == true;
    final tabs = [
      if (h['petitions'] is Map) SegmentOption('petitions', tr('Петиції'), icon: LucideIcons.megaphone),
      if (h['bugs'] is Map) SegmentOption('bugs', tr('Баги'), icon: LucideIcons.bug),
      if (h['chronicle'] is Map) SegmentOption('chronicle', tr('Історія'), icon: LucideIcons.history),
      if (h['admin_rating'] is Map) SegmentOption('admin', tr('Адмінка'), icon: LucideIcons.shieldCheck),
      if (h['whitelist'] is Map) SegmentOption('whitelist', tr('Вайтлист'), icon: LucideIcons.clipboardCheck),
      if (h['quests'] is List) SegmentOption('quests', tr('Квести'), icon: LucideIcons.target),
      if (h['backstory'] == true) SegmentOption('backstory', tr('Квента'), icon: LucideIcons.sparkles),
      if (h['uptime'] is Map || h['ping'] is Map) SegmentOption('status', tr('Стан'), icon: LucideIcons.activity),
    ];
    if (tabs.isEmpty) return const SizedBox.shrink();
    final active = tabs.any((t) => t.id == tab) ? tab : tabs.first.id;

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionLabel(tr('Спільнота сервера')),
      if (manage)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: GhostButton(label: tr('Кабінет власника'), icon: LucideIcons.layoutDashboard, compact: true, onPressed: () => context.push('/servers/${widget.slug}/manage')),
        ),
      Segmented(options: tabs, selected: active, onSelect: (v) => setState(() => tab = v)),
      const SizedBox(height: 10),
      if (active == 'petitions') ..._petitions(mapOf(h['petitions']), manage),
      if (active == 'bugs') ..._bugs(mapOf(h['bugs']), manage),
      if (active == 'chronicle') ..._chronicle(mapOf(h['chronicle']), manage),
      if (active == 'admin') ..._admin(mapOf(h['admin_rating'])),
      if (active == 'whitelist') ..._whitelist(mapOf(h['whitelist'])),
      if (active == 'quests') ..._quests(maps(h['quests']), h['played'] == true),
      if (active == 'backstory') ..._backstory(h),
      if (active == 'status') ..._status(mapOf(h['uptime']), mapOf(h['ping']), mapOf(h['card'])),
    ]);
  }

  List<Widget> _petitions(Map<String, dynamic> d, bool manage) {
    final statuses = mapOf(d['statuses']);
    return [
      PrimaryButton(label: tr('Подати петицію'), icon: LucideIcons.megaphone, compact: true, onPressed: _newPetition),
      if (maps(d['items']).isEmpty) QuietEmpty(icon: LucideIcons.megaphone, text: tr('Петицій ще немає — запропонуйте першу.')),
      for (final p in maps(d['items']))
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Glass(
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: p['status'] == 'open' ? () => _post('/petitions/${p['id']}/vote', {}) : null,
                child: Container(
                  width: 46,
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  decoration: BoxDecoration(color: p['voted'] == true ? primary.withValues(alpha: 0.25) : fg.withValues(alpha: 0.06), borderRadius: BorderRadius.circular(10)),
                  child: Column(children: [Icon(LucideIcons.thumbsUp, size: 16, color: p['voted'] == true ? fg : muted), Text('${p['votes']}', style: body(12, weight: FontWeight.w700))]),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(p['title']) ?? '', style: body(14, weight: FontWeight.w700)),
                  Text('${statuses[p['status']] ?? ''} · ${text(mapOf(p['author'])['name']) ?? ''}', style: body(11.5, color: muted)),
                  const SizedBox(height: 4),
                  Text(text(p['body']) ?? '', style: body(13, color: soft)),
                  if (text(p['answer']) != null)
                    Container(
                      margin: const EdgeInsets.only(top: 6),
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)),
                      child: Text('${tr('Відповідь власника')}: ${p['answer']}', style: body(12.5)),
                    ),
                  if (manage && p['status'] == 'open')
                    TextButton(onPressed: () => _answer(p), child: Text(tr('Відповісти офіційно'))),
                ]),
              ),
            ]),
          ),
        ),
    ];
  }

  List<Widget> _bugs(Map<String, dynamic> d, bool manage) {
    final statuses = mapOf(d['statuses']);
    final counts = mapOf(d['counts']);
    return [
      Row(children: [
        Expanded(child: Text(tr('Нових {n} · прийнято {a} · виправлено {f}', {'n': '${counts['new']}', 'a': '${counts['accepted']}', 'f': '${counts['fixed']}'}), style: body(12, color: muted))),
        PrimaryButton(label: tr('Баг'), icon: LucideIcons.bug, compact: true, expand: false, onPressed: _newBug),
      ]),
      if (maps(d['items']).isEmpty) QuietEmpty(icon: LucideIcons.bug, text: manage ? tr('Черга порожня — багів не знайдено.') : tr('Ваші звіти з’являться тут разом зі статусом.')),
      for (final b in maps(d['items']))
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text(text(b['title']) ?? '', style: body(14, weight: FontWeight.w700))),
                Text('${statuses[b['status']] ?? ''}', style: body(12, weight: FontWeight.w700, color: b['status'] == 'fixed' ? green : b['status'] == 'new' ? primary : muted)),
              ]),
              const SizedBox(height: 4),
              Text(text(b['body']) ?? '', style: body(13, color: soft)),
              Text([text(mapOf(b['author'])['name']), text(b['coords'])].whereType<String>().join(' · '), style: body(11.5, color: muted)),
              if (text(b['image_url']) != null) Padding(padding: const EdgeInsets.only(top: 6), child: ClipRRect(borderRadius: BorderRadius.circular(10), child: Image.network(text(b['image_url'])!, height: 160, fit: BoxFit.cover))),
              if (text(b['owner_note']) != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${tr('Власник:')} ${b['owner_note']}', style: body(12.5))),
              if (manage) Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => _bugStatus(b, statuses), child: Text(tr('Змінити статус')))),
            ]),
          ),
        ),
    ];
  }

  List<Widget> _chronicle(Map<String, dynamic> d, bool manage) {
    final kinds = mapOf(d['kinds']);
    return [
      GhostButton(label: manage ? tr('Додати подію') : tr('Запропонувати подію'), icon: LucideIcons.plus, compact: true, onPressed: () => _newChronicle(kinds, manage)),
      if (maps(d['items']).isEmpty) QuietEmpty(icon: LucideIcons.history, text: tr('Історія сервера ще не написана.')),
      for (final e in maps(d['items']))
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${e['happened_on']} · ${kinds[e['kind']] ?? ''}${e['status'] == 'pending' ? ' · ${tr('на перевірці')}' : ''}', style: body(11.5, color: e['status'] == 'pending' ? gold : muted)),
              Text(text(e['title']) ?? '', style: body(14, weight: FontWeight.w700)),
              if (text(e['body']) != null) Text(text(e['body'])!, style: body(13, color: soft)),
              if (maps(e['top']).isNotEmpty) Text([for (var i = 0; i < maps(e['top']).length; i++) '${i + 1}. ${maps(e['top'])[i]['name']}'].join('  '), style: body(12, color: gold)),
              if (manage && e['status'] == 'pending')
                Row(children: [
                  TextButton(onPressed: () => _post('/chronicle/${e['id']}/decide', {'approve': true}), child: Text(tr('Додати'))),
                  TextButton(onPressed: () => _post('/chronicle/${e['id']}/decide', {'approve': false}), child: Text(tr('Відхилити'))),
                ]),
            ]),
          ),
        ),
    ];
  }

  List<Widget> _admin(Map<String, dynamic> d) {
    final months = maps(d['months']);
    final mine = mapOf(d['mine']);
    return [
      Glass(
        child: SizedBox(
          height: 110,
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (final m in months)
              Expanded(
                child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                  Text(m['avg'] == null ? '—' : '${m['avg']}', style: body(12, weight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  Container(height: (((m['avg'] as num?) ?? 0) / 5) * 60 + 2, margin: const EdgeInsets.symmetric(horizontal: 4), decoration: BoxDecoration(color: primary.withValues(alpha: 0.6), borderRadius: const BorderRadius.vertical(top: Radius.circular(6)))),
                  const SizedBox(height: 4),
                  Text('${m['month']}'.substring(5), style: body(10.5, color: muted)),
                ]),
              ),
          ]),
        ),
      ),
      const SizedBox(height: 8),
      if (d['can_rate'] == true) ...[
        Text(tr('Як адміністрація працює цього місяця?'), style: body(13, color: soft)),
        Row(children: [
          for (var n = 1; n <= 5; n++)
            IconButton(
              tooltip: tr('{n} з 5', {'n': '$n'}),
              onPressed: () => _post('/admin-rating', {'score': n}, success: tr('Оцінку за цей місяць збережено.')),
              icon: Icon(LucideIcons.star, color: n <= ((mine['score'] as num?) ?? 0) ? gold : muted),
            ),
        ]),
      ] else if (hub?['can_manage'] != true)
        Text(tr('Оцінити адміністрацію можна, поставивши «граю тут».'), style: body(12, color: muted)),
      for (final c in maps(d['comments']))
        Padding(padding: const EdgeInsets.only(top: 6), child: Text('${'★' * ((c['score'] as num?)?.toInt() ?? 0)} ${c['comment']} — ${c['name']}', style: body(12.5, color: soft))),
    ];
  }

  // ───────── Вайтлист, квести, квента ─────────

  List<Widget> _whitelist(Map<String, dynamic> d) {
    final mine = mapOf(d['mine']);
    final questions = (d['questions'] as List? ?? const []).map((q) => '$q').toList();
    final canApply = d['open'] == true && (mine.isEmpty || mine['status'] == 'rejected');
    final labels = {'pending': tr('На розгляді'), 'approved': tr('Схвалено'), 'rejected': tr('Відхилено')};
    return [
      Text(tr('Ваш GC ID — {id}. Сервер перевіряє за ним, чи вас прийнято.', {'id': '${d['gc_id']}'}), style: body(12, color: muted)),
      const SizedBox(height: 8),
      if (mine.isNotEmpty)
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(mine['character_name']) ?? '', style: body(14, weight: FontWeight.w700)),
            Text(labels[mine['status']] ?? '', style: body(12.5, weight: FontWeight.w700, color: mine['status'] == 'approved' ? green : mine['status'] == 'rejected' ? danger : gold)),
            if (text(mine['note']) != null) Text(text(mine['note'])!, style: body(12.5, color: soft)),
          ]),
        ),
      if (d['open'] != true) QuietEmpty(icon: LucideIcons.clipboardCheck, text: tr('Сервер зараз не приймає заявок у вайтлист.')),
      if (canApply)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: PrimaryButton(
            label: tr('Подати заявку'),
            icon: LucideIcons.clipboardCheck,
            compact: true,
            onPressed: () async {
              await _form(
                tr('Заявка у вайтлист'),
                [('character_name', tr('Ім’я персонажа'), 1), for (var i = 0; i < questions.length; i++) ('q$i', questions[i], 3)],
                (v) => _post('/whitelist', {'character_name': v['character_name'], 'answers': [for (var i = 0; i < questions.length; i++) v['q$i'] ?? '']}, success: tr('Заявку надіслано.')),
                action: 'Подати заявку',
                required: 'character_name',
              );
            },
          ),
        ),
    ];
  }

  List<Widget> _quests(List<Map<String, dynamic>> quests, bool played) {
    if (quests.isEmpty) return [QuietEmpty(icon: LucideIcons.target, text: tr('Власник ще не додав квестів.'))];
    final hints = {'streak': tr('Заходьте в гру щодня — сервер рахує сам.'), 'code': tr('Знайдіть код у грі й введіть тут.'), 'server': tr('Виконання підтверджує сервер.')};
    return [
      for (final q in quests)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Icon(q['completed'] == true ? LucideIcons.check : LucideIcons.target, size: 16, color: q['completed'] == true ? green : primary),
                const SizedBox(width: 8),
                Expanded(child: Text(text(q['title']) ?? '', style: body(14, weight: FontWeight.w700))),
                Text('${q['progress']}/${q['target']}', style: body(12, color: soft)),
              ]),
              if (text(q['description']) != null) Text(text(q['description'])!, style: body(12.5, color: soft)),
              Text(['+${q['xp']} XP', if (text(q['reward']) != null) tr('нагорода: {r}', {'r': '${q['reward']}'}), hints[q['kind']] ?? ''].join(' · '), style: body(11.5, color: muted)),
              if (((q['target'] as num?) ?? 1) > 1)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (((q['progress'] as num?) ?? 0) / ((q['target'] as num?) ?? 1)).clamp(0, 1).toDouble(), minHeight: 5, color: primary, backgroundColor: fg.withValues(alpha: 0.1))),
                ),
              if (q['kind'] == 'code' && q['completed'] != true && played)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    icon: const Icon(LucideIcons.keyRound, size: 16),
                    label: Text(tr('Ввести код')),
                    onPressed: () async {
                      final api = AppScope.read(context).session.api;
                      await _form(tr('Код з гри'), [('code', tr('Код з гри'), 1)], (v) async {
                        final r = mapOf(await api.post(Api.site('$_base/quests/${q['id']}/code'), {'code': v['code']}));
                        if (!mounted) return true;
                        final ok = r['ok'] == true;
                        toast(context, ok ? tr('Квест виконано: +{xp} XP', {'xp': '${q['xp']}'}) : tr('Код не підходить.'), kind: ok ? ToastKind.success : ToastKind.error);
                        if (ok) await _load();
                        return ok;
                      }, action: 'Перевірити', required: 'code');
                    },
                  ),
                ),
            ]),
          ),
        ),
    ];
  }

  List<Widget> _status(Map<String, dynamic> up, Map<String, dynamic> ping, Map<String, dynamic> card) {
    String dur(num m) => m >= 60 ? tr('{h} год {m} хв', {'h': '${m ~/ 60}', 'm': '${m.toInt() % 60}'}) : tr('{m} хв', {'m': '$m'});
    final isUp = up['is_up'];
    return [
      if (up.isNotEmpty)
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(LucideIcons.circle, size: 10, color: isUp == null ? muted : isUp == true ? green : danger),
              const SizedBox(width: 6),
              Text(isUp == null ? tr('Стан ще невідомий') : isUp == true ? tr('Працює') : tr('Не працює'), style: body(14, weight: FontWeight.w700)),
            ]),
            if (up['percent'] != null) Text(tr('Аптайм 30 днів: {p}%', {'p': '${up['percent']}'}), style: body(12.5, color: soft)),
            Text(tr('Падінь за 7 днів: {n}', {'n': '${up['downs_7d'] ?? 0}'}), style: body(12.5, color: soft)),
            for (final e in maps(up['events']).take(6))
              Text(
                '${ago(e['at'])} · ${e['up'] == true ? tr('піднявся · працював {d}', {'d': dur((e['minutes'] as num?) ?? 0)}) : tr('впав · лежав {d}', {'d': dur((e['minutes'] as num?) ?? 0)})}',
                style: body(11.5, color: e['up'] == true ? muted : danger),
              ),
            const SizedBox(height: 4),
            Text(tr('Підпишіться на сервер — напишемо, коли він знову запрацює після падіння.'), style: body(11.5, color: muted)),
          ]),
        ),
      if (ping.isNotEmpty) ...[
        const SizedBox(height: 8),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Пінг гравців за 7 днів'), style: body(14, weight: FontWeight.w700)),
            Text(
              ping['reports'] == 0
                  ? tr('Ще немає замірів. Пінг міряє ПК-програма GameCon: відкрийте цей сервер у ній.')
                  : tr('Медіана {m} мс · у 90% гравців до {p} мс · втрати {l}% · гравців: {n}', {'m': '${ping['median'] ?? '—'}', 'p': '${ping['p90'] ?? '—'}', 'l': '${ping['loss'] ?? 0}', 'n': '${ping['players']}'}),
              style: body(12.5, color: soft),
            ),
            if (ping['daily'] is List) ...[
              const SizedBox(height: 6),
              Text(tr('Звіт власнику: середній пінг по днях'), style: body(11.5, color: muted)),
              SizedBox(
                height: 60,
                child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  for (final d in maps(ping['daily']))
                    Expanded(
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: 1),
                        height: d['ping'] == null ? 2 : ((d['ping'] as num) / maps(ping['daily']).fold<num>(1, (m, x) => ((x['ping'] as num?) ?? 0) > m ? (x['ping'] as num) : m)) * 56 + 2,
                        decoration: BoxDecoration(color: (((d['loss'] as num?) ?? 0) > 5 ? danger : primary).withValues(alpha: 0.7), borderRadius: const BorderRadius.vertical(top: Radius.circular(3))),
                      ),
                    ),
                ]),
              ),
            ],
          ]),
        ),
      ],
      if (card.isNotEmpty) ...[
        const SizedBox(height: 8),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Картка для сайту й Discord'), style: body(14, weight: FontWeight.w700)),
            Text(tr('Онлайн, аптайм і черга. JSON — для Discord-бота, віджет — для сайту сервера.'), style: body(12, color: muted)),
            SelectableText('${card['json']}', style: body(11.5, color: soft)),
            SelectableText('${card['embed']}', style: body(11.5, color: soft)),
          ]),
        ),
      ],
    ];
  }

  List<Widget> _backstory(Map<String, dynamic> h) {
    final questions = (mapOf(h['whitelist'])['questions'] as List? ?? const []).map((q) => '$q').toList();
    final characters = maps(h['characters']);
    return [
      Text(tr('ШІ напише чернетку біографії з урахуванням сервера — ви правите й зберігаєте в персонажа.'), style: body(12.5, color: soft)),
      const SizedBox(height: 8),
      PrimaryButton(
        label: tr('Написати квенту'),
        icon: LucideIcons.sparkles,
        compact: true,
        onPressed: () async {
          final api = AppScope.read(context).session.api;
          Map<String, dynamic>? draft;
          await _form(tr('Квента персонажа'), [
            ('name', tr('Ім’я персонажа'), 1),
            ('age', tr('Вік'), 1),
            ('occupation', tr('Заняття'), 1),
            ('traits', tr('Характер, минуле, мета — кілька слів'), 3),
            for (var i = 0; i < questions.length; i++) ('q$i', questions[i], 2),
          ], (v) async {
            draft = mapOf(await api.post(Api.site('$_base/backstory'), {
              'name': v['name'],
              'age': int.tryParse(v['age'] ?? ''),
              'occupation': v['occupation'],
              'traits': v['traits'],
              'answers': [for (var i = 0; i < questions.length; i++) v['q$i'] ?? ''],
            }));
            return true;
          }, action: 'Написати квенту', required: 'name');
          if (draft == null || !mounted) return;
          final bio = TextEditingController(text: text(draft!['bio']) ?? '');
          final story = TextEditingController(text: text(draft!['story']) ?? '');
          var character = characters.isEmpty ? 0 : (characters.first['id'] as num).toInt();
          Future<bool> send() =>
              attempt(context, () => api.post(Api.site('$_base/backstory/save'), {'character_id': character, 'bio': bio.text.trim(), 'story': story.text.trim()}), success: tr('Квенту збережено в персонажа.'));

          await showGcSheet<bool>(
            context,
            form: true,
            title: tr('Чернетка квенти'),
            builder: (sheet) => StatefulBuilder(
              builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                GcField(controller: bio, label: tr('Коротко'), minLines: 2, maxLines: 5),
                const SizedBox(height: 8),
                GcField(controller: story, label: tr('Квента'), maxLines: 12, minLines: 6),
                const SizedBox(height: 8),
                if (characters.isEmpty)
                  Text(tr('Щоб зберегти квенту, спершу створіть персонажа.'), style: body(12, color: muted))
                else ...[
                  if (characters.length > 1)
                    Segmented(options: [for (final c in characters) SegmentOption('${c['id']}', text(c['name']) ?? '')], selected: '$character', onSelect: (id) => set(() => character = int.parse(id))),
                  const SizedBox(height: 8),
                  SendButton(label: tr('Зберегти в персонажа'), send: send),
                ],
              ]),
            ),
          );
        },
      ),
    ];
  }
}

/// Дошка «Шукаємо сервер / бізнес»: сім’ї й клани пишуть, власники серверів відгукуються.
class ServerSeekScreen extends StatelessWidget {
  const ServerSeekScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'server_seek', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/servers/seek')),
      builder: (data, reload) {
        final kinds = mapOf(data['kinds']);
        final authors = maps(data['authors']);
        final servers = maps(data['servers']);
        final posts = [...maps(data['mine']).where((m) => !maps(data['posts']).any((p) => p['id'] == m['id'])), ...maps(data['posts'])];

        Future<void> create() async {
          var author = authors.first;
          var kind = 'server';
          final title = TextEditingController();
          final bodyCtrl = TextEditingController();
          Future<bool> send() async {
            if (!filled(context, {tr('Заголовок'): title})) return false;
            final ok = await attempt(context, () => api.post(Api.site('/servers/seek'), {'owner_type': author['type'], 'owner_id': author['id'], 'kind': kind, 'title': title.text.trim(), 'body': bodyCtrl.text.trim()}), success: tr('Оголошення опубліковано.'));
            if (ok) await reload();
            return ok;
          }

          await showGcSheet<bool>(
            context,
            form: true,
            title: tr('Нове оголошення'),
            builder: (sheet) => StatefulBuilder(
              builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final a in authors) ChoiceChip(label: Text('${a['name']}'), selected: author == a, onSelected: (_) => set(() => author = a)),
                ]),
                const SizedBox(height: 8),
                Segmented(options: [for (final e in kinds.entries) SegmentOption(e.key, '${e.value}')], selected: kind, onSelect: (v) => set(() => kind = v)),
                const SizedBox(height: 8),
                GcField(controller: title, label: tr('Заголовок')),
                const SizedBox(height: 8),
                GcField(controller: bodyCtrl, label: tr('Склад, онлайн, що важливо'), maxLines: 4, minLines: 2),
                const SizedBox(height: 10),
                SendButton(label: tr('Опублікувати'), send: send),
              ]),
            ),
          );
        }

        Future<void> reply(Map<String, dynamic> post) async {
          final ctrl = TextEditingController();
          Future<bool> send() async {
            if (!filled(context, {tr('Що пропонує ваш сервер'): ctrl})) return false;
            final ok = await attempt(context, () => api.post(Api.site('/servers/seek/${post['id']}/reply'), {'server_id': servers.first['id'], 'body': ctrl.text.trim()}), success: tr('Відгук надіслано.'));
            if (ok) await reload();
            return ok;
          }

          await showGcSheet<bool>(
            context,
            form: true,
            title: tr('Відгукнутися'),
            builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              GcField(controller: ctrl, label: tr('Що пропонує ваш сервер'), maxLines: 3, minLines: 2),
              const SizedBox(height: 10),
              SendButton(label: tr('Відгукнутися'), send: send),
            ]),
          );
        }

        return ScreenScroll(onRefresh: reload, children: [
          Row(children: [
            RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/servers')),
            const SizedBox(width: 8),
            Expanded(child: Text(tr('Шукаємо сервер / бізнес'), style: display(18))),
          ]),
          const SizedBox(height: 8),
          Text(tr('Сім’я чи клан пише, що шукає, — власники серверів відгукуються. Лише оголошення: домовляєтесь самі, GameCon не бере оплату.'), style: body(12.5, color: muted)),
          const SizedBox(height: 10),
          if (authors.isNotEmpty) PrimaryButton(label: tr('Нове оголошення'), icon: LucideIcons.plus, onPressed: create),
          if (posts.isEmpty) QuietEmpty(icon: LucideIcons.search, text: tr('Оголошень поки немає.')),
          for (final p in posts)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Glass(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text('${kinds[p['kind']] ?? ''} · ${mapOf(p['author'])['name']}${p['status'] == 'closed' ? ' · ${tr('закрито')}' : ''}', style: body(11.5, color: muted)),
                  Text(text(p['title']) ?? '', style: body(15, weight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  Text(text(p['body']) ?? '', style: body(13, color: soft)),
                  for (final r in maps(p['replies']))
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: InkWell(
                        onTap: r['server'] is Map ? () => context.push('/servers/${mapOf(r['server'])['slug']}') : null,
                        child: Text('${mapOf(r['server'])['name'] ?? ''} — ${r['body']}', style: body(12.5)),
                      ),
                    ),
                  if (p['status'] == 'open' && p['mine'] != true && servers.isNotEmpty)
                    Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => reply(p), child: Text(tr('Відгукнутися')))),
                  if (p['status'] == 'open' && p['mine'] == true)
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton(
                        onPressed: () async {
                          if (await attempt(context, () => api.post(Api.site('/servers/seek/${p['id']}/close')), success: tr('Оголошення закрито.'))) await reload();
                        },
                        child: Text(tr('Закрити оголошення')),
                      ),
                    ),
                ]),
              ),
            ),
        ]);
      },
    );
  }
}
