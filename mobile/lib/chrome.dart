import 'dart:math' as math;

import 'package:shared_preferences/shared_preferences.dart';


import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'account.dart';
import 'accounts.dart';
import 'settings.dart' show ThemePicker;
import 'api.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'i18n.dart';
import 'language_picker.dart';
import 'nav_items.dart';
import 'plus.dart';
import 'shell.dart';
import 'state.dart';
import 'subscription.dart';
import 'theme.dart';
import 'theme_controller.dart';
import 'rp_dossier.dart';
import 'widgets.dart';
import 'sound_fx.dart';
import 'sections.dart';
import 'offline.dart';

// Хром застосунку — той самий, що на сайті (layouts/social-layout.tsx):
//  - шапка на всю ширину з матового скла: логотип, пошук і кнопки;
//  - планшет (широкий екран): ліворуч простий список розділів, як на комп'ютері;
//  - телефон: острів унизу (як у iOS 26) — вкладки й «язичок»; острів тягнеться вгору й
//    розгортається в меню з рештою розділів.

/// Пружина, як SNAP на сайті (lib/motion.ts): stiffness 420, damping 36.
const _snap = Duration(milliseconds: 380);
const _snapCurve = Curves.easeOutExpo;

const _rose = Color(0xFFFF4D6D);

Duration _motion(BuildContext context, Duration value) => MediaQuery.disableAnimationsOf(context) ? Duration.zero : value;

bool _isActive(String tab, String path, String? username) => navIndexFor([tab], path, username: username) == 0;

class _Badge extends StatelessWidget {
  const _Badge(this.count);
  final int count;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: BoxConstraints(minWidth: 16, minHeight: 16),
      padding: EdgeInsets.symmetric(horizontal: 4),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: _rose,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(count > 99 ? '99+' : '$count', style: body(10, color: Colors.white, weight: FontWeight.w700).copyWith(height: 1)),
    );
  }
}

// ───────────────────────── Шапка ─────────────────────────

/// Кнопка-іконка шапки з лічильником (дзвіночок, повідомлення, тема).
Widget _headerButton(IconData icon, String label, VoidCallback onTap, {int badge = 0}) {
  return Tooltip(
    message: label,
    child: ArcticPressable(
      onTap: onTap,
      scale: 0.9,
      child: SizedBox(
        width: 42,
        height: 42,
        child: Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.center,
          children: [
            // Нове сповіщення — іконка коротко «прорисовується».
            AnimatedLucideIcon(trigger: badge, child: Icon(icon, size: 20, color: ink.withValues(alpha: 0.72))),
            if (badge > 0) Positioned(right: 3, top: 3, child: _Badge(badge)),
          ],
        ),
      ),
    ),
  );
}


/// Плаваюча скляна капсула шапки (висота 56, радіус 28, розмиття 28): стрічка пропливає
/// під нею й розмивається. Поля адаптивні — як у доку ([ArcticDock.sidesOf]).
class HeaderCapsule extends StatelessWidget {
  const HeaderCapsule({required this.topInset, required this.child, super.key});
  final double topInset;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: ArcticDock.sidesOf(context).copyWith(top: topInset + headerTopGap, bottom: 4),
      child: ArcticDockSurface(radius: headerCapsuleHeight / 2, height: headerCapsuleHeight, child: child),
    );
  }
}

/// Шапка-капсула: пошук на всю ширину, сповіщення й аватар. На телефоні без логотипа —
/// він лише забирав місце; на планшеті ліворуч лишається назва GameCon.
class TopBar extends StatelessWidget {
  const TopBar({required this.session, required this.player, required this.wide, required this.topInset, super.key});
  final Session session;
  final TrackPlayer player;
  final bool wide;
  final double topInset;

