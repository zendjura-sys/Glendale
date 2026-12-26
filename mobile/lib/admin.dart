import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

// Адмінка в застосунку: огляд, записи й система. Права й журнал — на сервері, ті самі, що й на сайті
// (routes/admin-app.php). Гроші, налаштування, ключі й видалення людей лишаються на сайті.

/// Причина для дії: `null` — передумали, порожній рядок — без пояснення.
Future<String?> askReason(BuildContext context, String title, {String? action, String? initial, bool required = false}) async {
  final reason = await askText(context, title, hint: required ? tr('Причина') : tr('Причина (необов’язково)'), action: action ?? 'Готово', initial: initial ?? '', maxLines: 3);
  if (reason != null && required && reason.trim().isEmpty) {
    if (context.mounted) toast(context, tr('Напишіть причину — її побачить людина.'), kind: ToastKind.error);
    return null;
  }
  return reason?.trim();
}

/// Число праворуч у рядку черги.
class CountPill extends StatelessWidget {
  const CountPill(this.value, {this.hot = false, super.key});
  final int value;
  final bool hot;

  @override
  Widget build(BuildContext context) => Container(
    constraints: const BoxConstraints(minWidth: 26),
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(color: hot ? const Color(0xFFDC2626) : raised, borderRadius: BorderRadius.circular(999)),
    child: Text(value > 99 ? '99+' : '$value', textAlign: TextAlign.center, style: body(13, color: hot ? Colors.white : null, weight: FontWeight.w700)),
  );
}

/// Посторінковий список адмінки: «Показати ще» догружає наступну сторінку.
mixin AdminPaged<T extends StatefulWidget> on State<T> {
  final rows = <Map<String, dynamic>>[];
  int page = 0, last = 1, total = 0;
  bool loading = false;
  Object? error;

  Api get api => AppScope.read(context).session.api;

  /// Адреса без номера сторінки й поле відповіді, де лежить список.
  String get listPath;
  String get listKey;
  int _run = 0;

  Future<void> load({bool more = false}) async {
    if (more && (loading || page >= last)) return;
    final run = ++_run;
    setState(() {
      loading = true;
      error = null;
    });
    final next = more ? page + 1 : 1;
    try {
      final data = await api.get(Api.site('$listPath${listPath.contains('?') ? '&' : '?'}page=$next'));
      if (!mounted || run != _run) return;
      final list = mapOf(data[listKey]);
      setState(() {
        if (!more) rows.clear();
        rows.addAll(maps(list['data']));
        page = intOf(list['current_page'], next);
        last = intOf(list['last_page'], 1);
        total = intOf(list['total']);
        received(data);
      });
    } catch (e) {
      if (mounted && run == _run) setState(() => error = e);
    } finally {
      if (mounted && run == _run) setState(() => loading = false);
    }
  }

  void received(Map<String, dynamic> data) {}

  /// Стан під списком: завантаження, помилка, порожньо або «Показати ще».
  List<Widget> tail({required IconData icon, required String empty}) => [
    if (loading && rows.isEmpty)
      const ListSkeleton(like: SkeletonLike.rows)
    else if (error != null && rows.isEmpty)
      EmptyState(icon: LucideIcons.wifiOff, title: tr('Не вдалося завантажити'), text: '$error', action: tr('Спробувати ще раз'), onAction: load)
    else if (rows.isEmpty)
      EmptyState(icon: icon, title: empty)
    else if (page < last) ...[
      const SizedBox(height: 4),
      Center(child: GhostButton(label: tr('Показати ще'), expand: false, onPressed: loading ? null : () => load(more: true))),
    ],
  ];
}

// ───────────────────────── Огляд ─────────────────────────

