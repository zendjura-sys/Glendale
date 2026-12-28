import 'core/safe_state.dart';
import 'ui/flat_glass.dart' show GlassSurface, glassMenu;
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'ui/menu.dart';
import 'chat.dart' show messageReactions;
import 'sound_fx.dart';
import 'backgrounds.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'affiliation_badges.dart' show showBadgeOrder;
import 'two_factor.dart';
import 'platform.dart' show isAndroid;
import 'quick_actions.dart';
import 'api.dart';
import 'family_widget.dart';
import 'nav_items.dart';
import 'partner.dart';
import 'playing.dart';
import 'shell.dart';
import 'start_speed.dart';
import 'state.dart';
import 'reset_defaults.dart';
import 'theme_controller.dart';
import 'account.dart';
import 'gcid.dart';
import 'theme.dart';
import 'widgets.dart';
import 'window_mode.dart';
import 'glass_look.dart';
import 'i18n.dart';
import 'profile_skins.dart';
import 'extras.dart';
import 'shake_report.dart';
import 'push.dart';
import 'recaps.dart';
import 'game_overlay.dart';
import 'sections.dart';
import 'ui/glass_controls.dart';
import 'core/theme/glass_theme.dart';
import 'ui/big_text.dart';

// ───────────────────────── Сповіщення ─────────────────────────

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return Column(children: [
      Padding(
        padding: EdgeInsets.fromLTRB(14, siteHeaderInset(context) + 6, 8, 0),
        child: Row(children: [
          RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/feed')),
          const SizedBox(width: 8),
          Expanded(child: WholeWords(tr('Сповіщення'), style: display(19))),
          RoundIcon(icon: LucideIcons.calendarHeart, tooltip: tr('Мій тиждень'), onTap: () => context.push('/my-week')),
          const SizedBox(width: 6),
          RoundIcon(icon: LucideIcons.hourglass, tooltip: tr('Капсула часу'), onTap: () => context.push('/capsules')),
          const SizedBox(width: 6),
          RoundIcon(icon: LucideIcons.settings2, tooltip: tr('Розумні сповіщення'), onTap: () => showSmartNotifySettings(context)),
        ]),
      ),
      Expanded(child: NotificationsList(session: session, filters: true, onOpen: (path) => context.push(appPathFor(path)))),
    ]);
  }
}

