import 'package:material_ui/material_ui.dart';
import 'core/safe_state.dart';
import 'skeletons.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// AMA спільноти (група 15), як на сайті: питання заздалегідь, голоси за найкращі,
/// відповіді гостя закріплюються нагорі.
class CommunityAmaScreen extends StatefulWidget {
  const CommunityAmaScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityAmaScreen> createState() => _CommunityAmaScreenState();
}

class _CommunityAmaScreenState extends SafeState<CommunityAmaScreen> {
  Map<String, dynamic>? data;
  Object? error;
  bool busy = false;

  Api get api => AppScope.read(context).session.api;
  String get _base => Api.site('/c/${widget.slug}/ama');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await api.get(_base);
      if (mounted) {
        setState(() {
          data = r;
          error = null;
        });
      }
    } catch (e) {
      if (mounted && data == null) setState(() => error = e);
    }
  }

  Future<void> _act(Future<Map<String, dynamic>> Function() call, {String? ok}) async {
    setState(() => busy = true);
    try {
      final r = await call();
      final message = text(r['message']) ?? ok;
      if (mounted && message != null) toast(context, message, kind: ToastKind.success);
      await _load();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _create() async {
    final title = TextEditingController();
    final host = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => GlassAlert(
        title: Text(tr('Оголосити AMA')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          GcField(controller: title, label: tr('Тема')),
          const SizedBox(height: 10),
          GcField(controller: host, label: tr('Хто відповідає (нік, порожньо — ви)'), prefixText: '@'),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Скасувати'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Оголосити'))),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _act(() => api.post(_base, {'title': title.text.trim(), if (host.text.trim().isNotEmpty) 'host': host.text.trim()}));
  }

  @override
  Widget build(BuildContext context) {
    if (data == null) {
      return error != null
          ? ScreenScroll(onRefresh: _load, children: [EmptyState(icon: LucideIcons.lock, title: tr('AMA доступне учасникам спільноти'), text: '$error')])
          : const ScreenSkeleton(id: 'community_ama', like: SkeletonLike.thread);
    }
    final amas = maps(data!['amas']);
    final manage = data!['can_manage'] == true;
    return ScreenScroll(onRefresh: _load, children: [
      PageTitle(tr('AMA'), subtitle: tr('Питайте що завгодно: голосуйте за найкращі питання, відповіді закріплюються нагорі.')),
      if (amas.isEmpty) ...[EmptyState(icon: LucideIcons.messageCircleQuestion, title: tr('Зараз AMA немає'), text: tr('Коли керівник його оголосить, питання можна буде ставити тут.')), const SizedBox(height: 12)],
      for (final ama in amas) ...[
        _AmaCard(ama: ama, base: '$_base/${ama['id']}', busy: busy, act: _act),
        const SizedBox(height: 12),
      ],
      if (manage) GhostButton(label: tr('Оголосити AMA'), icon: LucideIcons.plus, onPressed: busy ? null : _create),
    ]);
  }
}

class _AmaCard extends StatefulWidget {
  const _AmaCard({required this.ama, required this.base, required this.busy, required this.act});
  final Map<String, dynamic> ama;
  final String base;
  final bool busy;
  final Future<void> Function(Future<Map<String, dynamic>> Function() call, {String? ok}) act;

  @override
  State<_AmaCard> createState() => _AmaCardState();
}

class _AmaCardState extends SafeState<_AmaCard> {
  final ask = TextEditingController();

  @override
  void dispose() {
    ask.dispose();
    super.dispose();
  }

  static String statusLabel(String? s) => switch (s) {
        'live' => tr('Наживо'),
        'done' => tr('Завершено'),
        _ => tr('Збираємо питання'),
      };