class AdminScreen extends StatelessWidget {
  const AdminScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'admin', like: SkeletonLike.stats,
      load: () => api.get(Api.site('/admin/overview')),
      builder: (d, reload) {
        final stats = mapOf(d['stats']);
        final waiting = maps(d['waiting']);
        final sections = d['sections'] is List ? (d['sections'] as List).cast<String>() : const <String>[];
        Future<void> go(String path) async {
          await context.push(path);
          if (context.mounted) await reload();
        }

        final entries = {
          'moderation': (LucideIcons.shieldAlert, tr('Модерація'), tr('Скарги, оскарження, фото, новачки')),
          'support': (LucideIcons.headset, tr('Підтримка'), tr('Звернення й відповіді')),
          'users': (LucideIcons.usersRound, tr('Люди'), tr('Пошук, блокування, ролі')),
          'verification': (LucideIcons.badgeCheck, tr('Верифікація'), tr('Заявки на позначку')),
          'posts': (LucideIcons.fileText, tr('Записи'), tr('Пошук, видалення, відновлення')),
          'system': (LucideIcons.activity, tr('Система'), tr('Помилки, черга задач, копії бази')),
        };
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Адмінка'), back: true),
            _Title(tr('Чекає рішення')),
            MenuGroup(children: [
              if (waiting.isEmpty)
                MenuTile(leading: MenuIcon(LucideIcons.circleCheck, color: green), label: tr('Черги порожні'), hint: tr('Нових справ немає'), onTap: null),
              for (final w in waiting)
                if (_queue(text(w['key'])) case final q?)
                  MenuTile(
                    leading: MenuIcon(q.$1, color: w['key'] == 'child_safety' ? dangerSoft : null),
                    label: q.$2,
                    trailing: CountPill(intOf(w['count']), hot: w['key'] == 'child_safety'),
                    chevron: true,
                    onTap: () => go(q.$3),
                  ),
            ]),
            if (stats.isNotEmpty) ...[
              const SizedBox(height: 14),
              _Title(tr('Сьогодні')),
              _Stats([
                (tr('Онлайн'), intOf(stats['online'])),
                (tr('Нових людей'), intOf(stats['users_today'])),
                (tr('Нових записів'), intOf(stats['posts_today'])),
                (tr('Усього людей'), intOf(stats['users'])),
                (tr('Активні за тиждень'), intOf(stats['active_week'])),
                (tr('Заблоковані'), intOf(stats['banned'])),
              ]),
            ],
            const SizedBox(height: 14),
            _Title(tr('Розділи')),
            MenuGroup(children: [
              for (final MapEntry(:key, :value) in entries.entries)
                if (sections.contains(key))
                  MenuTile(icon: value.$1, label: value.$2, hint: value.$3, chevron: true, onTap: () => go('/admin/$key')),
            ]),
            const SizedBox(height: 14),
            MenuGroup(children: [
              MenuTile(
                icon: LucideIcons.externalLink,
                label: tr('Повна адмінка на сайті'),
                hint: tr('Налаштування, дизайн, оплати, інтеграції'),
                chevron: true,
                onTap: () => launchUrl(Uri.parse('${Api.root}/admin'), mode: LaunchMode.externalApplication),
              ),
            ]),
          ],
        );
      },
    );
  }

  static (IconData, String, String)? _queue(String? key) => switch (key) {
    'child_safety' => (LucideIcons.siren, tr('Безпека дітей'), '/admin/moderation'),
    'reports' => (LucideIcons.flag, tr('Скарги'), '/admin/moderation'),
    'appeals' => (LucideIcons.scale, tr('Оскарження'), '/admin/moderation?tab=appeals'),
    'support' => (LucideIcons.headset, tr('Звернення без відповіді'), '/admin/support'),
    'verification' => (LucideIcons.badgeCheck, tr('Заявки на верифікацію'), '/admin/verification'),
    'errors' => (LucideIcons.bug, tr('Помилки сервера'), '/admin/system'),
    'app_errors' => (LucideIcons.smartphone, tr('Помилки застосунків'), '/admin/system'),
    _ => null,
  };
}

class _Title extends StatelessWidget {
  const _Title(this.label);
  final String label;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
    child: Semantics(header: true, child: Text(label, style: body(15, weight: FontWeight.w700))),
  );
}

/// Числа по три в ряд; з великим шрифтом — по два.
class _Stats extends StatelessWidget {
  const _Stats(this.items);
  final List<(String, int)> items;

