import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'admin.dart';
import 'api.dart';
import 'i18n.dart';
import 'support.dart' show SupportBubble, supportStatusLabel;
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

String _priority(String? p) => switch (p) {
  'urgent' => tr('Терміново'),
  'high' => tr('Високий'),
  'low' => tr('Низький'),
  _ => tr('Звичайний'),
};

/// Черга підтримки: спершу ті, що чекають на нас.
class AdminSupportScreen extends StatefulWidget {
  const AdminSupportScreen({super.key});

  @override
  State<AdminSupportScreen> createState() => _AdminSupportScreenState();
}

class _AdminSupportScreenState extends SafeState<AdminSupportScreen> with AdminPaged {
  final search = TextEditingController();
  String filter = 'active';

  @override
  String get listKey => 'tickets';
  @override
  String get listPath => '/admin/support?q=${Uri.encodeQueryComponent(search.text.trim())}&${filter == 'mine' ? 'mine=1' : 'status=$filter'}';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (page == 0 && !loading) WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? load() : null);
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ScreenScroll(
    onRefresh: load,
    children: [
      PageTitle(tr('Підтримка'), back: true),
      GcField(controller: search, label: tr('Тема, номер або людина'), icon: LucideIcons.search, pill: true, dense: true, onSubmit: load),
      const SizedBox(height: 10),
      Segmented(
        scroll: true,
        options: [
          SegmentOption('active', tr('Активні')),
          SegmentOption('open', tr('Чекають на нас')),
          SegmentOption('mine', tr('Мої')),
          SegmentOption('closed', tr('Закриті')),
        ],
        selected: filter,
        onSelect: (v) {
          filter = v;
          rows.clear();
          load();
        },
      ),
      const SizedBox(height: 12),
      for (final t in rows) ...[
        Glass(
          onTap: () async {
            await context.push('/admin/support/${t['id']}');
            if (mounted) await load();
          },
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              if (t['unread'] == true) ...[Icon(LucideIcons.circleDot, size: 14, color: accent), const SizedBox(width: 8)],
              Expanded(child: Text(text(t['subject']) ?? '', style: body(15, weight: FontWeight.w700))),
              const SizedBox(width: 8),
              Text(shortStamp(t['updated_at']), style: body(12.5, color: muted)),
            ]),
            if (text(mapOf(t['excerpt'])['body']) case final excerpt?) ...[
              const SizedBox(height: 4),
              Text(excerpt, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(13.5, color: soft)),
            ],
            const SizedBox(height: 8),
            Text(
              [
                ?text(mapOf(t['user'])['name']),
                supportStatusLabel(text(t['status'])),
                if (t['priority'] == 'urgent' || t['priority'] == 'high') _priority(text(t['priority'])),
                ?text(mapOf(t['assignee'])['name']),
              ].join(' · '),
              style: body(12.5, color: muted),
            ),
          ]),
        ),
        const SizedBox(height: 10),
      ],
      ...tail(icon: LucideIcons.headset, empty: tr('Звернень немає')),
    ],
  );
}

/// Одне звернення: листування, відповідь чи нотатка, шаблони, чернетка ШІ, статус і пріоритет.
class AdminTicketScreen extends StatefulWidget {
  const AdminTicketScreen({required this.id, super.key});
  final int id;

  @override
  State<AdminTicketScreen> createState() => _AdminTicketScreenState();
}

class _AdminTicketScreenState extends SafeState<AdminTicketScreen> {
  final reply = TextEditingController();
  bool internal = false;
  String? busy;

  Api get api => AppScope.read(context).session.api;
  String get _path => '/admin/support/${widget.id}';

  @override
  void dispose() {
    reply.dispose();
    super.dispose();
  }

  Future<void> _run(String key, Future<bool> Function() action) async {
    if (busy != null) return;
    setState(() => busy = key);
    await action();
    if (mounted) setState(() => busy = null);
  }