// ───────────────────────── Налаштування ─────────────────────────

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({this.initialTab, super.key}) : editing = false;
  const SettingsScreen.editProfile({super.key}) : initialTab = null, editing = true;
  final bool editing;
  final String? initialTab;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends SafeState<SettingsScreen> {
  /// Відкритий розділ; null — перелік усіх розділів. Кожен відкривається своїм екраном, тож «назад» веде до переліку.
  late final String? tab = _titles.containsKey(widget.initialTab) ? widget.initialTab : null;

  static final _titles = {
    'page': tr('Моя сторінка'),
    'appearance': tr('Вигляд'),
    'menu': tr('Меню й розділи'),
    'privacy': tr('Приватність'),
    'security': tr('Безпека'),
    'account': tr('Акаунт'),
    'app': tr('Застосунок'),
  };
  final first = TextEditingController();
  final last = TextEditingController();
  final username = TextEditingController();
  final status = TextEditingController();
  final about = TextEditingController();
  final city = TextEditingController();
  final website = TextEditingController();
  String? gender;
  DateTime? birthday;
  bool saving = false;

  late String theme = ThemeController.instance.pref;
  Map<String, Object?> saved = {};

  final search = TextEditingController();
  final current = TextEditingController();
  final next = TextEditingController();
  final confirmation = TextEditingController();
  bool changing = false;

  List<Map<String, dynamic>> connections = [];

  Session get session => AppScope.read(context).session;

  /// Поточний стан форми — для лічильника незбережених змін.
  Map<String, Object?> get _form => {
        'first_name': first.text.trim(),
        'last_name': last.text.trim(),
        'username': username.text.trim(),
        'status': status.text.trim(),
        'about': about.text.trim(),
        'city': city.text.trim(),
        'website': website.text.trim(),
        'gender': gender,
        'birthday': birthday == null ? null : '${birthday!.year.toString().padLeft(4, '0')}-${birthday!.month.toString().padLeft(2, '0')}-${birthday!.day.toString().padLeft(2, '0')}',
      };

  int get _changes {
    final form = _form;
    return form.keys.where((key) => form[key] != saved[key]).length;
  }

  void _onField() => setState(() {});

  @override
  void initState() {
    super.initState();
    saved = _form;
    for (final c in [first, last, username, status, about, city, website]) {
      c.addListener(_onField);
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _fill(session.me ?? {});
      if (!widget.editing) _connections();
    });
  }

  @override
  void dispose() {
    for (final c in [search, first, last, username, status, about, city, website, current, next, confirmation]) {
      c.dispose();
    }
    super.dispose();
  }

  void _fill(Map<String, dynamic> me) {
    setState(() {
      first.text = text(me['first_name']) ?? '';
      last.text = text(me['last_name']) ?? '';
      username.text = text(me['username']) ?? '';
      status.text = text(me['status']) ?? '';
      about.text = text(me['about']) ?? '';
      city.text = text(me['city']) ?? '';
      website.text = text(me['website']) ?? '';
      gender = text(me['gender']);
      birthday = DateTime.tryParse(text(me['birthday']) ?? '');
      saved = _form;
    });
  }

  void _discard() => _fill(session.me ?? {});

  /// Тема діє й зберігається одразу, як і решта перемикачів.
  void _pickTheme(String value) {
    setState(() => theme = value);
    unawaited(session.setTheme(value));
  }

  Future<void> _afterReset() async {
    if (mounted) setState(() => theme = ThemeController.instance.pref);
  }

  Future<void> _connections() async {
    try {
      final data = await session.api.get('/api/v1/me/connections');
      if (mounted) setState(() => connections = maps(data['connections']));
    } catch (_) {}
  }

  Future<void> _save() async {
    setState(() => saving = true);
    try {
      final form = _form;
      if (form.keys.any((key) => form[key] != saved[key])) {
        await session.api.patch('/api/v1/me', {...form, 'website': form['website'] == '' ? null : form['website']});
      }
      await session.refreshMe();
      if (mounted) {
        _fill(session.me ?? {});
        toast(context, tr('Зміни збережено.'));
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> _password() async {
    setState(() => changing = true);
    try {
      await session.api.put('/api/v1/me/password', {
        'current_password': current.text,
        'password': next.text,
        'password_confirmation': confirmation.text,
      });
      current.clear();
      next.clear();
      confirmation.clear();
      if (mounted) toast(context, tr('Пароль змінено.'));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => changing = false);
    }
  }

  Future<void> _unlink(Map<String, dynamic> connection) async {
    if (!await confirm(context, tr('Відключити {v}?', {'v': connection['label']}), text: tr('Входити через нього більше не вийде. Переконайтеся, що пам’ятаєте пароль.'), action: tr('Відключити'), danger: true)) return;
    if (!mounted) return;
    if (await attempt(context, () => session.api.delete('/api/v1/me/connections/${connection['provider']}'), success: tr('{v} відключено.', {'v': connection['label']}))) {
      _connections();
      session.refreshMe();
    }
  }

  Future<void> _deleteAccount() async {
    final choice = await showDialog<Map<String, dynamic>>(context: context, builder: (_) => _DeleteAccountDialog(api: session.api));
    if (choice == null || !mounted) return;
    final player = AppScope.read(context).player;
    try {
      await session.api.delete(Api.site('/settings/profile'), choice);
      if (mounted) toast(context, tr('Акаунт сховано. Передумаєте — увійдіть протягом 14 днів.'));
      await player.stop();
      await session.clear();
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  String get _query => search.text.trim().toLowerCase();

  /// Що вміє знайти пошук: назва, слова-підказки й куди вести — вкладка («page»…) або сторінка («/settings/…»).
  List<(String, String, String)> get _index => [
        (tr('Редагувати профіль'), tr('ім’я нік статус про себе місто стать день народження вебсайт'), '/profile/edit'),
        (tr('Блоки сторінки'), tr('порядок сховати вигляд профілю тема за грою'), '/settings/profile-look'),
        if (session.pluginOn('profile_showcase')) (tr('Статус і вітрина'), tr('голосовий статус питання аватар'), '/settings/social'),
        (tr('Значки біля ніка'), tr('логотип сім’ї клану скін'), 'page'),
        (tr('Тема й фон'), tr('темна світла колір фото вигляд'), 'appearance'),
        (tr('Скло'), tr('прозорість щільність розмиття матове батарея'), 'appearance'),
        if (isAndroid) (tr('Швидкі дії'), tr('ярлик значок довге натискання головний екран'), 'menu'),
        (tr('Легке читання'), tr('шрифт дислексія великі літери проміжки'), 'appearance'),
        if (isAndroid) (tr('Сховище'), tr('пам’ять місце очистити кеш музика фото'), '/settings/storage'),
        (tr('Розташування розділів'), tr('меню нижня панель порядок режим карусель кнопки'), 'menu'),
        (tr('Сповіщення'), tr('тихі години звук push пошта не турбувати дайджест'), '/settings/notifications'),
        (tr('Мікрофон і динамік'), tr('перевірити звук навушники не чути дзвінок'), '/settings/notifications'),
        (tr('Стрічка'), tr('спойлери заглушені слова мат'), '/settings/notifications'),
        (tr('Приватність'), tr('закритий профіль хто може писати дзвонити онлайн слухаю'), '/settings/privacy-check'),
        (tr('Граю в…'), tr('статус гри steam'), 'privacy'),
        (tr('Батьківський контроль'), tr('діти підліток ніч'), '/settings/parental'),
        (tr('Мої скарги'), tr('поскаржитися'), '/settings/reports'),
        if (session.pluginOn('trash')) (tr('Кошик'), tr('видалені записи фото повернути відновити'), '/settings/trash'),
        (tr('Пароль'), tr('змінити вхід'), 'security'),
        (tr('Блокування: PIN і відбиток'), tr('код захист'), '/settings/app-lock'),
        (tr('Двофакторний захист'), tr('2fa автентифікатор код вхід'), 'security'),
        ('GC ID Protect', tr('безпека входи пристрої сесії довірені'), '/settings/security-check'),
        (tr('Підключені акаунти'), 'google discord steam', 'account'),
        (tr('Підключені застосунки'), tr('боти доступ'), '/settings/connected-apps'),
        (tr('Мої дані'), tr('архів завантажити експорт'), '/settings/connections'),
        (tr('Видалити акаунт'), tr('стерти заморозити'), 'account'),
        (tr('Віджети'), tr('сім’я головний екран'), 'app'),
        (tr('Звуки й керування'), tr('жести струс повноекранний мова оновлення'), 'app'),
      ];

  List<Widget> _found() {
    final words = _query.split(RegExp(r'\s+'));
    final hits = [
      for (final item in _index)
        if (words.every('${item.$1} ${item.$2}'.toLowerCase().contains)) item,
    ];
    // Назва центру (нова, повна чи колишня) показує все, що в ньому.
    for (final center in _centers) {
      for (final (_, title, hint, route) in center.rows) {
        if (hits.any((hit) => hit.$1 == title)) continue;
        if (words.every('$title $hint ${center.title} ${center.brand} ${center.was}'.toLowerCase().contains)) hits.add((title, hint, route));
      }
    }
    if (hits.isEmpty) return [EmptyState(icon: LucideIcons.search, title: tr('Такого налаштування немає'), text: tr('Спробуйте інше слово.'))];
    return [
      Glass(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
        child: Column(children: [
          for (final (label, _, target) in hits)
            ListTile(
              title: Text(label, style: body(14.5, weight: FontWeight.w600)),
              trailing: Icon(LucideIcons.chevronRight, color: faint),
              onTap: () {
                if (target.startsWith('/')) {
                  context.push(target);
                  return;
                }
                context.push('/settings?tab=$target');
              },
            ),
        ]),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final changes = _changes;
    return Stack(fit: StackFit.expand, children: [
      ScreenScroll(
      belowHeader: true,
      children: [
        if (widget.editing)
          PageTitle(tr('Редагувати профіль'), back: true, fallback: '/profile')
        else if (tab != null)
          PageTitle(_titles[tab]!, back: true, fallback: '/settings')
        else ...[
          PageTitle(tr('Налаштування'), back: true, fallback: '/profile'),
          const SizedBox(height: 12),
          GcField(controller: search, label: tr('Пошук у налаштуваннях'), icon: LucideIcons.search, pill: true, onChanged: (_) => setState(() {})),
        ],
        const SizedBox(height: 12),
        Swap(
          id: _query.isEmpty ? (tab ?? 'home') : 'search',
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: widget.editing ? _profile() : _query.isNotEmpty ? _found() : switch (tab) {
            null => _home(),
            'privacy' => _privacy(),
            'security' => _security(),
            'account' => [
                SettingsGroupLabel(tr('Зв’язки'), first: true),
                Glass(
                  padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
                  child: Column(children: [
                    _link(LucideIcons.link2, tr('Зв’язки й дані'), '/settings/connections', hint: tr('Google, Discord, Steam, мої дані')),
                  ]),
                ),
                const SizedBox(height: 12),
                const PartnerCard(),
                SettingsGroupLabel(tr('Акаунт')),
                AccountSettings(),
                ..._linked(),
              ],
            'appearance' => [SettingsGroupLabel(tr('Тема й фон'), first: true), ThemePicker(selected: theme, onSelect: _pickTheme), const SizedBox(height: 12), const BackgroundPicker(), const SizedBox(height: 12), const GlassLookPicker(), const _GlassMotionTrial(), const SizedBox(height: 12), const ThumbCard(), SettingsGroupLabel(tr('Читання')), const EasyReadingCard(), const SizedBox(height: 12), const QuickReactionPicker(), ResetDefaults(sections: const ['appearance'], onDone: _afterReset)],
            'menu' => [SettingsGroupLabel(tr('Розміщення розділів'), first: true), const NavEditor(), const SizedBox(height: 12), const MenuOrderEditor(), const QuickActionsCard(), SettingsGroupLabel(tr('Розділи й режими')), const SectionsPicker(), const SizedBox(height: 12), const ModeContextCard(), const ResetDefaults(sections: ['navigation'])],
            'app' => [
                SettingsGroupLabel(tr('Віджети'), first: true),
                const FamilyWidgetSettings(),
                SettingsGroupLabel(tr('Звуки й керування')),
                Glass(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    WindowModeSwitch(session: session),
                    const _UiSoundsSwitch(),
                    // Вимкнені плагіни — без їхніх перемикачів (підтримка, тривоги).
                    if (session.pluginOn('support_tickets')) const _ShakeReportSwitch(),
                    if (session.pluginOn('air_alerts')) const _SpeakAlertsSwitch(),
                    const StartStatsSwitch(),
                  ]),
                ),
                SettingsGroupLabel(tr('Ігри й оверлей')),
                Glass(child: const _GameOverlaySettings()),
              ],
            _ => _pageSettings(),
          }),
        ),
        // Місце під панеллю змін, щоб вона не закривала останню картку.
        AnimatedSize(duration: const Duration(milliseconds: 250), child: SizedBox(height: changes > 0 ? 72 : 0)),
      ],
      ),
      Positioned(
        left: 12,
        right: 12,
        bottom: ShellChrome.bottomOf(context) + 8,
        child: PendingBar(count: changes, busy: saving, onDiscard: _discard, onSave: _save),
      ),
    ]);
  }

  Widget _link(IconData icon, String title, String route, {String? hint}) => ListTile(
        leading: Icon(icon, color: accent),
        title: Text(title, style: body(14.5, weight: FontWeight.w600)),
        subtitle: hint == null ? null : Text(hint, style: body(12, color: faint)),
        trailing: Icon(LucideIcons.chevronRight, color: faint),
        onTap: () => context.push(route),
      );

  List<Widget> _profile() {
    return [
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Основне'), icon: LucideIcons.idCard),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: LabeledField(label: tr('Ім’я'), child: GcField(controller: first, label: tr('Ім’я')))),
            const SizedBox(width: 10),
            Expanded(child: LabeledField(label: tr('Прізвище'), child: GcField(controller: last, label: tr('Прізвище')))),
          ]),
          const SizedBox(height: 10),
          LabeledField(label: tr('Адреса сторінки'), hint: 'gamecon.online/${username.text}', child: GcField(controller: username, label: 'nickname', prefixText: '@', onChanged: (_) => setState(() {}))),
          const SizedBox(height: 10),
          LabeledField(label: tr('Статус'), child: GcField(controller: status, label: tr('Що у вас нового?'))),
          const SizedBox(height: 10),
          LabeledField(label: tr('Про себе'), child: GcField(controller: about, label: tr('Кілька слів про себе'), maxLines: 6, minLines: 3)),
          SizedBox(height: 10),
          Row(children: [
            Expanded(child: LabeledField(label: tr('Місто'), child: GcField(controller: city, label: tr('Місто')))),
            SizedBox(width: 10),
            Expanded(
              child: LabeledField(
                label: tr('Стать'),
                child: GcSelect<String>(
                  value: gender ?? '',
                  expand: true,
                  items: [('', tr('Не вказано')), ('male', tr('Чоловіча')), ('female', tr('Жіноча'))],
                  onChanged: (value) => setState(() => gender = (value ?? '').isEmpty ? null : value),
                ),
              ),
            ),
          ]),
          const SizedBox(height: 10),
          LabeledField(
            label: tr('День народження'),
            child: GhostButton(
              label: birthday == null ? tr('Не вказано') : '${birthday!.day} ${monthsGenitive[birthday!.month - 1]} ${birthday!.year}',
              icon: LucideIcons.cake,
              onPressed: () async {
                final picked = await pickGlassDate(
                  context: context,
                  initialDate: birthday ?? DateTime(2000, 1, 1),
                  firstDate: DateTime(1901),
                  lastDate: DateTime.now().subtract(const Duration(days: 1)),
                );
                if (picked != null) setState(() => birthday = picked);
              },
            ),
          ),
          if (birthday != null) Align(alignment: Alignment.centerRight, child: TextButton(onPressed: () => setState(() => birthday = null), child: Text(tr('Прибрати дату'), style: body(12.5, color: muted)))),
          const SizedBox(height: 10),
          LabeledField(label: tr('Вебсайт'), child: GcField(controller: website, label: 'https://', keyboard: TextInputType.url)),
        ]),
      ),
    ];
  }

  /// Центри налаштувань. Ті самі назви, знаки й порядок, що на сайті (components/settings/sections.ts);
  /// «Центр пристрою» — лише тут. [was] — колишня назва групи: пошук знаходить і її.
  List<({String mark, String title, String brand, String was, List<(IconData, String, String, String)> rows})> get _centers {
    (IconData, String, String, String) tab(IconData icon, String id, String hint) => (icon, _titles[id]!, hint, '/settings?tab=$id');
    return [
      (mark: 'account', title: tr('Центр керування акаунтом'), brand: 'GC ID Account', was: tr('Про вас'), rows: [
        (LucideIcons.userRound, tr('Профіль'), tr('Ім’я, адреса сторінки, про себе'), '/profile/edit'),
        tab(LucideIcons.layoutTemplate, 'page', tr('Вітрина, блоки, стиль, статус')),
        if (session.pluginOn('bio_links')) (LucideIcons.link2, tr('Посилання'), tr('Своя сторінка /l/нік'), '/settings/links'),
        if (session.pluginOn('account_types')) (LucideIcons.badgeCheck, tr('Тип акаунта'), tr('Спецакаунт, склад, верифікація'), '/settings/account-type'),
        tab(LucideIcons.monitorSmartphone, 'account', tr('GC ID, пристрої, входи, свої дані')),
        if (session.pluginOn('author_subscriptions')) (LucideIcons.heartHandshake, tr('Підписки'), tr('Платні рівні й ваші підписки'), '/settings/subscriptions'),
        (LucideIcons.usersRound, tr('Сімейний план GameCon+'), '', '/settings/household'),
      ]),
      (mark: 'protect', title: tr('Центр безпеки'), brand: 'GC ID Protect', was: tr('Приватність і безпека'), rows: [
        tab(LucideIcons.keyRound, 'security', tr('Пароль, 2FA, PIN і відбиток')),
        tab(LucideIcons.eye, 'privacy', tr('Що бачать інші, з порадами')),
        (LucideIcons.shieldCheck, tr('Батьківський контроль'), tr('Нічна пауза й заявки в друзі для підлітка'), '/settings/parental'),
        (LucideIcons.appWindow, tr('Застосунки'), tr('Підключені сайти й боти'), '/settings/connected-apps'),
      ]),
      (mark: 'community', title: tr('Ком’юніті-центр'), brand: 'GC ID Community', was: tr('Під вас'), rows: [
        (LucideIcons.bellRing, tr('Сповіщення й стрічка'), tr('Про що, коли й чого не показувати'), '/settings/notifications'),
        if (['voice_status', 'profile_questions', 'profile_showcase'].any(session.pluginOn)) (LucideIcons.messageCircleQuestionMark, tr('Статус і вітрина'), tr('Голосовий статус, питання, вітрина, аватар, значок'), '/settings/social'),
      ]),
      (mark: 'games', title: tr('Ігровий центр'), brand: 'GC ID Games', was: tr('Ігри й оверлей'), rows: [
        (LucideIcons.gamepad2, tr('Граю в…'), tr('Хто бачить вашу гру й сервер'), '/playing'),
        (LucideIcons.swords, tr('Вигляд профілю'), tr('Блоки сторінки й тема за грою'), '/settings/profile-look'),
      ]),
      (mark: 'media', title: tr('Медіацентр'), brand: 'GC ID Media', was: tr('Відео, музика, звук'), rows: [
        (LucideIcons.mic, tr('Мікрофон і динамік'), tr('Перевірити перед дзвінком'), '/settings/notifications'),
        if (session.pluginOn('stream_schedule')) (LucideIcons.calendarClock, tr('Розклад стрімів'), tr('Коли ви в ефірі — глядачі бачать найближчий стрім'), '/settings/stream-schedule'),
      ]),
      (mark: 'style', title: tr('Центр вигляду'), brand: 'GC ID Style', was: tr('Під вас'), rows: [
        tab(LucideIcons.palette, 'appearance', tr('Тема, фон, скло, легке читання')),
        tab(LucideIcons.panelBottom, 'menu', tr('Що є в меню і в якому порядку')),
      ]),
      (mark: 'device', title: tr('Центр пристрою'), brand: 'GC ID Device', was: tr('Цей телефон'), rows: [
        tab(LucideIcons.smartphone, 'app', tr('Віджети, звуки, жести, оверлей')),
        if (isAndroid) (LucideIcons.hardDrive, tr('Сховище'), tr('Скільки місця займає застосунок'), '/settings/storage'),
      ]),
      (mark: 'support', title: tr('Центр підтримки'), brand: 'GC ID Support', was: tr('Підтримка'), rows: [
        (LucideIcons.lifeBuoy, tr('Довідка'), tr('Відповіді на часті питання'), '/help'),
        if (session.pluginOn('support_tickets')) (LucideIcons.headset, tr('Написати в підтримку'), tr('Ваші звернення й відповіді'), '/support'),
        (LucideIcons.flag, tr('Мої скарги'), tr('На що скаржилися й що вирішили'), '/settings/reports'),
        if (session.pluginOn('trash')) (LucideIcons.trash2, tr('Кошик'), tr('Видалені записи й фото, 30 днів'), '/settings/trash'),
      ]),
    ];
  }

  List<Widget> _home() => [
        for (final (i, center) in _centers.indexed) ...[
          Padding(
            padding: EdgeInsets.only(top: i == 0 ? 0 : 20, bottom: 10, left: 4),
            child: Row(children: [
              Image.asset('assets/gcid/centers/${center.mark}.png', width: 34, height: 34, filterQuality: FilterQuality.medium, excludeFromSemantics: true),
              const SizedBox(width: 11),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(center.title, style: body(15.5, weight: FontWeight.w600)),
                  Text(center.brand, style: body(12.5, color: muted)),
                ]),
              ),
            ]),
          ),
          Glass(
            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
            child: Column(children: [for (final (icon, title, hint, route) in center.rows) _link(icon, title, route, hint: hint.isEmpty ? null : hint)]),
          ),
        ],
      ];

  List<Widget> _pageSettings() {
    return [
      // Посилання згруповано за змістом: сторінка → автор і стрімер. Безпека входу — у «Безпеці»,
      // зв’язки, сім’я й батьківський контроль — в «Акаунті», звуки й жести — у «Застосунку».
      SettingsGroupLabel(tr('Моя сторінка'), first: true),
      Glass(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
        child: Column(children: [
          _link(LucideIcons.layoutTemplate, tr('Вигляд профілю'), '/settings/profile-look', hint: tr('Блоки сторінки й тема за грою')),
          if (['voice_status', 'profile_questions', 'profile_showcase', 'game_avatar', 'status_badge'].any(session.pluginOn))
            _link(LucideIcons.messageCircle, tr('Статус і вітрина'), '/settings/social', hint: tr('Голосовий статус, питання, вітрина, аватар, значок')),
          if (session.pluginOn('pixel_avatar')) _link(LucideIcons.grid3x3, tr('Піксельна аватарка'), '/settings/pixel-avatar'),
          ListTile(leading: Icon(LucideIcons.shield, color: accent), title: Text(tr('Значки біля ніка'), style: body(14.5, weight: FontWeight.w600)), subtitle: Text(tr('Який логотип показувати першим'), style: body(12, color: faint)), trailing: Icon(LucideIcons.chevronRight, color: faint), onTap: () => showBadgeOrder(context)),
          if (session.pluginOn('cosmetics_shop')) _link(LucideIcons.palette, tr('Моє оформлення'), '/settings/my-look'),
        ]),
      ),
      const SizedBox(height: 12),
      const ProfileSkinPicker(),
      if (session.pluginOn('stream_schedule')) ...[
        SettingsGroupLabel(tr('Автор і стрімер')),
        Glass(
          padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
          child: Column(children: [
            _link(LucideIcons.calendarClock, tr('Розклад стрімів'), '/settings/stream-schedule', hint: tr('Коли ви в ефірі — глядачі бачать найближчий стрім')),
          ]),
        ),
      ],
      const SizedBox(height: 12),
      const StreamSettingsCard(),
    ];
  }

  /// Google і Discord та видалення — усе про сам акаунт.
  List<Widget> _linked() {
    return [
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Підключені акаунти'), icon: LucideIcons.link),
          const SizedBox(height: 6),
          if (connections.isEmpty) Text(tr('Завантаження…'), style: body(13, color: muted)),
          for (final c in connections.where((c) => c['available'] == true || c['connected'] == true))
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: ProviderMark('${c['provider']}', size: 27),
              title: Text('${c['label']}', style: body(14.5, weight: FontWeight.w600)),
              subtitle: Text(c['connected'] == true ? (text(c['account']) ?? tr('Підключено')) : tr('Не підключено'), style: body(12.5, color: muted)),
              trailing: c['connected'] == true
                  ? TextButton(onPressed: () => _unlink(c), child: Text(tr('Відключити'), style: body(13, color: dangerSoft)))
                  : TextButton(
                      onPressed: () => launchUrl(Uri.parse('${Api.root}/settings/security'), mode: LaunchMode.externalApplication),
                      child: Text(tr('На сайті'), style: body(13, color: primary)),
                    ),
            ),
          const SizedBox(height: 4),
          Text(tr('Підключити новий акаунт можна на сайті — вхід через Google і Discord потім працюватиме й тут.'), style: body(12, color: faint)),
        ]),
      ),
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Видалення акаунта'), icon: LucideIcons.triangleAlert),
          const SizedBox(height: 8),
          Text(tr('Профіль, записи, фото й повідомлення зникнуть назавжди. Цю дію не можна скасувати.'), style: body(13, color: muted)),
          const SizedBox(height: 12),
          DangerButton(label: tr('Видалити акаунт'), icon: LucideIcons.trash2, expand: true, onPressed: _deleteAccount),
        ]),
      ),
    ];
  }

  List<Widget> _privacy() {
    return [
      Glass(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
        child: _link(LucideIcons.eye, tr('Перевірка приватності'), '/settings/privacy-check', hint: tr('Що бачать інші, з порадами')),
      ),
      const SizedBox(height: 12),
      const PlayingSettingsCard(),
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Безпека дітей'), icon: LucideIcons.shieldCheck),
          Text(
            tr('Сексуальне насильство над дітьми та їх експлуатація в GameCon заборонені. Побачили загрозу дитині — поскаржтеся на сторінці людини чи в меню повідомлення, причина «Загроза дитині».'),
            style: body(13, color: soft),
          ),
          const SizedBox(height: 10),
          GhostButton(
            label: tr('Стандарти безпеки дітей'),
            icon: LucideIcons.externalLink,
            compact: true,
            onPressed: () => launchUrl(Uri.parse('${Api.root}/child-safety'), mode: LaunchMode.externalApplication),
          ),
        ]),
      ),
    ];
  }

  List<Widget> _security() {
    return [
      SettingsGroupLabel(tr('Захист входу'), first: true),
      Glass(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
        child: Column(children: [
          ListTile(
            leading: const GcIdShield(size: 26),
            title: Text('GC ID Protect', style: body(14.5, weight: FontWeight.w600)),
            subtitle: Text(tr('Перевірка безпеки, 2FA, входи, довірені друзі'), style: body(12, color: faint)),
            trailing: Icon(LucideIcons.chevronRight, color: faint),
            onTap: () => context.push('/settings/security-check'),
          ),
          _link(LucideIcons.lockKeyhole, tr('Блокування: PIN і відбиток'), '/settings/app-lock'),
          _link(LucideIcons.shieldCheck, tr('Автентифікатор (коди 2FA)'), '/authenticator'),
        ]),
      ),
      SettingsGroupLabel(tr('Пароль')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Пароль'), icon: LucideIcons.keyRound),
          const SizedBox(height: 12),
          GcField(controller: current, label: tr('Поточний пароль'), obscure: true),
          const SizedBox(height: 10),
          GcField(controller: next, label: tr('Новий пароль'), obscure: true),
          const SizedBox(height: 10),
          GcField(controller: confirmation, label: tr('Повторіть новий пароль'), obscure: true),
          const SizedBox(height: 14),
          PrimaryButton(label: tr('Змінити пароль'), busy: changing, onPressed: _password),
        ]),
      ),
      const SizedBox(height: 12),
      // Вхід на сайт через застосунок: QR-код зі сторінки входу (запити з push відкриваються самі).
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Вхід на сайт через застосунок'), icon: LucideIcons.monitorSmartphone),
          const SizedBox(height: 8),
          Text(tr('На сайті оберіть «Увійти через застосунок GameCon», відскануйте QR-код і підтвердіть вхід — без пароля.'), style: body(13.5, color: soft)),
          const SizedBox(height: 10),
          GhostButton(label: tr('Сканувати QR для входу'), icon: LucideIcons.scanLine, onPressed: () => context.push('/scan-login')),
        ]),
      ),
      const SizedBox(height: 12),
      const TwoFactorCard(),
    ];
  }
}

