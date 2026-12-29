import 'package:material_ui/material_ui.dart';

import '../core/widgets/arctic_glass/arctic_glass_bottom_dock.dart';
import '../state.dart';
import '../widgets.dart';

/// Головна дія екрана: кнопка-коло на краю капсули.
class ThumbAction {
  const ThumbAction(this.icon, this.label, this.onTap);
  final IconData icon;
  final String label;
  final void Function(BuildContext button) onTap;
}

/// «Усе під великим пальцем»: пошук і головна дія екрана — у скляній капсулі над доком.
/// Лише телефон; на планшеті й коли вимкнено — [body] без змін (екран сам малює пошук угорі).
class ThumbBar extends StatelessWidget {
  const ThumbBar({required this.search, required this.action, required this.body, this.second, super.key});
  final Widget search;
  final ThumbAction action;

  /// Друга дія — з протилежного від [action] боку пошуку.
  final ThumbAction? second;
  final Widget body;

  static const extent = ArcticDock.height + 8;

  /// Екрани з капсулою: поки на них відкрито клавіатуру, док ховається, щоб лишалося місце для списку.
  static const paths = {'/messages'};

  static bool onPhone(BuildContext context) => MediaQuery.sizeOf(context).shortestSide < 600;

  static bool shows(BuildContext context) => onPhone(context) && AppScope.of(context).session.thumbSide != ThumbSide.off;

  @override
  Widget build(BuildContext context) {
    if (!shows(context)) return body;
    final bottom = ShellChrome.bottomOf(context);
    Widget icon(ThumbAction action) => Builder(builder: (button) => RoundIcon(icon: action.icon, size: 48, filled: true, tooltip: action.label, onTap: () => action.onTap(button)));
    final row = [
      if (second != null) ...[icon(second!), const SizedBox(width: 6)],
      Expanded(child: search),
      const SizedBox(width: 6),
      icon(action),
    ];
    return Stack(children: [
      // Список закінчується над капсулою, а не під нею.
      Positioned.fill(child: ShellChrome(bottom: bottom + extent, child: body)),
      Positioned(
        left: 0,
        right: 0,
        bottom: bottom + 6,
        child: Padding(
          padding: ArcticDock.sidesOf(context),
          child: ArcticDockSurface(
            height: ArcticDock.height,
            child: Padding(
              padding: const EdgeInsets.all(8),
              child: Row(children: AppScope.of(context).session.thumbSide == ThumbSide.left ? row.reversed.toList() : row),
            ),
          ),
        ),
      ),
    ]);
  }
}
