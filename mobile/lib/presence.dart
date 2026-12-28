import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'pause.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Мережеві статуси, як на сайті: «В мережі», «Неактивний», «Не турбувати», «Невидимий».
List<(String, String Function())> presenceOptions() => [
      ('online', () => tr('В мережі')),
      ('idle', () => tr('Неактивний')),
      ('dnd', () => tr('Не турбувати')),
      ('invisible', () => tr('Невидимий')),
    ];

/// Кому «Невидимий» однаково показує онлайн.
List<(String, String Function())> invisibleExceptOptions() => [
      ('nobody', () => tr('Нікому')),
      ('close', () => tr('Близьким друзям')),
      ('family', () => tr('Сім’ї')),
      ('close_family', () => tr('Близьким і сім’ї')),
    ];

/// Шторка мережевого статусу (`PUT /site/me/presence`) з винятками для «Невидимки».
Future<void> showPresenceSheet(BuildContext context) async {
  final session = AppScope.read(context).session;
  await showGcSheet<void>(
    context,
    title: tr('Мережевий статус'),
    subtitle: tr('Що бачать інші біля вашої аватарки.'),
    builder: (sheet) => PresenceForm(session: session),
  );
}

class PresenceForm extends StatefulWidget {
  const PresenceForm({required this.session, super.key});
  final Session session;

  @override
  State<PresenceForm> createState() => _PresenceFormState();
}

class _PresenceFormState extends SafeState<PresenceForm> {
  late String presence = text(widget.session.me?['presence_choice']) ?? 'online';
  late String except = text(widget.session.me?['invisible_except']) ?? 'nobody';
  bool busy = false;

  Future<void> _save(String nextPresence, String nextExcept) async {
    final before = (presence, except);
    setState(() {
      presence = nextPresence;
      except = nextExcept;
      busy = true;
    });
    try {
      await widget.session.api.put(Api.site('/me/presence'), {'presence': nextPresence, 'invisible_except': nextExcept});
      await widget.session.refreshMe();
    } catch (e) {
      if (mounted) {
        setState(() {
          presence = before.$1;
          except = before.$2;
        });
        toast(context, e, kind: ToastKind.error);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final p in presenceOptions())
          SelectPill(
            label: p.$2(),
            selected: presence == p.$1,
            onTap: () => busy ? null : _save(p.$1, except),
          ),
      ]),
      if (presence == 'invisible') ...[
        const SizedBox(height: 16),
        Row(children: [
          Icon(LucideIcons.eye, size: 16, color: muted),
          const SizedBox(width: 6),
          Expanded(child: Text(tr('Однаково бачать онлайн'), style: body(13, color: muted, weight: FontWeight.w600))),
        ]),
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final o in invisibleExceptOptions())
            SelectPill(label: o.$2(), selected: except == o.$1, onTap: () => busy ? null : _save(presence, o.$1)),
        ]),
        const SizedBox(height: 8),
        Text(tr('Для всіх інших ви не в мережі. Близьких друзів обирають у сторіз.'), style: body(12, color: faint)),
      ],
      const SizedBox(height: 18),
      ListenableBuilder(listenable: widget.session, builder: (_, _) => PausePicker(session: widget.session)),
    ]);
  }
}
