import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

// Великий системний шрифт: місця з точною висотою ростуть разом із текстом, а кнопка праворуч сходить під напис.
// За звичайного розміру шрифту все лишається, як намальовано.

/// У скільки разів людина збільшила текст у телефоні (щонайменше 1).
double textGrowth(BuildContext context) => math.max(1, MediaQuery.textScalerOf(context).scale(14) / 14 / 0.88);

/// Текст помітно більший за звичайний — рядкам «напис + кнопка» вже тісно.
bool bigText(BuildContext context) => textGrowth(context) > 1.25;

/// Висота місця, намальованого як [height], з [text] точками тексту всередині.
double grow(BuildContext context, double height, [double text = 18]) => height + (textGrowth(context) - 1) * text;

/// Найширше слово напису: вужче місце розірвало б його посередині.
double widestWord(String text, TextStyle style, TextScaler scaler, TextDirection direction) {
  var widest = 0.0;
  for (final word in text.split(RegExp(r'\s+'))) {
    final painter = TextPainter(text: TextSpan(text: word, style: style), textDirection: direction, textScaler: scaler, maxLines: 1)..layout();
    widest = math.max(widest, painter.width);
    painter.dispose();
  }
  return widest;
}

/// Стиль, за якого жодне слово не рветься посередині рядка завширшки [width].
TextStyle wholeWords(String text, TextStyle style, double width, TextScaler scaler, TextDirection direction) {
  final widest = widestWord(text, style, scaler, direction);
  return widest <= width || width <= 0 ? style : style.copyWith(fontSize: (style.fontSize ?? 14) * width / widest * .97);
}

/// Напис на скільки завгодно рядків без розірваних слів.
class WholeWords extends StatelessWidget {
  const WholeWords(this.text, {required this.style, this.maxLines, super.key});
  final String text;
  final TextStyle style;
  final int? maxLines;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) => Text(
      text,
      maxLines: maxLines,
      overflow: maxLines == null ? null : TextOverflow.ellipsis,
      style: wholeWords(text, DefaultTextStyle.of(context).style.merge(style), constraints.maxWidth, MediaQuery.textScalerOf(context), Directionality.of(context)),
    ),
  );
}

/// Рядок «значок, напис, дія»: з великим шрифтом дія стає під написом.
class ActionRow extends StatelessWidget {
  const ActionRow({required this.label, this.leading = const [], this.action = const [], super.key});
  final List<Widget> leading;
  final Widget label;
  final List<Widget> action;

  @override
  Widget build(BuildContext context) {
    if (action.isEmpty || !bigText(context)) return Row(children: [...leading, Expanded(child: label), ...action]);
    return Row(children: [
      ...leading,
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          label,
          const SizedBox(height: 8),
          Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: action),
        ]),
      ),
    ]);
  }
}
