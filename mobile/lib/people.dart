import 'core/safe_state.dart';
import 'core/theme/motion_tokens.dart';
import 'core/widgets/notched_card.dart';

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/widgets/arctic_glass/arctic_fit_text.dart';

import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'achievements.dart';
import 'playing.dart';
import 'phone.dart';
import 'platform.dart' show isAndroid;
import 'plus.dart';
import 'subscription.dart';
import 'teammates.dart' show whyLine;
import 'affiliation_badges.dart';
import 'api.dart';
import 'party_hub.dart';
import 'awards.dart';
import 'backgrounds.dart' show CoverVideo;
import 'characters.dart';
import 'creator.dart';
import 'feed.dart';
import 'posts.dart';
import 'state.dart';
import 'theme.dart';
import 'game_stats.dart';
import 'site_parity.dart';
import 'ui/header_capsule.dart';
import 'ui/lift_menu.dart';
import 'ui/shared_art.dart';
import 'widgets.dart';
import 'compatibility.dart';
import 'lookalike.dart';
import 'i18n.dart';
import 'profile_skins.dart';
import 'clip_showcase.dart';
import 'profile_preview.dart';
import 'profile_social.dart';
import 'extras.dart';
import 'skeletons.dart';
import 'recordings.dart';
import 'media_pick.dart';
import 'reports.dart';
import 'ui/big_text.dart';

// ───────────────────────── Дружба ─────────────────────────

/// Кнопка дружби з тими самими станами, що на сайті: Додати / Заявку надіслано / Прийняти / У друзях.
class FriendAction extends StatefulWidget {
  const FriendAction({required this.username, required this.relation, this.compact = false, this.listMode = false, this.expand = false, this.user, this.onChanged, super.key});
  final String username;

  /// Картка друга зі списку: відкриває меню з нотаткою, а не одразу видалення.
  final Map<String, dynamic>? user;
  final String relation;
  final bool compact;
  final bool listMode;
  final bool expand;
  final ValueChanged<String>? onChanged;

  @override
  State<FriendAction> createState() => _FriendActionState();
}

class _FriendActionState extends SafeState<FriendAction> {
  late String relation = widget.relation;
  bool busy = false;

  @override
  void didUpdateWidget(FriendAction oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.relation != widget.relation) relation = widget.relation;
  }

  /// Оптимістично: кнопка одразу показує очікуваний стан, сервер підтверджує
  /// або виправляє його; при помилці стан повертається.
  Future<void> _run(Future<Map<String, dynamic>> Function(Api api) action, {String? expect}) async {
    if (busy) return;
    final session = AppScope.read(context).session;
    final before = relation;
    Haptics.select();
    setState(() {
      busy = true;
      if (expect != null) relation = expect;
    });
    try {
      final result = await action(session.api);
      final next = text(result['relation']) ?? relation;
      if (mounted) setState(() => relation = next);
      if (mounted) widget.onChanged?.call(next);
      unawaited(session.refreshCounters());
    } catch (e) {
      if (mounted) {
        setState(() => relation = before);
        toast(context, e);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _friendMenu() async {
    final user = widget.user;
    if (user != null) {
      final choice = await showGcSheet<String>(
        context,
        title: text(user['name']),
        builder: (sheet) => Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
          child: SheetActions(children: [
            SheetAction(icon: LucideIcons.tag, label: tr('Нотатка й список'), onTap: () => Navigator.pop(sheet, 'mark')),
            SheetAction(icon: LucideIcons.userRoundMinus, label: tr('Видалити з друзів'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'remove')),
          ]),
        ),
      );
      if (choice == null || !mounted) return;
      if (choice == 'mark') {
        final saved = await showGcSheet<bool>(context, title: tr('Нотатка й список'), subtitle: tr('Бачите лише ви.'), builder: (_) => _FriendMarkForm(user: user));
        if (saved == true && mounted) widget.onChanged?.call(relation);
        return;
      }
    }
    final remove = await confirm(context, tr('Видалити з друзів?'), action: tr('Видалити'), danger: true);
    if (remove && mounted) await _run((api) => api.delete('/api/v1/friends/${widget.username}'), expect: 'none');
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.username;
    final compactSize = widget.compact;
    if (relation == 'self') return const SizedBox.shrink();
    return switch (relation) {
      'friends' when widget.listMode => RoundIcon(
        icon: LucideIcons.ellipsisVertical,
        tooltip: tr('Керувати дружбою'),
        onTap: busy ? null : _friendMenu,
      ),
      'friends' => GhostButton(label: tr('У друзях'), icon: LucideIcons.userRoundCheck, compact: compactSize, expand: widget.expand, onPressed: busy ? null : _friendMenu),
      'outgoing' => GhostButton(
        label: widget.listMode ? tr('Скасувати') : tr('Заявку надіслано'),
        icon: widget.listMode ? LucideIcons.x : LucideIcons.clock,
        compact: compactSize,
        expand: widget.expand,
        color: muted,
        onPressed: busy ? null : () => _run((api) => api.delete('/api/v1/friends/$user'), expect: 'none'),
      ),
      'incoming' => PrimaryButton(
        label: tr('Прийняти'),
        icon: LucideIcons.userRoundPlus,
        compact: compactSize,
        expand: widget.expand,
        busy: busy,
        onPressed: () => _run((api) => api.post('/api/v1/friends/$user/accept'), expect: 'friends'),
      ),
      _ => PrimaryButton(
        label: tr('Додати'),
        icon: LucideIcons.userRoundPlus,
        compact: compactSize,
        expand: widget.expand,
        busy: busy,
        onPressed: () => _run((api) => api.post('/api/v1/friends/$user'), expect: 'outgoing'),
      ),
    };
  }
}

/// Картка людини в сітці (друзі, пошук людей).
/// Списки друзів — ті самі, що на сайті; «Кіно» в застосунку немає, тож лише показуємо, якщо вибрано там.
Map<String, String> get friendLists => {'raid': tr('Рейд'), 'work': tr('Робота')};

/// Своє ім’я для друга, приватна нотатка й список.
class _FriendMarkForm extends StatefulWidget {
  const _FriendMarkForm({required this.user});
  final Map<String, dynamic> user;

  @override
  State<_FriendMarkForm> createState() => _FriendMarkFormState();
}

class _FriendMarkFormState extends SafeState<_FriendMarkForm> {
  late final nickname = TextEditingController(text: text(widget.user['alias']) ?? '');
  late final note = TextEditingController(text: text(widget.user['note']) ?? '');
  late String list = text(widget.user['list']) ?? '';
  bool busy = false;

  @override
  void dispose() {
    nickname.dispose();
    note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    final ok = await attempt(
      context,
      () => AppScope.read(context).session.api.put(Api.site('/friends/${widget.user['username']}/mark'), {
        'nickname': nickname.text.trim(),
        'note': note.text.trim(),
        'list': list.isEmpty ? null : list,
      }),
      success: tr('Збережено.'),
    );
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          LabeledField(label: tr('Своє ім’я'), child: GcField(controller: nickname, label: text(widget.user['name']) ?? '')),
          LabeledField(label: tr('Нотатка лише для вас'), child: GcField(controller: note, label: tr('Наприклад, де познайомилися'), minLines: 2, maxLines: 4)),
          LabeledField(
            label: tr('Список'),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              SelectPill(label: tr('Без списку'), selected: list.isEmpty, onTap: () => setState(() => list = '')),
              for (final e in friendLists.entries) SelectPill(label: e.value, selected: list == e.key, onTap: () => setState(() => list = e.key)),
            ]),
          ),
          PrimaryButton(label: tr('Зберегти'), icon: LucideIcons.check, busy: busy, onPressed: _save),
        ]),
      );
}