  @override
  Widget build(BuildContext context) {
    final me = session.me;
    const iconButton = _headerButton;

    // Телефон (макет застосунку): без капсули — знак і назва з підписом ліворуч,
    // праворуч круглі скляні кнопки пошуку й сповіщень і аватар з меню акаунта.
    if (!wide) {
      return Padding(
        padding: ArcticDock.sidesOf(context).copyWith(top: topInset + headerTopGap, bottom: 4),
        child: SizedBox(
          height: headerCapsuleHeight,
          child: Row(
            children: [
              const SizedBox(width: 4),
              Expanded(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => context.go('/feed'),
                  child: Row(
                    children: [
                      const LogoMark(size: 40),
                      const SizedBox(width: 10),
                      Flexible(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('GameCon', maxLines: 1, style: display(19).copyWith(height: 1.1)),
                            Text(tr('Соцмережа, де свої поруч'), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11.5, color: muted).copyWith(height: 1.25)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              GlassCircleButton(icon: LucideIcons.search, label: tr('Пошук'), onTap: () => context.push('/search')),
              const SizedBox(width: 8),
              GlassCircleButton(icon: LucideIcons.bell, label: tr('Сповіщення'), badge: session.unreadNotifications, onTap: () => showNotifications(context, session)),
              const SizedBox(width: 4),
              _UserMenu(session: session, player: player, me: me ?? const {}, wide: false),
            ],
          ),
        ),
      );
    }

    // Планшет — плаваюча капсула з того самого скла, що й острів-меню знизу.
    return HeaderCapsule(
      topInset: topInset,
      child: Padding(
        padding: EdgeInsets.fromLTRB(18, 0, 10, 0),
        child: SizedBox(
          height: headerCapsuleHeight - 2,
          child: Row(
            children: [
              GestureDetector(
                onTap: () => context.go('/feed'),
                child: SizedBox(width: sideNavWidth, child: Align(alignment: Alignment.centerLeft, child: Wordmark(size: 19))),
              ),
              SizedBox(width: 12),
              Expanded(
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: ConstrainedBox(constraints: BoxConstraints(maxWidth: 520), child: _SearchField()),
                ),
              ),
              SizedBox(width: 4),
              iconButton(LucideIcons.usersRound, tr('Заявки в друзі'), () => context.go('/friends?tab=requests')),
              iconButton(LucideIcons.messageCircle, tr('Повідомлення'), () => context.go('/messages'), badge: session.unreadChats),
              iconButton(palette.isLight ? LucideIcons.moon : LucideIcons.sun, palette.isLight ? tr('Темна тема «Неоновий синій»') : tr('Світла тема «Крижана Арктика»'), () => session.setTheme(palette.isLight ? 'dark' : 'light')),
              iconButton(LucideIcons.bell, tr('Сповіщення'), () => showNotifications(context, session), badge: session.unreadNotifications),
              SizedBox(width: 2),
              _UserMenu(session: session, player: player, me: me ?? const {}, wide: wide),
            ],
          ),
        ),
      ),
    );
  }
}

/// Кругла скляна кнопка шапки (пошук, дзвіночок): оптичне скло 44 dp з обідком, лічильник у куті.
class GlassCircleButton extends StatelessWidget {
  const GlassCircleButton({required this.icon, required this.label, required this.onTap, this.badge = 0, this.size = 44, super.key});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final int badge;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: label,
      child: Semantics(
        button: true,
        label: label,
        child: ArcticPressable(
          onTap: onTap,
          scale: 0.9,
          child: SizedBox(
            width: size,
            height: size,
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Positioned.fill(
                  child: ArcticDockSurface(
                    radius: size / 2,
                    shadows: const [],
                    child: Center(child: AnimatedLucideIcon(trigger: badge, child: Icon(icon, size: size * 0.45, color: ink.withValues(alpha: 0.9)))),
                  ),
                ),
                if (badge > 0) Positioned(right: -3, top: -3, child: _Badge(badge)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Поле пошуку в шапці: скляна капсула; від дотику грань плавно спалахує сапфіровим сяйвом,
/// лупа стає акцентною — і відкривається пошук. На сторінці пошуку поле лишається «у фокусі».
class _SearchField extends StatefulWidget {
  @override
  State<_SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<_SearchField> {
  bool focused = false;

  Future<void> _open() async {
    setState(() => focused = true);
    // Дати сяйву спалахнути, перш ніж екран зміниться.
    await Future<void>.delayed(const Duration(milliseconds: 140));
    if (!mounted) return;
    await context.push('/search');
    if (mounted) setState(() => focused = false);
  }

  @override
  Widget build(BuildContext context) {
    final onSearch = GoRouterState.of(context).uri.path == '/search';
    final active = focused || onSearch;
    final light = palette.isLight;
    final still = MediaQuery.disableAnimationsOf(context);
    // Свайп униз по полю пошуку — командний пошук (як Ctrl+K на сайті й ПК).
    return GestureDetector(
      onVerticalDragEnd: (d) {
        if ((d.primaryVelocity ?? 0) > 250 && !onSearch) _open();
      },
      child: ArcticGlassContainer(
        radius: 20,
        height: 40,
      blur: AppBlur.control,
      glowing: active,
      shadows: const [],
      fill: LinearGradient(colors: light ? const [Color(0xB3FFFFFF), Color(0x8CFFFFFF)] : const [Color(0x14FFFFFF), Color(0x0AFFFFFF)]),
      onTap: _open,
      padding: EdgeInsets.symmetric(horizontal: 12),
      child: Row(
        children: [
          TweenAnimationBuilder<Color?>(
            tween: ColorTween(end: active ? (light ? AppColors.accentPrimary : AppColors.accentCyan) : muted),
            duration: still ? Duration.zero : const Duration(milliseconds: 220),
            builder: (_, color, _) => Icon(LucideIcons.search, color: color, size: 17),
          ),
          SizedBox(width: 8),
          // Коротка підказка — уміщується цілою навіть на вузькому телефоні.
          Expanded(child: Text(tr('Пошук'), maxLines: 1, style: body(13.5, color: muted))),
        ],
      ),
      ),
    );
  }
}

/// Аватар у шапці з тонким крижаним кільцем 1.5px.
class IceRingAvatar extends StatelessWidget {
  const IceRingAvatar({required this.child, super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(1.5),
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.accentCyan.withValues(alpha: 0.9), AppColors.accentPrimary.withValues(alpha: 0.5)],
        ),
      ),
      child: child,
    );
  }
}

/// Меню облікового запису під аватаром у шапці — як `UserMenu` на сайті.
class _UserMenu extends StatelessWidget {
  const _UserMenu({required this.session, required this.player, required this.me, required this.wide});
  final Session session;
  final TrackPlayer player;
  final Map<String, dynamic> me;
  final bool wide;

  @override
  Widget build(BuildContext context) {
    final role = session.isAdmin ? tr('Адміністратор') : me['role'] == 'moderator' ? tr('Модератор') : tr('Учасник');
    PopupMenuItem<String> item(String value, IconData icon, String label, {Color? color}) {
      return PopupMenuItem(
        value: value,
        height: 42,
        child: Row(children: [
          Icon(icon, size: 18, color: color ?? muted),
          SizedBox(width: 12),
          Expanded(child: Text(label, style: body(14, color: color ?? ink, weight: FontWeight.w500))),
        ]),
      );
    }

    return PopupMenuButton<String>(
      tooltip: tr('Меню облікового запису'),
      color: popover,
      elevation: 12,
      shadowColor: Colors.black.withValues(alpha: palette.isLight ? 0.18 : 0.6),
      position: PopupMenuPosition.under,
      offset: Offset(0, 6),
      constraints: BoxConstraints(minWidth: 240, maxWidth: 260),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      onSelected: (value) => _onMenu(context, value),
      itemBuilder: (context) => [
        PopupMenuItem(
          value: 'profile',
          height: 60,
          child: Row(children: [
            Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 38, frame: PlusMark.from(session.subscription.style)?.frame),
            SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text(text(me['name']) ?? '', style: body(14, weight: FontWeight.w600)),
                Text(tr('Відкрити профіль'), style: body(12, color: muted)),
              ]),
            ),
            Icon(LucideIcons.chevronRight, size: 17, color: muted),
          ]),
        ),
        PopupMenuDivider(height: 1),
        item('settings', LucideIcons.settings, tr('Налаштування')),
        if (session.isAdmin) item('admin', LucideIcons.layoutDashboard, tr('Адмін-панель')),
        PopupMenuDivider(height: 1),
        item('support', LucideIcons.headset, tr('Звернення до підтримки')),
        item('language', LucideIcons.languages, tr('Мова')),
        item('theme', LucideIcons.palette, tr('Тема')),
        if (session.accountSwitcherOn) item('accounts', LucideIcons.usersRound, tr('Змінити акаунт')),
        const PopupMenuDivider(height: 1),
        item('logout', LucideIcons.logOut, tr('Вийти'), color: dangerSoft),
      ],
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 4, vertical: 4),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          IceRingAvatar(child: Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: wide ? 34 : 40)),
          if (wide) ...[
            SizedBox(width: 8),
            Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(text(me['first_name']) ?? text(me['name']) ?? '', style: body(13, weight: FontWeight.w600)),
              Text(role, style: body(11.5, color: muted)),
            ]),
            SizedBox(width: 4),
            Icon(LucideIcons.chevronDown, size: 16, color: faint),
          ],
        ]),
      ),
    );
  }

  void _onMenu(BuildContext context, String value) {
    switch (value) {
      case 'profile':
        context.go('/profile');
      case 'settings':
        context.go('/settings');
      case 'admin':
        launchUrl(Uri.parse('${Api.root}/admin'), mode: LaunchMode.externalApplication);
      case 'support':
        context.push('/support');
      case 'theme':
        showModalBottomSheet<void>(
          context: context,
          backgroundColor: Colors.transparent,
          useSafeArea: true,
          builder: (sheet) => SafeArea(child: SingleChildScrollView(child: ThemePicker(
            selected: ThemeController.instance.pref,
            onSelect: (pref) {
              Navigator.pop(sheet);
              session.setTheme(pref);
            },
          ))),
        );
      case 'accounts':
        final entries = accountMenuEntries(session);
        if (entries.isEmpty) return;
        final anchor = context.findRenderObject() as RenderBox;
        final overlay = Navigator.of(context).overlay!.context.findRenderObject() as RenderBox;
        final point = anchor.localToGlobal(Offset(0, anchor.size.height), ancestor: overlay);
        showMenu<String>(
          context: context,
          color: popover,
          position: RelativeRect.fromRect(point & Size(anchor.size.width, 0), Offset.zero & overlay.size),
          items: entries,
        ).then((choice) {
          if (context.mounted && choice != null) _onMenu(context, choice);
        });
      case 'language':
        showLanguageSheet(context, session);
      case 'add-account':
        beginAddingAccount(context, session, player);
      case 'logout':
        signOut(session, player);
      case _ when value.startsWith('account:'):
        final id = int.tryParse(value.substring('account:'.length));
        if (id != null) switchStoredAccount(context, session, player, id);
      case _ when value.startsWith('forget:'):
        final id = int.tryParse(value.substring('forget:'.length));
        final account = id == null ? null : session.stored(id);
        if (account != null) removeStoredAccount(context, session, player, account);
    }
  }
}

