import 'dart:math' as math;

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'flat_glass.dart';

/// Одна мова меню на весь застосунок: значок у колі, назва в рядок, пункти зібрані в рівні групи
/// на безбарвному склі. Дії, що видаляють, — завжди окремою групою внизу.

/// М'який червоний читається лише на темному; на світлому склі беремо глибший.
Color? _readable(Color? color) => color == dangerSoft && palette.isLight ? const Color(0xffb4173a) : color;

/// Значок пункту: сама іконка, без кола під нею.
class MenuIcon extends StatelessWidget {
  const MenuIcon(this.icon, {this.size = 36, this.color, super.key});
  final IconData icon;
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final tone = _readable(color) ?? ink;
    return SizedBox.square(dimension: size, child: Icon(icon, size: size * .64, color: tone));
  }
}

/// Пункт меню: не нижчий за 52 px, цілий рядок натискається.
class MenuTile extends StatelessWidget {
  const MenuTile({this.icon, this.leading, required this.label, this.hint, this.trailing, this.color, this.chevron = false, required this.onTap, super.key});
  final IconData? icon;
  final Widget? leading;
  final String label;
  final String? hint;
  final Widget? trailing;
  final Color? color;
  final bool chevron;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Material(
    type: MaterialType.transparency,
    child: InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 52),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(children: [
            leading ?? MenuIcon(icon!, color: color),
            const SizedBox(width: 12),
            Expanded(
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: body(15, color: _readable(color) ?? ink, weight: FontWeight.w500)),
                if (hint case final hint?)
                  Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: muted)),
              ]),
            ),
            ?trailing,
            if (chevron) Icon(LucideIcons.chevronRight, size: 18, color: muted),
          ]),
        ),
      ),
    ),
  );
}

/// Група пунктів: одна картка, між рядками — волосина від тексту до краю.
class MenuGroup extends StatelessWidget {
  const MenuGroup({required this.children, super.key});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => FlatGlass(
    radius: 20,
    secondary: true,
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final (i, child) in children.indexed) ...[
        if (i > 0) Padding(padding: const EdgeInsets.only(left: 60), child: Divider(height: 1, thickness: 1, color: line)),
        child,
      ],
    ]),
  );
}

/// Пункт у шторці дій. Усередині [SheetActions] збирається в групи сам.
class SheetAction extends MenuTile {
  const SheetAction({required IconData super.icon, required super.label, required super.onTap, super.color, super.key});
}

/// Уміст шторки дій: сусідні пункти — одна група, небезпечні (червоні) — окрема група внизу.
/// Довге меню гортається, тому нижній пункт не ховається за край на малому екрані.
class SheetActions extends StatelessWidget {
  const SheetActions({required this.children, super.key});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final blocks = <Widget>[];
    var run = <Widget>[];
    void flush() {
      if (run.isNotEmpty) blocks.add(MenuGroup(children: run));
      run = [];
    }

    final danger = <Widget>[];
    for (final child in children) {
      if (child is SheetAction && child.color == dangerSoft) {
        danger.add(child);
      } else if (child is SheetAction) {
        run.add(child);
      } else {
        flush();
        blocks.add(child);
      }
    }
    flush();
    if (danger.isNotEmpty) blocks.add(MenuGroup(children: danger));

    return SingleChildScrollView(
      primary: false,
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 10, children: blocks),
    );
  }
}

typedef MenuEntry = ({String label, IconData icon, VoidCallback onTap, String? hint});

/// Сітка розділів: по чотири в ряд (менше — на вузькому екрані чи з великим шрифтом).
class MenuGrid extends StatelessWidget {
  const MenuGrid({required this.items, this.columns = 4, this.fit = false, super.key});
  final List<MenuEntry> items;
  final int columns;