// ───────────────────────── Нижня панель ─────────────────────────

/// Переміщення розділу одночасно змінює джерело й місце призначення.
class NavEditor extends StatelessWidget {
  const NavEditor({super.key});

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final layout = session.navigation;
        final names = {NavZone.dock: tr('Нижня панель'), NavZone.carousel: tr('Карусель'), NavZone.quick: tr('Швидкі кнопки'), NavZone.more: tr('Більше')};
        void run(Future<void> action) {
          action.catchError((Object error) {
            if (context.mounted) toast(context, error);
          });
        }

        Widget group(NavZone zone) {
          final paths = layout.zones[zone]!;
          final limit = zone == NavZone.dock
              ? maxNav
              : zone == NavZone.quick
              ? 5
              : null;
          return ExpansionTile(
            key: ValueKey('nav-${zone.name}'),
            initiallyExpanded: zone == NavZone.dock,
            tilePadding: const EdgeInsets.symmetric(horizontal: 4),
            title: Text(names[zone]!, style: body(15, weight: FontWeight.w700)),
            subtitle: Text(limit == null ? '${paths.length}' : '${paths.length} / $limit', style: body(12, color: muted)),
            children: [
              if (paths.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    zone == NavZone.carousel && layout.eligible.isEmpty ? tr('Немає доступних карток') : tr('Перемістіть сюди розділ з іншого списку.'),
                    style: body(13, color: muted),
                  ),
                ),
              ReorderableListView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                buildDefaultDragHandles: false,
                itemCount: paths.length,
                onReorderItem: (from, to) => run(session.placeSection(paths[from], zone, index: to)),
                itemBuilder: (context, index) {
                  final path = paths[index];
                  final item = layout.items[path]!;
                  final destinations = NavZone.values
                      .where((target) => target != zone && layout.allows(path, target) && !(zone == NavZone.dock && paths.length == 1))
                      .toList();
                  return Material(
                    key: ValueKey(path),
                    color: Colors.transparent,
                    child: Row(
                      children: [
                        ReorderableDragStartListener(
                          index: index,
                          child: Padding(
                            padding: const EdgeInsets.all(10),
                            child: Icon(LucideIcons.gripVertical, size: 18, color: faint),
                          ),
                        ),
                        Icon(item.icon, size: 18, color: ink),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(item.title, style: body(14, weight: FontWeight.w600)),
                        ),
                        if (destinations.isNotEmpty)
                          PopupMenuButton<NavZone>(
                            tooltip: tr('Перемістити: {name}', {'name': item.title}),
                            color: Colors.transparent,
                            menuPadding: EdgeInsets.zero,
                            elevation: 0,
                            icon: Icon(LucideIcons.arrowRightLeft, size: 18, color: ink),
                            onSelected: (target) => run(session.placeSection(path, target)),
                            itemBuilder: (_) => glassMenu<NavZone>([for (final target in destinations) menuOption(target, label: names[target]!)]),
                          ),
                      ],
                    ),
                  );
                },
              ),
            ],
          );
        }

        return Glass(
          child: AbsorbPointer(
            absorbing: session.savingNavigation,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                CardTitle(tr('Розташування розділів'), icon: LucideIcons.layoutGrid),
                const SizedBox(height: 8),
                Text(
                  tr('Перетягуйте рядки за лівий край. Стрілки праворуч переносять розділ без дублювання. У заповненій нижній панелі спершу звільніть місце. Якщо швидких кнопок уже п’ять, остання перейде в «Більше».'),
                  style: body(13, color: muted),
                ),
                const SizedBox(height: 8),
                Text(
                  tr(
                    'Нижня панель синхронізується з акаунтом. Решта змін зберігається на цьому пристрої. Для каруселі доступні лише картки, дозволені адміністратором.',
                  ),
                  style: body(12, color: muted),
                ),
                const SizedBox(height: 12),
                _NavPreview(tabs: session.navTabs),
                if (session.savingNavigation) Padding(padding: const EdgeInsets.only(top: 6), child: Semantics(liveRegion: true, child: Text(tr('Зберігаємо…'), style: body(12, color: muted)))),
                for (final zone in NavZone.values) group(zone),
                const SizedBox(height: 8),
                GhostButton(label: tr('Повернути як було'), icon: LucideIcons.rotateCcw, compact: true, onPressed: () => run(session.resetNavigation())),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// Порядок розділів у меню — той самий, що на сайті й у ПК (зберігається в акаунті).
class MenuOrderEditor extends StatelessWidget {
  const MenuOrderEditor({super.key});

  /// Розділи, порядок яких знає сервер.
  static const _keys = {'profile', 'feed', 'messages', 'phone', 'friends', 'people', 'party', 'games', 'clans', 'families', 'servers', 'events', 'quests', 'communities', 'discussions', 'moments', 'photos', 'music', 'articles'};

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final items = [for (final item in visibleNav(session.modules, session.menuOrder)) if (_keys.contains(item.path.substring(1))) item];

        void save(List<String> keys) => session.setMenuOrder(keys).catchError((Object e) {
              if (context.mounted) toast(context, e);
            });

        return Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Порядок розділів'), icon: LucideIcons.listOrdered),
            const SizedBox(height: 6),
            Text(tr('Перетягніть розділи так, як зручно вам. Порядок однаковий на сайті, в застосунку й на ПК.'), style: body(13, color: muted)),
            const SizedBox(height: 12),
            ReorderableListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              buildDefaultDragHandles: false,
              itemCount: items.length,
              onReorderItem: (from, to) {
                final next = [...items];
                next.insert(to, next.removeAt(from));
                save([for (final item in next) item.path.substring(1)]);
              },
              proxyDecorator: (child, _, _) => GlassSurface(radius: 14, floating: true, child: child),
              itemBuilder: (context, i) {
                final item = items[i];
                return Padding(
                  key: ValueKey(item.path),
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(4, 2, 12, 2),
                    decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
                    child: Row(children: [
                      ReorderableDragStartListener(
                        index: i,
                        child: Padding(padding: const EdgeInsets.all(10), child: Icon(LucideIcons.gripVertical, size: 18, color: faint)),
                      ),
                      Icon(item.icon, size: 20, color: accent),
                      const SizedBox(width: 12),
                      Expanded(child: Text(item.title, style: body(14.5, weight: FontWeight.w600))),
                    ]),
                  ),
                );
              },
            ),
            if (session.menuOrder.isNotEmpty) ...[
              const SizedBox(height: 10),
              GhostButton(label: tr('Як було'), icon: LucideIcons.rotateCcw, compact: true, onPressed: () => save(const [])),
            ],
          ]),
        );
      },
    );
  }
}