  Future<void> _send(Future<void> Function() reload, {bool close = false}) => _run('send', () async {
    final value = reply.text.trim();
    if (value.length < 2) {
      toast(context, tr('Напишіть відповідь.'), kind: ToastKind.error);
      return false;
    }
    final ok = await attempt(context, () => api.post(Api.site('$_path/reply'), {'body': value, 'internal': internal, 'close': close}));
    if (ok) {
      reply.clear();
      await reload();
    }
    return ok;
  });

  Future<void> _update(Map<String, dynamic> data, Future<void> Function() reload) async {
    if (await attempt(context, () => api.patch(Api.site(_path), data))) await reload();
  }

  Future<void> _more(Map<String, dynamic> d, Future<void> Function() reload) async {
    final t = mapOf(d['ticket']);
    final me = AppScope.read(context).session.me?['id'];
    final mine = mapOf(t['assignee'])['id'] == me;
    final closed = t['status'] == 'closed';
    final action = await showGcSheet<String>(
      context,
      title: tr('Звернення №{n}', {'n': widget.id}),
      builder: (sheet) => SheetActions(children: [
        SheetAction(icon: LucideIcons.userCheck, label: mine ? tr('Зняти з себе') : tr('Взяти собі'), onTap: () => Navigator.pop(sheet, 'assign')),
        SheetAction(icon: LucideIcons.chevronsUp, label: '${tr('Пріоритет')}: ${_priority(text(t['priority']))}', onTap: () => Navigator.pop(sheet, 'priority')),
        SheetAction(
          icon: closed ? LucideIcons.lockOpen : LucideIcons.circleCheck,
          label: closed ? tr('Відкрити знову') : tr('Закрити звернення'),
          onTap: () => Navigator.pop(sheet, 'status'),
        ),
      ]),
    );
    if (action == null || !mounted) return;
    switch (action) {
      case 'assign':
        await _update({'assignee_id': mine ? null : me}, reload);
      case 'status':
        await _update({'status': closed ? 'open' : 'closed'}, reload);
      case 'priority':
        final p = await showGcSheet<String>(
          context,
          title: tr('Пріоритет'),
          builder: (sheet) => SheetActions(children: [
            for (final id in const ['urgent', 'high', 'normal', 'low'])
              MenuTile(
                icon: LucideIcons.flag,
                label: _priority(id),
                trailing: t['priority'] == id ? Icon(LucideIcons.check, size: 18, color: ink) : null,
                onTap: () => Navigator.pop(sheet, id),
              ),
          ]),
        );
        if (p != null && mounted) await _update({'priority': p}, reload);
    }
  }

  Future<void> _template(List<String> templates) async {
    final picked = await showGcSheet<String>(
      context,
      title: tr('Готові відповіді'),
      builder: (sheet) => SheetActions(children: [
        for (final t in templates) MenuTile(icon: LucideIcons.messageSquareText, label: t, onTap: () => Navigator.pop(sheet, t)),
      ]),
    );
    if (picked != null) reply.text = reply.text.trim().isEmpty ? picked : '${reply.text.trim()}\n$picked';
  }