  @override
  Widget build(BuildContext context) {
    final columns = MediaQuery.textScalerOf(context).scale(10) > 13 ? 2 : 3;
    return Glass(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
      child: Column(children: [
        for (var i = 0; i < items.length; i += columns) ...[
          if (i > 0) const SizedBox(height: 16),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (var j = i; j < i + columns; j++)
              Expanded(
                child: j >= items.length
                    ? const SizedBox.shrink()
                    : Column(children: [
                        FittedBox(fit: BoxFit.scaleDown, child: Text(compact(items[j].$2), style: display(20))),
                        const SizedBox(height: 2),
                        Text(items[j].$1, textAlign: TextAlign.center, style: body(12, color: muted)),
                      ]),
              ),
          ]),
        ],
      ]),
    );
  }
}

// ───────────────────────── Записи ─────────────────────────

class AdminPostsScreen extends StatefulWidget {
  const AdminPostsScreen({super.key});

  @override
  State<AdminPostsScreen> createState() => _AdminPostsScreenState();
}

class _AdminPostsScreenState extends SafeState<AdminPostsScreen> with AdminPaged {
  final search = TextEditingController();
  bool trashed = false;

  @override
  String get listKey => 'posts';
  @override
  String get listPath => '/admin/posts?q=${Uri.encodeQueryComponent(search.text.trim())}${trashed ? '&trashed=1' : ''}';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (page == 0 && !loading) WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? load() : null);
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> _remove(Map<String, dynamic> p) async {
    final ok = await confirm(
      context,
      trashed ? tr('Видалити назавжди?') : tr('Видалити запис?'),
      text: trashed ? tr('Відновити його вже не вийде.') : tr('Запис зникне зі стрічок. Його можна повернути з кошика.'),
      action: 'Видалити',
      danger: true,
    );
    if (!ok || !mounted) return;
    if (await attempt(context, () => api.delete(Api.site('/admin/posts/${p['id']}')))) await load();
  }

  @override
  Widget build(BuildContext context) => ScreenScroll(
    onRefresh: load,
    children: [
      PageTitle(tr('Записи'), subtitle: total > 0 ? tr('Знайдено: {n}', {'n': total}) : null, back: true),
      GcField(controller: search, label: tr('Текст або автор'), icon: LucideIcons.search, pill: true, dense: true, onSubmit: load),
      const SizedBox(height: 10),
      Segmented(
        options: [SegmentOption('all', tr('Опубліковані')), SegmentOption('trash', tr('Кошик'))],
        selected: trashed ? 'trash' : 'all',
        onSelect: (v) {
          trashed = v == 'trash';
          rows.clear();
          load();
        },
      ),
      const SizedBox(height: 12),
      for (final p in rows) ...[
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            UserTile(user: mapOf(p['author']), subtitle: shortStamp(p['created_at']), size: 40),
            const SizedBox(height: 8),
            Text(text(p['body']) ?? tr('Без тексту'), style: body(14.5)),
            const SizedBox(height: 6),
            Text(
              [
                tr('Вподобань: {n}', {'n': intOf(p['likes_count'])}),
                tr('Коментарів: {n}', {'n': intOf(p['comments_count'])}),
                if (intOf(p['attachments_count']) > 0) tr('Вкладень: {n}', {'n': intOf(p['attachments_count'])}),
              ].join(' · '),
              style: body(12.5, color: muted),
            ),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(
                child: trashed
                    ? GhostButton(
                        label: tr('Відновити'),
                        icon: LucideIcons.undo2,
                        compact: true,
                        onPressed: () async {
                          if (await attempt(context, () => api.post(Api.site('/admin/posts/${p['id']}/restore')))) await load();
                        },
                      )
                    : GhostButton(label: tr('Відкрити'), icon: LucideIcons.eye, compact: true, onPressed: () => context.push('/posts/${p['id']}')),
              ),
              const SizedBox(width: 10),
              Expanded(child: GhostButton(label: tr('Видалити'), icon: LucideIcons.trash2, color: dangerSoft, compact: true, onPressed: () => _remove(p))),
            ]),
          ]),
        ),
        const SizedBox(height: 10),
      ],
      ...tail(icon: LucideIcons.fileText, empty: trashed ? tr('Кошик порожній') : tr('Записів не знайдено')),
    ],
  );
}

// ───────────────────────── Система ─────────────────────────

class AdminSystemScreen extends StatefulWidget {
  const AdminSystemScreen({super.key});

  @override
  State<AdminSystemScreen> createState() => _AdminSystemScreenState();
}