/// Зменшений вигляд панелі, щоб одразу бачити результат.
class _NavPreview extends StatelessWidget {
  const _NavPreview({required this.tabs});
  final List<String> tabs;

  @override
  Widget build(BuildContext context) {
    final items = [for (final t in tabs) navItem(t)!];
    return Container(
      height: 58,
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
      child: Row(children: [
        for (final item in items)
          Expanded(
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(item.icon, size: 19, color: muted),
              const SizedBox(height: 3),
              Text(item.label, maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: body(11, color: muted, weight: FontWeight.w500)),
            ]),
          ),
      ]),
    );
  }
}

// ───────────────────────── Вигляд ─────────────────────────

/// Вибір теми з мініатюрами, як на сайті (Налаштування → Вигляд): видно одразу, зберігається панеллю змін.
class ThemePicker extends StatelessWidget {
  const ThemePicker({required this.selected, required this.onSelect, super.key});
  final String selected;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final themes = [
      ('dark', tr('Темна'), tr('Глибокий фон і матове скло')),
      ('light', tr('Світла'), tr('Світлий фон і молочне скло')),
      ('system', tr('Як на пристрої'), tr('Вдень світла, вночі темна — як у системі')),
    ];
    final reduce = MediaQuery.disableAnimationsOf(context);
    Widget thumb((String, String, String) item) => ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: AspectRatio(
              aspectRatio: 4 / 3,
              child: Stack(fit: StackFit.expand, children: [
                CustomPaint(painter: _ThemeThumb(item.$1)),
                Positioned(
                  top: 6,
                  right: 6,
                  child: AnimatedScale(
                    scale: selected == item.$1 ? 1 : 0,
                    duration: reduce ? Duration.zero : const Duration(milliseconds: 260),
                    curve: Curves.easeOutBack,
                    child: Container(
                      width: 22,
                      height: 22,
                      decoration: BoxDecoration(shape: BoxShape.circle, color: primary),
                      child: Icon(LucideIcons.check, size: 13, color: onPrimary),
                    ),
                  ),
                ),
              ]),
            ),
          );
    Widget option((String, String, String) item, Widget child) => Semantics(
          inMutuallyExclusiveGroup: true,
          checked: selected == item.$1,
          button: true,
          label: item.$2,
          child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => onSelect(item.$1), child: child),
        );

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Тема'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Фон застосунку підлаштовується під тему.'), style: body(13, color: muted)),
        const SizedBox(height: 14),
        LayoutBuilder(builder: (context, box) {
          // Вузький екран (телефон): теми списком — мініатюра ліворуч, назва й опис повністю праворуч.
          if (box.maxWidth < 480) {
            return Column(children: [
              for (final (i, item) in themes.indexed) ...[
                if (i > 0) const SizedBox(height: 10),
                option(
                  item,
                  Row(children: [
                    SizedBox(width: 112, child: thumb(item)),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(item.$2, style: body(15, weight: FontWeight.w600)),
                        const SizedBox(height: 2),
                        Text(item.$3, style: body(12.5, color: muted).copyWith(height: 1.35)),
                      ]),
                    ),
                  ]),
                ),
              ],
            ]);
          }
          // Ширше (планшет): три мініатюри в ряд, як на сайті.
          return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final (i, item) in themes.indexed) ...[
              if (i > 0) const SizedBox(width: 10),
              Expanded(
                child: option(
                  item,
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    thumb(item),
                    const SizedBox(height: 8),
                    Text(item.$2, style: body(13.5, weight: FontWeight.w600).copyWith(height: 1.25)),
                    Text(item.$3, style: body(11.5, color: muted).copyWith(height: 1.3)),
                  ]),
                ),
              ),
            ],
          ]);
        }),
      ]),
    );
  }
}

