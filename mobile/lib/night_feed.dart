import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'core/widgets/arctic_glass/arctic_pressable.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/flat_glass.dart';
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
            const SizedBox(height: 10),
            // Підпис тягне кнопку за собою; на вузькому екрані з великим шрифтом переходить на другий рядок.
            Semantics(button: true, child: ArcticPressable(
              onTap: () async {
                final session = AppScope.read(context).session;
                try {
                  await session.api.patch(Api.site('/settings/night-feed'), {'night_feed': false});
                  await session.refreshMe();
                  onDisabled();
                } catch (e) {
                  if (context.mounted) toast(context, e, kind: ToastKind.error);
                }
              },
              child: GlassSurface(
                key: const ValueKey('night-off'),
                radius: 22,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 44),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Flexible(child: Text(tr('Вимкнути нічний режим'), textAlign: TextAlign.center, style: body(13.5, weight: FontWeight.w600))),
                    ]),
                  ),
                ),
              ),
            )),
          ]),
        ),
      ]),
    );
  }
}

/// Притемнення нічної стрічки. Лише пелена поверх: фільтр чи прозорість на самій стрічці — це окремий шар,
/// у якому скло блоків не бачить фону й перестає бути матовим.
class NightDim extends StatelessWidget {
  const NightDim({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    position: DecorationPosition.foreground,
    decoration: const BoxDecoration(
      // Плавний початок, щоб під шапкою не було видно межі.
      gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, stops: [0, .05], colors: [Color(0x00000000), Color(0x24000000)]),
    ),
    child: child,
  );
}