/// Вибір мови окремою шторкою (з меню облікового запису).
Future<void> showLanguageSheet(BuildContext context, Session session) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.transparent,
    elevation: 0,
    useSafeArea: true,
    builder: (sheet) => ArcticGlassSheetSurface(child: SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 18, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('Мова'), style: display(17)),
          SizedBox(height: 14),
          LanguagePicker(api: session.api),
        ]),
      ),
    )),
  );
}

Future<void> signOut(Session session, TrackPlayer player) async {
  OfflineCache.setOwner(session.token);
  final owner = OfflineCache.owner;
  await OfflineCache.clear();
  await Outbox.instance.dropOwner(owner);
  try {
    await session.api.post('/api/v1/logout');
  } catch (_) {}
  await player.stop();
  await session.clear();
}

// ───────────────────────── Бічне меню (планшет) ─────────────────────────

/// Бічне меню, як на сайті на комп'ютері: простий список без карток, вибраний пункт підсвічено.
class SideList extends StatelessWidget {
  const SideList({required this.session, required this.path, super.key});
  final Session session;
  final String path;

  @override
  Widget build(BuildContext context) {
    final me = session.me ?? const {};
    Widget link(IconData icon, String title, bool active, VoidCallback onTap, {int badge = 0, Color? iconColor}) {
      return Padding(
        padding: EdgeInsets.only(bottom: 1),
        child: Material(
          color: active ? primary.withValues(alpha: palette.isLight ? 0.12 : 0.18) : Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(12),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: 40),
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 10),
                child: Row(children: [
                  Icon(icon, size: 19, color: iconColor ?? (active ? ink : ink.withValues(alpha: 0.82))),
                  SizedBox(width: 12),
                  Expanded(child: Text(title, style: body(14, color: active ? ink : ink.withValues(alpha: 0.82), weight: active ? FontWeight.w600 : FontWeight.w500))),
                  if (badge > 0)
                    Container(
                      constraints: BoxConstraints(minWidth: 20),
                      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(color: primary, borderRadius: BorderRadius.circular(10)),
                      child: Text(badge > 99 ? '99+' : '$badge', textAlign: TextAlign.center, style: body(11, color: Colors.white, weight: FontWeight.w700)),
                    ),
                ]),
              ),
            ),
          ),
        ),
      );
    }

    return ListView(
      padding: EdgeInsets.only(bottom: 8),
      children: [
        Material(
          color: Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => context.go('/profile'),
            child: Padding(
              padding: EdgeInsets.all(8),
              child: Row(children: [
                Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 34, online: true, frame: PlusMark.from(session.subscription.style)?.frame),
                SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    PlusNameRow(user: {...me, 'name': text(me['first_name']) ?? text(me['name']) ?? '', 'plus': session.subscription.style}, style: body(14, weight: FontWeight.w600)),
                    Text('@${session.username ?? ''}', style: body(12, color: faint)),
                  ]),
                ),
              ]),
            ),
          ),
        ),
        SizedBox(height: 4),
        for (final nav in visibleNav(session.modules, session.menuOrder).where((item) => item.path != '/profile'))
          link(
            _isActive(nav.path, path, session.username) ? nav.activeIcon : nav.icon,
            nav.title,
            _isActive(nav.path, path, session.username),
            () => context.go(nav.path),
            badge: nav.path == '/messages' ? session.unreadChats : 0,
          ),
        Padding(padding: EdgeInsets.symmetric(horizontal: 10, vertical: 8), child: Divider(height: 1, color: line)),
        link(LucideIcons.settings, tr('Налаштування'), path.startsWith('/settings'), () => context.go('/settings')),
        if (session.isAdmin)
          link(LucideIcons.shieldCheck, tr('Адмін-панель'), false, () => launchUrl(Uri.parse('${Api.root}/admin'), mode: LaunchMode.externalApplication), iconColor: gold),
        Padding(
          padding: EdgeInsets.fromLTRB(10, 16, 10, 0),
          child: Text('© ${DateTime.now().year} ${tr('GameCon · Соціальна мережа нового покоління')}', style: body(11.5, color: faint).copyWith(height: 1.5)),
        ),
      ],
    );
  }
}

// ───────────────────────── Острів (телефон) ─────────────────────────

/// Нижня панель-острів (як у iOS 26): капсула з вкладками й «язичком» угорі. Замість кнопки «Меню»
/// острів тягнеться вгору — за язичок, свайпом по панелі або тапом — і розгортається в меню з рештою
/// розділів; вкладки лишаються внизу того самого острова. Згорнути: свайп униз, тап по затемненню, «Назад».
/// Як відкривати меню розділів у доку (Налаштування → Вигляд): false — язичок над вкладками
/// (свайп угору чи дотик), true — п'ята кнопка «Меню» замість язичка.
final dockMenuButton = ValueNotifier<bool>(false);

Future<void> loadDockMenuStyle() async {
  try {
    dockMenuButton.value = (await SharedPreferences.getInstance()).getBool('dock_menu_button') ?? false;
  } catch (_) {}
}

Future<void> setDockMenuStyle(bool button) async {
  dockMenuButton.value = button;
  try {
    await (await SharedPreferences.getInstance()).setBool('dock_menu_button', button);
  } catch (_) {}
}

class IslandNav extends StatefulWidget {
  const IslandNav({required this.session, required this.player, required this.path, this.hidden = false, super.key});
  final Session session;
  final TrackPlayer player;
  final String path;

  /// Розділ має свою нижню панель (вкладки «Музики») — острів плавно ховається на її місці.
  final bool hidden;

  @override
  State<IslandNav> createState() => _IslandNavState();
}

class _IslandNavState extends State<IslandNav> {
  bool open = false;

  void _style() => setState(() {});

  @override
  void initState() {
    super.initState();
    dockMenuButton.addListener(_style);
  }

  @override
  void dispose() {
    dockMenuButton.removeListener(_style);
    super.dispose();
  }

  double drag = 0;
  bool dragging = false;

  void _set(bool value) {
    if (value == open) return;
    // Тактильний «клац» у момент фіксації меню (відкрили чи згорнули).
    HapticFeedback.mediumImpact();
    setState(() => open = value);
  }

  @override
  void didUpdateWidget(IslandNav old) {
    super.didUpdateWidget(old);
    // Перехід на інший розділ (або схований острів) згортає меню.
    if ((old.path != widget.path || widget.hidden) && open) open = false;
  }

  void _onDragUpdate(DragUpdateDetails d) => setState(() {
        dragging = true;
        drag += d.delta.dy;
      });

  void _onDragEnd(DragEndDetails d) {
    final v = d.primaryVelocity ?? 0;
    final next = !open && (drag < -24 || v < -300) ? true : (open && (drag > 48 || v > 400) ? false : open);
    if (next != open) HapticFeedback.mediumImpact();
    setState(() {
      open = next;
      drag = 0;
      dragging = false;
    });
  }

