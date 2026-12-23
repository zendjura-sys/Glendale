import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Нічна стрічка (23:00–06:00 за часом телефона): лише друзі й сім’я, без автоплею, темніше.
class NightFeedCard extends StatelessWidget {
  const NightFeedCard({required this.onDisabled, super.key});
  final VoidCallback onDisabled;

  @override
  Widget build(BuildContext context) {
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: primary.withValues(alpha: 0.15), shape: BoxShape.circle),
          child: Icon(LucideIcons.moon, size: 20, color: primary),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Нічна стрічка'), style: body(15, weight: FontWeight.w700)),
            const SizedBox(height: 2),
            Text(
              tr('Уже пізно — лишили тільки друзів і сім’ю, відео самі не грають. Завтра тут буде все. Може, час відпочити?'),
              style: body(13, color: muted),
            ),
            TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 32)),
              onPressed: () async {
                final session = AppScope.read(context).session;
                try {
                  await session.api.patch(Api.site('/settings/night-feed'), {'night_feed': false});
                  await session.refreshMe();
                  onDisabled();
                } catch (e) {
                  if (context.mounted) toast(context, e, kind: ToastKind.error);
                }
              },
              child: Text(tr('Вимкнути нічний режим'), style: body(12.5, color: faint)),
            ),
          ]),
        ),
      ]),
    );
  }
}