/// Мініатюра теми — та сама, що `.theme-thumb` на сайті: тло, картка, рядок тексту й кнопка.
class _ThemeThumb extends CustomPainter {
  _ThemeThumb(this.id);
  final String id;

  void _scene(Canvas canvas, Size size, bool light) {
    final rect = Offset.zero & size;
    // Плями фону видно крізь скло — без рамок, тіней і кольорових кнопок, як у самому застосунку.
    canvas.drawRect(rect, Paint()..color = light ? const Color(0xFFD5D7DB) : const Color(0xFF1B1C1F));
    final spot = Paint()..color = light ? const Color(0xFFF7F7F8) : const Color(0xFF4A4C52)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9);
    canvas.drawCircle(Offset(size.width * .24, size.height * .26), size.width * .22, spot);
    canvas.drawCircle(Offset(size.width * .86, size.height * .82), size.width * .18, spot);
    final glass = light ? FrostedGlassTheme.light : FrostedGlassTheme.dark;
    canvas.drawRRect(
      RRect.fromLTRBR(size.width * 0.12, size.height * 0.16, size.width * 0.88, size.height * 0.70, const Radius.circular(12)),
      Paint()..color = glass.surface,
    );
    canvas.drawRRect(
      RRect.fromLTRBR(size.width * 0.2, size.height * 0.3, size.width * 0.6, size.height * 0.38, const Radius.circular(99)),
      Paint()..color = glass.textPrimary.withValues(alpha: .75),
    );
    canvas.drawRRect(
      RRect.fromLTRBR(size.width * 0.52, size.height * 0.77, size.width * 0.88, size.height * 0.90, const Radius.circular(99)),
      Paint()..color = glass.active,
    );
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (id == 'system') {
      // Половина темна, половина світла — по діагоналі.
      canvas.save();
      canvas.clipPath(Path()..lineTo(size.width, 0)..lineTo(0, size.height)..close());
      _scene(canvas, size, false);
      canvas.restore();
      canvas.save();
      canvas.clipPath(Path()..moveTo(size.width, 0)..lineTo(size.width, size.height)..lineTo(0, size.height)..close());
      _scene(canvas, size, true);
      canvas.restore();
      return;
    }
    _scene(canvas, size, id == 'light');
  }

  @override
  bool shouldRepaint(_ThemeThumb old) => old.id != id;
}