class PersonCard extends StatelessWidget {
  const PersonCard({required this.user, this.onChanged, super.key});
  final Map<String, dynamic> user;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final name = text(user['name']) ?? tr('Гравець');
    final mutual = intOf(user['mutual']);
    final subtitle = mutual > 0 ? '$mutual ${plural(mutual, 'спільний друг', 'спільні друзі', 'спільних друзів')}' : (text(user['city']) ?? '@${user['username']}');
    return Glass(
      padding: const EdgeInsets.fromLTRB(10, 14, 10, 12),
      onTap: () => context.push('/u/${user['username']}'),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SharedArt(tag: 'u:${user['username']}', child: Avatar(url: text(user['avatar_url']), name: name, size: 56, online: user['is_online'] == true)),
          const SizedBox(height: 8),
          FitText(
            name,
            style: body(13, weight: FontWeight.w700),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 2),
          FitText(subtitle, style: body(11, color: muted)),
          const SizedBox(height: 8),
          FriendAction(username: '${user['username']}', relation: text(user['relation']) ?? 'none', compact: true, onChanged: onChanged),
        ],
      ),
    );
  }
}

/// Компактна строка друга — еталон списку «Друзі».
class FriendListRow extends StatelessWidget {
  const FriendListRow({required this.user, this.onChanged, super.key});
  final Map<String, dynamic> user;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final name = text(user['alias']) ?? text(user['name']) ?? text(user['first_name']) ?? tr('Гравець');
    final note = text(user['note']);
    final mutual = intOf(user['mutual']);
    final playing = text(mapOf(user['playing'])['label']);
    final subtitle = playing ?? note ?? (mutual > 0 ? '$mutual ${plural(mutual, 'спільний друг', 'спільні друзі', 'спільних друзів')}' : (text(user['city']) ?? '@${user['username']}'));
    final relation = text(user['relation']) ?? 'none';
    final here = user['zone'] == 'playing' || user['zone'] == 'online';
    final canCall = relation == 'friends' && here && (AppScope.of(context).session.modules?.contains('party') ?? false);
    return RepaintBoundary(
      child: Builder(builder: (card) => Glass(
      onLongPress: () => _menu(context, card, name, relation),
      padding: const EdgeInsets.fromLTRB(10, 8, 8, 8),
      child: Row(
        children: [
          GestureDetector(
            onTap: () => context.push('/u/${user['username']}'),
            child: SharedArt(tag: 'u:${user['username']}', child: Avatar(url: text(user['avatar_url']), name: name, size: 48, online: user['is_online'] == true)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: GestureDetector(
              onTap: () => context.push('/u/${user['username']}'),
              behavior: HitTestBehavior.opaque,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FitText(name, style: body(15, weight: FontWeight.w700)),
                  const SizedBox(height: 2),
                  FitText(subtitle, style: body(12.5, color: playing != null ? green : muted)),
                ],
              ),
            ),
          ),
          if (canCall) ...[
            _CallFriend(key: ValueKey('call-${user['id']}'), username: '${user['username']}'),
            const SizedBox(width: 4),
          ],
          if (relation != 'incoming') ...[
            RoundIcon(
              icon: LucideIcons.messageCircle,
              size: 40,
              onTap: () => _write(context),
              tooltip: tr('Написати'),
            ),
            const SizedBox(width: 4),
          ],
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 122),
            child: FriendAction(username: '${user['username']}', user: user, relation: relation, compact: true, listMode: true, onChanged: onChanged),
          ),
        ],
      ),
      )),
    );
  }

  Future<void> _write(BuildContext context) async {
    try {
      final chat = await AppScope.read(context).session.api.post('/api/v1/messages/with/${user['username']}');
      if (context.mounted) context.push('/messages/${chat['id']}');
    } catch (e) {
      if (context.mounted) toast(context, e);
    }
  }

  /// Довге натискання: усе про людину поруч із її карткою.
  Future<void> _menu(BuildContext context, BuildContext? card, String name, String relation) async {
    final friends = relation == 'friends';
    final choice = await showCardMenu<String>(context, card: card, framed: true, title: name, builder: (menu) {
      SheetAction action(IconData icon, String label, String key, {Color? color}) => SheetAction(icon: icon, label: label, color: color, onTap: () => Navigator.pop(menu, key));
      return Padding(
        padding: cardMenuPadding(menu),
        child: SheetActions(children: [
          action(LucideIcons.userRound, tr('Відкрити профіль'), 'open'),
          if (relation != 'incoming') action(LucideIcons.messageCircle, tr('Написати'), 'write'),
          if (friends) action(LucideIcons.tag, tr('Нотатка й список'), 'mark'),
          if (friends) action(LucideIcons.userRoundMinus, tr('Видалити з друзів'), 'remove', color: dangerSoft),
        ]),
      );
    });
    if (choice == null || !context.mounted) return;
    switch (choice) {
      case 'open':
        await context.push('/u/${user['username']}');
      case 'write':
        await _write(context);
      case 'mark':
        final saved = await showGcSheet<bool>(context, title: tr('Нотатка й список'), subtitle: tr('Бачите лише ви.'), builder: (_) => _FriendMarkForm(user: user));
        if (saved == true) onChanged?.call(relation);
      case 'remove':
        if (!await confirm(context, tr('Видалити з друзів?'), action: tr('Видалити'), danger: true) || !context.mounted) return;
        if (await attempt(context, () => AppScope.read(context).session.api.delete('/api/v1/friends/${user['username']}'))) onChanged?.call('none');
    }
  }
}

/// «Покликати» — запрошення в паті одним дотиком; далі кнопка веде в це паті.
class _CallFriend extends StatefulWidget {
  const _CallFriend({required this.username, super.key});
  final String username;

  @override
  State<_CallFriend> createState() => _CallFriendState();
}

class _CallFriendState extends SafeState<_CallFriend> {
  bool busy = false;
  int? party;

  Future<void> _call() async {
    if (party != null) {
      context.push('/party/$party');
      return;
    }
    setState(() => busy = true);
    try {
      final r = await AppScope.read(context).session.api.post(Api.site('/friends/${widget.username}/call'));
      if (!mounted) return;
      toast(context, text(r['message']) ?? tr('Запрошення надіслано.'));
      setState(() => party = intOf(r['party_id']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => RoundIcon(
        icon: party != null ? LucideIcons.check : LucideIcons.swords,
        size: 40,
        onTap: busy ? null : _call,
        tooltip: party != null ? tr('До паті') : tr('Покликати'),
      );
}

/// Дві колонки карток без вкладеного скролу.
class TwoColumns extends StatelessWidget {
  const TwoColumns({required this.children, super.key});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i += 2) {
      rows.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          // Без IntrinsicHeight: у картках є LayoutBuilder (FitText), а він не вміє віддавати власну висоту
          // наперед — розкладка ламалась і кнопка внизу обрізалась. Картки однакової будови й так рівні.
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: children[i]),
              const SizedBox(width: 10),
              Expanded(child: i + 1 < children.length ? children[i + 1] : const SizedBox.shrink()),
            ],
          ),
        ),
      );
    }
    return Column(children: rows);
  }
}

// ───────────────────────── Друзі ─────────────────────────

/// Заголовок секції: хто грає, хто в мережі, решта.
class _ZoneTitle extends StatelessWidget {
  const _ZoneTitle({required this.zone, required this.counts});
  final String zone;
  final Map<String, dynamic> counts;

  @override
  Widget build(BuildContext context) {
    final playing = intOf(counts['playing']);
    final online = intOf(counts['online']);
    final (label, count) = switch (zone) {
      'playing' => (tr('Грають зараз'), playing),
      'online' => (tr('У мережі'), online - playing),
      _ => (tr('Не в мережі'), intOf(counts['all']) - online),
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
      child: Row(children: [
        Semantics(header: true, child: Text(label, style: body(14, weight: FontWeight.w700))),
        const SizedBox(width: 8),
        Text('$count', style: body(14, color: muted)),
      ]),
    );
  }
}

class FriendsScreen extends StatefulWidget {
  const FriendsScreen({this.tab = 'all', super.key});
  final String tab;

  @override
  State<FriendsScreen> createState() => _FriendsScreenState();
}

