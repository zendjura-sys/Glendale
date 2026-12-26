import 'package:material_ui/material_ui.dart';

import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'ui/big_text.dart';

Color roleColor(dynamic hex) {
  final raw = text(hex)?.replaceFirst('#', '');
  final value = raw == null ? null : int.tryParse(raw, radix: 16);
  return value == null || raw!.length != 6 ? muted : Color(0xFF000000 | value);
}

final _tail = RegExp(r'(^|\s)@([\p{L}\p{N}_-]*)$', unicode: true);

/// Ролі спільноти, які підходять до недописаного @слова перед курсором.
List<Map<String, dynamic>> roleMatches(List<Map<String, dynamic>> roles, TextEditingValue value) {
  if (roles.isEmpty || !value.selection.isValid || !value.selection.isCollapsed) return const [];
  final word = _tail.firstMatch(value.text.substring(0, value.selection.start))?.group(2)?.toLowerCase();
  if (word == null) return const [];
  return [
    for (final r in roles)
      if (r['can'] == true && ((text(r['slug']) ?? '').contains(word) || (text(r['name']) ?? '').toLowerCase().contains(word))) r,
  ].take(6).toList();
}

/// Підставити @роль замість недописаного слова.
TextEditingValue withRole(TextEditingValue value, Map<String, dynamic> role) {
  final at = value.selection.start;
  final start = value.text.lastIndexOf('@', at - 1);
  final insert = '@${role['slug']} ';
  return TextEditingValue(
    text: value.text.replaceRange(start, at, insert),
    selection: TextSelection.collapsed(offset: start + insert.length),
  );
}

class RoleMentionBar extends StatelessWidget {
  const RoleMentionBar({required this.roles, required this.onPick, super.key});
  final List<Map<String, dynamic>> roles;
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: grow(context, 48),
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          itemCount: roles.length,
          separatorBuilder: (_, _) => const SizedBox(width: 6),
          itemBuilder: (_, i) => ActionChip(
            avatar: CircleAvatar(radius: 5, backgroundColor: roleColor(roles[i]['color'])),
            label: Text('@${text(roles[i]['name']) ?? ''}'),
            onPressed: () => onPick(roles[i]),
          ),
        ),
      );
}

/// «Роль за реакцією»: кнопки під повідомленням; натиснута — роль видано, повторно — знято.
class RolePickButtons extends StatelessWidget {
  const RolePickButtons({required this.items, required this.mine, this.onPick, super.key});
  final List<Map<String, dynamic>> items;
  final String? mine;
  final ValueChanged<String>? onPick;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Semantics(
          label: tr('Оберіть роль'),
          explicitChildNodes: true,
          child: Wrap(spacing: 6, runSpacing: 6, children: [
            for (final item in items)
              Builder(builder: (context) {
                final emoji = text(item['emoji']) ?? '';
                final on = emoji == mine;
                return Semantics(
                  button: true,
                  selected: on,
                  child: Material(
                    color: on ? primary.withValues(alpha: 0.28) : raised,
                    borderRadius: BorderRadius.circular(14),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: onPick == null ? null : () => onPick!(emoji),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 44),
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Text(emoji, style: const TextStyle(fontSize: 17)),
                          const SizedBox(width: 8),
                          CircleAvatar(radius: 4, backgroundColor: roleColor(item['color'])),
                          const SizedBox(width: 6),
                          Flexible(child: Text(text(item['name']) ?? '', style: body(14, weight: on ? FontWeight.w700 : FontWeight.w500))),
                          if (on) ...[const SizedBox(width: 6), Icon(LucideIcons.check, size: 16, color: accent)],
                        ]),
                      ),
                    ),
                  ),
                );
              }),
          ]),
        ),
      );
}
