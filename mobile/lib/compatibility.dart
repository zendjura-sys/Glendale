import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Причина сумісності людською мовою — ті самі коди, що в `compatibility-chip.tsx`.
String compatibilityReason(Map<String, dynamic> reason) {
  final names = [for (final n in (reason['names'] is List ? reason['names'] as List : const [])) '$n'];
  final count = intOf(reason['count']);
  return switch (reason['type']) {
    'games' => tr('Спільні ігри: {names}', {'names': '${names.join(', ')}${count > names.length ? ' +${count - names.length}' : ''}'}),
    'music' => tr('Слухаєте одне й те саме: {names}', {'names': names.join(', ')}),
    'communities' => tr('Спільних спільнот: {count}', {'count': count}),
    'time' => tr('Граєте в той самий час'),
    'platform' => tr('Та сама платформа'),
    _ => tr('Спільна мова'),
  };
}

/// «Сумісність N%» на сторінці людини; дотик — з чого складається.
class CompatibilityChip extends StatelessWidget {
  const CompatibilityChip(this.data, {super.key});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final label = tr('Сумісність {score}%', {'score': intOf(data['score'])});
    final reasons = maps(data['reasons']);
    return TapLabel(
      null,
      child: GestureDetector(
        onTap: () => showGcSheet<void>(
          context,
          title: label,
          builder: (_) => Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              if (reasons.isEmpty) Text(tr('Поки мало спільного — пограйте разом.'), style: body(14.5, color: muted)),
              for (final reason in reasons)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(LucideIcons.check, size: 18, color: green),
                    const SizedBox(width: 10),
                    Expanded(child: Text(compatibilityReason(reason), style: body(14.5))),
                  ]),
                ),
            ]),
          ),
        ),
        child: Pill(label: label, icon: LucideIcons.heartHandshake, color: intOf(data['score']) >= 70 ? green : cyan),
      ),
    );
  }
}
