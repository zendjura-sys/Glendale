import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Три години, коли на записи людини реагують найчастіше. Мало даних — блоку немає (T122).
class BestHours extends StatefulWidget {
  const BestHours({this.onPick, this.value, super.key});

  /// Дотик ставить найближчий такий час.
  final ValueChanged<DateTime>? onPick;
  final DateTime? value;

  @override
  State<BestHours> createState() => _BestHoursState();
}

class _BestHoursState extends SafeState<BestHours> {
  List<DateTime> hours = const [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    if (!mounted) return;
    final session = AppScope.read(context).session;
    if (!session.pluginOn('best_time')) return;
    try {
      final data = await session.api.get(Api.site('/me/best-hours'));
      setState(() => hours = [for (final h in maps(data['hours'])) ?DateTime.tryParse(text(h['at']) ?? '')?.toLocal()]);
    } catch (_) {
      // Підказка необов’язкова: без неї час вибирають самі.
    }
  }

  @override
  Widget build(BuildContext context) {
    if (hours.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(LucideIcons.flame, size: 15, color: muted),
          const SizedBox(width: 6),
          Flexible(child: Text(tr('Вас найбільше читають'), style: body(13, color: muted))),
        ]),
        for (final at in hours)
          if (widget.onPick != null)
            ChoiceChip(label: Text(_clock(at)), selected: widget.value == at, onSelected: (_) => widget.onPick!(at))
          else
            Pill(label: _clock(at)),
      ]),
    );
  }

  static String _clock(DateTime at) => '${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}';
}
