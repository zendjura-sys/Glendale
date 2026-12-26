import 'package:material_ui/material_ui.dart';

import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

bool useSideNavigation(double width, bool singleWindow) => !singleWindow && width >= tabletWidth;

/// Налаштування пристрою. Доступне й на складеному телефоні, доки екран вузький.
class WindowModeSwitch extends StatelessWidget {
  const WindowModeSwitch({required this.session, super.key});
  final Session session;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: session,
    builder: (context, _) => SwitchListTile(
      contentPadding: EdgeInsets.zero,
      value: session.singleWindow,
      title: Text(tr('Одне вікно'), style: body(14.5, weight: FontWeight.w600)),
      subtitle: Text(tr('На широкому екрані залишити одну колонку та нижнє меню. Діє лише на цьому пристрої.'), style: body(12.5, color: muted)),
      onChanged: session.setSingleWindow,
    ),
  );
}