  void _go(String path) {
    _set(false);
    context.go(path);
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    final tabs = session.navTabs;
    final rest = [for (final item in visibleNav(session.modules, session.menuOrder)) if (item.path != '/profile' && !tabs.contains(item.path)) item];
    final restActive = rest.any((i) => _isActive(i.path, widget.path, session.username));
    final restBadge = rest.any((i) => i.path == '/messages') ? session.unreadChats : 0;
    final tabItems = [for (final path in tabs) ?navItem(path)];
    final activeTab = tabItems.indexWhere((item) => _isActive(item.path, widget.path, session.username));
    final menuButton = dockMenuButton.value;
    final menuTabs = math.min(tabItems.length, 4);
    final media = MediaQuery.of(context);
    final systemBottom = media.viewPadding.bottom;
    final maxMenu = media.size.height - media.viewPadding.top - systemBottom - 160;

    final island = AnimatedContainer(
      duration: _motion(context, dragging ? Duration.zero : _snap),
      curve: _snapCurve,
      transform: Matrix4.translationValues(0, drag * 0.22, 0),
      // Плаваючий док із матового скла (радіус 32); розгорнутий — меню розділів, і розмиття
      // плавно густішає, щоб меню читалося над стрічкою.
      // Радіус розмиття сталий (спека скла: blur не анімується); розгорнуте меню — щільніша заливка.
      child: Builder(
        builder: (context) => ArcticDockSurface(
          blur: AppBlur.dock,
          fill: open ? LinearGradient(colors: palette.isLight ? const [Color.fromRGBO(250, 250, 251, 0.94), Color.fromRGBO(250, 250, 251, 0.94)] : const [Color.fromRGBO(22, 24, 28, 0.94), Color.fromRGBO(22, 24, 28, 0.94)]) : null,
          child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Язичок свайп-меню: компактна крижана капсула; від початку свайпу — сапфірове сяйво.
            // У режимі «Кнопка Меню» язичка немає — меню відкриває п'ята вкладка.
            if (dockMenuButton.value && !open) const SizedBox(height: 8) else Semantics(
              button: true,
              label: open ? tr('Згорнути меню') : tr('Меню'),
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => _set(!open),
                child: SizedBox(
                  height: 12,
                  width: double.infinity,
                  child: Stack(
                    alignment: Alignment.topCenter,
                    children: [
                      AnimatedContainer(
                        margin: const EdgeInsets.only(top: 6),
                        duration: _motion(context, const Duration(milliseconds: 200)),
                        width: 32,
                        height: 3.5,
                        decoration: BoxDecoration(
                          color: (palette.isLight ? const Color(0xFF0F1115) : Colors.white).withValues(alpha: dragging || open || restActive ? 0.55 : 0.22),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                      if (restBadge > 0 && !open)
                        Positioned(
                          top: 4,
                          left: 0,
                          right: 0,
                          child: Center(child: Transform.translate(offset: const Offset(26, 0), child: Container(width: 7, height: 7, decoration: const BoxDecoration(color: _rose, shape: BoxShape.circle)))),
                        ),
                    ],
                  ),
                ),
              ),
            ),
            AnimatedSize(
              duration: _motion(context, _snap),
              curve: _snapCurve,
              alignment: Alignment.bottomCenter,
              child: AnimatedOpacity(
                duration: _motion(context, Duration(milliseconds: 220)),
                opacity: open ? 1 : 0,
                child: open
                    ? ConstrainedBox(
                        constraints: BoxConstraints(maxHeight: math.max(160, maxMenu)),
                        child: SingleChildScrollView(
                          padding: EdgeInsets.fromLTRB(12, 8, 12, 4),
                          child: MenuContent(session: session, player: widget.player, path: widget.path, rest: rest, onGo: _go, onClose: () => _set(false)),
                        ),
                      )
                    : SizedBox(width: double.infinity),
              ),
            ),
            // Вкладки з перетічною світловою капсулою під активною.
            Padding(
              padding: EdgeInsets.fromLTRB(4, 0, 4, 4),
              child: ArcticDockTabs(
                // Язичок 12 + вкладки 48 + відступ 4 = висота доку 64.
                height: 48,
                // Вкладки доку; решта розділів — за язичком (свайп угору чи дотик) або за кнопкою «Меню».
                items: [
                  for (final item in menuButton ? tabItems.take(4) : tabItems) ArcticDockItem(icon: item.icon, activeIcon: item.activeIcon, label: item.label, badge: item.path == '/messages' && session.unreadChats > 0 ? _Badge(session.unreadChats) : null),
                  if (menuButton) ArcticDockItem(icon: navMenu.icon, activeIcon: navMenu.activeIcon, label: navMenu.label, badge: restBadge > 0 && !open ? _Badge(restBadge) : null),
                ],
                current: menuButton && (open || (activeTab < 0 || activeTab >= menuTabs) && restActive)
                    ? menuTabs
                    : (open || activeTab < 0 || (menuButton && activeTab >= menuTabs) ? null : activeTab),
                onTap: (i) {
                  GcSoundEngine.instance.navTick();
                  if (menuButton && i >= menuTabs) {
                    _set(!open);
                    return;
                  }
                  _go(tabItems[i].path);
                },
              ),
            ),
          ],
        ),
        ),
      ),
    );