  /// Повернення доступу до акаунта — рішення лише адміністратора.
  Widget _access(Map<String, dynamic> a, Future<void> Function() reload) {
    Future<void> decide(bool approve) async {
      final sure = await confirm(
        context,
        approve ? tr('Повернути доступ?') : tr('Відмовити в доступі?'),
        text: approve ? tr('Через 72 години на нову пошту піде посилання. Власник отримає попередження й зможе скасувати.') : null,
        action: approve ? 'Повернути' : 'Відмовити',
        danger: true,
      );
      if (sure && mounted && await attempt(context, () => api.post(Api.site('$_path/access'), {'approve': approve}))) await reload();
    }

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Прохання повернути доступ'), icon: LucideIcons.keyRound),
        Text(tr('Новий лист надійде на {email}', {'email': text(a['contact_email']) ?? ''}), style: body(14)),
        const SizedBox(height: 4),
        Text(
          a['last_login'] == null ? tr('Входів у цей акаунт не було') : tr('Останній вхід власника: {when}', {'when': fullDate(a['last_login'])}),
          style: body(13, color: muted),
        ),
        if (a['status'] != 'pending') ...[
          const SizedBox(height: 4),
          Text(
            switch (a['status']) {
              'approved' => tr('Схвалено: чекаємо 72 години'),
              'sent' => tr('Посилання надіслано'),
              'done' => tr('Доступ повернено'),
              'rejected' => tr('Відмовлено'),
              _ => tr('Власник скасував'),
            },
            style: body(13, weight: FontWeight.w600),
          ),
        ],
        if (a['can_decide'] == true && a['status'] == 'pending') ...[
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: GhostButton(label: tr('Відмовити'), compact: true, onPressed: () => decide(false))),
            const SizedBox(width: 10),
            Expanded(child: PrimaryButton(label: tr('Повернути'), compact: true, onPressed: () => decide(true))),
          ]),
        ],
      ]),
    );
  }

  @override
  Widget build(BuildContext context) => Remote(id: 'admin_ticket', like: SkeletonLike.thread,
    load: () => api.get(Api.site(_path)),
    builder: (d, reload) {
      final t = mapOf(d['ticket']);
      final who = mapOf(d['requester']);
      final templates = d['templates'] is List ? (d['templates'] as List).cast<String>() : const <String>[];
      return ScreenScroll(
        onRefresh: reload,
        children: [
          PageTitle(
            text(t['subject']) ?? '',
            subtitle: '№${t['id']} · ${tr(text(t['category_label']) ?? '')} · ${supportStatusLabel(text(t['status']))}',
            back: true,
            trailing: IconButton(tooltip: tr('Дії'), icon: const Icon(LucideIcons.ellipsis), onPressed: () => _more(d, reload)),
          ),
          Glass(
            child: UserTile(
              user: who,
              subtitle: [
                ?text(who['email']),
                tr('Звернень: {n}', {'n': intOf(who['tickets'])}),
                if (who['is_plus'] == true) 'GameCon+',
                if (who['banned'] == true) tr('заблоковано'),
              ].join(' · '),
            ),
          ),
          const SizedBox(height: 12),
          if (mapOf(d['access']) case final access when access.isNotEmpty) ...[_access(access, reload), const SizedBox(height: 12)],
          for (final m in maps(d['messages'])) SupportBubble(message: m, staffView: true),
          const SizedBox(height: 4),
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Segmented(
                options: [SegmentOption('reply', tr('Відповідь')), SegmentOption('note', tr('Нотатка для своїх'))],
                selected: internal ? 'note' : 'reply',
                onSelect: (v) => setState(() => internal = v == 'note'),
              ),
              const SizedBox(height: 10),
              GcField(controller: reply, label: internal ? tr('Бачить лише команда') : tr('Відповідь людині'), maxLines: 8, minLines: 3),
              if (!internal) ...[
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: GhostButton(label: tr('Шаблон'), icon: LucideIcons.messageSquareText, compact: true, onPressed: () => _template(templates))),
                  if (d['ai_draft'] == true) ...[
                    const SizedBox(width: 10),
                    Expanded(
                      child: GhostButton(
                        label: busy == 'draft' ? tr('Пишемо…') : tr('Чернетка ШІ'),
                        icon: LucideIcons.sparkles,
                        compact: true,
                        onPressed: busy != null
                            ? null
                            : () => _run('draft', () => attempt(context, () async {
                                final draft = await api.post(Api.site('$_path/draft'));
                                if (mounted) reply.text = text(draft['text']) ?? reply.text;
                              })),
                      ),
                    ),
                  ],
                ]),
              ],
              const SizedBox(height: 12),
              PrimaryButton(label: internal ? tr('Зберегти нотатку') : tr('Надіслати'), icon: LucideIcons.send, busy: busy == 'send', onPressed: () => _send(reload)),
              if (!internal && t['status'] != 'closed') ...[
                const SizedBox(height: 8),
                GhostButton(label: tr('Надіслати й закрити'), compact: true, onPressed: busy != null ? null : () => _send(reload, close: true)),
              ],
            ]),
          ),
        ],
      );
    },
  );
}
