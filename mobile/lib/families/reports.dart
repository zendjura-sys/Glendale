import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../offline.dart';
import '../collage.dart';
import '../family_tabs.dart';
import '../posts.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../media_pick.dart';
import '../ui/glass_controls.dart';
import 'bits.dart';

// ───────────────────────── Звіти ─────────────────────────

final reportStatus = {
  'pending': (tr('Очікує'), gold),
  'approved': (tr('Схвалено'), green),
  'rejected': (tr('Відхилено'), dangerSoft),
};

List<Widget> reportsTab(FamilyContext ctx, {required VoidCallback onReport, required void Function(Map<String, dynamic> draft) onDraft}) {
  final drafts = maps(ctx.data['drafts']);
  final listing = Listing.parse(ctx.data['reports']);
  final status = text(ctx.data['status']) ?? '';
  return [
    PrimaryButton(label: tr('Подати звіт'), icon: LucideIcons.filePlus, onPressed: onReport),
    SizedBox(height: 12),
    if (drafts.isNotEmpty) ...[ReportDraftsCard(drafts: drafts, slug: ctx.slug, onOpen: onDraft, reload: ctx.reload), const SizedBox(height: 12)],
    Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        CardTitle(tr('Мої звіти'), icon: LucideIcons.fileText, caps: false),
        SizedBox(height: 10),
        Segmented(
          options: [SegmentOption('', tr('Усі')), SegmentOption('pending', tr('Очікують')), SegmentOption('approved', tr('Схвалені')), SegmentOption('rejected', tr('Відхилені'))],
          selected: ctx.going == null ? status : ctx.going!['status'] ?? '',
          scroll: true,
          onSelect: (value) => ctx.reload(extra: {if (value.isNotEmpty) 'status': value}),
        ),
        const SizedBox(height: 10),
        Swap(
          id: status,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (listing.items.isEmpty)
              QuietEmpty(icon: LucideIcons.fileText, text: tr('Звітів ще немає — подайте перший'))
            else
              for (final r in listing.items) ReportCard(report: r, slug: ctx.slug),
            if (listing.more)
              TextButton(
                onPressed: () => ctx.reload(extra: {if (status.isNotEmpty) 'status': status, 'page': '${listing.current + 1}'}),
                child: Text(tr('Наступна сторінка'), style: body(13, color: primary)),
              ),
          ]),
        ),
      ]),
    ),
  ];
}

/// Чернетки звітів: кадри з програми для ПК або сайту. Бачить лише автор, поки не надішле.
class ReportDraftsCard extends StatelessWidget {
  const ReportDraftsCard({required this.drafts, required this.slug, required this.onOpen, required this.reload, super.key});
  final List<Map<String, dynamic>> drafts;
  final String slug;
  final void Function(Map<String, dynamic> draft) onOpen;
  final Future<void> Function() reload;

  Future<void> _delete(BuildContext context, Map<String, dynamic> d) async {
    if (!await confirm(context, tr('Видалити чернетку разом із кадрами?'), action: tr('Видалити'), danger: true) || !context.mounted) return;
    final ok = await attempt(context, () => AppScope.read(context).session.api.delete(familyPath(slug, 'reports/drafts/${d['id']}')), success: tr('Чернетку видалено.'));
    if (ok) await reload();
  }

  @override
  Widget build(BuildContext context) => Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Чернетки'), icon: LucideIcons.filePenLine, caps: false),
          const SizedBox(height: 4),
          Text(tr('Їх бачите лише ви. Звітом чернетка стане, коли ви її надішлете.'), style: body(12.5, color: muted)),
          for (final d in drafts)
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => onOpen(d),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      width: 72,
                      height: 48,
                      child: maps(d['shots']).isEmpty
                          ? ColoredBox(color: raised, child: Icon(LucideIcons.image, size: 18, color: muted))
                          : AuthImage(path: sitePathOf('${maps(d['shots']).first['url']}')),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(d['type_label']) ?? '', style: body(14, weight: FontWeight.w700)),
                      Text(
                        d['expired'] == true
                            ? tr('Термін подання минув, оновіть дату')
                            : [fullDate(d['event_date']), tr('Кадрів: {v}', {'v': maps(d['shots']).length}), if (d['source'] == 'pc') tr('з ПК')].join(' · '),
                        maxLines: 2,
                        style: body(12.5, color: d['expired'] == true ? gold : muted),
                      ),
                    ]),
                  ),
                  RoundIcon(icon: LucideIcons.trash2, tooltip: tr('Видалити чернетку'), size: 44, onTap: () => _delete(context, d)),
                ]),
              ),
            ),
        ]),
      );
}