    return PopScope(
      canPop: !open,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _set(false);
      },
      child: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              ignoring: !open,
              child: AnimatedOpacity(
                duration: _motion(context, Duration(milliseconds: 200)),
                opacity: open ? 1 : 0,
                child: GestureDetector(
                  onTap: () => _set(false),
                  child: ColoredBox(color: Colors.black.withValues(alpha: 0.45)),
                ),
              ),
            ),
          ),
          Positioned(
            left: ArcticDock.sidesOf(context).left,
            right: ArcticDock.sidesOf(context).right,
            bottom: systemBottom + ArcticDock.bottom,
            child: Center(
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: 560),
                // Заміна панелей: острів з'їжджає вниз і гасне, а на його місці з'являються вкладки розділу.
                child: IgnorePointer(
                  ignoring: widget.hidden,
                  child: AnimatedSlide(
                    duration: _motion(context, bottomBarSwap),
                    curve: Curves.easeOutCubic,
                    offset: widget.hidden ? Offset(0, 0.35) : Offset.zero,
                    // Opacity, а не AnimatedOpacity: на повній видимості без шару прозорості,
                    // інакше розмиття доку не бачило б стрічки під ним.
                    child: TweenAnimationBuilder<double>(
                      key: const ValueKey('bottom-bar-nav'),
                      tween: Tween(end: widget.hidden ? 0 : 1),
                      duration: _motion(context, bottomBarSwap),
                      curve: Curves.easeOutCubic,
                      builder: (context, v, child) => Opacity(opacity: v, child: child),
                      child: GestureDetector(
                        onVerticalDragUpdate: _onDragUpdate,
                        onVerticalDragEnd: _onDragEnd,
                        // Група 1: довге натискання на док — перемикач режиму.
                        onLongPress: () => showModeSwitch(context),
                        child: island,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Вміст розгорнутого острова: профіль, GameCon+, решта розділів і службові посилання — пласко, без плиток.
/// Меню «Bento Hub» — як на сайті: профіль і GameCon+, інформер тривог, ігровий хаб
/// (штаб сім'ї й казна, плитки 2×2), медіа 1×4, «Ще розділи» й системний акордеон.
/// Поверхні суцільні: картки #0B1220, вкладене #121D31 (світла тема — білі й #F1F5F9).
class MenuContent extends StatefulWidget {
  const MenuContent({required this.session, required this.player, required this.path, required this.rest, required this.onGo, required this.onClose, super.key});
  final Session session;
  final TrackPlayer player;
  final String path;
  final List<NavItem> rest;
  final ValueChanged<String> onGo;
  final VoidCallback onClose;

  @override
  State<MenuContent> createState() => _MenuContentState();
}

class _MenuContentState extends State<MenuContent> {
  Map<String, dynamic>? hub;
  /// GameCast pulse (`/shows/pulse`) — як `GameCastTile` на сайті.
  Map<String, dynamic>? castPulse;
  /// LiveCast pulse (`/livecast/pulse`) — як `LiveCastTile` на сайті.
  Map<String, dynamic>? livePulse;
  bool more = false;
  bool system = false;

  // Плитки меню — той самий пласкій матовий лід, що й картки стрічки.
  Color get _l1 => palette.isLight ? const Color.fromRGBO(255, 255, 255, 0.6) : const Color.fromRGBO(255, 255, 255, 0.035);
  Color get _l2 => palette.isLight ? const Color.fromRGBO(15, 23, 42, 0.035) : const Color.fromRGBO(255, 255, 255, 0.05);
  static const _sky = Color(0xFF38BDF8);
  static const _emerald = Color(0xFF34D399);
  static const _amber = Color(0xFFFBBF24);
  static const _cyan = Color(0xFF22D3EE);
  static const _red = Color(0xFFF87171);
  static const _rose = Color(0xFFFB7185);

  @override
  void initState() {
    super.initState();
    widget.session.api.get(Api.site('/me/hub')).then((d) {
      if (mounted) setState(() => hub = mapOf(d));
    }).catchError((_) {});
    if (widget.session.pluginOn('live_shows')) {
      widget.session.api.get(Api.site('/shows/pulse')).then((d) {
        if (mounted) setState(() => castPulse = mapOf(d));
      }).catchError((_) {});
    }
    if (widget.session.pluginOn('livecast')) {
      widget.session.api.get(Api.site('/livecast/pulse')).then((d) {
        if (mounted) setState(() => livePulse = mapOf(d));
      }).catchError((_) {});
    }
  }

  bool _on(String module) => widget.session.modules?.contains(module) ?? true;

  Widget _block(Widget child) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: _l1, borderRadius: BorderRadius.circular(18)),
        child: child,
      );

  Widget _inner({required Widget child, required VoidCallback onTap, EdgeInsets padding = const EdgeInsets.all(12)}) => ArcticPressable(
        onTap: onTap,
        scale: 0.96,
        child: Container(
          padding: padding,
          decoration: BoxDecoration(color: _l2, borderRadius: BorderRadius.circular(14)),
          child: child,
        ),
      );

  Widget _tile(IconData icon, Color tone, String title, String hint, String path) => _inner(
        onTap: () => widget.onGo(path),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 22, color: tone),
          const SizedBox(height: 10),
          // Плитка фіксованої висоти: довгий підпис трохи зменшується, а не обрізається «…».
          FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(title, maxLines: 1, softWrap: false, style: body(13.5, weight: FontWeight.w700))),
          FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(hint, maxLines: 1, softWrap: false, style: body(11.5, color: muted))),
        ]),
      );

  String get _castSummary {
    final live = intOf(castPulse?['live']);
    final listeners = intOf(castPulse?['listeners']);
    if (castPulse == null) return tr('Подкасти наживо з #темами');
    if (live == 0) return tr('Зараз тихо — почніть першу розмову');
    if (listeners == 0) return tr('{rooms} в ефірі — заходьте першими', {'rooms': '$live'});
    return tr('{rooms} в ефірі · {people} слухають', {'rooms': '$live', 'people': '$listeners'});
  }

  String get _liveCastSummary {
    final live = intOf(livePulse?['live']);
    final viewers = intOf(livePulse?['viewers']);
    if (livePulse == null) return tr('Стріми камерою чи екраном');
    if (live == 0) return tr('Ніхто не стрімить — будьте першими');
    if (viewers == 0) return tr('{streams} наживо — зайдіть першими', {'streams': '$live'});
    return tr('{streams} наживо · {people} дивляться', {'streams': '$live', 'people': '$viewers'});
  }

  /// Широка кнопка GameCast у меню — паритет з сайтом (еквалайзер + статус ефіру).
  Widget _gameCastTile() {
    final live = intOf(castPulse?['live']) > 0;
    return _inner(
      onTap: () => widget.onGo('/shows'),
      padding: const EdgeInsets.fromLTRB(12, 12, 10, 12),
      child: Row(children: [
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: (live ? _rose : _sky).withValues(alpha: 0.15),
            borderRadius: BorderRadius.circular(14),
          ),
          child: live
              ? Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  for (final h in const [10.0, 18.0, 12.0, 20.0, 10.0]) ...[
                    Container(
                      width: 3,
                      height: h,
                      decoration: BoxDecoration(color: _rose, borderRadius: BorderRadius.circular(2)),
                    ),
                    const SizedBox(width: 2),
                  ],
                ])
              : Icon(LucideIcons.audioLines, size: 22, color: _sky),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text('GameCast', style: body(15, weight: FontWeight.w800)),
              const SizedBox(width: 8),
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(shape: BoxShape.circle, color: live ? _rose : muted.withValues(alpha: 0.45)),
              ),
              if (live) ...[
                const SizedBox(width: 6),
                Text(tr('НАЖИВО'), style: body(10, color: _rose, weight: FontWeight.w800)),
              ],
            ]),
            const SizedBox(height: 2),
            Text(_castSummary, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
          ]),
        ),
        Icon(LucideIcons.chevronRight, size: 18, color: muted),
      ]),
    );
  }

  /// Широка кнопка LiveCast — еквалайзер + статус стріму (як на сайті).
  Widget _liveCastTile() {
    final live = intOf(livePulse?['live']) > 0;
    return _inner(
      onTap: () => widget.onGo('/livecast'),
      padding: const EdgeInsets.fromLTRB(12, 12, 10, 12),
      child: Row(children: [
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: _rose.withValues(alpha: live ? 0.15 : 0.1),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (final h in live
                ? const [10.0, 18.0, 12.0, 20.0, 10.0]
                : const [8.0, 12.0, 9.0, 14.0, 8.0]) ...[
              Container(
                width: 3,
                height: h,
                decoration: BoxDecoration(
                  color: live ? _rose : _rose.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(width: 2),
            ],
          ]),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text('LiveCast', style: body(15, weight: FontWeight.w800)),
              const SizedBox(width: 8),
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(shape: BoxShape.circle, color: live ? _rose : muted.withValues(alpha: 0.45)),
              ),
              if (live) ...[
                const SizedBox(width: 6),
                Text(tr('НАЖИВО'), style: body(10, color: _rose, weight: FontWeight.w800)),
              ],
            ]),
            const SizedBox(height: 2),
            Text(_liveCastSummary, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
          ]),
        ),
        Icon(LucideIcons.chevronRight, size: 18, color: muted),
      ]),
    );
  }

  Widget _row(IconData icon, String label, VoidCallback onTap, {Color? color}) => ArcticPressable(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(children: [
              Icon(icon, size: 19, color: color ?? muted),
              const SizedBox(width: 12),
              Expanded(child: Text(label, style: body(15, color: color ?? ink.withValues(alpha: 0.85), weight: FontWeight.w500))),
            ]),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    final me = session.me ?? const {};
    final sub = session.subscription;
    final until = sub.proExpiresAt;
    final plus = sub.isPro;
    final days = until == null ? 0 : math.max(0, until.difference(DateTime.now()).inHours ~/ 24 + 1);
    final family = mapOf(hub?['family']);
    final alerts = mapOf(hub?['alerts']);
    final alertCount = intOf(alerts['active_count']);
    final region = mapOf(alerts['region']);
    // Посилання на профіль — лише одне: якщо «Сторінка» вже в нижній панелі, тут просто картка.
    final profilePinned = !widget.rest.any((i) => i.path == '/profile');
    const hubPaths = {'/profile', '/servers', '/clans', '/party', '/games', '/music', '/communities', '/photos', '/phone', '/families'};
    final restSections = widget.rest.where((i) => !hubPaths.contains(i.path)).toList();

    final identity = Row(children: [
      Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 46, online: true, frame: PlusMark.from(sub.style)?.frame),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Flexible(child: PlusNameRow(user: {...me, 'plus': sub.style}, style: body(15, weight: FontWeight.w700), animate: true)),
            if (session.isAdmin) const Padding(padding: EdgeInsets.only(left: 4), child: Icon(LucideIcons.shieldCheck, size: 14, color: _amber)),
          ]),
          Text('@${session.username ?? ''}', style: body(12, color: muted)),
        ]),
      ),
    ]);
    // Кнопка перемикача — поруч із карткою, не всередині неї: інакше тап відкрив би профіль.
    final profile = profilePinned ? Padding(padding: const EdgeInsets.all(4), child: identity) : ArcticPressable(onTap: () => widget.onGo('/profile'), child: Padding(padding: const EdgeInsets.all(4), child: identity));

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      // 1. Профіль і GameCon+
      _block(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: profile),
          AccountQuickButton(session: session, player: widget.player, onClose: widget.onClose),
        ]),
        AccountSwitcherList(session: session, player: widget.player, onClose: widget.onClose),
        const SizedBox(height: 8),
        // RP-досьє персонажа — для учасників сім'ї (дані /me/hub).
        if (family['dossier'] is Map) ...[
          RpDossier(data: mapOf(family['dossier']), onTap: () => widget.onGo('/families/${family['slug']}')),
          const SizedBox(height: 8),
        ],
        _inner(
          padding: const EdgeInsets.fromLTRB(10, 8, 8, 8),
          onTap: () {
            widget.onClose();
            showProFeatures(context);
          },
          // Два ряди без скорочень: назва й статус угорі, строк і кнопка — нижче.
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Container(
                width: 30,
                height: 30,
                decoration: BoxDecoration(color: primary, borderRadius: BorderRadius.circular(9)),
                child: const Icon(LucideIcons.plus, size: 17, color: Colors.white),
              ),
              const SizedBox(width: 10),
              Expanded(child: Text('GameCon+', softWrap: false, style: body(14.5, weight: FontWeight.w800))),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(color: plus ? _emerald.withValues(alpha: 0.15) : fg.withValues(alpha: 0.07), borderRadius: BorderRadius.circular(20)),
                child: Text(plus ? tr('Активний') : tr('Не активний'), style: body(11.5, color: plus ? _emerald : muted, weight: FontWeight.w700)),
              ),
            ]),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: Text(plus ? tr('Ще {n} дн.', {'n': '$days'}) : tr('Рамки, ник, теми й більше'), style: body(12.5, color: muted))),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                decoration: BoxDecoration(color: primary.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
                child: Text(plus ? tr('Продовжити') : tr('Оформити'), style: body(13, color: accent, weight: FontWeight.w700)),
              ),
            ]),
          ]),
        ),
      ])),

      // 2. Інформер тривог (лише для України — вирішує сервер)
      if (session.me?['air_alerts'] == true)
        _block(ArcticPressable(
          onTap: () => widget.onGo('/alerts'),
          child: Row(children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(color: (alertCount > 0 ? _red : _emerald).withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
              child: Icon(LucideIcons.siren, size: 21, color: alertCount > 0 ? _red : _emerald),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(alertCount > 0 ? tr('Тривога в {n} обл.', {'n': '$alertCount'}) : tr('Тривог немає'), style: body(14.5, weight: FontWeight.w700)),
                Text(
                  region.isEmpty
                      ? tr('Оберіть свій регіон на мапі')
                      : region['active'] == true
                          ? tr('{name}: тривога', {'name': '${region['name']}'})
                          : tr('{name}: спокійно', {'name': '${region['name']}'}),
                  style: body(12, color: muted),
                ),
              ]),
            ),
            Icon(LucideIcons.chevronRight, size: 18, color: muted),
          ]),
        )),

      // 3. Ігровий хаб і RP
      _block(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (_on('families'))
          _inner(
            onTap: () => widget.onGo(family.isEmpty ? '/families' : '/families/${family['slug']}'),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                const Icon(LucideIcons.shieldHalf, size: 18, color: _sky),
                const SizedBox(width: 8),
                Expanded(child: Text(tr('Штаб сім’ї & Казна'), style: body(13.5, weight: FontWeight.w700))),
                if (family.isNotEmpty) Flexible(child: Text('${family['name']}', style: body(12, color: muted))) else Icon(LucideIcons.chevronRight, size: 18, color: muted),
              ]),
              const SizedBox(height: 10),
              if (family.isEmpty)
                Text(tr('Знайдіть сім’ю або створіть свою'), style: body(12, color: muted))
              else
                Row(children: [
                  for (final (icon, tone, value, label) in [
                    (LucideIcons.coins, _amber, '${family['treasury']}', tr('Казна')),
                    (LucideIcons.package, intOf(family['low_stock']) > 0 ? _amber : _emerald, '${family['items']}', intOf(family['low_stock']) > 0 ? tr('Закінчується: {n}', {'n': '${family['low_stock']}'}) : tr('Склад у нормі')),
                    (LucideIcons.fileCheck, _cyan, '${family['pending_reports']}', tr('Звітів на перевірці')),
                  ])
                    Expanded(
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                        decoration: BoxDecoration(color: palette.isLight ? const Color.fromRGBO(15, 23, 42, 0.07) : const Color.fromRGBO(255, 255, 255, 0.12), borderRadius: BorderRadius.circular(10)),
                        child: Column(children: [
                          Icon(icon, size: 16, color: tone),
                          const SizedBox(height: 4),
                          Text(value, style: body(14, weight: FontWeight.w800)),
                          FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, softWrap: false, textAlign: TextAlign.center, style: body(10, color: muted))),
                        ]),
                      ),
                    ),
                ]),
            ]),
          ),
        const SizedBox(height: 8),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          padding: EdgeInsets.zero,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: cellAspect(context, 1.55),
          children: [
            if (_on('servers')) _tile(LucideIcons.server, _sky, tr('Сервери GTA'), tr('Онлайн і моніторинг'), '/servers'),
            if (_on('clans')) _tile(LucideIcons.swords, _amber, tr('Клани & Війни'), tr('Дипломатія й матчі'), '/clans'),
            if (_on('party')) _tile(LucideIcons.radar, _emerald, tr('Пошук паті'), tr('Хто готовий грати'), '/party'),
            if (_on('games')) _tile(LucideIcons.gamepad2, _cyan, tr('Ігри & FPS'), tr('Перевірка ПК, беклог, роздачі'), '/games'),
          ],
        ),
        // GameCast — на ширину блоку, як `GameCastTile` на сайті (після сітки 2×2).
        if (widget.session.pluginOn('live_shows')) ...[
          const SizedBox(height: 8),
          _gameCastTile(),
        ],
        if (widget.session.pluginOn('livecast')) ...[
          const SizedBox(height: 8),
          _liveCastTile(),
        ],
      ])),

      // 4. Медіа й спільнота
      _block(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          for (final (module, icon, label, path) in [
            ('music', LucideIcons.music, tr('Музика'), '/music'),
            ('communities', LucideIcons.usersRound, tr('Спільноти'), '/communities'),
            ('photos', LucideIcons.image, tr('Фото'), '/photos'),
          ])
            if (_on(module))
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: _inner(
                    padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
                    onTap: () => widget.onGo(path),
                    child: Column(children: [
                      Icon(icon, size: 21, color: _sky),
                      const SizedBox(height: 6),
                      FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, softWrap: false, style: body(11.5, weight: FontWeight.w600))),
                    ]),
                  ),
                ),
              ),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          if (_on('phone'))
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(right: 4),
                child: _inner(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                  onTap: () => widget.onGo('/phone'),
                  child: Row(children: [const Icon(LucideIcons.phone, size: 17, color: _emerald), const SizedBox(width: 8), Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(tr('Телефон'), maxLines: 1, softWrap: false, style: body(13.5, weight: FontWeight.w600))))]),
                ),
              ),
            ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(left: 4),
              child: _inner(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                onTap: () => widget.onGo('/saved'),
                child: Row(children: [const Icon(LucideIcons.bookmark, size: 17, color: _amber), const SizedBox(width: 8), Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(tr('Збережене'), maxLines: 1, softWrap: false, style: body(13.5, weight: FontWeight.w600))))]),
              ),
            ),
          ),
        ]),
        ArcticPressable(
          onTap: () => setState(() => more = !more),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(6, 12, 6, 4),
            child: Row(children: [
              Text(tr('Ще розділи'), style: body(12.5, color: muted, weight: FontWeight.w700)),
              const Spacer(),
              AnimatedRotation(turns: more ? 0.5 : 0, duration: const Duration(milliseconds: 200), child: Icon(LucideIcons.chevronDown, size: 18, color: muted)),
            ]),
          ),
        ),
        if (more) ...[
          if (restSections.isNotEmpty)
            _MenuGroup(
              title: tr('Розділи'),
              items: [for (final item in restSections) (icon: item.icon, label: item.label, onTap: () => widget.onGo(item.path), color: null)],
            ),
          for (final group in _menuGroups(context, session, widget.rest, widget.onGo, widget.onClose).where((g) => g.title != tr('Налаштування й допомога')))
            if (group.items.isNotEmpty) _MenuGroup(title: group.title, items: group.items),
          const SizedBox(height: 8),
          const MoreInGameCon(),
        ],
      ])),

      // 5. Системний акордеон
      _block(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _row(LucideIcons.settings, tr('Система'), () => setState(() => system = !system), color: ink),
        if (system) ...[
          for (final entry in _menuGroups(context, session, widget.rest, widget.onGo, widget.onClose).firstWhere((g) => g.title == tr('Налаштування й допомога')).items)
            _row(entry.icon, entry.label, entry.onTap, color: entry.color),
          _row(
            palette.isLight ? LucideIcons.moon : LucideIcons.sun,
            palette.isLight ? tr('Темна тема «Неоновий синій»') : tr('Світла тема «Крижана Арктика»'),
            () => session.setTheme(ThemeController.instance.isLight ? 'dark' : 'light'),
          ),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6), child: LanguagePicker(api: session.api)),
          _row(LucideIcons.logOut, tr('Вийти'), () {
            widget.onClose();
            signOut(session, widget.player);
          }, color: _red),
        ],
      ])),
    ]);
  }
}

