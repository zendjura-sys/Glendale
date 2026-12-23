import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'i18n.dart';
import 'widgets.dart';

const _reasons = [
  ('spam', 'Спам або реклама'),
  ('abuse', 'Образи, цькування'),
  ('fake', 'Фейкова сторінка'),
  ('scam', 'Шахрайство'),
  ('cheat', 'Читерство'),
  ('child_safety', 'Загроза дитині, сексуальна експлуатація'),
  ('other', 'Інше'),
];

/// Скарга на людину.
Future<void> showReportSheet(BuildContext context, String username, String name) =>
    _report(context, tr('Скарга на {name}', {'name': name}), '/api/v1/users/$username/report', const {});

/// Скарга на вміст: [type] — post, comment, photo, moment або community.
Future<void> reportContent(BuildContext context, String type, int id) => _report(
      context,
      switch (type) {
        'post' => tr('Скарга на запис'),
        'comment' => tr('Скарга на коментар'),
        'photo' => tr('Скарга на фото'),
        'moment' => tr('Скарга на кліп'),
        _ => tr('Скарга на спільноту'),
      },
      Api.site('/report'),
      {'type': type, 'id': id},
    );

Future<void> _report(BuildContext context, String title, String path, Map<String, dynamic> target) async {
  final api = AppScope.read(context).session.api;
  final comment = TextEditingController();
  var reason = '';
  final send = await showGcSheet<bool>(
    context,
    title: title,
    subtitle: tr('Людина не дізнається, хто поскаржився. Рішення буде в «Моїх скаргах».'),
    builder: (sheet) => StatefulBuilder(
      builder: (sheet, setSheet) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final (id, label) in _reasons)
            Semantics(
              inMutuallyExclusiveGroup: true,
              checked: reason == id,
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                onTap: () => setSheet(() => reason = id),
                leading: Icon(reason == id ? LucideIcons.circleDot : LucideIcons.circle, size: 20, color: reason == id ? primary : muted),
                title: Text(tr(label), style: body(14)),
              ),
            ),
          const SizedBox(height: 8),
          GcField(controller: comment, label: tr('Що сталося (необов’язково)'), maxLines: 4, minLines: 2),
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Надіслати скаргу'), onPressed: reason.isEmpty ? null : () => Navigator.pop(sheet, true)),
        ]),
      ),
    ),
  );
  final note = comment.text.trim();
  WidgetsBinding.instance.addPostFrameCallback((_) => comment.dispose());
  if (send != true || !context.mounted) return;
  await attempt(
    context,
    () => api.post(path, {...target, 'reason': reason, 'comment': note}),
    success: tr('Дякуємо! Рішення з’явиться в «Моїх скаргах».'),
  );
}

/// «Мої скарги»: на що поскаржився і чим скінчилося.
class MyReportsScreen extends StatelessWidget {
  const MyReportsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(
      id: 'my_reports',
      like: SkeletonLike.form,
      load: () => api.get(Api.site('/settings/reports')),
      builder: (d, reload) {
        final rows = maps(d['reports']);
        return ScreenScroll(onRefresh: reload, belowHeader: true, children: [
          PageTitle(tr('Мої скарги'), subtitle: tr('Модератори зазвичай відповідають протягом доби. Про рішення прийде сповіщення.')),
          if (rows.isEmpty)
            QuietEmpty(icon: LucideIcons.flag, text: tr('Ви ще ні на що не скаржилися. Помітили порушення — відкрийте меню запису, фото чи сторінки й оберіть «Поскаржитися».'))
          else
            Glass(
              child: Column(children: [
                for (final r in rows)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      switch (r['status']) { 'resolved' => LucideIcons.circleCheck, 'dismissed' => LucideIcons.circleX, _ => LucideIcons.clock3 },
                      size: 22,
                      color: muted,
                    ),
                    title: Text(text(r['result']) == null ? tr('На розгляді') : tr(text(r['result'])!), style: body(14.5, weight: FontWeight.w600)),
                    subtitle: Text(
                      '${tr('Скарга на {what}', {'what': tr(text(r['label']) ?? '')})}${text(r['title']) == null ? '' : ': ${text(r['title'])}'}\n${tr(text(r['reason']) ?? '')} · ${ago(r['updated_at'])}',
                      style: body(12.5, color: muted),
                    ),
                  ),
              ]),
            ),
        ]);
      },
    );
  }
}