class _AdminSystemScreenState extends SafeState<AdminSystemScreen> {
  bool backing = false;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'admin_system', like: SkeletonLike.rows,
      load: () => api.get(Api.site('/admin/system')),
      builder: (d, reload) {
        final errors = maps(d['log']);
        final queue = mapOf(d['queue']);
        final failed = maps(queue['failed']);
        final backups = maps(d['backups']);
        final stale = d['backup_stale'] == true;
        Future<void> act(String path) async {
          if (await attempt(context, () => api.post(Api.site(path)))) await reload();
        }

        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Система'), back: true),
            _Title(tr('Копія бази')),
            Glass(
              child: Row(children: [
                Icon(stale ? LucideIcons.triangleAlert : LucideIcons.databaseBackup, color: stale ? dangerSoft : green, size: 22),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(backups.isEmpty ? tr('Копій ще немає') : tr('Остання: {when}', {'when': ago(backups.first['created_at'])}), style: body(14.5, weight: FontWeight.w600)),
                    if (stale) Text(tr('Старша за дві доби — перевірте розклад'), style: body(12.5, color: muted)),
                  ]),
                ),
                const SizedBox(width: 10),
                GhostButton(
                  label: tr('Створити'),
                  compact: true,
                  expand: false,
                  onPressed: backing
                      ? null
                      : () async {
                          setState(() => backing = true);
                          await act('/admin/system/backups');
                          if (mounted) setState(() => backing = false);
                        },
                ),
              ]),
            ),
            const SizedBox(height: 14),
            _Title(tr('Черга задач')),
            MenuGroup(children: [
              MenuTile(icon: LucideIcons.listTodo, label: tr('Чекають'), trailing: CountPill(intOf(queue['pending'])), onTap: null),
              MenuTile(
                icon: LucideIcons.circleX,
                label: tr('Не виконалися'),
                hint: failed.isEmpty ? null : tr('Торкніться, щоб повторити всі'),
                trailing: CountPill(intOf(queue['failed_total'])),
                onTap: failed.isEmpty ? null : () => act('/admin/system/jobs/all/retry'),
              ),
              for (final j in failed.take(5))
                MenuTile(
                  icon: LucideIcons.rotateCw,
                  label: text(j['job']) ?? '',
                  hint: text(j['error']),
                  onTap: () => act('/admin/system/jobs/${j['uuid']}/retry'),
                ),
            ]),
            const SizedBox(height: 14),
            _Title(tr('Помилки сервера')),
            if (errors.isEmpty)
              QuietEmpty(icon: LucideIcons.circleCheck, text: tr('Відкритих помилок немає'))
            else ...[
              GhostButton(
                label: tr('Позначити всі вирішеними'),
                icon: LucideIcons.checkCheck,
                onPressed: () async {
                  if (await confirm(context, tr('Позначити всі вирішеними?'), text: tr('Якщо помилка повториться, вона з’явиться знову.'))) await act('/admin/system/errors/resolve-all');
                },
              ),
              const SizedBox(height: 10),
              for (final e in errors) ...[
                Glass(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      Expanded(child: Text((text(e['class']) ?? '').split(r'\').last, style: body(14, weight: FontWeight.w700))),
                      const SizedBox(width: 8),
                      CountPill(intOf(e['count'])),
                    ]),
                    const SizedBox(height: 4),
                    Text(text(e['message']) ?? '', maxLines: 4, overflow: TextOverflow.ellipsis, style: body(13.5)),
                    const SizedBox(height: 4),
                    Text(
                      ['${(text(e['file']) ?? '').split('/').last}:${e['line'] ?? ''}', ?text(e['url']), ago(_utc(e['last_seen_at']))].join(' · '),
                      style: body(12, color: muted),
                    ),
                    const SizedBox(height: 10),
                    GhostButton(label: tr('Вирішено'), icon: LucideIcons.check, compact: true, onPressed: () => act('/admin/system/errors/${e['id']}/resolve')),
                  ]),
                ),
                const SizedBox(height: 10),
              ],
            ],
          ],
        );
      },
    );
  }

  /// Час із таблиці помилок приходить без поясу — це UTC.
  static String? _utc(dynamic raw) {
    final value = text(raw);
    return value == null || value.contains('T') ? value : '${value.replaceFirst(' ', 'T')}Z';
  }
}