typedef _MenuEntry = ({IconData icon, String label, VoidCallback onTap, Color? color});

/// Категорії меню розділів: «Моє», «Для гравців», «Спільнота», «Налаштування й допомога».
List<({String title, List<_MenuEntry> items})> _menuGroups(BuildContext context, Session session, List<NavItem> rest, ValueChanged<String> onGo, VoidCallback onClose) {
  final shown = {for (final item in rest) item.path};
  _MenuEntry go(IconData icon, String label, String path) => (icon: icon, label: label, onTap: () => onGo(path), color: null);
  bool fresh(String path) => !shown.contains(path);
  return [
    (
      title: tr('Моє'),
      items: <_MenuEntry>[
        if (fresh('/today')) go(LucideIcons.sparkles, tr('Сьогодні — зведення дня'), '/today'),
        if (fresh('/saved')) go(LucideIcons.bookmark, tr('Збережене'), '/saved'),
        if (fresh('/later')) go(LucideIcons.clock, tr('Прочитати пізніше'), '/later'),
        if (fresh('/archive')) go(LucideIcons.archive, tr('Архів записів'), '/archive'),
        if (fresh('/drafts')) go(LucideIcons.filePen, tr('Чернетки'), '/drafts'),
        if (fresh('/starred')) go(LucideIcons.star, tr('Обрані повідомлення'), '/starred'),
        if (fresh('/keyword-alerts')) go(LucideIcons.bellRing, tr('Сповіщення за словами'), '/keyword-alerts'),
      ],
    ),
    (
      title: tr('Для гравців'),
      items: <_MenuEntry>[
        if (session.pluginOn('game_backlog') && fresh('/games/backlog')) go(LucideIcons.listChecks, tr('Мій беклог'), '/games/backlog'),
        if (session.pluginOn('steam_patch_news') && fresh('/games/news')) go(LucideIcons.newspaper, tr('Новини моїх ігор'), '/games/news'),
        if (session.pluginOn('pc_library') && fresh('/pc')) go(LucideIcons.monitor, tr('Мої ігри на ПК'), '/pc'),
        if ((session.pluginOn('game_deals') || session.pluginOn('game_giveaways')) && fresh('/games/deals')) go(LucideIcons.badgePercent, tr('Знижки й роздачі'), '/games/deals'),
        if (session.pluginOn('tier_lists') && fresh('/tierlists')) go(LucideIcons.listOrdered, tr('Тір-листи'), '/tierlists'),
        if (session.pluginOn('duels') && fresh('/duels')) go(LucideIcons.swords, tr('Дуелі'), '/duels'),
        if (session.pluginOn('game_configs') && fresh('/configs')) go(LucideIcons.crosshair, tr('Конфіги й приціли'), '/configs'),
        if (session.pluginOn('game_nights') && fresh('/game-nights')) go(LucideIcons.calendarClock, tr('Ігровий вечір'), '/game-nights'),
        if (session.pluginOn('game_awards') && fresh('/games/awards')) go(LucideIcons.crown, tr('Гра року'), '/games/awards'),
        if (session.pluginOn('game_trailers') && fresh('/games/trailers')) go(LucideIcons.clapperboard, tr('Трейлери'), '/games/trailers'),
        if (session.pluginOn('game_trivia') && fresh('/games/trivia')) go(LucideIcons.trophy, tr('Вікторина дня'), '/games/trivia'),
        if (session.pluginOn('game_journal') && fresh('/journal')) go(LucideIcons.bookOpen, tr('Ігровий щоденник'), '/journal'),
        if (session.pluginOn('music_quiz') && fresh('/music/quiz')) go(LucideIcons.music2, tr('Вгадай пісню'), '/music/quiz'),
        if (session.pluginOn('players_map') && fresh('/map')) go(LucideIcons.globe, tr('Карта гравців'), '/map'),
        if (session.pluginOn('memories') && fresh('/memories')) go(LucideIcons.history, tr('Цього дня'), '/memories'),
        if (session.pluginOn('nick_generator') && fresh('/tools/nicknames')) go(LucideIcons.wandSparkles, tr('Генератор ніків'), '/tools/nicknames'),
      ],
    ),
    (
      title: tr('Спільнота'),
      items: <_MenuEntry>[
        if ((session.modules?.contains('articles') ?? false) && fresh('/articles')) go(LucideIcons.bookOpen, tr('Статті'), '/articles'),
        // GameCast — окрема картка в ігровому хабі (як на сайті), не дублюємо в «Ще».
        if (fresh('/podcasts')) go(LucideIcons.mic, tr('Подкасти'), '/podcasts'),
        if (session.pluginOn('ideas_board') && fresh('/ideas')) go(LucideIcons.lightbulb, tr('Дошка ідей'), '/ideas'),
        if (fresh('/invite')) go(LucideIcons.userPlus, tr('Запросити друзів'), '/invite'),
      ],
    ),
    (
      title: tr('Налаштування й допомога'),
      items: <_MenuEntry>[
        go(LucideIcons.settings, tr('Налаштування'), '/settings'),
        go(LucideIcons.panelBottom, tr('Нижня панель'), '/settings?tab=app'),
        go(LucideIcons.lifeBuoy, tr('Довідка'), '/help'),
        go(LucideIcons.headset, tr('Підтримка'), '/support'),
        if (session.pluginOn('status_page')) go(LucideIcons.activity, tr('Статус GameCon'), '/status'),
        (
          icon: LucideIcons.sparkles,
          label: tr('Що нового'),
          onTap: () {
            onClose();
            showWhatsNew(context, session.prefs, force: true);
          },
          color: null,
        ),
        (
          icon: LucideIcons.messageSquareHeart,
          label: tr('Відгук адмінам'),
          onTap: () {
            onClose();
            showFeedbackSheet(context);
          },
          color: null,
        ),
        if (session.isAdmin)
          (
            icon: LucideIcons.shieldCheck,
            label: tr('Адмін-панель'),
            onTap: () {
              onClose();
              launchUrl(Uri.parse('${Api.root}/admin'), mode: LaunchMode.externalApplication);
            },
            color: gold,
          ),
      ],
    ),
  ];
}