/// «Ранковий дайджест» — одне налаштування сайту й застосунку: о 9:00 одне сповіщення про те, що чекає сьогодні.
class DigestSwitch extends StatefulWidget {
  const DigestSwitch({super.key});

  @override
  State<DigestSwitch> createState() => _DigestSwitchState();
}

class _DigestSwitchState extends SafeState<DigestSwitch> {
  bool? pending;

  Future<void> _toggle(bool value) async {
    final session = AppScope.read(context).session;
    setState(() => pending = value);
    if (!await attempt(context, () => session.api.patch(Api.site('/settings/digest'), {'morning_digest': value}))) {
      if (mounted) setState(() => pending = null);
      return;
    }
    try {
      await session.refreshMe();
      if (mounted) setState(() => pending = null);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.read(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => SwitchListTile(
        value: pending ?? (session.me?['morning_digest'] != false),
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Ранковий дайджест'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('О 9:00 — що чекає сьогодні: події, турніри, дні народження друзів і непрочитане'), style: body(12.5, color: muted)),
        onChanged: _toggle,
      ),
    );
  }
}

/// «Звуки інтерфейсу»: тихий клац доку й акорд запуску (локально на пристрої).
class _UiSoundsSwitch extends StatefulWidget {
  const _UiSoundsSwitch();

