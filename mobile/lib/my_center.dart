import 'dart:math' as math;

import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'account.dart';
import 'api.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'subscription.dart';
import 'extras.dart' show questIcons, questLinks, questTitles;
import 'i18n.dart';
import 'nav_items.dart';
import 'plus.dart';
import 'rp_dossier.dart';
import 'shell.dart' show appPathFor;
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

/// «Мій центр»: рівень, що чекає на людину, сьогоднішні події й завдання, сім'я та швидкі переходи.
/// Усе приходить одним запитом; блок без даних не показується.
class MyCenterScreen extends StatefulWidget {
  const MyCenterScreen({required this.session, super.key});
  final Session session;

  @override
  State<MyCenterScreen> createState() => _MyCenterScreenState();
}

class _MyCenterScreenState extends SafeState<MyCenterScreen> {
  Map<String, dynamic>? hub;
  bool failed = false;
  bool loading = false;
  String? claiming;

  Session get session => widget.session;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (loading) return;
    loading = true;
    try {
      final data = await session.api.get(Api.site('/me/hub?center=1'));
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

  /// Відкрити розділ; після повернення числа перераховуються.
  Future<void> _open(String path) async {
    await context.push(path);
    if (mounted) await _load();
  }

  Future<void> _claim(String key, String path) async {
    if (claiming != null) return;
    setState(() => claiming = key);
    final ok = await attempt(context, () => session.api.post(Api.site(path)));
    if (ok) await _load();
    if (mounted) setState(() => claiming = null);
  }

  Future<void> _about() async {
    final updates = await showGcSheet<bool>(
      context,
      title: tr('Про GameCon'),
      subtitle: tr('Версія {v}', {'v': whatsNewVersion}),
      builder: (sheet) => SheetActions(children: [
        SheetAction(icon: LucideIcons.megaphone, label: tr('Що нового'), onTap: () => Navigator.pop(sheet, true)),
      ]),
    );
    if (updates == true && mounted) await showWhatsNew(context, session.prefs, force: true);
  }

  @override
  Widget build(BuildContext context) {
    final center = mapOf(hub?['center']);
    final family = mapOf(hub?['family']);
    final families = session.modules?.contains('families') ?? true;
    final events = maps(center['events']);
    final quests = maps(center['quests']);
    final waiting = _waiting(center, family);
    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(tr('Мій центр'), back: true),
        for (final (i, block) in [
          _me(center),
          if (failed)
            MenuGroup(children: [
              MenuTile(icon: LucideIcons.refreshCw, label: tr('Не вдалося оновити'), hint: tr('Торкніться, щоб спробувати ще'), onTap: _load),
            ]),
          if (hub == null && !failed) const LinearProgressIndicator(),
          if (hub != null) _section(tr('Чекає на вас'), waiting.isEmpty ? [_calm()] : waiting),
          if (events.isNotEmpty)
            _section(tr('Найближчі події'), [for (final e in events) _event(e)], more: tr('Усі події'), onMore: () => _open('/events')),
          if (quests.isNotEmpty)
            _section(
              tr('Завдання дня'),
              [for (final q in quests) _quest(q)],
              more: '${quests.where((q) => q['done'] == true).length} / ${quests.length}',
              onMore: () => _open('/quests'),
            ),
          if (families && hub != null) _family(family),
          _shortcuts(),
          MenuGroup(children: [
            _plus(),
            ?_alerts(),
            MenuTile(icon: LucideIcons.info, label: tr('Про GameCon'), hint: tr('Версія {v}', {'v': whatsNewVersion}), chevron: true, onTap: _about),
          ]),
        ].indexed)
          Padding(padding: EdgeInsets.only(top: i == 0 ? 0 : 14), child: block),
      ],
    );
  }

  /// Хто я: рівень, досвід до наступного й нагорода за сьогоднішній вхід.
  Widget _me(Map<String, dynamic> center) {
    final me = session.me ?? const <String, dynamic>{};
    final level = mapOf(center['level']);
    final from = intOf(level['level_xp']), to = intOf(level['next_xp']), xp = intOf(level['xp']);
    final streak = intOf(center['streak']);
    final username = text(me['username']) ?? session.username;
    final title = text(level['title']);
    return Glass(
      onTap: () => context.go('/profile'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 56, frame: PlusMark.from(session.subscription.style)?.frame),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(me['name']) ?? '', style: display(18)),
              if (username != null) FitText('@$username', style: body(13, color: muted), wrap: false),
            ]),
          ),
          if (streak > 0) ...[
            const SizedBox(width: 8),
            Semantics(
              label: tr('Днів поспіль: {n}', {'n': streak}),
              excludeSemantics: true,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(LucideIcons.flame, size: 18, color: Color(0xFFFB923C)),
                const SizedBox(width: 4),
                Text('$streak', style: body(15, weight: FontWeight.w700)),
              ]),
            ),
          ],
        ]),
        if (level.isNotEmpty) ...[
          const SizedBox(height: 14),
          InkWell(
            onTap: () => _open('/level'),
            borderRadius: BorderRadius.circular(10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(
                  child: Text(
                    [tr('Рівень {n}', {'n': intOf(level['level'])}), ?title].join(' · '),
                    style: body(13.5, weight: FontWeight.w600),
                  ),
                ),
                const SizedBox(width: 8),
                Text('$xp / $to XP', style: body(12.5, color: muted)),
              ]),
              const SizedBox(height: 7),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: to > from ? ((xp - from) / (to - from)).clamp(0, 1).toDouble() : 1,
                  minHeight: 6,
                  color: primary,
                  backgroundColor: fg.withValues(alpha: .1),
                ),
              ),
            ]),
          ),
        ],
        if (center['reward'] == true) ...[
          const SizedBox(height: 14),
          PrimaryButton(
            label: tr('Забрати нагороду дня'),
            icon: LucideIcons.gift,
            busy: claiming == 'reward',
            onPressed: () => _claim('reward', '/rewards/claim'),
          ),
        ],
      ]),
    );
  }

  Widget _section(String title, List<Widget> rows, {String? more, VoidCallback? onMore}) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Row(children: [
        Expanded(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
            child: Semantics(header: true, child: Text(title, style: body(15, weight: FontWeight.w700))),
          ),
        ),
        if (more != null)
          InkWell(
            onTap: onMore,
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(10, 6, 4, 10),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Text(more, style: body(13, color: muted, weight: FontWeight.w600)),
                Icon(LucideIcons.chevronRight, size: 16, color: muted),
              ]),
            ),
          ),
      ]),
      MenuGroup(children: rows),
    ],
  );

  /// Лише те, де справді треба щось зробити.
  List<Widget> _waiting(Map<String, dynamic> center, Map<String, dynamic> family) {
    Widget row(IconData icon, String label, int count, String path, {String? hint}) => MenuTile(
      icon: icon,
      label: label,
      hint: hint,
      trailing: _Count(count),
      chevron: true,
      onTap: () => _open(path),
    );
    final slug = text(family['slug']);
    final low = intOf(family['low_stock']);
    return [
      if (intOf(center['messages']) case final n when n > 0) row(LucideIcons.messageCircle, tr('Непрочитані чати'), n, '/messages'),
      if (intOf(center['friend_requests']) case final n when n > 0) row(LucideIcons.userPlus, tr('Заявки в друзі'), n, '/friends'),
      if (intOf(center['notifications']) case final n when n > 0) row(LucideIcons.bell, tr('Нові сповіщення'), n, '/notifications'),
      for (final g in maps(center['leader']))
        row(LucideIcons.clipboardCheck, text(g['name']) ?? '', intOf(g['waiting']), '/leader', hint: tr('Заявки, звіти й виплати')),
      if (low > 0 && slug != null) row(LucideIcons.package, tr('На складі закінчується'), low, '/families/$slug', hint: text(family['name'])),
    ];
  }

  Widget _calm() => MenuTile(leading: MenuIcon(LucideIcons.circleCheck, color: green), label: tr('Усе переглянуто'), hint: tr('Нових справ немає'), onTap: null);

  Widget _event(Map<String, dynamic> e) {
    final at = text(e['starts_at']);
    final day = shortStamp(at), time = clock(at);
    return MenuTile(
      icon: e['going'] == true ? LucideIcons.calendarCheck : LucideIcons.calendarDays,
      label: text(e['title']) ?? '',
      hint: [day == time ? tr('Сьогодні о {time}', {'time': time}) : '$day, $time', ?text(e['where'])].join(' · '),
      chevron: true,
      onTap: () => _open(appPathFor(text(e['href']))),
    );
  }

  Widget _quest(Map<String, dynamic> q) {
    final key = text(q['key']) ?? '';
    final target = intOf(q['target'], 1);
    final claimed = q['claimed'] == true;
    final done = q['done'] == true;
    final link = questLinks[key];
    return MenuTile(
      leading: MenuIcon(claimed ? LucideIcons.circleCheck : questIcons[text(q['icon'])] ?? LucideIcons.target, color: claimed ? green : null),
      label: questTitles()[key] ?? text(q['title']) ?? '',
      hint: claimed ? tr('Отримано') : '${math.min(intOf(q['progress']), target)} / $target · +${intOf(q['xp'])} XP',
      trailing: done && !claimed
          ? PrimaryButton(
              label: tr('Забрати'),
              compact: true,
              expand: false,
              busy: claiming == key,
              onPressed: () => _claim(key, '/quests/$key/claim'),
            )
          : null,
      chevron: !done && link != null,
      onTap: done || link == null ? null : () => context.go(link),
    );
  }

  Widget _family(Map<String, dynamic> family) {
    final slug = text(family['slug']);
    if (slug == null) {
      return MenuGroup(children: [
        MenuTile(icon: LucideIcons.crown, label: tr('Сім’я'), hint: tr('Знайдіть сім’ю або створіть свою'), chevron: true, onTap: () => _open('/families')),
      ]);
    }
    return _section(
      text(family['name']) ?? tr('Сім’я'),
      [
        if (family['dossier'] is Map) RpDossier(data: mapOf(family['dossier']), onTap: () => _open('/families/$slug')),
        MenuTile(
          icon: LucideIcons.coins,
          label: tr('Казна'),
          trailing: Text(hryvniaShort(family['treasury']), style: body(15, weight: FontWeight.w700)),
          chevron: true,
          onTap: () => _open('/families/$slug'),
        ),
      ],
      more: tr('Відкрити'),
      onMore: () => _open('/families/$slug'),
    );
  }

  /// Особисті сторінки, до яких інакше треба йти через «Більше».
  Widget _shortcuts() {
    MenuEntry go(IconData icon, String label, String path) => (icon: icon, label: label, hint: null, onTap: () => _open(path));
    final modules = session.modules;
    final personal = {for (final item in personalLinks(modules, session.pluginOn)) item.path: item};
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
        child: Semantics(header: true, child: Text(tr('Швидкі переходи'), style: body(15, weight: FontWeight.w700))),
      ),
      Glass(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
        child: MenuGrid(items: [
          go(LucideIcons.qrCode, tr('Моя візитка'), '/my-card'),
          go(LucideIcons.scanLine, tr('Вхід за QR'), '/scan-login'),
          go(LucideIcons.bookmark, tr('Збережене'), '/saved'),
          for (final path in const ['/drafts', '/later', '/today', '/starred', '/archive'])
            if (personal[path] case final item?) go(item.icon, item.title, item.path),
          go(LucideIcons.settings, tr('Налаштування'), '/settings'),
        ]),
      ),
    ]);
  }

  Widget _plus() {
    final sub = session.subscription;
    final until = sub.proExpiresAt;
    final days = until == null ? 0 : math.max(0, until.difference(DateTime.now()).inHours ~/ 24 + 1);
    return MenuTile(
      leading: const SizedBox.square(dimension: 36, child: Center(child: LogoMark(size: 28))),
      label: 'GameCon+',
      hint: sub.isPro ? (until == null ? tr('Активний') : tr('Ще {n} дн.', {'n': '$days'})) : tr('Рамки, нік, теми й більше'),
      chevron: true,
      onTap: () => showProFeatures(context),
    );
  }

  /// Інформер тривог — лише для України (вирішує сервер).
  Widget? _alerts() {
    if (hub == null || session.me?['air_alerts'] != true) return null;
    final alerts = mapOf(hub?['alerts']);
    final count = intOf(alerts['active_count']);
    final region = mapOf(alerts['region']);
    final here = region['active'] == true;
    return MenuTile(
      icon: LucideIcons.siren,
      color: here ? dangerSoft : null,
      label: here ? tr('{name}: тривога', {'name': '${region['name']}'}) : count > 0 ? tr('Тривога в {n} обл.', {'n': '$count'}) : tr('Тривог немає'),
      hint: region.isEmpty ? tr('Оберіть свій регіон на мапі') : here ? null : tr('{name}: спокійно', {'name': '${region['name']}'}),
      chevron: true,
      onTap: () => _open('/alerts'),
    );
  }
}

class _Count extends StatelessWidget {
  const _Count(this.value);
  final int value;

  @override
  Widget build(BuildContext context) => Container(
    constraints: const BoxConstraints(minWidth: 26),
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(999)),
    child: Text(value > 99 ? '99+' : '$value', textAlign: TextAlign.center, style: body(13, weight: FontWeight.w700)),
  );
}
