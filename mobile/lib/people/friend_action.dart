import '../core/safe_state.dart';
import '../core/theme/motion_tokens.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../posts.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';

// ───────────────────────── Дружба ─────────────────────────

/// Кнопка дружби з тими самими станами, що на сайті: Додати / Заявку надіслано / Прийняти / У друзях.
class FriendAction extends StatefulWidget {
  const FriendAction({required this.username, required this.relation, this.compact = false, this.listMode = false, this.expand = false, this.user, this.onChanged, super.key});
  final String username;

  /// Картка друга зі списку: відкриває меню з нотаткою, а не одразу видалення.
  final Map<String, dynamic>? user;
  final String relation;
  final bool compact;
  final bool listMode;
  final bool expand;
  final ValueChanged<String>? onChanged;

  @override
  State<FriendAction> createState() => _FriendActionState();
}

class _FriendActionState extends SafeState<FriendAction> {
  late String relation = widget.relation;
  bool busy = false;

  @override
  void didUpdateWidget(FriendAction oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.relation != widget.relation) relation = widget.relation;
  }

  /// Оптимістично: кнопка одразу показує очікуваний стан, сервер підтверджує
  /// або виправляє його; при помилці стан повертається.
  Future<void> _run(Future<Map<String, dynamic>> Function(Api api) action, {String? expect}) async {
    if (busy) return;
    final session = AppScope.read(context).session;
    final before = relation;
    Haptics.select();
    setState(() {
      busy = true;
      if (expect != null) relation = expect;
    });
    try {
      final result = await action(session.api);
      final next = text(result['relation']) ?? relation;
      if (mounted) setState(() => relation = next);
      if (mounted) widget.onChanged?.call(next);
      unawaited(session.refreshCounters());
    } catch (e) {
      if (mounted) {
        setState(() => relation = before);
        toast(context, e);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _friendMenu() async {
    final user = widget.user;
    if (user != null) {
      final choice = await showGcSheet<String>(
        context,
        title: text(user['name']),
        builder: (sheet) => Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
          child: SheetActions(children: [
            SheetAction(icon: LucideIcons.tag, label: tr('Нотатка й список'), onTap: () => Navigator.pop(sheet, 'mark')),
            SheetAction(icon: LucideIcons.userRoundMinus, label: tr('Видалити з друзів'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'remove')),
          ]),
        ),
      );
      if (choice == null || !mounted) return;
      if (choice == 'mark') {
        final saved = await showGcSheet<bool>(context, title: tr('Нотатка й список'), subtitle: tr('Бачите лише ви.'), builder: (_) => FriendMarkForm(user: user));
        if (saved == true && mounted) widget.onChanged?.call(relation);
        return;
      }
    }
    final remove = await confirm(context, tr('Видалити з друзів?'), action: tr('Видалити'), danger: true);
    if (remove && mounted) await _run((api) => api.delete('/api/v1/friends/${widget.username}'), expect: 'none');
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.username;
    final compactSize = widget.compact;
    if (relation == 'self') return const SizedBox.shrink();
    return switch (relation) {
      'friends' when widget.listMode => RoundIcon(
        icon: LucideIcons.ellipsisVertical,
        tooltip: tr('Керувати дружбою'),
        onTap: busy ? null : _friendMenu,
      ),
      'friends' => GhostButton(label: tr('У друзях'), icon: LucideIcons.userRoundCheck, compact: compactSize, expand: widget.expand, onPressed: busy ? null : _friendMenu),
      'outgoing' => GhostButton(
        label: widget.listMode ? tr('Скасувати') : tr('Заявку надіслано'),
        icon: widget.listMode ? LucideIcons.x : LucideIcons.clock,
        compact: compactSize,
        expand: widget.expand,
        color: muted,
        onPressed: busy ? null : () => _run((api) => api.delete('/api/v1/friends/$user'), expect: 'none'),
      ),
      'incoming' => PrimaryButton(
        label: tr('Прийняти'),
        icon: LucideIcons.userRoundPlus,
        compact: compactSize,
        expand: widget.expand,
        busy: busy,
        onPressed: () => _run((api) => api.post('/api/v1/friends/$user/accept'), expect: 'friends'),
      ),
      _ => PrimaryButton(
        label: tr('Додати'),
        icon: LucideIcons.userRoundPlus,
        compact: compactSize,
        expand: widget.expand,
        busy: busy,
        onPressed: () => _run((api) => api.post('/api/v1/friends/$user'), expect: 'outgoing'),
      ),
    };
  }
}

/// Картка людини в сітці (друзі, пошук людей).
/// Списки друзів — ті самі, що на сайті; «Кіно» в застосунку немає, тож лише показуємо, якщо вибрано там.
Map<String, String> get friendLists => {'raid': tr('Рейд'), 'work': tr('Робота')};

/// Своє ім’я для друга, приватна нотатка й список.
class FriendMarkForm extends StatefulWidget {
  const FriendMarkForm({super.key, required this.user});
  final Map<String, dynamic> user;

  @override
  State<FriendMarkForm> createState() => FriendMarkFormState();
}

class FriendMarkFormState extends SafeState<FriendMarkForm> {
  late final nickname = TextEditingController(text: text(widget.user['alias']) ?? '');
  late final note = TextEditingController(text: text(widget.user['note']) ?? '');
  late String list = text(widget.user['list']) ?? '';
  bool busy = false;

  @override
  void dispose() {
    nickname.dispose();
    note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.put(Api.site('/friends/${widget.user['username']}/mark'), {
        'nickname': nickname.text.trim(),
        'note': note.text.trim(),
        'list': list.isEmpty ? null : list,
      }),
      success: tr('Збережено.'),
    );
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          LabeledField(label: tr('Своє ім’я'), child: GcField(controller: nickname, label: text(widget.user['name']) ?? '')),
          LabeledField(label: tr('Нотатка лише для вас'), child: GcField(controller: note, label: tr('Наприклад, де познайомилися'), minLines: 2, maxLines: 4)),
          LabeledField(
            label: tr('Список'),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              SelectPill(label: tr('Без списку'), selected: list.isEmpty, onTap: () => setState(() => list = '')),
              for (final e in friendLists.entries) SelectPill(label: e.value, selected: list == e.key, onTap: () => setState(() => list = e.key)),
            ]),
          ),
          PrimaryButton(label: tr('Зберегти'), icon: LucideIcons.check, busy: busy, onPressed: _save),
        ]),
      );
}
