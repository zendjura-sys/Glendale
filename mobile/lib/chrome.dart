import 'ui/flat_glass.dart' show glassMenu;
import 'dart:math' as math;

import 'package:flutter/material.dart';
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
//  - телефон: чотири вкладки, а каталог розділів розкривається в лобі.
const _rose = Color(0xFFFF4D6D);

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
      color: Colors.transparent,
      menuPadding: EdgeInsets.zero,
      elevation: 0,
      position: PopupMenuPosition.under,
      offset: Offset(0, 6),
      constraints: BoxConstraints(minWidth: 240, maxWidth: 260),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      onSelected: (value) => _onMenu(context, value),
      itemBuilder: (context) => glassMenu<String>([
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
        PopupMenuItem(
          value: 'center',
          height: 62,
          child: Row(
            children: [
              Icon(LucideIcons.panelsTopLeft, size: 20, color: ink),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(tr('Мій центр'), style: body(15, weight: FontWeight.w700)),
                    Text(
                      (session.modules?.contains('families') ?? true) ? tr('Персонаж, сім’я, GameCon+') : 'GameCon+',
                      style: body(11.5, color: muted),
                    ),
                  ],
                ),
              ),
              Icon(LucideIcons.chevronRight, size: 17, color: muted),
            ],
          ),
        ),
        if (session.isAdmin) item('admin', LucideIcons.layoutDashboard, tr('Адмін-панель')),
        item('support', LucideIcons.headset, tr('Звернення до підтримки')),
        item('language', LucideIcons.languages, tr('Мова')),
        item('theme', LucideIcons.palette, tr('Тема')),
        if (session.accountSwitcherOn) item('accounts', LucideIcons.usersRound, tr('Змінити акаунт')),
        item('logout', LucideIcons.logOut, tr('Вийти'), color: dangerSoft),
      ]),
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
      case 'center':
        context.push('/my-center');
      case 'profile':
        context.go('/profile');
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
          color: Colors.transparent,
          elevation: 0,
          menuPadding: EdgeInsets.zero,
          position: RelativeRect.fromRect(point & Size(anchor.size.width, 0), Offset.zero & overlay.size),
          items: glassMenu<String>(entries),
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

class IslandNav extends StatelessWidget {
  const IslandNav({required this.session, required this.path, super.key});
  final Session session;
  final String path;