class _FriendsScreenState extends SafeState<FriendsScreen> {
  late String tab = widget.tab;
  final query = TextEditingController();
  final users = <Map<String, dynamic>>[];
  Map<String, dynamic> counts = {};
  List<Map<String, dynamic>> suggestions = [];
  int generation = 0;
  int page = 0;
  bool more = false;
  bool loading = true;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _load(reset: true);
      _suggest();
    });
  }

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Api get api => AppScope.read(context).session.api;

  void _filter(String value, {bool typing = false}) {
    debounce?.cancel();
    generation++;
    setState(() {
      tab = value;
      users.clear();
      loading = true;
      more = false;
    });
    if (typing) {
      debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
    } else {
      _load(reset: true);
    }
  }

  Future<void> _load({bool reset = false}) async {
    if (!mounted || (!reset && loading)) return;
    debounce?.cancel();
    final current = ++generation;
    setState(() => loading = true);
    final search = query.text.trim().replaceFirst(RegExp(r'^@'), '');
    try {
      final data = await api.get('/api/v1/friends?tab=$tab&page=${reset ? 1 : page + 1}&q=${Uri.encodeQueryComponent(search)}');
      if (!mounted || current != generation) return;
      final listing = Listing.parse(data['users']);
      setState(() {
        if (reset) users.clear();
        users.addAll(listing.items);
        counts = mapOf(data['counts']);
        page = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted && current == generation) toast(context, e);
    } finally {
      if (mounted && current == generation) setState(() => loading = false);
    }
  }

  Future<void> _suggest() async {
    try {
      final data = await api.get('/api/v1/feed?tab=friends&page=1');
      if (mounted) setState(() => suggestions = maps(data['suggestions']));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final empty = switch (tab) {
      'online' => (tr('Зараз ніхто не в мережі'), LucideIcons.radioOff),
      'requests' => (tr('Нових заявок немає'), LucideIcons.inbox),
      'outgoing' => (tr('Ви нікому не надсилали заявок'), LucideIcons.send),
      _ => (tr('У вас поки немає друзів'), LucideIcons.usersRound),
    };
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        PageTitle(tr('Друзі'), trailing: RoundIcon(
          icon: LucideIcons.userRoundSearch,
          tooltip: tr('Знайти людей'),
          onTap: () => context.push('/people'),
        )),
        GcField(
          controller: query,
          label: tr('Пошук за іменем або @ніком'),
          icon: LucideIcons.search,
          dense: true,
          pill: true,
          onChanged: (_) => _filter(tab, typing: true),
        ),
        const SizedBox(height: 12),
        Segmented(
          scroll: true,
          compact: true,
          options: [
            SegmentOption('all', tr('Усі'), count: counts['all']),
            SegmentOption('online', tr('Онлайн'), count: counts['online']),
            SegmentOption('requests', tr('Заявки'), count: counts['requests']),
            SegmentOption('outgoing', tr('Надіслані'), count: counts['outgoing']),
          ],
          selected: tab,
          onSelect: (value) {
            if (value != tab) _filter(value);
          },
        ),
        const SizedBox(height: 12),
        if (loading && users.isEmpty)
          const ListSkeleton(id: 'friends', like: SkeletonLike.friends)
        else if (users.isEmpty)
          ...[EmptyState(
            icon: empty.$2,
            title: query.text.trim().isEmpty ? empty.$1 : tr('Нікого не знайдено'),
            text: tab == 'all' ? tr('Знайдіть знайомих гравців через пошук людей.') : null,
            action: tab == 'all' ? tr('Знайти людей') : null,
            actionIcon: LucideIcons.userRoundSearch,
            onAction: () => context.push('/people'),
          ), const SizedBox(height: 12)]
        else ...[
          Swap(
            id: tab,
            child: Column(
              children: [
                for (var i = 0; i < users.length; i++) ...[
                  // Секції — лише в повному списку без пошуку.
                  if (tab == 'all' && query.text.trim().isEmpty && users[i]['zone'] != null && (i == 0 || users[i - 1]['zone'] != users[i]['zone']))
                    _ZoneTitle(zone: '${users[i]['zone']}', counts: counts),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: FriendListRow(key: ValueKey('friend-${users[i]['id']}'), user: users[i], onChanged: (_) => _load(reset: true)),
                  ),
                  if (users[i]['lookalike'] is Map)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: LookalikeNotice(lookalike: mapOf(users[i]['lookalike']), username: '${users[i]['username']}', name: text(users[i]['name']) ?? ''),
                    ),
                ],
                LoadMore(more: more && !loading, onMore: _load, like: SkeletonLike.friends),
              ],
            ),
          ),
        ],
        if (tab == 'all' && query.text.trim().isEmpty) ...[
          const SteamImportCard(),
          const SizedBox(height: 4),
          NotchedCard(
            title: NotchTitle(tr('Можливо, ви знайомі'), icon: LucideIcons.sparkles),
            actions: [NotchAction(tr('Усі'), onTap: () => context.push('/people'))],
            badge: NotchBadge(tr('Люди')),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (suggestions.isEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(tr('Радимо лише тих, з ким є щось спільне. Додайте свої ігри.'), style: body(13, color: muted)),
                  )
                else
                  for (final user in suggestions)
                    UserTile(
                      user: user,
                      subtitle: whyLine(user),
                      trailing: FriendAction(username: '${user['username']}', relation: 'none', compact: true),
                    ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

// ───────────────────────── Пошук людей ─────────────────────────

class PeopleScreen extends StatefulWidget {
  const PeopleScreen({this.initial = '', super.key});
  final String initial;

  @override
  State<PeopleScreen> createState() => _PeopleScreenState();
}

class _PeopleScreenState extends SafeState<PeopleScreen> {
  late final query = TextEditingController(text: widget.initial);
  final city = TextEditingController();
  final country = TextEditingController();
  final language = TextEditingController();
  final game = TextEditingController();
  Map<String, dynamic>? saved;
  bool filters = false;
  String gender = '';
  bool online = false;
  final users = <Map<String, dynamic>>[];
  int total = 0;
  int page = 0;
  bool more = false;
  bool loading = true;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load(reset: true));
  }

  @override
  void dispose() {
    for (final c in [query, city, country, language, game]) {
      c.dispose();
    }
    debounce?.cancel();
    super.dispose();
  }

  void _later() {
    debounce?.cancel();
    debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
  }

  Map<String, dynamic> _form() => {
        'q': query.text.trim(),
        'city': city.text.trim(),
        'country': country.text.trim(),
        'language': language.text.trim().toLowerCase(),
        'game': game.text.trim(),
        'gender': gender,
        'online': online,
      };

  Future<void> _saveSearch() async {
    if (await attempt(context, () => AppScope.read(context).session.api.post(Api.site('/people/saved'), _form()), success: tr('Запит збережено.')) && mounted) {
      setState(() => saved = _form());
    }
  }

  void _applySaved() {
    final s = saved!;
    query.text = text(s['q']) ?? '';
    city.text = text(s['city']) ?? '';
    country.text = text(s['country']) ?? '';
    language.text = text(s['language']) ?? '';
    game.text = text(s['game']) ?? '';
    setState(() {
      gender = text(s['gender']) ?? '';
      online = s['online'] == true;
      filters = filters || country.text.isNotEmpty || language.text.isNotEmpty || game.text.isNotEmpty;
    });
    _load(reset: true);
  }

  Future<void> _load({bool reset = false}) async {
    final api = AppScope.read(context).session.api;
    if (reset) {
      setState(() => loading = true);
      page = 0;
    }
    final params = Uri(queryParameters: {
      for (final e in _form().entries)
        if ('${e.value}'.isNotEmpty && e.value != false) e.key: e.value == true ? '1' : '${e.value}',
      'page': '${page + 1}',
    }).query;
    try {
      final data = await api.get(Api.site('/people?$params'));
      final listing = Listing.parse(data['users']);
      if (!mounted) return;
      setState(() {
        if (reset) users.clear();
        users.addAll(listing.items);
        saved = data['saved'] is Map ? mapOf(data['saved']) : null;
        total = listing.total;
        page = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        HeroCard(
          title: tr('Знайдіть'),
          accent: tr('своїх'),
          after: tr('людей'),
          text: loading && users.isEmpty ? tr('Шукаємо…') : tr('{total} {v} за вашим запитом', {'total': total, 'v': plural(total, 'людина', 'людини', 'людей')}),
          children: [
            GcField(controller: query, label: tr('Ім’я, прізвище або нік'), icon: LucideIcons.search, dense: true, onChanged: (_) => _later()),
            SizedBox(height: 10),
            GcField(controller: city, label: tr('Місто'), icon: LucideIcons.mapPin, dense: true, onChanged: (_) => _later()),
            SizedBox(height: 10),
            Segmented(
              options: [SegmentOption('', tr('Усі')), SegmentOption('male', tr('Чоловіки')), SegmentOption('female', tr('Жінки'))],
              selected: gender,
              onSelect: (value) {
                setState(() => gender = value);
                _load(reset: true);
              },
            ),
            const SizedBox(height: 10),
            Material(
              color: fg.withValues(alpha: 0.04),
              borderRadius: BorderRadius.circular(14),
              child: SwitchListTile(
                value: online,
                dense: true,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                secondary: Icon(LucideIcons.radio, color: muted, size: 20),
                title: Text(tr('Зараз онлайн'), style: body(14, color: soft)),
                onChanged: (value) {
                  setState(() => online = value);
                  _load(reset: true);
                },
              ),
            ),
            if (AppScope.read(context).session.pluginOn('people_filters')) ...[
              const SizedBox(height: 10),
              if (!filters)
                GhostButton(label: tr('Більше фільтрів'), icon: LucideIcons.slidersHorizontal, compact: true, onPressed: () => setState(() => filters = true))
              else ...[
                GcField(controller: game, label: tr('Гра'), icon: LucideIcons.gamepad2, dense: true, onChanged: (_) => _later()),
                const SizedBox(height: 10),
                GcField(controller: country, label: tr('Країна'), icon: LucideIcons.globe, dense: true, onChanged: (_) => _later()),
                const SizedBox(height: 10),
                GcField(controller: language, label: tr('Мова, напр. uk'), icon: LucideIcons.languages, dense: true, onChanged: (_) => _later()),
              ],
            ],
            if (AppScope.read(context).session.pluginOn('saved_search')) ...[
              const SizedBox(height: 10),
              Row(children: [
                Expanded(child: GhostButton(label: tr('Зберегти запит'), icon: LucideIcons.bookmark, compact: true, onPressed: _saveSearch)),
                if (saved != null) ...[
                  const SizedBox(width: 8),
                  Expanded(child: GhostButton(label: tr('Мій запит'), icon: LucideIcons.history, compact: true, onPressed: _applySaved)),
                ],
              ]),
            ],
          ],
        ),
        const SizedBox(height: 12),
        if (loading && users.isEmpty)
          const ListSkeleton(id: 'people', like: SkeletonLike.persons)
        else if (users.isEmpty)
          EmptyState(icon: LucideIcons.userRoundSearch, title: tr('Нікого не знайдено'), text: tr('Спробуйте змінити запит або фільтри.'))
        else ...[
          TwoColumns(
            children: [for (final user in users) PersonCard(key: ValueKey('person-${user['id']}'), user: user)],
          ),
          LoadMore(more: more && !loading, onMore: _load, like: SkeletonLike.persons),
        ],
      ],
    );
  }
}

// ───────────────────────── Профіль ─────────────────────────

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({this.username, super.key});

  /// `null` — власна сторінка.
  final String? username;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends SafeState<ProfileScreen> {
  // У перегляді «Як мене бачать» кнопки не працюють, тож одразу показуємо всі блоки.
  late bool allBlocks = PreviewAs.on(context);
  Map<String, dynamic>? page;
  Object? error;
  late PostPager pager;
  bool uploading = false;
  Session? _session;
  int _generation = 0;
  final _owner = Object();

  @override
  void dispose() {
    _session?.releasePageSkin(_owner);
    super.dispose();
  }


  String get name => widget.username ?? AppScope.read(context).session.username ?? '';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      pager = PostPager((p) => AppScope.read(context).session.api.get(PreviewAs.of(context, '/api/v1/users/$name?page=$p')));
      _load();
    });
  }

  @override
  void didUpdateWidget(ProfileScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.username != widget.username) {
      _session?.releasePageSkin(_owner);
      pager = PostPager((p) => AppScope.read(context).session.api.get(PreviewAs.of(context, '/api/v1/users/$name?page=$p')));
      setState(() => page = null);
      _load();
    }
  }

  Future<void> _load() async {
    final session = AppScope.read(context).session;
    _session = session;
    final epoch = session.shellEpoch;
    final generation = ++_generation;
    final api = session.api;
    final path = widget.username == null ? '/profile' : '/u/$name';
    final address = PreviewAs.of(context, Api.site('/u/$name'));
    bool current() => mounted && generation == _generation && session.shellEpoch == epoch;
    void apply(Map<String, dynamic> data) {
      if (!current()) return;
      session.setPageSkin(_owner, path, absolute(mapOf(data['profile'])['skin_image']));
      setState(() {
        page = data;
        error = null;
      });
    }
    try {
      // Записи вантажаться окремо: повільна стрічка не тримає й не ламає сам профіль.
      unawaited(
        pager.reset().then((_) {
          if (current()) setState(() {});
        }, onError: (_) {}),
      );
      // Спершу швидко — без повільних блоків (сетап, досягнення, Steam…), потім повна версія у фоні.
      final profile = await api.get(address, headers: {'X-Bridge-Lite': '1'});
      if (!current()) return;
      apply(profile);
      unawaited(api.get(address).then(apply, onError: (_) {}));
    } catch (e) {
      if (current()) setState(() => error = e);
    }
  }

  Future<void> _more() async {
    try {
      if (await pager.next() && mounted) setState(() {});
    } catch (_) {}
  }

  Future<void> _upload(String field) async {
    final picked = await MediaPick.image(imageQuality: 90, maxWidth: field == 'cover' ? 2400 : 1200);
    if (picked == null || !mounted) return;
    final session = AppScope.read(context).session;
    setState(() => uploading = true);
    try {
      final file = await http.MultipartFile.fromPath(field, picked.path, filename: picked.name);
      await session.api.upload(Api.site(field == 'cover' ? '/me/cover' : '/me/avatar'), {}, [file]);
      await session.refreshMe();
      await _load();
      if (mounted) toast(context, field == 'cover' ? tr('Обкладинку оновлено.') : tr('Фото профілю оновлено.'));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => uploading = false);
    }
  }

  /// GameCon+: коротке відео замість обкладинки (MP4 або WebM до 15 МБ).
  Future<void> _uploadVideo() async {
    final picked = await MediaPick.video(maxDuration: const Duration(seconds: 30));
    if (picked == null || !mounted) return;
    final api = AppScope.read(context).session.api;
    setState(() => uploading = true);
    final ok = await attempt(context, () async {
      if (await picked.length() > 15 * 1024 * 1024) throw tr('Відео завелике: до 15 МБ.');
      return api.upload(Api.site('/me/cover-video'), {}, [await http.MultipartFile.fromPath('video', picked.path, filename: picked.name)]);
    }, success: tr('Відеообкладинку встановлено.'));
    if (ok) await _load();
    if (mounted) setState(() => uploading = false);
  }

  Future<void> _profileMenu(bool skin) async {
    final session = AppScope.read(context).session;
    final hasVideo = text(mapOf(page?['profile'])['cover_video_url']) != null;
    final canVideo = session.pluginOn('plus_video_cover') && PlusMark.of(page?['profile']) != null;
    final choice = await showGcSheet<String>(
      context,
      title: tr('Мій профіль'),
      builder: (sheet) {
        Widget action(IconData icon, String label, String route) =>
            SheetAction(icon: icon, label: label, onTap: () => Navigator.pop(sheet, route));
        return Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
          child: SheetActions(children: [
            action(LucideIcons.pencil, tr('Редагувати профіль'), '/profile/edit'),
            if (session.pluginOn('profile_preview')) action(LucideIcons.eye, tr('Як мене бачать'), '/profile/preview'),
            action(LucideIcons.settings, tr('Налаштування'), '/settings'),
            if (!skin && !uploading) action(LucideIcons.camera, tr('Змінити обкладинку'), 'cover'),
            if (canVideo && !uploading) action(LucideIcons.video, hasVideo ? tr('Інше відео на обкладинку') : tr('Відеообкладинка'), 'video'),
            if (hasVideo) action(LucideIcons.videoOff, tr('Прибрати відео з обкладинки'), 'video-off'),
          ]),
        );
      },
    );
    if (!mounted || choice == null) return;
    if (choice == 'cover') return _upload('cover');
    if (choice == 'video') return _uploadVideo();
    if (choice == 'video-off') {
      if (await attempt(context, () => session.api.delete(Api.site('/me/cover-video')))) await _load();
      return;
    }
    await context.push(choice);
    if (mounted) await _load();
  }

  Future<void> _avatarMenu(bool hasAvatar) async {
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
            SheetAction(icon: LucideIcons.camera, label: tr('Завантажити нове фото'), onTap: () => Navigator.pop(sheet, 'upload')),
            if (hasAvatar) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити фото'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
          ],
        ),
      ),
    );
    if (!mounted) return;
    if (choice == 'upload') return _upload('avatar');
    if (choice == 'delete') {
      final session = AppScope.read(context).session;
      if (await attempt(context, () => session.api.delete(Api.site('/me/avatar')))) {
        await session.refreshMe();
        await _load();
      }
    }
  }

  Future<void> _message() async {
    final api = AppScope.read(context).session.api;
    try {
      final chat = await api.post('/api/v1/messages/with/$name');
      if (mounted) context.push('/messages/${chat['id']}');
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) => ArtLanding(key: ValueKey('art-$name'), tag: 'u:$name', builder: _page);

  static Widget _same(Widget? child) => child!;

  static bool _compactHeader(BuildContext context) => MediaQuery.sizeOf(context).width < 360 || MediaQuery.textScalerOf(context).scale(16) > 19;

  Widget _page(BuildContext context, Widget Function(Widget? child)? art) {
    if (error != null && page == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: EmptyState(icon: LucideIcons.userRoundX, title: tr('Профіль недоступний'), text: '$error', action: tr('Спробувати ще раз'), onAction: _load),
        ),
      );
    }
    final data = page;
    if (data == null && art != null) {
      final compact = _compactHeader(context);
      return ScreenScroll(belowHeader: true, children: [
        Glass(
          padding: EdgeInsets.zero,
          radius: 26,
          child: Container(
            height: (compact ? 168.0 : 192.0) + 68,
            alignment: Alignment.bottomLeft,
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 96),
            child: SizedBox.square(dimension: compact ? 66 : 88, child: art(null)),
          ),
        ),
        const SizedBox(height: 12),
        const LoadingSkeleton(like: SkeletonLike.feed, rows: 2),
      ]);
    }
    if (data == null) return ScreenSkeleton(id: 'profile.${name == AppScope.read(context).session.me?['username'] ? 'own' : 'other'}', like: SkeletonLike.profile);

    final profile = mapOf(data['profile']);
    final relation = text(data['relation']) ?? 'none';
    final self = relation == 'self';
    final session = AppScope.of(context).session;
    final authorStats = self && session.pluginOn('author_stats');
    final stats = mapOf(data['stats']);
    final friends = maps(data['friends']);
    final photos = maps(data['photos']);
    final audio = data['audio'] is Map ? mapOf(data['audio']) : null;
    final open = data['canSeeContent'] != false;
    final fullName = text(profile['name']) ?? name;
    final plus = PlusMark.of(profile);
    // Ефект шапки сервер віддає лише з GameCon+ або вдягнутий із сезонного пропуску.
    final headerFx = text(profile['header_fx']);
    final headerColors = plusHeaderColors(profile);
    final soundtrack = mapOf(profile['skin_track']);
    final trackUrl = absolute(soundtrack['url']);
    final skin = absolute(profile['skin_image']) != null;
    final compactHeader = _compactHeader(context);

    final headerHeight = self ? 216.0 : (compactHeader ? 168.0 : 192.0);
    const statusInset = 12.0;
    const fadeHeight = 68.0;
    final statusY = headerHeight + statusInset;
    final cover = absolute(profile['skin_image']) ?? text(profile['cover_url']);

    return HeaderCapsule(
      enabled: session.glassMotion,
      extent: headerHeight,
      title: fullName,
      leading: Avatar(url: text(profile['avatar_url']), name: fullName, size: 40, online: profile['is_online'] == true),
      child: ScreenScroll(
      onRefresh: _load,
      belowHeader: true,
      children: [
        Glass(
          padding: EdgeInsets.zero,
          radius: 26,
          overlay: headerFx == 'rim' ? PlusHeaderGlow(effect: 'rim', colors: headerColors) : null,
          child: Stack(
            children: [
              // На Android скін уже під склом усього екрана.
              if (!isAndroid && skin)
                Positioned.fill(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(26),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Opacity(opacity: 0.6, child: NetImage(absolute(profile['skin_image']))),
                        const DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topCenter,
                              end: Alignment.bottomCenter,
                              colors: [Color(0x1A000000), Color(0x66000000), Color(0xE6151A22)],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              // The artwork continues behind the presence row. Fade only its last
              // strip, leaving the avatar, controls and labels at full opacity.
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                height: statusY + fadeHeight,
                child: ClipRRect(
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
                  child: ShaderMask(
                    key: const ValueKey('profile-cover-fade'),
                    blendMode: BlendMode.dstIn,
                    shaderCallback: (bounds) => const LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.white, Color(0xDFFFFFFF), Color(0x80FFFFFF), Color(0x20FFFFFF), Colors.transparent],
                    ).createShader(Rect.fromLTWH(0, statusY, bounds.width, fadeHeight)),
                    child: Stack(fit: StackFit.expand, children: [
                      if (text(profile['cover_video_url']) case final video?)
                        CoverVideo(absolute(video)!, key: ValueKey(video), poster: cover)
                      else if (cover != null)
                        NetImage(cover)
                      else
                        Image.asset('assets/brand/lobby.webp', fit: BoxFit.cover, alignment: Alignment.centerRight),
                      if (self || trackUrl != null) const Positioned(top: 0, right: 0, bottom: 0, width: 130, child: ProfileToolShade()),
                      if (headerFx == 'aurora')
                        Positioned(
                          left: 0,
                          right: 0,
                          bottom: fadeHeight,
                          height: 107,
                          child: PlusHeaderGlow(effect: 'aurora', colors: headerColors),
                        ),
                      DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [
                              Colors.transparent,
                              const Color(0x33000000),
                              const Color(0x99000000),
                              palette.isLight ? const Color(0xA0A4A4A4) : const Color(0xA0000000),
                              palette.isLight ? const Color(0xC8FFFFFF) : const Color(0xA6000000),
                            ],
                            stops: [
                              0, .3,
                              (statusY - 60) / (statusY + fadeHeight),
                              (statusY - 16) / (statusY + fadeHeight),
                              (statusY + 6) / (statusY + fadeHeight),
                            ],
                          ),
                        ),
                      ),
                    ]),
                  ),
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    height: headerHeight,
                    child: Stack(
                      children: [
                        if (self || trackUrl != null)
                          Positioned(
                            top: 8,
                            right: 10,
                            child: Column(children: [
                              if (trackUrl != null)
                                SkinMusicButton(key: ValueKey((trackUrl, soundtrack['autoplay'])), track: soundtrack),
                              if (self) ...[
                                IconButton(
                                  tooltip: tr('Меню профілю'),
                                  style: profileToolStyle(),
                                  onPressed: () => _profileMenu(skin),
                                  icon: const Icon(LucideIcons.settings),
                                ),
                                if (session.modules?.contains('quests') ?? true)
                                  IconButton(
                                    tooltip: tr('Сезонний пропуск'),
                                    style: profileToolStyle(),
                                    onPressed: () => context.push('/season'),
                                    icon: const Icon(LucideIcons.ticket),
                                  ),
                                IconButton(
                                  tooltip: 'Game Card',
                                  style: profileToolStyle(),
                                  onPressed: () => context.push('/u/$name/card'),
                                  icon: const Icon(LucideIcons.qrCode),
                                ),
                              ],
                            ]),
                          ),
                        Positioned(
                          left: 14,
                          right: self || trackUrl != null ? 66 : 14,
                          bottom: 28,
                          child: Row(
                            children: [
                              GestureDetector(
                                onTap: self ? () => _avatarMenu(text(profile['avatar_url']) != null) : null,
                                child: Stack(
                                  children: [
                                    (art ?? _same)(Avatar(
                                      url: text(profile['avatar_url']),
                                      name: fullName,
                                      size: compactHeader ? 66 : 88,
                                      ring: true,
                                      online: profile['is_online'] == true,
                                      frame: avatarFrameOf(profile),
                                    )),
                                    if (uploading) const Positioned.fill(child: Center(child: CircularProgressIndicator(strokeWidth: 2.4))),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Flexible(
                                          child: PlusName(
                                            fullName,
                                            plus: nameMarkOf(profile),
                                            style: display(compactHeader ? 17 : 21).copyWith(color: Colors.white),
                                            animate: true,
                                            maxLines: 2,
                                          ),
                                        ),
                                        if (profile['is_verified'] == true) ...[
                                          const SizedBox(width: 6),
                                          Icon(LucideIcons.badgeCheck, color: const Color(0xff67baff), size: 20),
                                        ],
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '@$name',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: body(14, color: Colors.white70),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(14, statusInset, 14, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 6,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            AffiliationBadges(user: profile, size: 22),
                            if (plus != null) const PlusBadge(size: 20),
                            UserTitle(user: profile),
                            SeasonBadge(user: profile, size: 20),
                            _Presence(profile: profile),
                          ],
                        ),
                        if (text(profile['status']) != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(text(profile['status'])!, style: body(14, color: soft)),
                          ),
                        // Внутрішній номер, як на сайті: торкнутися — набрати його в «Телефоні».
                        if (profile['phone'] is Map)
                          Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: GestureDetector(
                              onTap: mapOf(profile['phone'])['can_call'] == true
                                  ? () => context.push('/phone?dial=${Uri.encodeQueryComponent('${mapOf(profile['phone'])['number']}')}')
                                  : null,
                              child: PhoneBadge(phone: mapOf(profile['phone']), size: 14),
                            ),
                          ),
                        if (profile['playing'] is Map)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [PlayingBadge(mapOf(profile['playing'])), if (!self) JoinGameButton(mapOf(profile['playing']))],
                            ),
                          ),
                        if (data['stream'] is Map) Padding(padding: const EdgeInsets.only(top: 8), child: StreamBadge(mapOf(data['stream']))),
                        if (open) ProfileSocialStrip(username: name),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            if (profile['role'] == 'admin') Pill(label: tr('Адміністратор'), icon: LucideIcons.shield, color: gold),
                            if (profile['role'] == 'moderator') Pill(label: tr('Модератор'), icon: LucideIcons.shield, color: cyan),
                            if (!self && intOf(mapOf(data['compatibility'])['score']) > 0) CompatibilityChip(mapOf(data['compatibility'])),
                            // Лише інформація про перевагу — без цін і посилань на оплату (правила Google Play).
                            if (plus != null)
                              GestureDetector(
                                onTap: () => showProFeatures(context),
                                child: Pill(label: 'GameCon+', icon: LucideIcons.sparkles, color: primary),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        DecoratedBox(
                          decoration: BoxDecoration(color: ink.withValues(alpha: 0.055), borderRadius: BorderRadius.circular(18)),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 6),
                            child: Row(
                              children: [
                                StatColumn(
                                  compact(stats['friends']),
                                  plural(intOf(stats['friends']), 'друг', 'друзі', 'друзів'),
                                  icon: LucideIcons.usersRound,
                                  onTap: self ? () => context.push('/friends') : null,
                                ),
                                StatColumn(compact(stats['posts']), plural(intOf(stats['posts']), 'запис', 'записи', 'записів'), icon: LucideIcons.newspaper),
                                if (session.modules?.contains('photos') ?? true)
                                  StatColumn(compact(stats['photos']), tr('фото'), icon: LucideIcons.image, onTap: () => context.push('/photos?user=$name')),
                                if (session.modules?.contains('music') ?? true)
                                  StatColumn(
                                    compact(audio?['tracks'] ?? 0),
                                    tr('аудіо'),
                                    icon: LucideIcons.music,
                                    onTap: audio == null ? null : () => context.push('/music?user=$name'),
                                  ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (authorStats)
                          ...[GhostButton(
                            label: tr('Статистика'),
                            icon: LucideIcons.barChart3,
                            expand: false,
                            compact: true,
                            onPressed: () => context.push('/me/author-stats'),
                          ), const SizedBox(height: 10)],
                        if (!self)
                          Wrap(
                            spacing: 10,
                            runSpacing: 10,
                            children: [
                              FriendAction(username: name, relation: relation, compact: true, onChanged: (_) => _load()),
                              if (data['canMessage'] == true)
                                GhostButton(label: tr('Написати'), icon: LucideIcons.messageCircle, compact: true, expand: false, onPressed: _message),
                              GhostButton(
                                label: 'Game Card',
                                icon: LucideIcons.qrCode,
                                compact: true,
                                expand: false,
                                onPressed: () => context.push('/u/$name/card'),
                              ),
                              GhostButton(
                                label: tr('Поскаржитися'),
                                icon: LucideIcons.flag,
                                compact: true,
                                expand: false,
                                color: muted,
                                onPressed: () => showReportSheet(context, name, text(profile['name']) ?? name),
                              ),
                            ],
                          ),
                        if (!self || authorStats) const SizedBox(height: 12),
                        if (open) ..._facts(profile),
                        _Fact(icon: LucideIcons.calendar, label: tr('В GameCon з {v}', {'v': fullDate(profile['joined_at'])})),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (open) ProfileSocialBlocks(username: name, isSelf: self),
        if (open && data['clipShowcase'] is List) ClipShowcasePanel(clips: maps(data['clipShowcase']), isSelf: self, onSaved: _load),
        if (open && recordingsOn(context) && intOf(profile['id']) > 0) ...[
          const SizedBox(height: 12),
          RecordingsList(key: ValueKey('rec-${intOf(profile['id'])}'), user: intOf(profile['id']), hideEmpty: true),
        ],
        if (!open) ...[const SizedBox(height: 12), EmptyState(icon: LucideIcons.lock, title: tr('Закритий профіль'), text: tr('Додайте гравця в друзі, щоб бачити його записи, фото й музику.'))],
        if (open && maps(data['visitors']).isNotEmpty) ...[
          const SizedBox(height: 12),
          Glass(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CardTitle(tr('Хто заходив'), icon: LucideIcons.eye, trailing: '${maps(data['visitors']).length}'),
                const SizedBox(height: 10),
                SizedBox(
                  height: grow(context, 92, 36),
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: maps(data['visitors']).length,
                    separatorBuilder: (_, _) => const SizedBox(width: 14),
                    itemBuilder: (context, i) {
                      final visitor = maps(data['visitors'])[i];
                      final dateLabel = shortStamp(visitor['visited_at']);
                      return GestureDetector(
                        onTap: () {
                          final u = text(visitor['username']);
                          if (u != null) context.push('/u/$u');
                        },
                        child: SizedBox(
                          width: 64,
                          child: Column(
                            children: [
                              Avatar(url: text(visitor['avatar_url']), name: text(visitor['name']) ?? '?', size: 52, online: visitor['is_online'] == true),
                              const SizedBox(height: 6),
                              FitText(
                                text(visitor['first_name']) ?? text(visitor['name']) ?? '',
                                style: body(11, color: soft, weight: FontWeight.w600),
                              ),
                              if (dateLabel.isNotEmpty) FitText(dateLabel, style: body(10, color: muted)),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ],
        if (maps(data['together']).isNotEmpty) _Together(key: ValueKey(profile['id']), people: maps(data['together']), self: self, off: data['togetherOff'] == true),
        ..._blocks(data, {
          'friends': [
            if (open && friends.isNotEmpty) ...[
              const SizedBox(height: 12),
              Glass(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CardTitle(
                      tr('Друзі'),
                      icon: LucideIcons.usersRound,
                      trailing: !self && intOf(stats['mutual']) > 0 ? '${stats['mutual']} ${plural(intOf(stats['mutual']), 'спільний', 'спільні', 'спільних')}' : '${stats['friends']}',
                      onTrailing: self ? () => context.push('/friends') : null,
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 14,
                      runSpacing: 12,
                      children: [
                        for (final friend in friends)
                          GestureDetector(
                            onTap: () => context.push('/u/${friend['username']}'),
                            child: SizedBox(
                              width: 62,
                              child: Column(
                                children: [
                                  SharedArt(tag: 'u:${friend['username']}', child: Avatar(url: text(friend['avatar_url']), name: text(friend['name']) ?? '?', size: 54, online: friend['is_online'] == true)),
                                  const SizedBox(height: 6),
                                  FitText(text(friend['first_name']) ?? '', style: body(12, color: soft)),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ],
          'photos': [
            if (open && photos.isNotEmpty) ...[
              const SizedBox(height: 12),
              Glass(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CardTitle(tr('Фотографії'), icon: LucideIcons.images, trailing: '${stats['photos']}', onTrailing: () => context.push('/photos?user=$name')),
                    const SizedBox(height: 12),
                    GridView.count(
                      crossAxisCount: 3,
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      mainAxisSpacing: 4,
                      crossAxisSpacing: 4,
                      children: [
                        for (var i = 0; i < photos.length; i++)
                          TapLabel(tr('Відкрити фото'), child: GestureDetector(
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                fullscreenDialog: true,
                                builder: (_) => PhotoViewer(urls: [for (final p in photos) absolute(p['url'])!], initial: i),
                              ),
                            ),
                            child: NetImage(text(photos[i]['url']), tint: text(photos[i]['tint']), radius: 10),
                          )),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ],
          'achievements': [
            if (data['achievements'] is Map) ...[const SizedBox(height: 12), AchievementsPanel(data: mapOf(data['achievements']), isSelf: data['relation'] == 'self')],
          ],
          'games': [
            if (open && (AppScope.of(context).session.modules?.contains('party') ?? false)) PlayerCardPanel(username: name),
          ],
          'track': [
            if (open && (data['profileTrack'] is Map || (data['relation'] == 'self' && AppScope.of(context).session.pluginOn('profile_track')))) ...[
              const SizedBox(height: 12),
              ProfileTrackPanel(
                track: data['profileTrack'] is Map ? mapOf(data['profileTrack']) : null,
                isSelf: data['relation'] == 'self' && AppScope.of(context).session.pluginOn('profile_track'),
                onSaved: _load,
              ),
            ],
          ],
          'platforms': [
            if (open && profile['platforms'] is Map) ...[
              const SizedBox(height: 12),
              GamerIdsPanel(platforms: mapOf(profile['platforms']), isSelf: data['relation'] == 'self' && AppScope.of(context).session.pluginOn('gamer_ids'), onSaved: _load),
            ],
          ],
          'audio': [
            if (open && audio != null) ...[
              const SizedBox(height: 12),
              Glass(
                padding: const EdgeInsets.all(14),
                onTap: () => context.push(self ? '/music' : '/music?user=$name'),
                child: Row(
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
                      child: Icon(LucideIcons.music, color: ink),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(tr('Аудіозаписи'), style: body(15, weight: FontWeight.w700)),
                          Text('${audio['tracks']} ${plural(intOf(audio['tracks']), 'трек', 'треки', 'треків')}', style: body(12.5, color: muted)),
                        ],
                      ),
                    ),
                    Text(tr('Слухати →'), style: body(13, color: muted)),
                  ],
                ),
              ),
            ],
          ],
          'steam_achievements': [
            if (open && data['steamAchievements'] == true) SteamShowcaseCard(username: name),
          ],
          'matches': [
            if (open && data['matchStats'] == true) MatchStatsCard(username: name, isSelf: data['relation'] == 'self'),
          ],
          'inventory': [
            if (open && data['cs2Inventory'] == true) Cs2InventoryCard(username: name),
          ],
          'setup': [
            if (data['setup'] is Map) ...[const SizedBox(height: 12), MySetupCard(data: mapOf(data['setup']), isSelf: data['relation'] == 'self', onSaved: _load)],
          ],
          'stream_schedule': [
            if (open) StreamSchedulePanel(username: name, isSelf: self),
          ],
          'characters': [
            if ((maps(data['characters']).isNotEmpty || data['relation'] == 'self') && (AppScope.of(context).session.modules?.contains('servers') ?? true)) ...[
              const SizedBox(height: 12),
              CharactersPanel(characters: maps(data['characters']), createPath: data['relation'] == 'self' ? '/characters/create' : null),
            ],
          ],
        }),
        if (data['canPost'] == true) ...[const SizedBox(height: 12), Composer(wall: self ? null : name, wallName: text(profile['first_name']), onPosted: _load)],
        const SizedBox(height: 12),
        if (open && pager.posts.isEmpty)
          EmptyState(
            icon: LucideIcons.pencil,
            title: tr('На стіні поки порожньо'),
            text: self ? tr('Розкажіть світу щось цікаве — перший запис завжди найкращий.') : genderForm(
              profile['gender'],
              male: tr('{v} ще нічого не публікував.', {'v': text(profile['first_name']) ?? profile['name']}),
              female: tr('{v} ще нічого не публікувала.', {'v': text(profile['first_name']) ?? profile['name']}),
              neutral: tr('Тут поки немає публікацій.'),
            ),
          )
        else if (open) ...[
          for (final post in pager.posts) PostCard(key: ValueKey('wall-${post['id']}'), post: post, onDeleted: () => pager.posts.remove(post)),
          LoadMore(more: pager.more, onMore: _more),
        ],
      ],
    ));
  }

  /// Блоки сторінки: порядок і що сховано вибирає власник, порожні стоять останніми, решта — за кнопкою.
  List<Widget> _blocks(Map<String, dynamic> data, Map<String, List<Widget>> built) {
    final empty = {
      if (data['profileTrack'] is! Map) 'track',
      if (maps(data['characters']).isEmpty) 'characters',
      if (maps(data['streamSchedule']).isEmpty) 'stream_schedule',
      if (maps(mapOf(mapOf(data['profile'])['platforms'])['ids']).isEmpty && mapOf(mapOf(data['profile'])['platforms'])['steam'] == null) 'platforms',
      if (!_filled(mapOf(mapOf(data['setup'])['pc'])) && !_filled(mapOf(mapOf(data['setup'])['gear']))) 'setup',
    };
    final order = data['blockOrder'] is List ? [for (final key in data['blockOrder'] as List) '$key'] : built.keys.toList();
    final keys = [
      for (final key in order)
        if (built[key]?.isNotEmpty ?? false) key,
    ];
    final sorted = [...keys.where((key) => !empty.contains(key)), ...keys.where(empty.contains)];
    return [
      for (final key in allBlocks ? sorted : sorted.take(_firstBlocks)) ...built[key]!,
      if (sorted.length > _firstBlocks && !PreviewAs.on(context)) ...[
        const SizedBox(height: 12),
        GhostButton(
          label: allBlocks ? tr('Згорнути') : tr('Показати більше про людину'),
          icon: allBlocks ? LucideIcons.chevronUp : LucideIcons.chevronDown,
          onPressed: () => setState(() => allBlocks = !allBlocks),
        ),
      ],
    ];
  }

  static const _firstBlocks = 3;

  static bool _filled(Map<String, dynamic> values) => values.values.any((value) => value != null && '$value'.isNotEmpty);

  List<Widget> _facts(Map<String, dynamic> profile) {
    final website = text(profile['website']);
    final birthday = text(profile['birthday']);
    return [
      if (text(profile['about']) != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(text(profile['about'])!, style: body(14, color: soft).copyWith(height: 1.5)),
        ),
      if (profile['gender'] == 'male' || profile['gender'] == 'female')
        _Fact(icon: LucideIcons.user, label: profile['gender'] == 'male' ? tr('Стать: чоловіча') : tr('Стать: жіноча')),
      if (text(profile['city']) != null) _Fact(icon: LucideIcons.mapPin, label: text(profile['city'])!),
      if (birthday != null) _Fact(icon: LucideIcons.cake, label: _birthday(birthday)),
      if (website != null)
        _Fact(
          icon: LucideIcons.link,
          label: website.replaceFirst(RegExp(r'^https?://'), ''),
          onTap: () => launchUrl(Uri.parse(website), mode: LaunchMode.externalApplication),
        ),
    ];
  }

  String _birthday(String iso) {
    final date = DateTime.tryParse(iso);
    if (date == null) return iso;
    return tr('{day} {v} {year} р.', {'day': date.day, 'v': monthsGenitive[date.month - 1], 'year': date.year});
  }
}

class _Presence extends StatelessWidget {
  const _Presence({required this.profile});
  final Map<String, dynamic> profile;

  @override
  Widget build(BuildContext context) {
    final online = profile['is_online'] == true;
    final seen = text(profile['last_seen_at']);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: online ? green : faint, shape: BoxShape.circle),
        ),
        const SizedBox(width: 6),
        Text(online ? tr('онлайн') : (seen == null ? tr('не в мережі') : lastActivity(profile['gender'], ago(seen))), style: body(12.5, color: muted)),
      ],
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact({required this.icon, required this.label, this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: GestureDetector(
        onTap: onTap,
        child: Row(
          children: [
            Icon(icon, size: 16, color: muted),
            const SizedBox(width: 10),
            Expanded(
              child: Text(label, style: body(13.5, color: onTap != null ? const Color(0xFF9AA8FF) : soft)),
            ),
          ],
        ),
      ),
    );
  }
}

/// Пісня профілю: дотик — слухати (без автозапуску); власник обирає зі своєї медіатеки.
class ProfileTrackPanel extends StatelessWidget {
  const ProfileTrackPanel({required this.track, required this.isSelf, required this.onSaved, super.key});
  final Map<String, dynamic>? track;
  final bool isSelf;
  final VoidCallback onSaved;

  Future<void> _pick(BuildContext context) async {
    final api = AppScope.read(context).session.api;
    final search = TextEditingController();
    List<Map<String, dynamic>>? tracks;
    Timer? debounce;
    Future<void> load(void Function(void Function()) setSheet) async {
      try {
        final d = await api.get(Api.site('/settings/profile-track?q=${Uri.encodeQueryComponent(search.text)}'));
        setSheet(() => tracks = maps(d['tracks']));
      } catch (_) {
        setSheet(() => tracks = []);
      }
    }

    final saved = await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Пісня профілю'),
      subtitle: tr('Зі своїх треків і медіатеки. Сама не вмикається — лише після натискання.'),
      builder: (sheet) => StatefulBuilder(builder: (sheet, setSheet) {
        if (tracks == null) unawaited(load(setSheet));
        Future<void> save(int? id) async {
          try {
            await api.put(Api.site('/settings/profile-track'), {'track_id': id});
            if (sheet.mounted) Navigator.of(sheet).pop(true);
          } catch (e) {
            if (sheet.mounted) toast(sheet, e);
          }
        }

        return Padding(
          padding: EdgeInsets.zero,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(
              controller: search,
              label: tr('Назва чи виконавець'),
              icon: LucideIcons.search,
              onChanged: (_) {
                debounce?.cancel();
                debounce = Timer(const Duration(milliseconds: 300), () => load(setSheet));
              },
            ),
            const SizedBox(height: 6),
            if (tracks?.isEmpty == true) Padding(padding: const EdgeInsets.all(20), child: Text(tr('У медіатеці нічого не знайдено.'), textAlign: TextAlign.center, style: body(13, color: muted))),
            for (final t in tracks ?? const <Map<String, dynamic>>[])
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: SizedBox(width: 42, height: 42, child: NetImage(text(t['cover_url']), radius: 10)),
                title: FitText(text(t['title']) ?? '', style: body(14.5, weight: FontWeight.w600)),
                subtitle: FitText(text(t['artist']) ?? '', style: body(12.5, color: muted)),
                trailing: track?['id'] == t['id'] ? Icon(LucideIcons.check, color: primary) : null,
                onTap: () => save(intOf(t['id'])),
              ),
            if (track != null) TextButton.icon(onPressed: () => save(null), icon: NeonIcon(LucideIcons.x, size: 16), label: Text(tr('Прибрати пісню з профілю'))),
          ]),
        );
      }),
    );
    debounce?.cancel();
    if (saved == true) onSaved();
  }

  @override
  Widget build(BuildContext context) {
    final t = track;
    if (t == null && !isSelf) return const SizedBox.shrink();
    final player = AppScope.of(context).player;
    return Glass(
      padding: const EdgeInsets.all(14),
      onTap: t == null ? () => _pick(context) : () => player.playList([t], 0, extend: false),
      child: Row(children: [
        SizedBox(
          width: 52,
          height: 52,
          child: Stack(fit: StackFit.expand, children: [
            t == null
                ? Container(decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)), child: Icon(LucideIcons.music, color: muted))
                : NetImage(text(t['cover_url']), radius: 12),
            if (t != null)
              Container(
                decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.4), borderRadius: BorderRadius.circular(12)),
                child: const Icon(LucideIcons.play, color: Colors.white, size: 22),
              ),
          ]),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('Пісня профілю'), style: body(12, color: muted)),
            FitText(t == null ? tr('Додайте пісню — гості послухають її одним натиском.') : text(t['title']) ?? '', style: body(14.5, weight: FontWeight.w600), maxLines: 2),
            if (t != null) FitText(text(t['artist']) ?? '', style: body(12.5, color: soft)),
          ]),
        ),
        if (isSelf && t != null) IconButton(onPressed: () => _pick(context), tooltip: tr('Змінити пісню'), icon: Icon(LucideIcons.pencil, size: 18, color: muted)),
      ]),
    );
  }
}

/// «Дивилися й слухали разом»: люди зі спільних кіносеансів і музики; власник прибирає й ховає.
class _Together extends StatefulWidget {
  const _Together({required this.people, required this.self, required this.off, super.key});
  final List<Map<String, dynamic>> people;
  final bool self;
  final bool off;

  @override
  State<_Together> createState() => _TogetherState();
}

class _TogetherState extends SafeState<_Together> {
  late var people = widget.people;
  late var off = widget.off;

  Future<void> _send(Map<String, Object> body) => attempt(context, () async {
        final r = await AppScope.read(context).session.api.post(Api.site('/me/together'), body);
        if (mounted) {
          setState(() {
            people = maps(r['together']);
            off = r['off'] == true;
          });
        }
        return r;
      });

  @override
  Widget build(BuildContext context) {
    if (people.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Glass(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Дивилися й слухали разом'), icon: LucideIcons.headphones),
          for (final p in people)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: InkWell(
                onTap: () => context.push('/u/${p['username']}'),
                child: Row(children: [
                  Avatar(url: text(p['avatar_url']), name: text(p['name']) ?? '?', size: 34),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      FitText(text(p['name']) ?? '', style: body(14, weight: FontWeight.w600)),
                      Row(children: [
                        Icon(p['kind'] == 'music' ? LucideIcons.music2 : LucideIcons.clapperboard, size: 12, color: muted),
                        const SizedBox(width: 4),
                        Expanded(child: Text(text(p['together']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted))),
                      ]),
                    ]),
                  ),
                  if (widget.self)
                    IconButton(tooltip: tr('Прибрати з профілю'), icon: Icon(LucideIcons.x, size: 18, color: muted), onPressed: () => _send({'hide': intOf(p['id'])})),
                ]),
              ),
            ),
          if (widget.self)
            TextButton.icon(
              onPressed: () => _send({'off': !off}),
              icon: Icon(off ? LucideIcons.eyeOff : LucideIcons.eye, size: 16, color: muted),
              label: Text(off ? tr('Бачите лише ви · показати всім') : tr('Бачать усі · сховати від інших'), style: body(12.5, color: muted)),
            ),
        ]),
      ),
    );
  }
}