String reportSummary(Map<String, dynamic> r) {
  final data = mapOf(r['data']);
  return switch (r['type']) {
    'bizwar' => tr('Перемог: {v} · поразок: {v2}{v3}', {'v': data['wins'] ?? 0, 'v2': data['losses'] ?? 0, 'v3': (data['hours'] as List?)?.isNotEmpty == true ? ' · ${(data['hours'] as List).map((h) => '$h:00').join(', ')}' : ''}),
    'contract' => '${{'light': 'Легкий', 'medium': 'Середній', 'heavy': 'Важкий'}[data['tier']] ?? data['tier']} × ${data['count'] ?? 1}',
    'investment' => tr('Інвестиція {v}', {'v': hryvnia(data['amount'])}),
    _ => text(r['description']) ?? tr('Інше'),
  };
}

class ReportCard extends StatelessWidget {
  const ReportCard({required this.report, required this.slug, this.footer, super.key});
  final Map<String, dynamic> report;
  final String slug;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final status = reportStatus[report['status']] ?? ('—', muted);
    final proofs = maps(report['proofs']);
    final paths = [for (final p in proofs) sitePathOf('${p['url']}')];
    final flags = mapOf(report['flags']);
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: fg.withValues(alpha: 0.035), borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Text('#${report['id']} ', style: body(12, color: faint)),
          Text(text(report['type_label']) ?? '', style: body(14, weight: FontWeight.w700)),
          const Spacer(),
          Pill(label: status.$1, color: status.$2),
        ]),
        const SizedBox(height: 6),
        Text(reportSummary(report), style: body(13, color: soft)),
        if (report['type'] != 'other' && text(report['description']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(text(report['description'])!, style: body(12.5, color: muted))),
        const SizedBox(height: 6),
        Wrap(spacing: 10, runSpacing: 4, children: [
          Text(tr('Дата: {v}', {'v': fullDate(report['event_date'])}), style: body(12, color: muted)),
          if (report['for_friend'] == true) Text(tr('За: {v}', {'v': mapOf(report['beneficiary'])['display']}), style: body(12, color: muted)),
          if (report['for_friend'] == true) Text(tr('Подав: {v}', {'v': mapOf(report['submitter'])['display']}), style: body(12, color: muted)),
          if (intOf(report['reward']) > 0) Text(hryvnia(report['reward']), style: body(12.5, color: green, weight: FontWeight.w700)),
          if (intOf(report['points']) > 0) Text(tr('{v} балів', {'v': report['points']}), style: body(12, color: accent)),
        ]),
        if (flags['similar_reports'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(label: tr('Скриншот схожий на попередні'), icon: LucideIcons.triangleAlert, color: gold)),
        if (paths.isNotEmpty) ...[
          const SizedBox(height: 8),
          SizedBox(
            height: 64,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: paths.length,
              separatorBuilder: (_, _) => const SizedBox(width: 6),
              itemBuilder: (_, i) => TapLabel(tr('Відкрити скриншот'), child: GestureDetector(onTap: () => openAuthImages(context, paths, i), child: SizedBox(width: 64, height: 64, child: AuthImage(path: paths[i])))),
            ),
          ),
        ],
        if (report['reviewer'] != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(tr('Перевірив: {v}{v2}', {'v': mapOf(report['reviewer'])['display'], 'v2': text(report['review_comment']) != null ? ' — «${report['review_comment']}»' : ''}), style: body(12, color: muted)),
          ),
        ?footer,
      ]),
    );
  }
}

// ───────────────────────── Форма звіту ─────────────────────────

Future<bool?> showReportSheet(BuildContext context, String slug, {Map<String, dynamic>? draft}) {
  return AppScope.read(context).player.coverWhile(
        () => showGcSheet<bool>(
          context,
          title: draft == null ? tr('Подати звіт') : tr('Чернетка звіту'),
          height: MediaQuery.sizeOf(context).height * 0.9,
          builder: (sheet) => _ReportForm(slug: slug, draft: draft, onDone: () => Navigator.pop(sheet, true)),
        ),
      );
}

class _ReportForm extends StatefulWidget {
  const _ReportForm({required this.slug, required this.onDone, this.draft});
  final String slug;
  final Map<String, dynamic>? draft;
  final VoidCallback onDone;