  @override
  Widget build(BuildContext context) {
    final tabs = session.navTabs;
    return Align(
      alignment: Alignment.bottomCenter,
      child: Padding(
        padding: ArcticDock.sidesOf(context).copyWith(bottom: MediaQuery.viewPaddingOf(context).bottom + ArcticDock.bottom),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: GestureDetector(
            onLongPress: () => showModeSwitch(context),
            child: ArcticDockSurface(
              key: const ValueKey('bottom-bar-nav'),
              height: ArcticDock.height,
              child: Padding(
                padding: const EdgeInsets.all(4),
                child: ArcticDockTabs(
                  items: [
                    for (final path in tabs)
                      if (navItem(path) case final item?)
                        ArcticDockItem(
                          icon: item.icon,
                          activeIcon: item.activeIcon,
                          label: item.label,
                          badge: path == '/messages' && session.unreadChats > 0 ? _Badge(session.unreadChats) : null,
                        ),
                  ],
                  current: navIndexFor(tabs, path, username: session.username),
                  onTap: (i) {
                    GcSoundEngine.instance.navTick();
                    context.go(tabs[i]);
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class MyCenterScreen extends StatefulWidget {
  const MyCenterScreen({required this.session, super.key});
  final Session session;

  @override
  State<MyCenterScreen> createState() => _MyCenterScreenState();
}

class _MyCenterScreenState extends State<MyCenterScreen> {
  Map<String, dynamic>? hub;
  bool failed = false;
  static const _sky = Color(0xFF38BDF8);
  static const _emerald = Color(0xFF34D399);
  static const _amber = Color(0xFFFBBF24);
  static const _cyan = Color(0xFF22D3EE);
  static const _red = Color(0xFFF87171);

  @override
  void initState() {
    super.initState();
    _load();
  }

  bool loading = false;

  Future<void> _load() async {
    if (loading) return;
    loading = true;
    try {
      final data = await widget.session.api.get(Api.site('/me/hub'));
      if (!mounted) return;
      setState(() {
        hub = mapOf(data);
        failed = false;
      });
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      loading = false;
    }
  }

  Widget _block(Widget child) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Glass(child: child),
  );

  Widget _row(IconData icon, String label, VoidCallback onTap, {Color? color}) => ArcticPressable(
    onTap: onTap,
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 44),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Row(
          children: [
            Icon(icon, size: 19, color: color ?? muted),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                label,
                style: body(15, color: color ?? ink.withValues(alpha: 0.85), weight: FontWeight.w500),
              ),
            ),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    final sub = session.subscription;
    final until = sub.proExpiresAt;
    final plus = sub.isPro;
    final days = until == null ? 0 : math.max(0, until.difference(DateTime.now()).inHours ~/ 24 + 1);
    final family = mapOf(hub?['family']);
    final alerts = mapOf(hub?['alerts']);
    final alertCount = intOf(alerts['active_count']);
    final region = mapOf(alerts['region']);

    final families = session.modules?.contains('families') ?? true;
    final slug = text(family['slug']);
    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(tr('Мій центр'), back: true),
        if (failed)
          _block(_row(LucideIcons.refreshCw, tr('Не вдалося оновити. Спробувати ще'), _load))
        else if (hub == null)
          const LinearProgressIndicator(),
        if (families && family['dossier'] is Map)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Glass(
              padding: EdgeInsets.zero,
              child: RpDossier(data: mapOf(family['dossier']), onTap: () => context.push(slug == null ? '/families' : '/families/$slug')),
            ),
          ),
        if (families && hub != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Glass(
              onTap: () => context.push(slug == null ? '/families' : '/families/$slug'),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Icon(LucideIcons.shieldHalf, size: 18, color: palette.isLight ? ink : _sky),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(tr('Штаб сім’ї'), style: body(13.5, weight: FontWeight.w700)),
                      ),
                      if (family.isNotEmpty)
                        Flexible(
                          child: Text('${family['name']}', style: body(12, color: muted)),
                        )
                      else
                        Icon(LucideIcons.chevronRight, size: 18, color: muted),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (family.isEmpty)
                    Text(tr('Знайдіть сім’ю або створіть свою'), style: body(12, color: muted))
                  else
                    Row(
                      children: [
                        for (final (icon, tone, value, label) in [
                          (LucideIcons.coins, _amber, '${family['treasury']}', tr('Казна')),
                          (
                            LucideIcons.package,
                            intOf(family['low_stock']) > 0 ? _amber : _emerald,
                            '${family['items']}',
                            intOf(family['low_stock']) > 0 ? tr('Закінчується: {n}', {'n': '${family['low_stock']}'}) : tr('Склад у нормі'),
                          ),
                          (LucideIcons.fileCheck, _cyan, '${family['pending_reports']}', tr('Звітів на перевірці')),
                        ])
                          Expanded(
                            child: Container(
                              margin: const EdgeInsets.symmetric(horizontal: 3),
                              padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                              decoration: BoxDecoration(
                                color: palette.isLight ? const Color.fromRGBO(0, 0, 0, 0.07) : const Color.fromRGBO(255, 255, 255, 0.12),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Column(
                                children: [
                                  Icon(icon, size: 16, color: palette.isLight ? ink : tone),
                                  const SizedBox(height: 4),
                                  Text(value, style: body(14, weight: FontWeight.w800)),
                                  FittedBox(
                                    fit: BoxFit.scaleDown,
                                    child: Text(
                                      label,
                                      maxLines: 1,
                                      softWrap: false,
                                      textAlign: TextAlign.center,
                                      style: body(10, color: muted),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                ],
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Glass(
            onTap: () => showProFeatures(context),
            child: Row(
              children: [
                const LogoMark(size: 36),
                const SizedBox(width: 12),
                Expanded(
                  flex: 2,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('GameCon+', style: display(16)),
                      Text(
                        plus ? (until == null ? tr('Активний') : tr('Ще {n} дн.', {'n': '$days'})) : tr('Рамки, нік, теми й більше'),
                        style: body(12, color: muted),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Flexible(
                  child: Align(
                    alignment: Alignment.centerRight,
                    child: Text(plus ? tr('Продовжити') : tr('Оформити'), style: body(13, weight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
          ),
        ),
        // Інформер тривог (лише для України — вирішує сервер)
        if (hub != null && session.me?['air_alerts'] == true)
          _block(
            ArcticPressable(
              onTap: () => context.push('/alerts'),
              child: Row(
                children: [
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: (alertCount > 0 ? _red : _emerald).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(LucideIcons.siren, size: 21, color: alertCount > 0 ? _red : _emerald),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          alertCount > 0 ? tr('Тривога в {n} обл.', {'n': '$alertCount'}) : tr('Тривог немає'),
                          style: body(14.5, weight: FontWeight.w700),
                        ),
                        Text(
                          region.isEmpty
                              ? tr('Оберіть свій регіон на мапі')
                              : region['active'] == true
                              ? tr('{name}: тривога', {'name': '${region['name']}'})
                              : tr('{name}: спокійно', {'name': '${region['name']}'}),
                          style: body(12, color: muted),
                        ),
                      ],
                    ),
                  ),
                  Icon(LucideIcons.chevronRight, size: 18, color: muted),
                ],
              ),
            ),
          ),
        _block(
          _row(LucideIcons.info, tr('Про GameCon'), () async {
            final updates = await showGcSheet<bool>(
              context,
              title: tr('Про GameCon'),
              subtitle: tr('Версія {v}', {'v': whatsNewVersion}),
              builder: (sheet) => Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                child: _row(LucideIcons.sparkles, tr('Що нового'), () => Navigator.pop(sheet, true), color: ink),
              ),
            );
            if (updates == true && context.mounted) {
              await showWhatsNew(context, session.prefs, force: true);
            }
          }, color: ink),
        ),
      ],
    );
  }
}

List<NavItem> personalLinks(Session session) {
  NavItem link(String path, String label, IconData icon) => NavItem(path, label, label, icon, icon);
  return [
    for (final item in visibleNav(session.modules))
      if (const {'/saved', '/photos', '/quests', '/cards'}.contains(item.path)) item,
    link('/today', tr('Зведення дня'), LucideIcons.sparkles),
    link('/later', tr('Прочитати пізніше'), LucideIcons.clock),
    link('/archive', tr('Архів записів'), LucideIcons.archive),
    link('/drafts', tr('Чернетки'), LucideIcons.filePen),
    if (session.modules?.contains('messages') ?? true) link('/starred', tr('Обрані повідомлення'), LucideIcons.star),
    link('/keyword-alerts', tr('Сповіщення за словами'), LucideIcons.bellRing),
    if (session.pluginOn('game_backlog')) link('/games/backlog', tr('Мій беклог'), LucideIcons.listChecks),
    if (session.pluginOn('steam_patch_news')) link('/games/news', tr('Новини моїх ігор'), LucideIcons.newspaper),
    if (session.pluginOn('pc_library')) link('/pc', tr('Мої ігри на ПК'), LucideIcons.monitor),
    if (session.pluginOn('memories')) link('/memories', tr('Цього дня'), LucideIcons.history),
  ];
}

List<NavItem> extraSections(Session session) {
  NavItem go(IconData icon, String label, String path) => NavItem(path, label, label, icon, icon);
  return [
    if (session.pluginOn('game_deals') || session.pluginOn('game_giveaways'))
      go(LucideIcons.badgePercent, tr('Знижки й роздачі'), '/games/deals'),
    if (session.pluginOn('tier_lists')) go(LucideIcons.listOrdered, tr('Тір-листи'), '/tierlists'),
    if (session.pluginOn('duels')) go(LucideIcons.swords, tr('Дуелі'), '/duels'),
    if (session.pluginOn('game_configs')) go(LucideIcons.crosshair, tr('Конфіги й приціли'), '/configs'),
    if (session.pluginOn('game_nights')) go(LucideIcons.calendarClock, tr('Ігровий вечір'), '/game-nights'),
    if (session.pluginOn('game_awards')) go(LucideIcons.crown, tr('Гра року'), '/games/awards'),
    if (session.pluginOn('game_trailers')) go(LucideIcons.clapperboard, tr('Трейлери'), '/games/trailers'),
    if (session.pluginOn('game_trivia')) go(LucideIcons.trophy, tr('Вікторина дня'), '/games/trivia'),
    if (session.pluginOn('game_journal')) go(LucideIcons.bookOpen, tr('Ігровий щоденник'), '/journal'),
    if (session.pluginOn('music_quiz')) go(LucideIcons.music2, tr('Вгадай пісню'), '/music/quiz'),
    if (session.pluginOn('players_map')) go(LucideIcons.globe, tr('Карта гравців'), '/map'),
    if (session.pluginOn('nick_generator')) go(LucideIcons.wandSparkles, tr('Генератор ніків'), '/tools/nicknames'),
    if (session.modules?.contains('articles') ?? false) go(LucideIcons.bookOpen, tr('Статті'), '/articles'),
    go(LucideIcons.mic, tr('Подкасти'), '/podcasts'),
    if (session.pluginOn('ideas_board')) go(LucideIcons.lightbulb, tr('Дошка ідей'), '/ideas'),
    go(LucideIcons.userPlus, tr('Запросити друзів'), '/invite'),

    if (session.pluginOn('live_shows')) go(LucideIcons.radio, 'GameCast', '/shows'),
    if (session.pluginOn('livecast')) go(LucideIcons.video, 'LiveCast', '/livecast'),
  ];
}