/// Категорія меню: тихий підпис і плашка з плитками у дві колонки.
class _MenuGroup extends StatelessWidget {
  const _MenuGroup({required this.title, required this.items});
  final String title;
  final List<_MenuEntry> items;

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < items.length; i += 2) {
      rows.add(Row(children: [
        Expanded(child: _MenuTile(entry: items[i])),
        Expanded(child: i + 1 < items.length ? _MenuTile(entry: items[i + 1]) : const SizedBox()),
      ]));
    }
    return ArcticCascade(
      child: Padding(
        padding: EdgeInsets.only(top: 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: EdgeInsets.fromLTRB(10, 0, 10, 6), child: Text(title, style: body(12.5, color: faint, weight: FontWeight.w600))),
          DecoratedBox(
            decoration: BoxDecoration(color: ink.withValues(alpha: palette.isLight ? 0.04 : 0.05), borderRadius: BorderRadius.circular(16)),
            child: Padding(padding: EdgeInsets.all(4), child: Column(children: rows)),
          ),
        ]),
      ),
    );
  }
}

class _MenuTile extends StatelessWidget {
  const _MenuTile({required this.entry});
  final _MenuEntry entry;

  @override
  Widget build(BuildContext context) {
    final color = entry.color;
    return ArcticPressable(
      onTap: entry.onTap,
      scale: 0.95,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: 46),
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Row(children: [
            Icon(entry.icon, size: 18, color: color ?? accent),
            SizedBox(width: 10),
            Expanded(child: Text(entry.label, maxLines: 2, style: body(13.5, color: color ?? ink.withValues(alpha: 0.88), weight: FontWeight.w500).copyWith(height: 1.15))),
          ]),
        ),
      ),
    );
  }
}

