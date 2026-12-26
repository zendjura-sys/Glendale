import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'i18n.dart';

final _pair = RegExp(
  r'(```|`|\*\*|__|~~|\|\||\*|(?<![\p{L}\p{N}])_)([\s\S]{1,2048}?)\1|\[(b|i|s|u|spoiler|code)\]([\s\S]{1,2048}?)\[/\3\]|<(b|strong|i|em|u|s|del|code|tg-spoiler)>([\s\S]{1,2048}?)</\5>',
  caseSensitive: false, unicode: true,
);

/// Невідомі теги лишаються текстом. Емодзі й хештеги обробляються лише поза кодом.
List<InlineSpan> formattedSpans(String input, {List<InlineSpan> Function(String)? plain, int depth = 0}) {
  List<InlineSpan> literal(String part) => plain?.call(part) ?? [TextSpan(text: part)];
  if (depth >= 4) return literal(input);
  final result = <InlineSpan>[];
  var at = 0;
  for (final m in _pair.allMatches(input)) {
    if (at < m.start) result.addAll(literal(input.substring(at, m.start)));
    final token = (m[1] ?? m[3] ?? m[5]!).toLowerCase();
    final value = m[2] ?? m[4] ?? m[6]!;
    if (token.startsWith('`') || token == 'code') {
      result.add(TextSpan(text: value, style: const TextStyle(fontFamily: 'monospace')));
    } else if (const {'||', 'spoiler', 'tg-spoiler'}.contains(token)) {
      result.add(spoilerSpan(value));
    } else {
      final style = switch (token) {
        '**' || 'b' || 'strong' => const TextStyle(fontWeight: FontWeight.w700),
        '*' || '_' || 'i' || 'em' => const TextStyle(fontStyle: FontStyle.italic),
        'u' || '__' => const TextStyle(decoration: TextDecoration.underline),
        _ => const TextStyle(decoration: TextDecoration.lineThrough),
      };
      result.add(TextSpan(style: style, children: formattedSpans(value, plain: plain, depth: depth + 1)));
    }
    at = m.end;
  }
  if (at < input.length) result.addAll(literal(input.substring(at)));
  return result;
}

InlineSpan spoilerSpan(String value) => WidgetSpan(
  alignment: PlaceholderAlignment.middle,
  child: _Spoiler(value, key: ValueKey(value)),
);

class _Spoiler extends StatefulWidget {
  const _Spoiler(this.value, {super.key});
  final String value;
  @override
  State<_Spoiler> createState() => _SpoilerState();
}

class _SpoilerState extends SafeState<_Spoiler> {
  bool open = false;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: () => setState(() => open = !open),
    child: Text(open ? widget.value : tr('Показати спойлер'), style: const TextStyle(decoration: TextDecoration.underline)),
  );
}
