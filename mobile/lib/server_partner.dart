import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Знак партнера GameCon: безкоштовна співпраця, а не реклама й не оплачене місце.
class PartnerBadge extends StatelessWidget {
  const PartnerBadge({super.key});

  @override
  Widget build(BuildContext context) => Tooltip(
        message: tr('Партнер GameCon. Партнерство безкоштовне, це не реклама.'),
        triggerMode: TooltipTriggerMode.longPress,
        child: Pill(label: tr('Партнер'), icon: LucideIcons.handshake, color: primary),
      );
}

/// Новини сервера: офіційні від партнера мають заголовок і позначку.
class ServerNewsPanel extends StatelessWidget {
  const ServerNewsPanel({required this.news, super.key});
  final List<Map<String, dynamic>> news;

  @override
  Widget build(BuildContext context) => Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Новини сервера'), icon: LucideIcons.newspaper, caps: false),
          for (final n in news.take(5)) ...[
            const SizedBox(height: 12),
            if (n['official'] == true || text(n['title']) != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  if (text(n['title']) != null) Text(text(n['title'])!, style: body(14.5, weight: FontWeight.w700)),
                  if (n['official'] == true) Pill(label: tr('Офіційно'), icon: LucideIcons.badgeCheck, color: primary),
                ]),
              ),
            Text(text(n['body']) ?? '', style: body(13.5, color: soft).copyWith(height: 1.45)),
            const SizedBox(height: 3),
            Text(fullDate(n['created_at']), style: body(12, color: muted)),
          ],
        ]),
      );
}

/// «Сім’ї цього сервера»: рейтинг або лише ті, що набирають людей.
class ServerFamiliesPanel extends StatefulWidget {
  const ServerFamiliesPanel({required this.families, super.key});
  final List<Map<String, dynamic>> families;

  @override
  State<ServerFamiliesPanel> createState() => _ServerFamiliesPanelState();
}

class _ServerFamiliesPanelState extends SafeState<ServerFamiliesPanel> {
  String show = 'all';

  @override
  Widget build(BuildContext context) {
    final open = widget.families.where((f) => f['is_recruiting'] == true).toList();
    final list = show == 'open' ? open : widget.families;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Сім’ї цього сервера'), icon: LucideIcons.crown, caps: false),
        const SizedBox(height: 10),
        if (widget.families.isEmpty) ...[
          QuietEmpty(icon: LucideIcons.crown, text: tr('Сімей поки немає. Створіть першу на цьому сервері.')),
          const SizedBox(height: 8),
          GhostButton(label: tr('Створити сім’ю'), icon: LucideIcons.plus, onPressed: () => context.push('/families/create')),
        ] else ...[
          Segmented(
            options: [SegmentOption('all', tr('Рейтинг'), count: widget.families.length), SegmentOption('open', tr('Набір відкрито'), count: open.length)],
            selected: show,
            onSelect: (v) => setState(() => show = v),
          ),
          const SizedBox(height: 6),
          if (list.isEmpty) QuietEmpty(icon: LucideIcons.userPlus, text: tr('Зараз жодна сім’я не набирає людей.')),
          for (final (i, f) in list.indexed)
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => context.push('/families/${f['slug']}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  if (show == 'all') SizedBox(width: 24, child: Text('${i + 1}', style: body(13, color: i < 3 ? gold : muted, weight: FontWeight.w700))),
                  Avatar(url: text(f['logo_url']), name: text(f['tag']) ?? '?', size: 40, square: true),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('[${f['tag']}] ${f['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600)),
                      Text(tr('{v} учасників · {v2} балів', {'v': f['members_count'] ?? 0, 'v2': compact(f['score'])}), style: body(12, color: muted)),
                    ]),
                  ),
                  if (f['is_recruiting'] == true) ...[
                    const SizedBox(width: 8),
                    Pill(label: tr('Вступити'), icon: LucideIcons.userPlus, color: primary),
                  ],
                ]),
              ),
            ),
        ],
      ]),
    );
  }
}