String _date(DateTime d) => '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}.${d.year}';

/// Картка GameCon+ у меню — як `PlusMenuCard` на сайті: статус і скільки лишилося.
class PlusMenuCard extends StatelessWidget {
  const PlusMenuCard({required this.subscription, required this.onTap, super.key});
  final SubscriptionController subscription;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final until = subscription.proExpiresAt;
    final active = subscription.isPro;
    final daysLeft = until == null ? 0 : math.max(0, until.difference(DateTime.now()).inHours ~/ 24 + 1);
    return Material(
      color: primary.withValues(alpha: palette.isLight ? 0.08 : 0.12),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              PlusBadge(size: 26),
              SizedBox(width: 10),
              Text('GameCon+', style: display(15.5)),
              Spacer(),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(color: active ? green.withValues(alpha: 0.15) : fg.withValues(alpha: 0.07), borderRadius: BorderRadius.circular(20)),
                child: Text(active ? tr('Активний') : tr('Не активний'), style: body(11, color: active ? green : muted, weight: FontWeight.w600)),
              ),
            ]),
            SizedBox(height: 8),
            Text(
              active && until != null ? '${tr('До {date}', {'date': _date(until)})} · ${tr('ще {n} дн.', {'n': '$daysLeft'})}' : tr('Більше можливостей для профілю та музики.'),
              style: body(13, color: soft),
            ),
          ]),
        ),
      ),
    );
  }
}

List<NavItem> personalLinks(Session session) {
  NavItem link(String path, String label, IconData icon) => NavItem(path, label, label, icon, icon);
  return [
    for (final item in visibleNav(session.modules))
      if (const {'/saved','/photos','/quests','/cards'}.contains(item.path)) item,
    link('/today', tr('Зведення дня'), LucideIcons.sparkles),
    link('/later', tr('Прочитати пізніше'), LucideIcons.clock),
    link('/archive', tr('Архів записів'), LucideIcons.archive),
    link('/drafts', tr('Чернетки'), LucideIcons.filePen),
    if (session.modules?.contains('messages') ?? true)
      link('/starred', tr('Обрані повідомлення'), LucideIcons.star),
    link('/keyword-alerts', tr('Сповіщення за словами'), LucideIcons.bellRing),
    if (session.pluginOn('game_backlog')) link('/games/backlog', tr('Мій беклог'), LucideIcons.listChecks),
    if (session.pluginOn('steam_patch_news')) link('/games/news', tr('Новини моїх ігор'), LucideIcons.newspaper),
    if (session.pluginOn('pc_library')) link('/pc', tr('Мої ігри на ПК'), LucideIcons.monitor),
    if (session.pluginOn('memories')) link('/memories', tr('Цього дня'), LucideIcons.history),
  ];
}

typedef HomeAction = ({String label, IconData icon, VoidCallback onTap});

List<HomeAction> moreHomeActions(BuildContext context, Session session, List<NavItem> shown) {
  final groups = _menuGroups(context,session,shown, (path)=>context.push(path), (){});
  return [
    for (final group in groups.skip(1).take(2))
      for (final entry in group.items)
        (label:entry.label,icon:entry.icon,onTap:entry.onTap),
    if (session.pluginOn('live_shows')) (label:'GameCast',icon:LucideIcons.radio,onTap:()=>context.push('/shows')),
    if (session.pluginOn('livecast')) (label:'LiveCast',icon:LucideIcons.video,onTap:()=>context.push('/livecast')),
  ];
}