  Future<void> _answer(Map<String, dynamic> q) async {
    final api = AppScope.read(context).session.api;
    final input = TextEditingController(text: text(q['answer']) ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => GlassAlert(
        title: Text(tr('Відповідь')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(text(q['body']) ?? '', style: body(14, color: soft)),
          const SizedBox(height: 10),
          GcField(controller: input, label: tr('Відповідь'), maxLines: 6, minLines: 3),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Скасувати'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Відповісти'))),
        ],
      ),
    );
    if (ok != true || input.text.trim().isEmpty) return;
    await widget.act(() => api.post('${widget.base}/questions/${q['id']}/answer', {'answer': input.text.trim()}));
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    final ama = widget.ama;
    final host = mapOf(ama['host']);
    final status = text(ama['status']);
    final open = status != 'done';
    final canAnswer = ama['can_answer'] == true;
    final questions = maps(ama['questions']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Avatar(name: text(host['name']) ?? '?', url: text(host['avatar']), size: 40),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(ama['title']) ?? '', style: body(15, weight: FontWeight.w700)),
              const SizedBox(height: 2),
              Text('${text(host['name']) ?? ''} · ${statusLabel(status)}', style: body(12.5, color: status == 'live' ? accent : muted)),
            ]),
          ),
          if (canAnswer && open)
            TextButton(onPressed: widget.busy ? null : () => widget.act(() => api.put('${widget.base}/status', {'status': 'done'})), child: Text(tr('Завершити'))),
        ]),
        if (open) ...[
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: GcField(controller: ask, label: tr('Ваше питання…'), dense: true)),
            const SizedBox(width: 8),
            PrimaryButton(
              label: tr('Запитати'),
              compact: true,
              busy: widget.busy,
              onPressed: () async {
                if (ask.text.trim().length < 3) return;
                final body = ask.text.trim();
                ask.clear();
                await widget.act(() => api.post('${widget.base}/questions', {'body': body}), ok: tr('Питання додано.'));
              },
            ),
          ]),
        ],
        const SizedBox(height: 10),
        if (questions.isEmpty) Text(tr('Питань ще немає — будьте першими.'), style: body(13.5, color: muted)),
        for (final q in questions) _question(api, q, open, canAnswer, text(host['name']) ?? ''),
      ]),
    );
  }

  Widget _question(Api api, Map<String, dynamic> q, bool open, bool canAnswer, String hostName) {
    final voted = q['voted'] == true;
    final answer = text(q['answer']);
    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: q['pinned'] == true ? accent.withValues(alpha: 0.1) : line.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(
          button: true,
          toggled: voted,
          label: tr('Голос за питання'),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: !open || widget.busy ? null : () => widget.act(() => api.post('${widget.base}/questions/${q['id']}/vote')),
            child: Container(
              width: 40,
              padding: const EdgeInsets.symmetric(vertical: 4),
              decoration: BoxDecoration(color: voted ? activeGlass : null, borderRadius: BorderRadius.circular(10)),
              child: Column(children: [
                Icon(LucideIcons.chevronUp, size: 18, color: voted ? accent : muted),
                Text('${intOf(q['votes'])}', style: body(12.5, weight: FontWeight.w700, color: voted ? accent : muted)),
              ]),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(q['body']) ?? '', style: body(14)),
            const SizedBox(height: 2),
            Text(text(mapOf(q['user'])['name']) ?? '', style: body(12, color: muted)),
            if (answer != null) ...[
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Icon(LucideIcons.pin, size: 13, color: accent),
                    const SizedBox(width: 4),
                    Text(tr('Відповідь {name}', {'name': hostName}), style: body(12, weight: FontWeight.w700, color: accent)),
                  ]),
                  const SizedBox(height: 4),
                  Text(answer, style: body(14)),
                ]),
              ),
            ],
            Row(children: [
              if (canAnswer) TextButton(onPressed: widget.busy ? null : () => _answer(q), child: Text(answer == null ? tr('Відповісти') : tr('Змінити відповідь'))),
              if (q['can_delete'] == true)
                TextButton(onPressed: widget.busy ? null : () => widget.act(() => api.delete('${widget.base}/questions/${q['id']}')), child: Text(tr('Прибрати'), style: body(13, color: muted))),
            ]),
          ]),
        ),
      ]),
    );
  }
}
