import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'widgets.dart';

/// Відмова в заявці до сім’ї чи клану: готова відповідь або своя, і коли можна знову.
/// Повертає {reason, days} або null, якщо передумали. [replies] — `decline_replies` із сервера.
Future<Map<String, dynamic>?> askDecline(BuildContext context, {required String name, required Map<String, dynamic> replies, required String repliesPath}) => showGcSheet<Map<String, dynamic>>(
      context,
      form: true,
      title: tr('Відхилити заявку: {name}', {'name': name}),
      subtitle: tr('Кандидат отримає причину й строк у сповіщенні. Хто саме відмовив, він не побачить.'),
      builder: (_) => _DeclineForm(replies: replies, repliesPath: repliesPath),
    );

List<String> _texts(Object? list) => list is List ? [for (final item in list) '$item'] : const [];

class _DeclineForm extends StatefulWidget {
  const _DeclineForm({required this.replies, required this.repliesPath});
  final Map<String, dynamic> replies;
  final String repliesPath;

  @override
  State<_DeclineForm> createState() => _DeclineFormState();
}

class _DeclineFormState extends SafeState<_DeclineForm> {
  final reason = TextEditingController();
  late List<String> own = _texts(widget.replies['own']);
  late final ready = _texts(widget.replies['ready']);
  int days = 0;

  @override
  void initState() {
    super.initState();
    reason.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  Future<void> _save(List<String> next) async {
    final api = AppScope.read(context).session.api;
    if (await attempt(context, () => api.put(widget.repliesPath, {'replies': next})) && mounted) setState(() => own = next);
  }

  @override
  Widget build(BuildContext context) {
    final typed = reason.text.trim();
    final canSave = typed.isNotEmpty && typed.length <= 300 && own.length < intOf(widget.replies['max'] ?? 10) && !own.contains(typed) && !ready.contains(typed);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      for (final r in [...own, ...ready])
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: GlassOption(
            selected: typed == r,
            radius: 14,
            onTap: () => reason.text = r,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 4, 4, 4),
              child: Row(children: [
                Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(r, style: body(13.5)))),
                if (own.contains(r))
                  IconButton(tooltip: tr('Прибрати готову відповідь «{text}»', {'text': r}), icon: Icon(LucideIcons.x, size: 17, color: muted), onPressed: () => unawaited(_save([...own]..remove(r)))),
              ]),
            ),
          ),
        ),
      const SizedBox(height: 6),
      GcField(controller: reason, label: tr('Причина (необов’язково)'), maxLines: 3),
      if (canSave)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(onPressed: () => unawaited(_save([...own, typed])), icon: const Icon(LucideIcons.bookmarkPlus, size: 17), label: Text(tr('Зберегти як готову відповідь'))),
        ),
      const SizedBox(height: 12),
      Text(tr('Подати заявку знову можна'), style: body(13, color: soft)),
      const SizedBox(height: 6),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final n in const [0, 3, 7, 14, 30]) SelectPill(compact: true, label: n == 0 ? tr('Одразу') : tr('Через {n} дн.', {'n': n}), selected: days == n, onTap: () => setState(() => days = n)),
      ]),
      const SizedBox(height: 16),
      PrimaryButton(
        label: tr('Відхилити'),
        icon: LucideIcons.x,
        onPressed: () => Navigator.pop(context, {'reason': typed.length > 300 ? typed.substring(0, 300) : typed, 'days': days}),
      ),
    ]);
  }
}

/// Що бачить кандидат після відмови: причина й коли можна знову.
class DeclinedNote extends StatelessWidget {
  const DeclinedNote({required this.data, super.key});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(tr('Попередню заявку відхилено.'), style: body(14, weight: FontWeight.w700)),
        if (text(data['reason']) != null) Text(text(data['reason'])!, style: body(14, color: soft)),
        Text(
          text(data['retry_at']) == null ? tr('Можна подати знову.') : tr('Подати знову можна з {date}.', {'date': '${fullDate(data['retry_at'])}, ${clock(data['retry_at'])}'}),
          style: body(13, color: muted),
        ),
      ]);
}
