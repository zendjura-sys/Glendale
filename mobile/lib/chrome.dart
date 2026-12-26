
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'core/safe_state.dart';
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
import 'theme.dart';
import 'theme_controller.dart';
import 'ui/menu.dart';
import 'widgets.dart';
import 'sound_fx.dart';
import 'sections.dart';
import 'offline.dart';
import 'ui/big_text.dart';
import 'pause.dart';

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
      scale: 0.97,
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
    // Пауза сповіщень: перекреслений дзвіночок і час, до якого тихо.
    final paused = pausedNow(session);
    final bellLabel = paused == null ? tr('Сповіщення') : '${tr('Сповіщення на паузі')} $paused'.trim();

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
                            FittedBox(fit: BoxFit.scaleDown, child: Text('GameCon', maxLines: 1, style: display(19).copyWith(height: 1.1))),
                            // Шапка заввишки 56: із великим шрифтом лишається сама назва.
                            if (!bigText(context)) Text(tr('Соцмережа, де свої поруч'), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11.5, color: muted).copyWith(height: 1.25)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              GlassCircleButton(icon: LucideIcons.search, label: tr('Пошук'), onTap: () => context.push('/search')),
              const SizedBox(width: 8),
              GlassCircleButton(icon: paused == null ? LucideIcons.bell : LucideIcons.bellOff, label: bellLabel, badge: session.unreadNotifications, onTap: () => showNotifications(context, session)),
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
              TapLabel(tr('Лобі'), child: GestureDetector(
                onTap: () => context.go('/feed'),
                child: SizedBox(width: sideNavWidth, child: Align(alignment: Alignment.centerLeft, child: Wordmark(size: 19))),
              )),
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
              iconButton(palette.isLight ? LucideIcons.moon : LucideIcons.sun, palette.isLight ? tr('Темна тема') : tr('Світла тема'), () => session.setTheme(palette.isLight ? 'dark' : 'light')),
              iconButton(paused == null ? LucideIcons.bell : LucideIcons.bellOff, bellLabel, () => showNotifications(context, session), badge: session.unreadNotifications),
              SizedBox(width: 2),
              _UserMenu(session: session, player: player, me: me ?? const {}, wide: wide),
            ],
          ),
        ),
      ),
    );
  }
}

/// Кнопка-значок шапки (пошук, дзвіночок): сама іконка, лічильник у куті.
class GlassCircleButton extends StatelessWidget {
  const GlassCircleButton({required this.icon, required this.label, required this.onTap, this.badge = 0, this.size = 48, super.key});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final int badge;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: label,
      excludeFromSemantics: true,
      child: Semantics(
        button: true,
        label: label,
        value: badge > 0 ? badge.toString() : null,
        excludeSemantics: true,
        onTap: onTap,
        child: ArcticPressable(
          onTap: onTap,
          scale: 0.97,
          child: SizedBox(
            width: size,
            height: size,
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Positioned.fill(
                  child: Center(child: AnimatedLucideIcon(trigger: badge, child: Icon(icon, size: size * 0.5, color: ink))),
                ),
                if (badge > 0) Positioned(right: 3, top: 3, child: _Badge(badge)),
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

class _SearchFieldState extends SafeState<_SearchField> {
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
            tween: ColorTween(end: active ? (ink) : muted),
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
    return Tooltip(
      message: tr('Меню акаунта'),
      child: Semantics(
      button: true,
      child: InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: () => _open(context),
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 4, vertical: 4),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: wide ? 34 : 40),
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
    ),
      ),
    );
  }

  /// Шторка знизу, а не дрібний список під аватаром: усе дістає великий палець.
  Future<void> _open(BuildContext context) async {
    final name = text(me['name']) ?? tr('Я');
    final username = text(me['username']) ?? session.username;
    final choice = await showGcSheet<String>(
      context,
      from: context,
      builder: (sheet) {
        MenuTile item(String value, IconData icon, String label, {String? hint, Color? color, bool chevron = false}) =>
            MenuTile(icon: icon, label: label, hint: hint, color: color, chevron: chevron, onTap: () => Navigator.pop(sheet, value));
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 10, children: [
            MenuGroup(children: [
              MenuTile(
                leading: Avatar(url: text(me['avatar_url']), name: name, size: 48, frame: PlusMark.from(session.subscription.style)?.frame),
                label: name,
                hint: username == null ? tr('Відкрити профіль') : '@$username · ${tr('Відкрити профіль')}',
                chevron: true,
                onTap: () => Navigator.pop(sheet, 'profile'),
              ),
              item('center', LucideIcons.panelsTopLeft, tr('Мій центр'), hint: (session.modules?.contains('families') ?? true) ? tr('Персонаж, сім’я, GameCon+') : 'GameCon+', chevron: true),
            ]),
            MenuGroup(children: [
              item('theme', LucideIcons.palette, tr('Тема')),
              item('language', LucideIcons.languages, tr('Мова')),
              item('support', LucideIcons.headset, tr('Звернення до підтримки')),
              if (session.isStaff) item('admin', LucideIcons.layoutDashboard, tr('Адмінка'), chevron: true),
            ]),
            MenuGroup(children: [
              if (session.accountSwitcherOn) item('accounts', LucideIcons.usersRound, tr('Змінити акаунт')),
              item('logout', LucideIcons.logOut, tr('Вийти'), color: dangerSoft),
            ]),
          ]),
        );
      },
    );
    if (choice != null && context.mounted) _onMenu(context, choice);
  }

  void _onMenu(BuildContext context, String value) {
    switch (value) {
      case 'center':
        context.push('/my-center');
      case 'profile':
        context.go('/profile');
      case 'admin':
        context.push('/admin');
      case 'support':
        context.push('/support');
      case 'theme':
        showModalBottomSheet<void>(
          context: context,
          backgroundColor: Colors.transparent,
          useSafeArea: true,
          builder: (sheet) => ArcticGlassSheetSurface(child: SafeArea(child: SingleChildScrollView(child: ThemePicker(
            selected: ThemeController.instance.pref,
            onSelect: (pref) {
              Navigator.pop(sheet);
              session.setTheme(pref);
            },
          )))),
        );
      case 'accounts':
        showAccountsSheet(context, session).then((choice) {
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
    final menu = visibleNav(session.modules, session.menuOrder).where((item) => item.path != '/profile').toList();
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
                      child: Text(badge > 99 ? '99+' : '$badge', textAlign: TextAlign.center, style: body(11, color: onPrimary, weight: FontWeight.w700)),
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
        for (final (i, nav) in menu.indexed) ...[
          // Свій порядок людини — простий список, інакше розділи стоять блоками.
          if (session.menuOrder.isEmpty && navGroup(nav.path) != null && (i == 0 || navGroup(menu[i - 1].path) != navGroup(nav.path)))
            Padding(padding: const EdgeInsets.fromLTRB(10, 12, 10, 4), child: Text(navGroup(nav.path)!, style: body(12, color: muted, weight: FontWeight.w600))),
          link(
            _isActive(nav.path, path, session.username) ? nav.activeIcon : nav.icon,
            nav.title,
            _isActive(nav.path, path, session.username),
            () => context.go(nav.path),
            badge: nav.path == '/messages' ? session.unreadChats : 0,
          ),
        ],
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
          child: Semantics(container: true, label: tr('Нижня панель'), onLongPressHint: tr('Режим'), child: GestureDetector(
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
          )),
        ),
      ),
    );
  }
}
