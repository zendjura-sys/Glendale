import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'i18n.dart';
import 'reports.dart';
import 'api.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Це не ваш друг …»: незнайомець схожий на друга чи лідера. Бачить лише той, чийого друга
/// нагадує сторінка; саму сторінку це ніяк не обмежує (сервер: Lookalikes).
class LookalikeNotice extends StatelessWidget {
  const LookalikeNotice({required this.lookalike, required this.username, required this.name, super.key});

  final Map<String, dynamic> lookalike;

  /// Незнайомець — на нього й скарга.
  final String username;
  final String name;

  @override
  Widget build(BuildContext context) {
    final real = {'name': text(lookalike['name']) ?? '@${lookalike['username']}'};
    return Glass(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(LucideIcons.shieldAlert, size: 18, color: ink),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              lookalike['who'] == 'leader' ? tr('Це не ваш лідер {name}', real) : tr('Це не ваш друг {name}', real),
              style: body(14.5, weight: FontWeight.w700),
            ),
          ),
        ]),
        const SizedBox(height: 4),
        Text(
          '${switch (lookalike['by']) {
            'avatar' => tr('Картинка така сама, але сторінка інша.'),
            'name' => tr('Ім’я чи нік дуже схожі, але сторінка інша.'),
            _ => tr('Ім’я й картинка схожі, але сторінка інша.'),
          }} ${tr('Просять гроші чи код — перепитайте на справжній сторінці.')}',
          style: body(13, color: muted),
        ),
        Wrap(spacing: 4, children: [
          TextButton(
            onPressed: () => context.push('/u/${lookalike['username']}'),
            child: Text(tr('Справжня сторінка'), style: body(13.5, weight: FontWeight.w600)),
          ),
          TextButton(
            onPressed: () => showReportSheet(
              context,
              username,
              name,
              reason: 'impersonation',
              comment: tr('Видає себе за @{username}', {'username': '${lookalike['username']}'}),
            ),
            child: Text(tr('Поскаржитися: видає себе за іншого'), style: body(13.5, weight: FontWeight.w600)),
          ),
        ]),
      ]),
    );
  }
}
