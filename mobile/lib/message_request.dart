import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Запит на листування: рішення над полем вводу. Відповісти — те саме, що прийняти.
class MessageRequestBar extends StatefulWidget {
  const MessageRequestBar({required this.conversationId, required this.name, required this.onAccepted, super.key});
  final int conversationId;
  final String name;
  final VoidCallback onAccepted;

  @override
  State<MessageRequestBar> createState() => _MessageRequestBarState();
}

class _MessageRequestBarState extends SafeState<MessageRequestBar> {
  bool busy = false;

  Future<void> _act(Future<void> Function(Api api, String path) call, String done, {bool stay = false}) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await call(AppScope.read(context).session.api, Api.site('/messages/${widget.conversationId}/request'));
      if (!mounted) return;
      toast(context, done);
      if (stay) {
        widget.onAccepted();
      } else {
        context.canPop() ? context.pop() : context.go('/messages');
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(
          tr('{name} хоче написати вам. Поки ви не відповісте й не приймете, людина не дізнається, що ви це бачили.', {'name': widget.name}),
          style: body(13.5, color: muted),
        ),
        const SizedBox(height: 8),
        PrimaryButton(label: tr('Прийняти'), busy: busy, onPressed: () => _act((api, path) => api.post(path), tr('Запит прийнято'), stay: true)),
        Wrap(spacing: 4, children: [
          TextButton(onPressed: busy ? null : () => _act((api, path) => api.delete(path), tr('Запит видалено')), child: Text(tr('Видалити'), style: body(14, weight: FontWeight.w600))),
          TextButton(onPressed: busy ? null : () => _act((api, path) => api.post('$path/block'), tr('Людину заблоковано')), child: Text(tr('Заблокувати'), style: body(14, color: danger, weight: FontWeight.w600))),
        ]),
      ]),
    );
  }
}