  @override
  State<_ReportForm> createState() => _ReportFormState();
}

class _ReportFormState extends SafeState<_ReportForm> with FirstLoad {
  Map<String, dynamic>? page;
  String type = 'bizwar';
  String forWhom = 'self';
  int? beneficiary;
  late DateTime date;
  int wins = 0;
  int losses = 0;
  final hours = <int>{};
  String tier = 'light';
  int count = 1;
  final amount = TextEditingController();
  final description = TextEditingController();
  final proofs = <XFile>[];
  bool busy = false;

  /// Кадри, що вже лежать у чернетці на сервері.
  late List<Map<String, dynamic>> saved = maps(widget.draft?['shots']);

  @override
  void initState() {
    super.initState();
    date = DateTime.now();
    final draft = widget.draft;
    if (draft != null) _fill({...mapOf(draft['data']), 'type': draft['type'], 'description': draft['description']});
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final data = await AppScope.read(context).session.api.get(familyPath(widget.slug, 'reports'));
      if (!mounted) return;
      setState(() {
        page = data;
        final draftDate = widget.draft?['expired'] == true ? null : text(widget.draft?['event_date']);
        date = DateTime.tryParse(draftDate ?? text(mapOf(data['config'])['today']) ?? '') ?? date;
      });
    } catch (e) {
      if (mounted) loadFailed(e, first: page == null);
    }
  }

  @override
  void dispose() {
    amount.dispose();
    description.dispose();
    super.dispose();
  }

  String _iso(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  /// Шаблон заповнює форму; дата й скріншоти лишаються поточні.
  void _apply(Map<String, dynamic> t, Map<String, dynamic> types) {
    setState(() => _fill({...t, if (!types.containsKey(t['type'])) 'type': type}));
  }

  void _fill(Map<String, dynamic> t) {
      type = text(t['type']) ?? type;
      forWhom = text(t['for']) ?? forWhom;
      beneficiary = t['beneficiary_id'] == null ? beneficiary : intOf(t['beneficiary_id']);
      wins = intOf(t['wins'], 0);
      losses = intOf(t['losses'], 0);
      hours
        ..clear()
        ..addAll([for (final h in (t['hours'] as List? ?? const [])) intOf(h)]);
      tier = text(t['tier']) ?? tier;
      count = intOf(t['count'], 1);
      amount.text = t['amount'] == null ? '' : '${t['amount']}';
      description.text = text(t['description']) ?? '';
  }

  /// Поля звіту: однакові для подання й для чернетки.
  Map<String, String> _fields() {
    final fields = <String, String>{
      'type': type,
      'for': forWhom,
      if (forWhom == 'friend' && beneficiary != null) 'beneficiary_id': '$beneficiary',
      'event_date': _iso(date),
      if (description.text.trim().isNotEmpty) 'description': description.text.trim(),
      if (type == 'bizwar') ...{'wins': '$wins', 'losses': '$losses'},
      if (type == 'contract') ...{'tier': tier, 'count': '$count'},
      if (type == 'investment') 'amount': amount.text.trim().replaceAll(' ', ''),
    };
    if (type == 'bizwar') {
      for (final (i, h) in (hours.toList()..sort()).indexed) {
        fields['hours[$i]'] = '$h';
      }
    }
    return fields;
  }

  Future<List<http.MultipartFile>> _files() async => [for (final p in proofs) await http.MultipartFile.fromPath('proofs[]', p.path, filename: p.name)];

  /// Зберегти, не надсилаючи: чернетка чекає тут, на сайті й у програмі для ПК.
  Future<void> _saveDraft() async {
    final api = AppScope.read(context).session.api;
    final id = widget.draft?['id'];
    setState(() => busy = true);
    try {
      await api.upload(familyPath(widget.slug, 'reports/drafts${id == null ? '' : '/$id'}'), {..._fields(), 'description': description.text.trim(), if (hours.isEmpty) 'hours': ''}, await _files());
      if (mounted) toast(context, tr('Чернетку збережено. Звіт ще не надіслано.'));
      widget.onDone();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  /// Колаж додається до доказів, а вихідні скріншоти лишаються: за ними сервер шукає повтори.
  Future<void> _addCollage(int maxProofs) async {
    if (saved.length + proofs.length >= maxProofs) {
      toast(context, tr('Немає місця для колажу: приберіть один скриншот.'), kind: ToastKind.warning);
      return;
    }
    final made = await makeCollage(context, proofs.take(maxCollagePhotos).toList());
    if (made != null && mounted) setState(() => proofs.insert(0, made));
  }

  Future<void> _removeSaved(Map<String, dynamic> shot) async {
    final path = familyPath(widget.slug, 'reports/drafts/${widget.draft!['id']}/shots/${shot['id']}');
    final ok = await attempt(context, () => AppScope.read(context).session.api.delete(path));
    if (ok && mounted) setState(() => saved = saved.where((s) => s['id'] != shot['id']).toList());
  }

  Future<void> _reloadPage() async {
    final data = await AppScope.read(context).session.api.get(familyPath(widget.slug, 'reports'));
    if (mounted) setState(() => page = data);
  }

  Future<void> _saveTemplate() async {
    final name = await askText(context, tr('Зберегти як шаблон'), hint: tr('Назва шаблону'), action: tr('Зберегти'));
    if (name == null || name.trim().isEmpty || !mounted) return;
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.post(familyPath(widget.slug, 'reports/templates'), {
        'name': name.trim(),
        'type': type,
        'for': forWhom,
        if (forWhom == 'friend' && beneficiary != null) 'beneficiary_id': beneficiary,
        if (type == 'bizwar') ...{'wins': wins, 'losses': losses, 'hours': (hours.toList()..sort())},
        if (type == 'contract') ...{'tier': tier, 'count': count},
        if (type == 'investment' && amount.text.trim().isNotEmpty) 'amount': amount.text.trim().replaceAll(' ', ''),
        if (description.text.trim().isNotEmpty) 'description': description.text.trim(),
      }),
    );
    if (ok && mounted) await _reloadPage();
  }

  Future<void> _deleteTemplate(int index) async {
    final ok = await attempt(context, () => AppScope.read(context).session.api.delete(familyPath(widget.slug, 'reports/templates/$index')));
    if (ok && mounted) await _reloadPage();
  }

  Future<void> _submit() async {
    final config = mapOf(page?['config']);
    if (config['require_proof'] == true && proofs.isEmpty && saved.isEmpty) {
      toast(context, tr('Додайте хоча б один скриншот.'));
      return;
    }
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    try {
      final fields = {'client_key': Outbox.clientKey(), ..._fields(), if (widget.draft != null) 'draft_id': '${widget.draft!['id']}'};
      final files = await _files();
      final Map<String, dynamic> result;
      try {
        result = await api.upload(familyPath(widget.slug, 'reports'), fields, files);
      } on ApiException catch (e) {
        if (!Outbox.waits(e)) rethrow;
        // Немає зв’язку — звіт чекає в черзі з усіма скріншотами (група 14D).
        await Outbox.instance.add(
          kind: 'report',
          path: familyPath(widget.slug, 'reports'),
          fields: fields,
          files: [for (final p in proofs) (field: 'proofs[]', path: p.path, name: p.name)],
          label: tr('Звіт за {date}', {'date': _iso(date)}),
        );
        if (mounted) toast(context, tr('Немає мережі — звіт у черзі, надішлемо, щойно з’явиться зв’язок.'));
        widget.onDone();
        return;
      }
      if (mounted) toast(context, text(result['message']) ?? tr('Звіт надіслано.'));
      widget.onDone();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return firstLoad(const ListSkeleton(id: 'family_report', like: SkeletonLike.fields), _load);
    final config = mapOf(data['config']);
    final types = mapOf(config['types']);
    final tiers = mapOf(config['tiers']);
    final rates = mapOf(config['rates']);
    final allHours = [for (final h in (config['hours'] as List? ?? const [])) intOf(h)];
    final roster = maps(data['roster']).where((m) => intOf(m['id']) != intOf(mapOf(data['me'])['id'])).toList();
    final usage = mapOf(mapOf(data['usage'])[_iso(date)]);
    final today = DateTime.tryParse(text(config['today']) ?? '') ?? DateTime.now();
    final minDate = DateTime.tryParse(text(config['min_date']) ?? '') ?? today.subtract(const Duration(days: 2));
    final limit = intOf(config['contract_limit'], 10);
    final maxProofs = intOf(config['max_proofs'], 6);
    final templates = maps(config['templates']);

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      children: [
        Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          for (final (i, t) in templates.indexed)
            InputChip(
              avatar: Icon(LucideIcons.bookmark, size: 14, color: primary),
              label: Text(text(t['name']) ?? '', style: body(13)),
              onPressed: () => _apply(t, types),
              onDeleted: () => _deleteTemplate(i),
              deleteButtonTooltipMessage: tr('Видалити шаблон {name}', {'name': text(t['name']) ?? ''}),
            ),
          ActionChip(
            avatar: Icon(LucideIcons.bookmarkPlus, size: 14, color: muted),
            label: Text(tr('Зберегти як шаблон'), style: body(13, color: muted)),
            onPressed: _saveTemplate,
          ),
        ]),
        const SizedBox(height: 10),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: cellAspect(context, 2.6),
          children: [
            for (final e in types.entries)
              _Choice(
                selected: type == e.key,
                label: '${e.value}',
                icon: switch (e.key) {
                  'bizwar' => LucideIcons.swords,
                  'contract' => LucideIcons.clipboardCheck,
                  'investment' => LucideIcons.piggyBank,
                  _ => LucideIcons.ellipsis,
                },
                onTap: () => setState(() => type = e.key),
              ),
          ],
        ),
        SizedBox(height: 12),
        Segmented(
          options: [SegmentOption('self', tr('За себе'), icon: LucideIcons.userRound), SegmentOption('friend', tr('За друга'), icon: LucideIcons.usersRound)],
          selected: forWhom,
          onSelect: (value) => setState(() => forWhom = value),
        ),
        if (forWhom == 'friend') ...[
          const SizedBox(height: 10),
          GcSelect<int>(value: beneficiary, hint: tr('Оберіть учасника'), expand: true, items: [for (final m in roster) (intOf(m['id']), '${m['display']}')], onChanged: (v) => setState(() => beneficiary = v)),
        ],
        const SizedBox(height: 12),
        LabeledField(
          label: tr('Дата події'),
          hint: tr('Звіт можна подати протягом {v} год', {'v': config['deadline_hours']}),
          child: GhostButton(
            label: '${date.day} ${monthsGenitive[date.month - 1]} ${date.year}',
            icon: LucideIcons.calendar,
            onPressed: () async {
              final picked = await pickGlassDate(context: context, initialDate: date, firstDate: minDate, lastDate: today);
              if (picked != null) setState(() => date = picked);
            },
          ),
        ),
        const SizedBox(height: 12),
        if (type == 'bizwar') ...[
          Row(children: [
            Expanded(child: _Stepper(label: tr('Перемоги'), hint: hryvnia(intOf(rates['bizwar_win']) * 100), value: wins, onChanged: (v) => setState(() => wins = v))),
            const SizedBox(width: 10),
            Expanded(child: _Stepper(label: tr('Поразки'), hint: hryvnia(intOf(rates['bizwar_loss']) * 100), value: losses, onChanged: (v) => setState(() => losses = v))),
          ]),
          const SizedBox(height: 10),
          Text(tr('Години стріл'), style: body(13, color: muted)),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final h in allHours) SelectPill(label: '$h:00', selected: hours.contains(h), onTap: () => setState(() => hours.contains(h) ? hours.remove(h) : hours.add(h))),
          ]), const SizedBox(height: 12),
        ],
        if (type == 'contract') ...[
          Segmented(
            options: [for (final e in tiers.entries) SegmentOption(e.key, '${e.value}', count: '${usage[e.key] ?? 0}/$limit')],
            selected: tier,
            onSelect: (value) => setState(() => tier = value),
          ),
          const SizedBox(height: 6),
          Text(tr('Ставка: {v} за контракт · ліміт {limit} на день кожного рівня', {'v': hryvnia(intOf(rates['contract_$tier']) * 100), 'limit': limit}), style: body(12, color: muted)),
          const SizedBox(height: 10),
          _Stepper(label: tr('Кількість'), value: count, min: 1, max: 10, onChanged: (v) => setState(() => count = v)), const SizedBox(height: 12),
        ],
        if (type == 'investment') ...[
          GcField(controller: amount, label: tr('Сума інвестиції, ₴'), keyboard: TextInputType.number),
          if ((rates['investment_cashback'] ?? 0) != 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text(tr('Кешбек: {v}%', {'v': rates['investment_cashback']}), style: body(12, color: muted))),
        ],
        const SizedBox(height: 12),
        GcField(controller: description, label: type == 'other' ? tr('Що сталося (обов’язково)') : tr('Коментар (необов’язково)'), maxLines: 4, minLines: 2),
        const SizedBox(height: 12),
        Row(children: [
          Text(tr('Скриншоти {v}', {'v': config['require_proof'] == true ? tr('(обов’язково)') : ''}), style: body(13, color: muted)),
          const Spacer(),
          Text('${saved.length + proofs.length}/$maxProofs', style: body(12, color: faint)),
        ]),
        const SizedBox(height: 6),
        SizedBox(
          height: 76,
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final s in saved)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Stack(children: [
                  ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 72, height: 72, child: AuthImage(path: sitePathOf('${s['url']}')))),
                  Positioned(
                    right: 2,
                    top: 2,
                    child: Tooltip(
                      message: tr('Прибрати кадр'),
                      child: GestureDetector(
                        onTap: () => _removeSaved(s),
                        child: Container(decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle), child: const Icon(LucideIcons.x, size: 16, color: Colors.white)),
                      ),
                    ),
                  ),
                ]),
              ),
            for (var i = 0; i < proofs.length; i++)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Stack(children: [
                  ClipRRect(borderRadius: BorderRadius.circular(12), child: Image(image: XFileImage(proofs[i]), width: 72, height: 72, fit: BoxFit.cover)),
                  Positioned(
                    right: 2,
                    top: 2,
                    child: TapLabel(tr('Прибрати'), child: GestureDetector(
                      onTap: () => setState(() => proofs.removeAt(i)),
                      child: Container(decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle), child: const Icon(LucideIcons.x, size: 16)),
                    )),
                  ),
                ]),
              ),
            if (saved.length + proofs.length < maxProofs)
              TapLabel(tr('Додати скриншот'), child: GestureDetector(
                onTap: () async {
                  final picked = await MediaPick.images(imageQuality: 90);
                  if (picked.isNotEmpty) setState(() => proofs.addAll(picked.take(maxProofs - saved.length - proofs.length)));
                },
                child: Container(
                  width: 72,
                  height: 72,
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
                  child: Icon(LucideIcons.imagePlus, color: muted),
                ),
              )),
          ]),
        ),
        if (proofs.length >= 2 && AppScope.of(context).session.pluginOn('screenshot_editor'))
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => _addCollage(maxProofs),
              icon: const Icon(LucideIcons.layoutGrid, size: 17),
              label: Text(tr('Зібрати колаж')),
            ),
          ),
        const SizedBox(height: 16),
        PrimaryButton(
          label: tr('Надіслати на перевірку'),
          icon: LucideIcons.send,
          busy: busy,
          onPressed: (forWhom == 'friend' && beneficiary == null) || (type == 'bizwar' && wins + losses == 0) ? null : _submit,
        ),
        if (data['drafts'] is List) ...[
          const SizedBox(height: 8),
          GhostButton(label: tr('Зберегти чернетку'), icon: LucideIcons.filePenLine, onPressed: busy ? null : _saveDraft),
        ],
      ],
    );
  }
}

