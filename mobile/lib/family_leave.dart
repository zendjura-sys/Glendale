import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'widgets.dart';

/// «Вийти з сім’ї?» з одним необов’язковим питанням: чому. null — лишається; порожній рядок — без відповіді.
Future<String?> askLeave(BuildContext context, Map<String, dynamic> options) => showGcSheet<String>(
      context,
      form: true,
      title: tr('Вийти з сім’ї?'),
      subtitle: tr('Баланс залишиться в сім’ї. Повернутися можна лише через нову заявку.'),
      builder: (_) => _LeaveForm(options: options),
    );

class _LeaveForm extends StatefulWidget {
  const _LeaveForm({required this.options});
  final Map<String, dynamic> options;

  @override
  State<_LeaveForm> createState() => _LeaveFormState();
}

class _LeaveFormState extends SafeState<_LeaveForm> {
  String reason = '';

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        if (widget.options.isNotEmpty) ...[
          Text(tr('Чому йдете? (необов’язково)'), style: body(14.5, weight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(tr('Анонімно: лідер побачить лише загальний підсумок, коли відповідей буде щонайменше 5.'), style: body(13, color: soft)),
          const SizedBox(height: 10),
          for (final o in widget.options.entries)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: GlassOption(
                selected: reason == o.key,
                radius: 14,
                onTap: () => setState(() => reason = reason == o.key ? '' : o.key),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12), child: Text(tr('${o.value}'), style: body(14))),
              ),
            ),
          const SizedBox(height: 10),
        ],
        GhostButton(label: tr('Вийти з сім’ї'), icon: LucideIcons.logOut, color: dangerSoft, onPressed: () => Navigator.pop(context, reason)),
      ]);
}

/// Лідерові: чому йшли за останні три місяці. Сервер віддає підсумок лише від п’яти відповідей.
class LeaveReasonsCard extends StatelessWidget {
  const LeaveReasonsCard({required this.data, super.key});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final total = intOf(data['total']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Чому йшли з сім’ї'), icon: LucideIcons.doorOpen),
        const SizedBox(height: 4),
        Text(tr('За останні три місяці · відповідей: {n}. Оновлюється щоп’ять відповідей, щоб лишатися анонімним.', {'n': total}), style: body(13, color: soft)),
        const SizedBox(height: 10),
        for (final item in maps(data['items']))
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text(tr('${item['label']}'), style: body(13.5))),
                Text('${item['count']}', style: body(13.5, weight: FontWeight.w700)),
              ]),
              const SizedBox(height: 4),
              ExcludeSemantics(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(minHeight: 5, value: total == 0 ? 0 : intOf(item['count']) / total, color: accent, backgroundColor: raised),
                ),
              ),
            ]),
          ),
      ]),
    );
  }
}