  @override
  State<_UiSoundsSwitch> createState() => _UiSoundsSwitchState();
}

class _UiSoundsSwitchState extends SafeState<_UiSoundsSwitch> {
  bool on = GcSoundEngine.instance.enabled;

  @override
  Widget build(BuildContext context) => SwitchListTile(
        value: on,
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Звуки інтерфейсу'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('Тихий клац вкладок і акорд під час запуску; музика не переривається.'), style: body(12.5, color: muted)),
        onChanged: (v) {
          setState(() => on = v);
          GcSoundEngine.instance.setEnabled(v);
          if (v) GcSoundEngine.instance.navTick();
        },
      );
}

/// «Струснути, щоб повідомити про помилку» (№286): локально на пристрої, типово ввімкнено.
class _ShakeReportSwitch extends StatefulWidget {
  const _ShakeReportSwitch();

  @override
  State<_ShakeReportSwitch> createState() => _ShakeReportSwitchState();
}

class _ShakeReportSwitchState extends SafeState<_ShakeReportSwitch> {
  bool on = true;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted) setState(() => on = prefs.getBool(ShakeToReport.prefKey) ?? true);
    });
  }

  @override
  Widget build(BuildContext context) => SwitchListTile(
        value: on,
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Струснути, щоб повідомити про помилку'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('Скриншот і коротка форма для підтримки. Діє після перезапуску застосунку.'), style: body(12.5, color: muted)),
        onChanged: (v) async {
          setState(() => on = v);
          final prefs = await SharedPreferences.getInstance();
          await prefs.setBool(ShakeToReport.prefKey, v);
        },
      );
}

/// «Анонімна статистика швидкості»: чи надсилати заміри запуску (1 з 10, без акаунта). Локально на пристрої.
class StartStatsSwitch extends StatefulWidget {
  const StartStatsSwitch({super.key});

  @override
  State<StartStatsSwitch> createState() => _StartStatsSwitchState();
}

class _StartStatsSwitchState extends SafeState<StartStatsSwitch> {
  bool on = true;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted) setState(() => on = prefs.getBool(StartSpeed.prefKey) ?? true);
    });
  }

  @override
  Widget build(BuildContext context) => SwitchListTile(
        value: on,
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Анонімна статистика швидкості'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('Іноді застосунок повідомляє, за скільки секунд відкрився. Без акаунта й моделі телефона.'), style: body(12.5, color: muted)),
        onChanged: (v) async {
          setState(() => on = v);
          final prefs = await SharedPreferences.getInstance();
          await prefs.setBool(StartSpeed.prefKey, v);
        },
      );
}

/// «Озвучувати тривоги» (№263): голосом поверх музики — у машині (Android Auto) й навушниках.
class _SpeakAlertsSwitch extends StatefulWidget {
  const _SpeakAlertsSwitch();

  @override
  State<_SpeakAlertsSwitch> createState() => _SpeakAlertsSwitchState();
}

class _SpeakAlertsSwitchState extends SafeState<_SpeakAlertsSwitch> {
  bool on = false;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted) setState(() => on = prefs.getBool(AlertNotifications.speakPref) ?? false);
    });
  }

  @override
  Widget build(BuildContext context) => SwitchListTile(
        value: on,
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Озвучувати тривоги'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('Тривогу й відбій зачитує голос, музика на цей час притихає — зручно в машині (Android Auto) й у навушниках.'), style: body(12.5, color: muted)),
        onChanged: (v) async {
          setState(() => on = v);
          final prefs = await SharedPreferences.getInstance();
          await prefs.setBool(AlertNotifications.speakPref, v);
        },
      );
}
/// «Оверлей у грі» (#17): крапля GameCon поверх ігор з обраними розділами. Лише якщо ввімкнено.
class _GameOverlaySettings extends StatefulWidget {
  const _GameOverlaySettings();

  @override
  State<_GameOverlaySettings> createState() => _GameOverlaySettingsState();
}

class _GameOverlaySettingsState extends SafeState<_GameOverlaySettings> with WidgetsBindingObserver {
  static const _channel = MethodChannel('gamecon/app');
  bool on = false;
  String mode = 'games';
  List<String> chosen = const [];
  bool usage = true;

  static Map<String, String> get _labels => GameOverlay.labels();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_load());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Повернулися з системних налаштувань (дозвіл «Поверх застосунків» чи «Доступ до використання»).
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_load());
  }

  Future<void> _load() async {
    final enabled = await GameOverlay.enabled() && await GameOverlay.hasPermission();
    final m = await GameOverlay.mode();
    final c = await GameOverlay.chosen();
    var access = true;
    try {
      access = await _channel.invokeMethod<bool>('usageAccess') ?? false;
    } catch (_) {}
    if (mounted) {
      setState(() {
        on = enabled;
        mode = m;
        chosen = c;
        usage = access;
      });
    }
  }

  Future<void> _save(String key, Object value) async {
    final prefs = await SharedPreferences.getInstance();
    if (value is bool) await prefs.setBool(key, value);
    if (value is String) await prefs.setString(key, value);
    if (value is List<String>) await prefs.setStringList(key, value);
  }

  Future<void> _showNow() async {
    if (await GameOverlay.show(now: true) || !mounted) return;
    toast(context, tr('Не вдалося показати оверлей. Перевірте дозвіл «Поверх інших застосунків».'), kind: ToastKind.error);
  }

  @override
  Widget build(BuildContext context) {
    final modules = AppScope.read(context).session.modules;
    final available = [
      for (final e in GameOverlay.sections.entries)
        if (e.value == null || modules == null || modules.contains(e.value)) e.key,
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SwitchListTile(
        value: on,
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Оверлей у грі'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('Крапля GameCon поверх гри: друзі, чати, сім’я, клани, сповіщення й завдання — без виходу з гри.'), style: body(12.5, color: muted)),
        onChanged: (v) async {
          if (v && !await GameOverlay.hasPermission()) {
            await GameOverlay.requestPermission();
            if (!await GameOverlay.hasPermission()) return;
          }
          await _save(GameOverlay.enabledKey, v);
          if (!v) unawaited(GameOverlay.close());
          setState(() => on = v);
        },
      ),
      if (on) ...[
        Segmented(
          options: [
            SegmentOption('games', tr('Лише в іграх'), icon: LucideIcons.gamepad2),
            SegmentOption('background', tr('Завжди у фоні'), icon: LucideIcons.layers),
          ],
          selected: mode,
          onSelect: (v) async {
            await _save(GameOverlay.modeKey, v);
            setState(() => mode = v);
          },
        ),
        if (mode == 'games' && !usage)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: GhostButton(
              label: tr('Дозволити «Доступ до використання» — щоб знати, коли ви в грі'),
              icon: LucideIcons.shieldCheck,
              compact: true,
              onPressed: () => _channel.invokeMethod('openUsageAccess'),
            ),
          ),
        const SizedBox(height: 8),
        Text(tr('Швидкі кнопки оверлею (у самій панелі — увесь GameCon)'), style: body(13, color: muted)),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final key in available)
            SelectPill(
              label: _labels[key] ?? key,
              selected: chosen.contains(key),
              onTap: () async {
                final next = chosen.contains(key) ? (List<String>.of(chosen)..remove(key)) : [...chosen, key];
                await _save(GameOverlay.sectionsKey, next);
                setState(() => chosen = next);
              },
            ),
        ]),
        const SizedBox(height: 8),
        GhostButton(label: tr('Показати зараз'), icon: LucideIcons.eye, compact: true, expand: false, onPressed: _showNow),
      ],
    ]);
  }
}