class _Choice extends StatelessWidget {
  const _Choice({required this.selected, required this.label, required this.icon, required this.onTap});
  final bool selected;
  final String label;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GlassOption(
 selected: selected, radius: 14,
        onTap: onTap,
        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(icon, size: 18, color: selected ? accent : muted),
          const SizedBox(width: 8),
          Text(label, style: body(13.5, color: selected ? ink : soft, weight: FontWeight.w600)),
        ]),
      );
  }
}

class _Stepper extends StatelessWidget {
  const _Stepper({required this.label, required this.value, required this.onChanged, this.hint, this.min = 0, this.max = 40});
  final String label;
  final String? hint;
  final int value;
  final int min;
  final int max;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    Widget step(String tooltip, IconData icon, VoidCallback? onPressed) => SizedBox.square(
          dimension: 40,
          child: IconButton(tooltip: tooltip, padding: EdgeInsets.zero, onPressed: onPressed, icon: Icon(icon, size: 18)),
        );
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, maxLines: 1, softWrap: false, overflow: TextOverflow.fade, style: body(12.5, color: muted)),
        const SizedBox(height: 4),
        Row(children: [
          Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text('$value', style: display(20)))),
          step(tr('Менше: {name}', {'name': label}), LucideIcons.minus, value > min ? () => onChanged(value - 1) : null),
          const SizedBox(width: 6),
          step(tr('Більше: {name}', {'name': label}), LucideIcons.plus, value < max ? () => onChanged(value + 1) : null),
        ]),
        if (hint != null) ...[const SizedBox(height: 2), Text(hint!, maxLines: 1, softWrap: false, overflow: TextOverflow.fade, style: body(11, color: faint))],
      ]),
    );
  }
}