/// Кабінет власника → «Партнерство»: що дає, заявка, рішення й вихід. Усе безкоштовно.
class PartnershipPanel extends StatefulWidget {
  const PartnershipPanel({required this.slug, required this.data, required this.reload, super.key});
  final String slug;
  final Map<String, dynamic> data;
  final Future<void> Function() reload;

  @override
  State<PartnershipPanel> createState() => _PartnershipPanelState();
}

class _PartnershipPanelState extends SafeState<PartnershipPanel> {
  final message = TextEditingController();
  bool busy = false;

  @override
  void dispose() {
    message.dispose();
    super.dispose();
  }

  Future<void> _run(Future<Object?> Function(Api api) action, String success) async {
    setState(() => busy = true);
    final ok = await attempt(context, () => action(AppScope.read(context).session.api), success: success);
    if (ok) await widget.reload();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.data;
    final active = d['active'] == true;
    final app = d['application'] is Map ? mapOf(d['application']) : null;
    final status = text(app?['status']);
    final pending = status == 'pending';
    final path = Api.site('/servers/${widget.slug}/partnership');
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Партнерство з GameCon'), icon: LucideIcons.handshake, caps: false),
        const SizedBox(height: 10),
        for (final line in [
          tr('Знак партнера в каталозі й на сторінці сервера'),
          tr('Офіційні новини із заголовком'),
          tr('Події від імені адміністрації сервера'),
          tr('Блок «Сім’ї цього сервера» вище на сторінці'),
        ])
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Padding(padding: const EdgeInsets.only(top: 2), child: Icon(LucideIcons.check, size: 16, color: green)),
              const SizedBox(width: 8),
              Expanded(child: Text(line, style: body(13.5, color: soft))),
            ]),
          ),
        const SizedBox(height: 4),
        Text(tr('Партнерство безкоштовне. Воно не є рекламою й не піднімає сервер у каталозі.'), style: body(13, color: muted)),
        if (active) Padding(padding: const EdgeInsets.only(top: 12), child: Align(alignment: Alignment.centerLeft, child: const PartnerBadge())),
        if (app != null && !active) ...[
          const SizedBox(height: 12),
          Text(
            switch (status) {
              'pending' => tr('Заявка на розгляді'),
              'active' => tr('Знак схований: сервер зараз не підтверджено'),
              'rejected' => tr('Заявку відхилено'),
              'revoked' => tr('Партнерство завершено'),
              _ => tr('Ви вийшли самі'),
            },
            style: body(14, weight: FontWeight.w700),
          ),
          if (text(app['review_note']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(tr('Причина: {v}', {'v': app['review_note']}), style: body(13, color: soft))),
        ],
        const SizedBox(height: 14),
        if (d['is_owner'] != true)
          Text(tr('Заявку подає власник сервера.'), style: body(13, color: muted))
        else if (active || pending || status == 'active')
          GhostButton(
            label: pending ? tr('Відкликати заявку') : tr('Вийти з партнерства'),
            onPressed: busy
                ? null
                : () async {
                    final ok = await confirm(context, pending ? tr('Відкликати заявку?') : tr('Вийти з партнерства? Знак зникне одразу.'), danger: true);
                    if (ok && mounted) await _run((api) => api.delete(path), tr('Готово.'));
                  },
          )
        else if (d['verified'] != true)
          Text(tr('Спершу підтвердьте сервер на його сторінці: партнерами стають лише підтверджені.'), style: body(13, color: muted))
        else ...[
          GcField(controller: message, label: tr('Розкажіть про сервер'), maxLines: 6, minLines: 3),
          const SizedBox(height: 6),
          Text(tr('Скільки працюєте, хто веде новини, які події плануєте. Щонайменше 20 символів.'), style: body(12.5, color: muted)),
          const SizedBox(height: 10),
          ListenableBuilder(
            listenable: message,
            builder: (_, _) => PrimaryButton(
              label: tr('Подати заявку'),
              busy: busy,
              onPressed: message.text.trim().length < 20 ? null : () => _run((api) => api.post(path, {'message': message.text.trim()}), tr('Заявку надіслано.')),
            ),
          ),
        ],
      ]),
    );
  }
}
