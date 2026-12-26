import 'package:material_ui/material_ui.dart';
import '../platform.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../theme.dart';

/// Висота плаваючої капсули шапки і відступ над нею.
const headerCapsuleHeight = 56.0;

const headerTopGap = 4.0;

/// Висота прозорої шапки поверх контенту (відступ + капсула), без системного відступу.
const siteBarHeight = headerTopGap + headerCapsuleHeight;

/// Нижній острів-меню (плаваючий док) на телефоні разом із відступом знизу, без системного відступу.
const islandExtent = ArcticDock.height + ArcticDock.bottom;

/// Скругленість нижніх панелей — капсула доку (32): острів, вкладки «Музики» й міні-плеєр однакові.
const barRadius = ArcticDock.radius;

/// Плаваючий плеєр разом із відступом над меню.
const miniPlayerExtent = ArcticDock.height + 8;

/// З якої ширини екрана (планшет, горизонтальний телефон-«лопата») показуємо бічне меню замість нижнього.
const tabletWidth = 840.0;

/// Ширина бічного меню на планшеті.
const sideNavWidth = 240.0;

/// Найбільша ширина стрічки на планшеті — як центральна колонка сайту.
const tabletContentWidth = 820.0;

/// Ширина стрічки на вертикальному планшеті (3:4), де лишається нижня панель.
const tabletPortraitWidth = 680.0;

/// Скільки триває заміна нижньої панелі (острів ↔ вкладки «Музики»).
const bottomBarSwap = Duration(milliseconds: 250);

/// Сторінки розділу «Музика» з власною панеллю вкладок: там вона стоїть на місці острова.
/// Раніше: чи показувати нижні вкладки «Музики» замість острова. Тепер розділ у спільній оболонці.
@Deprecated('Music uses TopBar + IslandNav; section pills are MusicNav in content')
bool hasMusicTabs(Uri uri) => false;

/// Розділ «Музика» (свій, не чужі аудіозаписи `?user=`): там своя шапка з виходом «Назад».
bool isMusicSection(Uri uri) => uri.queryParameters['user'] == null && RegExp(r'^/music(/|$)').hasMatch(uri.path);

/// Нижній хром оболонки: скільки контент має лишити під скляним меню й плеєром.
class ShellChrome extends InheritedWidget {
  const ShellChrome({required this.bottom, required super.child, super.key});
  final double bottom;

  static double bottomOf(BuildContext context) => context.dependOnInheritedWidgetOfExactType<ShellChrome>()?.bottom ?? MediaQuery.paddingOf(context).bottom;

  @override
  bool updateShouldNotify(ShellChrome oldWidget) => bottom != oldWidget.bottom;
}

/// AppShell reserves the entire header above its viewport, including the status bar.
double siteHeaderInset(BuildContext context) {
  if (isDesktop || context.dependOnInheritedWidgetOfExactType<ShellChrome>() != null) return 8;
  return MediaQuery.viewPaddingOf(context).top + siteBarHeight + 12;
}

class ScreenScroll extends StatelessWidget {
  final bool belowHeader;
  const ScreenScroll({required this.children, this.belowHeader = false, this.onRefresh, this.padding, this.controller, super.key});
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final EdgeInsets? padding;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) {
    final base = padding ?? const EdgeInsets.fromLTRB(14, 6, 14, 16);
    final list = ListView(
      controller: controller,
      physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
      padding: base.copyWith(
        top: base.top + (belowHeader ? 0 : siteHeaderInset(context)),
        bottom: base.bottom + ShellChrome.bottomOf(context),
      ),
      // Картки з'являються каскадом; показані раніше (за ключем) — без повтору.
      children: [for (final child in children) ArcticCascade(key: child.key is GlobalKey ? null : child.key, id: child.key, child: child)],
    );
    // Спільне тло для розмиття карток (BackdropFilter.grouped): картки не наїжджають одна на одну,
    // під ними лише тло екрана. Шапка й док — поза групою й розмивають сам контент під собою.
    final grouped = BackdropGroup(
      child: belowHeader ? Padding(padding: EdgeInsets.only(top: siteHeaderInset(context)), child: ClipRect(child: list)) : list,
    );
    if (onRefresh == null) return grouped;
    return RefreshIndicator(color: primary, elevation: 0, backgroundColor: popover, onRefresh: onRefresh!, child: grouped);
  }
}
