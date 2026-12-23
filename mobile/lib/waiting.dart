import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'api.dart';
import 'cinema_ui.dart';
import 'i18n.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Чекаю»: фільми, сезони й ігри, яких людина чекає, — з відліком днів і тим, скільки друзів теж чекає.
class WaitingScreen extends StatelessWidget {
  const WaitingScreen({super.key});

  static String countdown(int? days) => switch (days) {
        null => tr('Дата ще невідома'),
        0 => tr('Виходить сьогодні'),
        1 => tr('Завтра'),
        _ => tr('Через {n} дн.', {'n': days}),
      };

  @override
  Widget build(BuildContext context) {
    return Remote(id: 'waiting', like: SkeletonLike.activity,
      load: () => AppScope.read(context).session.api.get(Api.site('/cinema/waiting')),
      builder: (data, reload) {
        final items = maps(data['items']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            const CinemaNav(active: 'waiting'),
            const SizedBox(height: 14),
            if (items.isEmpty)
              EmptyState(
                icon: LucideIcons.hourglass,
                title: tr('Поки нічого не чекаєте'),
                text: tr('Відкрийте фільм чи серіал і в меню «⋯» натисніть «Чекати» — нагадаємо в день виходу.'),
              )
            else
              for (final item in items) _WaitingRow(item: item),
          ],
        );
      },
    );
  }
}

class _WaitingRow extends StatelessWidget {
  const _WaitingRow({required this.item});
  final Map<String, dynamic> item;

  @override
  Widget build(BuildContext context) {
    final days = item['days'] is num ? intOf(item['days']) : null;
    final friends = intOf(item['friends']);
    final label = text(item['label']);
    final href = text(item['href']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: href == null ? null : () => context.push(href),
        child: Row(children: [
          NetImage(text(item['cover']), width: 56, height: 80, radius: 10),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(item['title']) ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w700)),
              const SizedBox(height: 2),
              Text([tr(text(item['type']) ?? ''), ?label].where((s) => s.isNotEmpty).join(' · '), style: body(12, color: soft)),
              if (friends > 0) ...[
                const SizedBox(height: 4),
                Text(tr('Друзів теж чекають: {n}', {'n': friends}), style: body(12, color: cinemaAccent, weight: FontWeight.w600)),
              ],
            ]),
          ),
          const SizedBox(width: 8),
          Text(WaitingScreen.countdown(days), textAlign: TextAlign.right, style: body(13, color: days == 0 ? cinemaAccent : soft, weight: FontWeight.w700)),
        ]),
      ),
    );
  }
}

/// Шторка «Чекати»: що саме чекаєте (наприклад, «2 сезон») і дата виходу. Повертає новий стан або null.
Future<Map<String, dynamic>?> showWaitingSheet(BuildContext context, {required String slug, Map<String, dynamic>? state}) {
  return showGcSheet<Map<String, dynamic>>(
    context,
    title: tr('Чекаю вихід'),
    subtitle: tr('Нагадаємо в день виходу й покажемо, хто з друзів теж чекав.'),
    builder: (sheet) => _WaitingForm(slug: slug, state: state ?? const {}),
  );
}

class _WaitingForm extends StatefulWidget {
  const _WaitingForm({required this.slug, required this.state});
  final String slug;
  final Map<String, dynamic> state;

  @override
  State<_WaitingForm> createState() => _WaitingFormState();
}

class _WaitingFormState extends State<_WaitingForm> {
  late final label = TextEditingController(text: text(widget.state['label']) ?? '');
  late DateTime? day = DateTime.tryParse('${widget.state['release_on']}');
  bool busy = false;

  @override
  void dispose() {
    label.dispose();
    super.dispose();
  }

  Future<void> _send(bool remove) async {
    setState(() => busy = true);
    final api = AppScope.read(context).session.api;
    final path = Api.site('/cinema/${widget.slug}/waiting');
    try {
      final d = day;
      final r = remove
          ? await api.delete(path)
          : await api.post(path, {
              'label': label.text.trim(),
              'release_on': d == null ? null : '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}',
            });
      if (!mounted) return;
      toast(context, tr(text(r['message']) ?? 'Готово'));
      Navigator.pop(context, mapOf(r['waiting']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final mine = widget.state['mine'] == true;
    final d = day;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: label, label: tr('Що чекаєте (наприклад, «2 сезон»)')),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          icon: const Icon(LucideIcons.calendar, size: 18),
          label: Text(d == null ? tr('Дата виходу (необов’язково)') : '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}.${d.year}'),
          onPressed: () async {
            final now = DateTime.now();
            final picked = await showDatePicker(context: context, firstDate: DateTime(now.year - 1), lastDate: DateTime(now.year + 10), initialDate: d ?? now.add(const Duration(days: 30)));
            if (picked != null) setState(() => day = picked);
          },
        ),
        const SizedBox(height: 14),
        PrimaryButton(label: mine ? tr('Зберегти') : tr('Чекати'), icon: LucideIcons.hourglass, busy: busy, onPressed: busy ? null : () => _send(false)),
        if (mine) ...[
          const SizedBox(height: 8),
          TextButton(onPressed: busy ? null : () => _send(true), child: Text(tr('Більше не чекаю'))),
        ],
      ]),
    );
  }
}