/// Підпис групи налаштувань: дрібний заголовок над карткою, як у меню сайту.
class SettingsGroupLabel extends StatelessWidget {
  const SettingsGroupLabel(this.label, {this.first = false, super.key});
  final String label;
  final bool first;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(top: first ? 0 : 18, bottom: 8, left: 4),
        child: Text(label, style: body(13, color: muted, weight: FontWeight.w600)),
      );
}

/// Підтвердження видалення: пароль або код із листа (хто входить через Google) і доля повідомлень.
class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog({required this.api});
  final Api api;

  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends SafeState<_DeleteAccountDialog> {
  final field = TextEditingController();
  bool byCode = false, messages = false, sending = false;

  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    setState(() => sending = true);
    final ok = await attempt(context, () => widget.api.post(Api.site('/settings/profile/delete-code')), success: tr('Код надіслано на вашу пошту.'));
    if (mounted) {
      setState(() {
        sending = false;
        if (ok) {
          byCode = true;
          field.clear();
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) => GlassAlert(
        title: Text(tr('Видалити акаунт?'), style: display(18)),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Сторінка зникне одразу, а дані видалимо за 14 днів. Щоб передумати, просто увійдіть до цієї дати.'), style: body(14, color: soft)),
          const SizedBox(height: 12),
          GcField(controller: field, label: byCode ? tr('Код із листа') : tr('Пароль'), obscure: !byCode, keyboard: byCode ? TextInputType.number : null, onChanged: (_) => setState(() {})),
          Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: sending ? null : _sendCode, child: Text(byCode ? tr('Надіслати код ще раз') : tr('Немає пароля? Отримати код на пошту')))),
          CheckboxListTile(
            value: messages,
            onChanged: (value) => setState(() => messages = value ?? false),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: Text(tr('Стерти й мої повідомлення в чатах'), style: body(14)),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Скасувати'))),
          TextButton(
            onPressed: field.text.trim().isEmpty ? null : () => Navigator.pop(context, {byCode ? 'code' : 'password': field.text.trim(), 'messages': messages}),
            child: Text(tr('Видалити'), style: const TextStyle(color: dangerSoft)),
          ),
        ],
      );
}

/// Реакція, яку ставить подвійний дотик по повідомленню чи допису.
class QuickReactionPicker extends StatelessWidget {
  const QuickReactionPicker({super.key});

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('Реакція подвійним дотиком'), style: body(15, weight: FontWeight.w600)),
          Text(tr('По повідомленню чи запису; ще раз — знімає.'), style: body(12.5, color: muted)),
          const SizedBox(height: 8),
          Wrap(spacing: 2, runSpacing: 2, children: [
            for (final emoji in [...messageReactions, ''])
              Semantics(
                button: true,
                selected: session.quickReaction == emoji,
                label: emoji.isEmpty ? tr('Вимкнено') : tr('Реакція {emoji}', {'emoji': emoji}),
                excludeSemantics: true,
                child: InkWell(
                  borderRadius: BorderRadius.circular(22),
                  onTap: () => attempt(context, () => session.setQuickReaction(emoji)),
                  child: Container(
                    height: 44,
                    constraints: const BoxConstraints(minWidth: 44),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    decoration: BoxDecoration(color: session.quickReaction == emoji ? fg.withValues(alpha: 0.18) : null, borderRadius: BorderRadius.circular(22)),
                    child: Center(widthFactor: 1, child: Text(emoji.isEmpty ? tr('Вимкнено') : emoji, style: emoji.isEmpty ? body(13.5, weight: FontWeight.w600) : const TextStyle(fontSize: 22))),
                  ),
                ),
              ),
          ]),
        ]),
      ),
    );
  }
}

/// Лише для адміністратора: перевірити новий рух на своєму телефоні, перш ніж увімкнути всім.
/// «Легке читання»: шрифт GC Read і просторіші рядки. Приклад видно ще до ввімкнення.
class EasyReadingCard extends StatelessWidget {
  const EasyReadingCard({super.key});

  @override
  Widget build(BuildContext context) => Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(tr('Легке читання'), style: body(15, weight: FontWeight.w600)),
            subtitle: Text(tr('Шрифт із виразними літерами й більші проміжки. Допомагає при дислексії. Діє на цьому пристрої.'), style: body(12.5, color: muted)),
            value: easyReading,
            onChanged: ThemeController.instance.setEasyReading,
          ),
          const SizedBox(height: 6),
          SizedBox(
            width: double.infinity,
            child: DecoratedBox(
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Text(tr('Щойно зібрали групу на контракт. Їдемо о 21:30, є ще 2 місця.'), style: TextStyle(fontFamily: 'GC Read', color: ink, fontSize: 15, height: 1.5, letterSpacing: 0.375)),
              ),
            ),
          ),
        ]),
      );
}

/// «Усе під великим пальцем»: пошук і головна дія внизу; бік — під руку людини.
class ThumbCard extends StatelessWidget {
  const ThumbCard({super.key});

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Пошук під великим пальцем'), style: body(15, weight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(tr('У чатах пошук, «Хаб» і «Нове повідомлення» переїжджають униз, над меню. Оберіть, з якого боку «Нове повідомлення».'), style: body(12.5, color: muted)),
          const SizedBox(height: 10),
          Segmented(
            options: [SegmentOption('off', tr('Угорі')), SegmentOption('left', tr('Ліва рука')), SegmentOption('right', tr('Права рука'))],
            selected: session.thumbSide.name,
            onSelect: (id) => session.setThumbSide(ThumbSide.values.byName(id)),
          ),
        ]),
      ),
    );
  }
}

class _GlassMotionTrial extends StatelessWidget {
  const _GlassMotionTrial();

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    if (!session.isAdmin || session.pluginOn('glass_motion')) return const SizedBox.shrink();
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Glass(
          child: SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(tr('Живе скло (перевірка)'), style: body(15, weight: FontWeight.w600)),
            subtitle: Text(tr('Вікна виростають з кнопок, шапка профілю стискається в капсулу. Поки що бачите лише ви; усім вмикає плагін «Живе скло» в адмінці.'), style: body(12.5, color: muted)),
            value: session.glassMotionTrial,
            onChanged: session.setGlassMotionTrial,
          ),
        ),
      ),
    );
  }
}