  /// Один ряд на всю ширину: довга назва зменшується, а не переноситься.
  final bool fit;

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.textScalerOf(context).scale(12) / 12;
    return LayoutBuilder(builder: (context, box) {
      final roomy = fit && scale <= 1.1 && box.maxWidth >= 300;
      final count = roomy ? columns : math.min(columns, (box.maxWidth / (76 * scale)).floor().clamp(1, columns));
      final rows = (items.length / count).ceil();
      final size = roomy ? _labelSize(context, box.maxWidth / count - 2) : 12.0;
      return Column(mainAxisSize: MainAxisSize.min, children: [
        for (var r = 0; r < rows; r++)
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (var c = 0; c < count; c++)
              Expanded(child: r * count + c < items.length ? _cell(items[r * count + c], roomy, size) : const SizedBox.shrink()),
          ]),
      ]);
    });
  }

  /// Один розмір підписів на весь ряд: за найдовшою назвою, щоб «Спільноти» не були дрібніші за сусідів.
  double _labelSize(BuildContext context, double width) {
    var widest = 1.0;
    for (final item in items) {
      final painter = TextPainter(text: TextSpan(text: item.label, style: body(12, weight: FontWeight.w500)), textDirection: TextDirection.ltr, textScaler: MediaQuery.textScalerOf(context), maxLines: 1)..layout();
      widest = math.max(widest, painter.width);
      painter.dispose();
    }
    return 12 * math.min(1, width / widest);
  }

  Widget _cell(MenuEntry item, bool roomy, double size) {
    final label = Text(item.label, textAlign: TextAlign.center, style: body(size, weight: FontWeight.w500));
    return Semantics(
      button: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: item.onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: roomy ? 1 : 2, vertical: 8),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            MenuIcon(item.icon, size: 44),
            const SizedBox(height: 7),
            if (roomy)
              SizedBox(height: 17, child: FittedBox(fit: BoxFit.scaleDown, child: label))
            else if (item.label.contains(' '))
              label
            else // Одне довге слово не рветься посередині, а меншає.
              FittedBox(fit: BoxFit.scaleDown, child: label),
            if (item.hint case final hint?) Text(hint, textAlign: TextAlign.center, style: body(10.5, color: muted)),
          ]),
        ),
      ),
    );
  }
}

/// Пункт спливного меню: значок, назва, позначка вибраного. Висота однакова всюди.
PopupMenuItem<T> menuOption<T>(T value, {String? label, Widget? child, IconData? icon, Color? color, bool selected = false}) => PopupMenuItem<T>(
  value: value,
  height: 46,
  padding: const EdgeInsets.symmetric(horizontal: 16),
  child: Row(children: [
    if (icon != null) ...[Icon(icon, size: 19, color: _readable(color) ?? ink), const SizedBox(width: 12)],
    Expanded(
      child: DefaultTextStyle.merge(
        style: body(14.5, color: _readable(color) ?? ink, weight: selected ? FontWeight.w600 : FontWeight.w500),
        child: child ?? Text(label!),
      ),
    ),
    if (selected) Icon(LucideIcons.check, size: 18, color: ink),
  ]),
);

/// Список під полем — завширшки як саме поле.
Future<void> openFieldMenu(BuildContext field, List<PopupMenuEntry<int>> items, ValueChanged<int> onPick) async {
  final box = field.findRenderObject()! as RenderBox;
  final overlay = Navigator.of(field).overlay!.context.findRenderObject()! as RenderBox;
  final at = box.localToGlobal(Offset(0, box.size.height + 6), ancestor: overlay);
  final width = math.max(box.size.width, 180.0);
  final picked = await showMenu<int>(
    context: field,
    color: Colors.transparent,
    elevation: 0,
    menuPadding: EdgeInsets.zero,
    constraints: BoxConstraints(minWidth: width, maxWidth: width),
    position: RelativeRect.fromRect(at & Size(box.size.width, 0), Offset.zero & overlay.size),
    items: glassMenu<int>(items),
  );
  if (picked != null && field.mounted) onPick(picked);
}
