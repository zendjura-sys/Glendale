import 'core/theme/motion_tokens.dart';
import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'chat_bots.dart';
import 'community_admin.dart';
import 'invite_share.dart';
import 'community_shell.dart';
import 'parity.dart';
import 'family_cards.dart';
import 'discussions.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'feed.dart';
import 'posts.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_room.dart';
import 'listen_rooms.dart';
import 'widgets.dart';
import 'leader.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'media_pick.dart';
import 'ui/glass_controls.dart';
import 'reports.dart';

final communityRoles = {'owner': tr('Власник'), 'admin': tr('Адміністратор'), 'editor': tr('Редактор'), 'member': tr('Учасник')};

String communityKind(Map<String, dynamic> c) => c['type'] == 'public' ? tr('Публічна сторінка') : (c['privacy'] == 'closed' ? tr('Закрита група') : tr('Відкрита група'));

String membersLabel(Map<String, dynamic> c, int n) =>
    c['type'] == 'public' ? plural(n, 'підписник', 'підписники', 'підписників') : plural(n, 'учасник', 'учасники', 'учасників');

/// Питання анкети вступу. Картка спільноти віддає список, форма налаштувань — текст по рядках.
List<String> communityJoinQuestions(Map<String, dynamic> c) {
  final raw = c['join_questions'];
  if (raw is List) {
    return [for (final item in raw) ?text(item)];
  }
  final block = text(raw);
  if (block == null) return const [];
  return [for (final line in block.split('\n')) if (line.trim().isNotEmpty) line.trim()];
}

// ───────────────────────── Каталог ─────────────────────────

class CommunitiesScreen extends StatefulWidget {
  const CommunitiesScreen({super.key});

  @override
  State<CommunitiesScreen> createState() => _CommunitiesScreenState();
}

class _CommunitiesScreenState extends State<CommunitiesScreen> {
  String? tab;
  String category = '';
  final query = TextEditingController();
  Map<String, dynamic> page = {};
  final items = <Map<String, dynamic>>[];
  int current = 0;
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
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    final api = AppScope.read(context).session.api;
    if (reset) {
      setState(() => loading = true);
      current = 0;
    }
    final params = Uri(queryParameters: {
      'tab': ?tab,
      if (query.text.trim().isNotEmpty) 'q': query.text.trim(),
      if (category.isNotEmpty) 'category': category,
      'page': '${current + 1}',
    }).query;
    try {
      final data = await api.get(Api.site('/communities?$params'));
      final listing = Listing.parse(data['communities']);
      if (!mounted) return;
      setState(() {
        page = data;
        tab = text(data['tab']) ?? tab;
        if (reset) items.clear();
        items.addAll(listing.items);
        current = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _create() async {
    final slug = await showGcSheet<String>(context, title: tr('Нова спільнота'), builder: (sheet) => _CreateCommunity(onCreated: (slug) => Navigator.pop(sheet, slug)));
    if (slug != null && mounted) context.push('/communities/$slug');
  }

  @override
  Widget build(BuildContext context) {
    final categories = mapOf(page['categories']);
    final counts = mapOf(page['counts']);
    final stats = mapOf(page['stats']);
    final empty = switch (tab) {
      'mine' => (tr('Ви ще не вступили до жодної спільноти'), tr('Знайдіть цікаві спільноти в огляді або створіть свою.'), true),
      'managed' => (tr('Ви поки нічим не керуєте'), tr('Знайдіть цікаві спільноти в огляді або створіть свою.'), true),
      _ => (tr('Нічого не знайдено'), tr('Спробуйте інший запит або створіть власну спільноту.'), false),
    };
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        PageTitle(
          tr('Спільноти'),
          trailing: PrimaryButton(label: tr('Створити'), icon: LucideIcons.plus, expand: false, onPressed: _create),
        ),
        CatalogStatsCard(
          title: tr('Спільноти за інтересами'),
          text: tr('Фандоми, команди й сторінки улюблених ігор: стіна з новинами, як у групі, і канали з голосом, як на сервері.'),
          tiles: [
            (compact(stats['communities'] ?? 0), tr('Спільнот')),
            (compact(stats['online'] ?? 0), tr('Зараз онлайн')),
            (CatalogStatsCard.players(stats['members']), tr('Учасників')),
          ],
        ),
        if (AppScope.read(context).session.pluginOn('community_invite_seasons')) ...[
          const SizedBox(height: 10),
          GhostButton(label: tr('Сезон запрошень'), icon: LucideIcons.trophy, iconColor: gold, onPressed: () => context.push('/community-season')),
        ],
        const SizedBox(height: 6),
        SectionLabel(tr('Каталог')),
        Glass(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Segmented(
              options: [
                SegmentOption('mine', tr('Мої спільноти'), icon: LucideIcons.userRoundCheck, count: intOf(counts['mine']) > 0 ? counts['mine'] : null),
                SegmentOption('managed', tr('Керую'), icon: LucideIcons.crown, count: intOf(counts['managed']) > 0 ? counts['managed'] : null),
                SegmentOption('discover', tr('Огляд'), icon: LucideIcons.compass),
              ],
              selected: tab ?? 'discover',
              onSelect: (value) {
                setState(() => tab = value);
                _load(reset: true);
              },
            ),
            const SizedBox(height: 10),
            GcField(
              controller: query,
              label: tr('Назва або адреса спільноти'),
              icon: LucideIcons.search,
              dense: true,
              onChanged: (_) {
                debounce?.cancel();
                debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
            const SizedBox(height: 10),
            SizedBox(
              height: 36,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: [
                  for (final entry in [MapEntry('', tr('Усі тематики')), ...categories.entries])
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: SelectPill(
                        label: '${entry.value}',
                        selected: category == entry.key,
                        onTap: () {
                          setState(() => category = entry.key);
                          _load(reset: true);
                        },
                      ),
                    ),
                ],
              ),
            ),
          ]),
        ),
        const SizedBox(height: 12),
        if (loading && items.isEmpty)
          const ListSkeleton(id: 'communities_list', like: SkeletonLike.groups)
        else if (items.isEmpty)
          EmptyState(
            icon: LucideIcons.searchX,
            title: empty.$1,
            text: empty.$2,
            action: empty.$3 ? tr('Перейти до огляду') : tr('Створити спільноту'),
            onAction: empty.$3
                ? () {
                    setState(() => tab = 'discover');
                    _load(reset: true);
                  }
                : _create,
          )
        else ...[
          for (final community in items) Padding(padding: const EdgeInsets.only(bottom: 10), child: CommunityCard(community: community, onChanged: () => _load(reset: true))),
          LoadMore(more: more && !loading, onMore: _load, like: SkeletonLike.groups),
        ],
      ],
    );
  }
}

/// Картка спільноти в каталозі — як сервер у Discord: банер, іконка, опис, «● онлайн · учасники» і вступ.
class CommunityCard extends StatelessWidget {
  const CommunityCard({required this.community, this.onChanged, super.key});
  final Map<String, dynamic> community;
  final VoidCallback? onChanged;

  @override
  Widget build(BuildContext context) {
    final members = intOf(community['members_count']);
    final online = intOf(community['online_count']);
    return CoverCard(
      cover: text(community['cover_url']),
      logo: Avatar(url: text(community['avatar_url']), name: text(community['name']) ?? '?', size: 60, square: true, ring: true),
      title: TextSpan(text: text(community['name']) ?? '', style: body(15, weight: FontWeight.w700)),
      trailing: community['is_verified'] == true ? Icon(LucideIcons.badgeCheck, size: 18, color: primary) : null,
      description: text(community['status']),
      onTap: () => context.push('/communities/${community['slug']}'),
      footer: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              if (online > 0) ...[
                Container(width: 8, height: 8, decoration: BoxDecoration(color: green, shape: BoxShape.circle)),
                const SizedBox(width: 5),
                Text(tr('{n} онлайн', {'n': compact(online)}), style: body(12, color: soft)),
                const SizedBox(width: 10),
              ],
              Container(width: 8, height: 8, decoration: BoxDecoration(color: muted, shape: BoxShape.circle)),
              const SizedBox(width: 5),
              Flexible(child: Text('${compact(members)} ${membersLabel(community, members)}', style: body(12, color: muted), maxLines: 1, overflow: TextOverflow.ellipsis)),
            ]),
            const SizedBox(height: 4),
            FitText([text(community['category_label']), communityKind(community)].whereType<String>().join(' · '), style: body(12, color: faint), maxLines: 1),
          ]),
        ),
        const SizedBox(width: 8),
        JoinButton(community: community, compact: true, onChanged: (_) => onChanged?.call()),
      ],
    );
  }
}

/// Вступити / Підписатися / Подати заявку — як JoinButton сайту.
class JoinButton extends StatefulWidget {
  const JoinButton({required this.community, this.compact = false, this.onChanged, super.key});
  final Map<String, dynamic> community;
  final bool compact;
  final ValueChanged<String?>? onChanged;

  @override
  State<JoinButton> createState() => _JoinButtonState();
}

class _JoinButtonState extends State<JoinButton> {
  late String? status = _status(widget.community);
  bool busy = false;

  static String? _status(Map<String, dynamic> c) {
    final m = c['membership'];
    if (m is Map) return text(m['status']);
    return text(m);
  }

  @override
  void didUpdateWidget(JoinButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    status = _status(widget.community);
  }

  Future<void> _toggle() async {
    final api = AppScope.read(context).session.api;
    final slug = widget.community['slug'];
    final public = widget.community['type'] == 'public';
    if (status == 'active' && !await confirm(context, public ? tr('Відписатися?') : tr('Вийти зі спільноти?'), action: public ? tr('Відписатися') : tr('Вийти'), danger: true)) return;
    if (!mounted) return;
    // Правила при вступі: спершу прочитати й погодитися — як на сайті.
    if (status == null && widget.community['rules_accept'] == true) {
      if (!await _acceptRules(api, slug)) return;
    }
    if (!mounted) return;
    // Спільнота з паролем: пароль у тілі join, як router.post(url, { password }) на сайті.
    if (status == null && widget.community['has_password'] == true) {
      final next = await _joinWithPassword(api, slug);
      if (next == null || !mounted) return;
      setState(() => status = next);
      widget.onChanged?.call(next);
      return;
    }
    // Анкета вступу (join_forms): відповіді в тілі join, як на сайті.
    final questions = communityJoinQuestions(widget.community);
    if (status == null && questions.isNotEmpty && AppScope.read(context).session.pluginOn('join_forms')) {
      final next = await _joinWithAnswers(api, slug, questions);
      if (next == null || !mounted) return;
      setState(() => status = next);
      widget.onChanged?.call(next);
      return;
    }
    // Оптимістично: відкрита спільнота — одразу «учасник», закрита — «заявка»;
    // сервер підтверджує, при помилці стан повертається.
    final before = status;
    Haptics.select();
    setState(() {
      busy = true;
      status = before == null ? (public ? 'active' : 'pending') : null;
    });
    try {
      final data = before == null ? await api.post('/api/v1/communities/$slug/join') : await api.delete('/api/v1/communities/$slug/join');
      final next = text(data['membership']);
      if (mounted) setState(() => status = next);
      widget.onChanged?.call(next);
    } catch (e) {
      if (mounted) {
        setState(() => status = before);
        toast(context, e);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<String?> _joinWithAnswers(Api api, Object? slug, List<String> questions) async {
    final answers = [for (final _ in questions) TextEditingController()];
    var error = '';
    var busy = false;
    final next = await showGcSheet<String>(
      context,
      title: tr('Анкета вступу'),
      subtitle: tr('Адміністрація прочитає відповіді й вирішить щодо заявки.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) {
          void clip(TextEditingController field, String value) {
            if (value.length <= 1000) return;
            field.value = TextEditingValue(text: value.substring(0, 1000), selection: const TextSelection.collapsed(offset: 1000));
          }

          Future<void> submit() async {
            final filled = [for (final a in answers) a.text.trim()];
            if (busy || filled.any((a) => a.isEmpty)) return;
            setSheet(() {
              busy = true;
              error = '';
            });
            try {
              final data = await api.post('/api/v1/communities/$slug/join', {'answers': filled});
              if (sheet.mounted) Navigator.pop(sheet, text(data['membership']) ?? 'pending');
            } catch (e) {
              if (sheet.mounted) {
                setSheet(() {
                  busy = false;
                  error = '$e';
                });
              }
            }
          }

          final ready = answers.every((field) => field.text.trim().isNotEmpty);
          return Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < questions.length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  Text(questions[i], style: body(13.5, weight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  GcField(
                    controller: answers[i],
                    label: tr('Ваша відповідь'),
                    maxLines: 3,
                    minLines: 2,
                    autofocus: i == 0,
                    onChanged: (value) {
                      clip(answers[i], value);
                      setSheet(() => error = '');
                    },
                  ),
                ],
                if (error.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(error, style: body(12.5, color: dangerSoft)),
                ],
                const SizedBox(height: 14),
                PrimaryButton(label: tr('Надіслати заявку'), icon: LucideIcons.userPlus, busy: busy, onPressed: ready && !busy ? () => unawaited(submit()) : null),
              ],
            ),
          );
        },
      ),
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final a in answers) {
        a.dispose();
      }
    });
    return next;
  }

  /// Вступ у спільноту з паролем. Помилка лишається в шторці, щоб можна було спробувати ще раз.
  Future<String?> _joinWithPassword(Api api, Object? slug) async {
    final password = TextEditingController();
    var error = '';
    var busy = false;
    final next = await showGcSheet<String>(
      context,
      title: tr('Спільнота з паролем'),
      subtitle: tr('Введіть пароль, який дала адміністрація, — і одразу станете учасником.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) {
          Future<void> submit() async {
            if (busy || password.text.isEmpty) return;
            setSheet(() {
              busy = true;
              error = '';
            });
            try {
              final data = await api.post('/api/v1/communities/$slug/join', {'password': password.text});
              if (sheet.mounted) Navigator.pop(sheet, text(data['membership']) ?? 'active');
            } catch (e) {
              if (sheet.mounted) {
                setSheet(() {
                  busy = false;
                  error = '$e';
                });
              }
            }
          }

          return Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                GcField(
                  controller: password,
                  label: tr('Пароль'),
                  obscure: true,
                  autofocus: true,
                  icon: LucideIcons.keyRound,
                  onChanged: (_) => setSheet(() => error = ''),
                  onSubmit: () => unawaited(submit()),
                ),
                if (error.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(error, style: body(12.5, color: dangerSoft)),
                ],
                const SizedBox(height: 14),
                PrimaryButton(label: tr('Вступити'), icon: LucideIcons.keyRound, busy: busy, onPressed: password.text.isEmpty || busy ? null : () => unawaited(submit())),
              ],
            ),
          );
        },
      ),
    );
    // Поле ще може бути в дереві, поки шторка дограє закриття.
    WidgetsBinding.instance.addPostFrameCallback((_) => password.dispose());
    return next;
  }

  Future<bool> _acceptRules(Api api, Object? slug) async {
    var agree = false;
    final ok = await showGcSheet<bool>(
      context,
      title: tr('Правила спільноти'),
      subtitle: tr('Щоб вступити, прочитайте правила й погодьтеся з ними.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(text(widget.community['rules_text']) ?? '', style: body(14, color: fg.withValues(alpha: 0.85)).copyWith(height: 1.5)),
              const SizedBox(height: 12),
              CheckboxListTile(
                value: agree,
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                onChanged: (v) => setSheet(() => agree = v == true),
                title: Text(genderForm(
                  AppScope.read(context).session.me?['gender'],
                  male: tr('Я прочитав правила й погоджуюся з ними'),
                  female: tr('Я прочитала правила й погоджуюся з ними'),
                  neutral: tr('Підтверджую ознайомлення з правилами й погоджуюся з ними'),
                ), style: body(14)),
              ),
              const SizedBox(height: 8),
              PrimaryButton(label: tr('Погоджуюся і вступаю'), icon: LucideIcons.check, onPressed: agree ? () => Navigator.pop(sheet, true) : null),
            ],
          ),
        ),
      ),
    );
    if (ok != true || !mounted) return false;
    return attempt(context, () => api.post(Api.site('/c/$slug/rules/accept')));
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.community;
    final public = c['type'] == 'public';
    final role = c['membership'] is Map ? text(mapOf(c['membership'])['role']) : null;
    if (role == 'owner' || c['managed'] == true && status == 'active') {
      return Pill(label: role == 'owner' ? tr('Власник') : tr('Керуєте'), icon: LucideIcons.crown, color: gold);
    }
    // Пароль / анкета (і ще немає правил на цей крок) — як на сайті.
    final passwordGate = status == null && c['has_password'] == true && c['rules_accept'] != true;
    final formGate = status == null && !passwordGate && communityJoinQuestions(c).isNotEmpty && AppScope.read(context).session.pluginOn('join_forms');
    final joinLabel = passwordGate
        ? tr('Вступити')
        : (formGate || c['privacy'] == 'closed'
            ? tr('Подати заявку')
            : (public ? tr('Підписатися') : tr('Вступити')));
    return switch (status) {
      'active' => GhostButton(label: public ? tr('Ви підписані') : tr('Ви учасник'), icon: LucideIcons.check, compact: true, expand: false, onPressed: busy ? null : _toggle),
      'pending' => GhostButton(label: tr('Заявку надіслано'), icon: LucideIcons.clock, compact: true, expand: false, color: muted, onPressed: busy ? null : _toggle),
      _ => PrimaryButton(
          label: joinLabel,
          icon: passwordGate ? LucideIcons.keyRound : (formGate ? LucideIcons.clipboardList : null),
          compact: true,
          expand: false,
          busy: busy,
          onPressed: _toggle,
        ),
    };
  }
}

class _CreateCommunity extends StatefulWidget {
  const _CreateCommunity({required this.onCreated});
  final ValueChanged<String> onCreated;

  @override
  State<_CreateCommunity> createState() => _CreateCommunityState();
}

class _CreateCommunityState extends State<_CreateCommunity> {
  final name = TextEditingController();
  String type = 'group';
  String privacy = 'open';
  String category = 'games';
  Map<String, dynamic> categories = {};
  List<Map<String, dynamic>> templates = [];
  String? template;
  bool busy = false;

  Future<void> _loadTemplates() async {
    final session = AppScope.read(context).session;
    if (!session.pluginOn('community_templates')) return;
    try {
      final d = await session.api.get(Api.site('/community-templates'));
      if (mounted) setState(() => templates = maps(d['templates']));
    } catch (_) {}
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      unawaited(_loadTemplates());
      try {
        final data = await AppScope.read(context).session.api.get('/api/v1/communities?tab=discover');
        if (mounted) setState(() => categories = mapOf(data['categories']));
      } catch (_) {}
    });
  }

  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  Map<String, dynamic>? get _chosen => templates.where((t) => t['key'] == template).firstOrNull;

  Future<void> _submit() async {
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post('/api/v1/communities', {'name': name.text.trim(), 'type': type, 'category': category, 'privacy': type == 'public' ? 'open' : privacy, if (type == 'group') 'template': ?template});
      widget.onCreated('${mapOf(data['community'])['slug']}');
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _TypeOption(selected: type == 'group', icon: LucideIcons.usersRound, title: tr('Група'), text: tr('Спілкування й обговорення: учасники пишуть на стіні.'), onTap: () => setState(() => type = 'group')),
          const SizedBox(height: 8),
          _TypeOption(selected: type == 'public', icon: LucideIcons.megaphone, title: tr('Публічна сторінка'), text: tr('Новини від імені сторінки для підписників.'), onTap: () => setState(() => type = 'public')),
          const SizedBox(height: 14),
          LabeledField(label: tr('Назва'), child: GcField(controller: name, label: tr('Наприклад, «Кіберкотлета UA»'), onChanged: (_) => setState(() {}))),
          const SizedBox(height: 12),
          LabeledField(
            label: tr('Тематика'),
            child: GcSelect<String>(
              value: categories.containsKey(category) ? category : null,
              expand: true,
              items: [for (final e in categories.entries) (e.key, '${e.value}')],
              onChanged: (value) => setState(() => category = value ?? category),
            ),
          ),
          if (type == 'group') ...[
            SizedBox(height: 12),
            Segmented(
              options: [SegmentOption('open', tr('Відкрита'), icon: LucideIcons.lockOpen), SegmentOption('closed', tr('Закрита'), icon: LucideIcons.lock)],
              selected: privacy,
              onSelect: (value) => setState(() => privacy = value),
            ),
            if (templates.isNotEmpty) ...[
              const SizedBox(height: 12),
              LabeledField(
                label: tr('Шаблон каналів і ролей'),
                child: GcSelect<String>(
                  value: template ?? '',
                  expand: true,
                  items: [('', tr('Без шаблону')), for (final t in templates) ('${t['key']}', tr(text(t['name']) ?? ''))],
                  onChanged: (value) => setState(() {
                    template = value == null || value.isEmpty ? null : value;
                    final chosen = _chosen;
                    if (chosen != null) category = text(chosen['category']) ?? category;
                  }),
                ),
              ),
              if (_chosen case final t?)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    '${tr(text(t['text']) ?? '')}\n${maps(t['channels']).map((c) => '${c['type'] == 'voice' ? '🔊' : '#'} ${c['name']}').join('   ')}',
                    style: body(12.5, color: muted).copyWith(height: 1.5),
                  ),
                ),
            ],
          ],
          const SizedBox(height: 18),
          PrimaryButton(label: tr('Створити спільноту'), busy: busy, onPressed: name.text.trim().length >= 3 ? _submit : null),
        ],
      ),
    );
  }
}

class _TypeOption extends StatelessWidget {
  const _TypeOption({required this.selected, required this.icon, required this.title, required this.text, required this.onTap});
  final bool selected;
  final IconData icon;
  final String title;
  final String text;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GlassOption(
 selected: selected, radius: 16,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            Icon(icon, color: selected ? accent : muted),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: body(14.5, weight: FontWeight.w700)),
                Text(text, style: body(12.5, color: muted)),
              ]),
            ),
          ]),
        ),
      );
  }
}

// ───────────────────────── Сторінка спільноти ─────────────────────────

class CommunityScreen extends StatefulWidget {
  const CommunityScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityScreen> createState() => _CommunityScreenState();
}

class _CommunityScreenState extends State<CommunityScreen> {
  Map<String, dynamic>? page;
  Object? error;
  // «Стіна» — як група ВК, «Канали» — як сервер Discord, «Розділи» — решта інструментів.
  String view = 'wall';
  late final pager = PostPager((p) => AppScope.read(context).session.api.get('/api/v1/communities/${widget.slug}?page=$p'));

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  /// Розділи спільноти — ті самі картки-картинки, що в сім’ї й клані (відкривають свій екран).
  Widget _sections(BuildContext context, Map<String, dynamic> c, Map<String, dynamic> can, Map<String, dynamic> stats, Map<String, dynamic>? membership, Map<String, dynamic>? photos) {
    final session = AppScope.read(context).session;
    final rules = mapOf(page?['rules']);
    final active = membership?['status'] == 'active';
    final manage = can['manage'] == true;
    final requests = intOf(stats['requests']);
    final isPublic = c['type'] == 'public';
    final sections = <(String, String, IconData)>[
      if (session.pluginOn('community_channels') && active) ('channels', tr('Канали'), LucideIcons.hash),
      ('members', isPublic ? tr('Підписники') : tr('Учасники'), LucideIcons.usersRound),
      if (session.pluginOn('community_calendar')) ('calendar', tr('Календар'), LucideIcons.calendarDays),
      ('photos', tr('Фото'), LucideIcons.camera),
      if (session.pluginOn('community_wiki')) ('wiki', tr('Вікі'), LucideIcons.bookOpen),
      if (rules['rules'] == true) ('rules', tr('Правила'), LucideIcons.scale),
      if (rules['handbook'] == true) ('handbook', tr('Довідник'), LucideIcons.bookMarked),
      if (manage) ('log', tr('Журнал'), LucideIcons.scrollText),
      if (manage) ('settings', tr('Керування'), LucideIcons.settings),
    ];
    final live = <String, SectionLive>{
      'channels': SectionLive('#', tr('Текстові канали спільноти')),
      'members': manage && requests > 0
          ? SectionLive('$requests', tr('заявок на вступ'), hot: true)
          : SectionLive(compact(stats['members']), isPublic ? tr('підписників') : tr('учасників')),
      'calendar': SectionLive(tr('Події'), tr('Зустрічі й турніри')),
      'photos': SectionLive(compact(photos?['count'] ?? 0), tr('фото')),
      'wiki': SectionLive(tr('Статті'), tr('Довідник спільноти')),
      'rules': SectionLive(tr('Прочитати'), tr('Правила спільноти')),
      'handbook': SectionLive(tr('Прочитати'), tr('Довідник спільноти')),
      'log': SectionLive(tr('Дії'), tr('Хто що змінив')),
      'settings': SectionLive(tr('Налаштування'), tr('Профіль, ролі, модерація')),
    };
    return SectionTilesGrid(
      sections: sections,
      live: live,
      art: const {'channels': 'chat', 'calendar': 'events', 'rules': 'charter', 'handbook': 'wiki', 'log': 'audit'},
      wide: const {'channels'},
      columns: MediaQuery.sizeOf(context).width >= 600 ? 4 : 3,
      onOpen: (key) async {
        if (key == 'rules' || key == 'handbook') return _showPage(context, key);
        final path = '/communities/${widget.slug}/$key${key == 'members' && manage && requests > 0 ? '?tab=requests' : ''}';
        await context.push(path);
        if (mounted && (key == 'settings' || key == 'members')) _load();
      },
    );
  }

  /// Правила чи довідник спільноти: розділи за рядками «# Заголовок».
  Future<void> _showPage(BuildContext context, String kind) async {
    final api = AppScope.read(context).session.api;
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      elevation: 0,
      isScrollControlled: true,
      builder: (sheet) => ArcticGlassSheetSurface(child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.85,
        maxChildSize: 0.95,
        builder: (sheet, controller) => FutureBuilder<Map<String, dynamic>>(
          future: api.get(Api.site('/c/${widget.slug}/$kind')),
          builder: (sheet, snap) {
            if (snap.hasError) return Padding(padding: const EdgeInsets.all(24), child: Text(tr('Не вдалося завантажити. Спробуйте ще раз.'), style: body(14.5, color: muted)));
            if (!snap.hasData) return ScreenSkeleton(id: 'community_text.$kind', like: SkeletonLike.lines);
            final lines = (text(snap.data!['text']) ?? '').split(RegExp(r'\r?\n'));
            return ListView(controller: controller, padding: const EdgeInsets.fromLTRB(20, 20, 20, 32), children: [
              Text(kind == 'rules' ? tr('Правила') : tr('Довідник'), style: display(20)),
              const SizedBox(height: 14),
              for (final line in lines)
                if (RegExp(r'^#{1,3}\s+').hasMatch(line.trim()))
                  Padding(padding: const EdgeInsets.only(top: 14, bottom: 6), child: Text(line.trim().replaceFirst(RegExp(r'^#{1,3}\s+'), ''), style: display(16)))
                else
                  Text(line, style: body(14.5, color: soft).copyWith(height: 1.5)),
            ]);
          },
        ),
      )),
    );
  }

  Future<void> _load() async {
    final api = AppScope.read(context).session.api;
    try {
      final data = await api.get(Api.site('/c/${widget.slug}'));
      final canView = mapOf(data['can'])['view'] != false;
      if (canView) {
        await pager.reset();
      } else {
        pager.posts.clear();
      }
      if (mounted) {
        setState(() {
          page = data;
          error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _more() async {
    try {
      if (await pager.next() && mounted) setState(() {});
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) {
      return error == null
          ? const ScreenSkeleton(id: 'community', like: SkeletonLike.community)
          : Center(child: Padding(padding: const EdgeInsets.all(20), child: EmptyState(icon: LucideIcons.usersRound, title: tr('Спільнота недоступна'), text: '$error', action: tr('Спробувати знову'), onAction: _load)));
    }
    final c = mapOf(data['community']);
    final can = mapOf(data['can']);
    final stats = mapOf(data['stats']);
    final membership = data['membership'] is Map ? mapOf(data['membership']) : null;
    final members = maps(data['members']);
    final managers = maps(data['managers']);
    final photos = data['photos'] is Map ? mapOf(data['photos']) : null;
    final count = intOf(stats['members']);
    final friends = intOf(stats['friends']);

    return ScreenScroll(
      onRefresh: _load,
      children: [
        Glass(
          padding: EdgeInsets.zero,
          radius: 26,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                height: 200,
                child: Stack(clipBehavior: Clip.none, children: [
                  Positioned.fill(
                    bottom: 50,
                    child: ClipRRect(
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
                      child: text(c['cover_url']) != null
                          ? NetImage(text(c['cover_url']))
                          : Container(decoration: const BoxDecoration(gradient: LinearGradient(colors: [Color(0xFF26306B), Color(0xFF4B2A7E), Color(0xFF151A30)]))),
                    ),
                  ),
                  Positioned(left: 18, bottom: 0, child: Avatar(url: text(c['avatar_url']), name: text(c['name']) ?? '?', size: 96, square: true, ring: true)),
                ]),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 18, 18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Flexible(child: Text(text(c['name']) ?? '', style: display(22))),
                      if (c['is_verified'] == true) ...[const SizedBox(width: 6), Icon(LucideIcons.badgeCheck, color: primary, size: 20)],
                    ]),
                    if (text(c['invite_badge']) != null) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(label: '🏆 ${text(c['invite_badge'])}', color: gold)),
                    if (text(c['status']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(text(c['status'])!, style: body(14, color: soft))),
                    const SizedBox(height: 8),
                    Wrap(spacing: 8, runSpacing: 6, children: [
                      Pill(label: communityKind(c), icon: c['privacy'] == 'closed' ? LucideIcons.lock : LucideIcons.globe),
                      if (text(c['category_label']) != null) Pill(label: text(c['category_label'])!),
                      if (membership?['role'] != null && membership?['status'] == 'active') Pill(label: communityRoles[membership!['role']] ?? '', color: gold),
                    ]),
                    const SizedBox(height: 14),
                    Row(children: [
                      Expanded(child: StatColumn(compact(count), membersLabel(c, count), onTap: can['view'] != false ? () => context.push('/communities/${widget.slug}/members') : null)),
                      Expanded(child: StatColumn(compact(stats['posts']), plural(intOf(stats['posts']), 'запис', 'записи', 'записів'))),
                      if (intOf(stats['online']) > 0) Expanded(child: StatColumn(compact(stats['online']), tr('онлайн'))),
                      if (friends > 0) Expanded(child: StatColumn('$friends', plural(friends, 'ваш друг', 'ваші друзі', 'ваших друзів'))),
                    ]),
                    const SizedBox(height: 14),
                    Wrap(spacing: 10, runSpacing: 10, children: [
                      JoinButton(community: {...c, 'membership': membership}, onChanged: (_) => _load()),
                    ]),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        LeadershipCard(state: data['leadership'], onChanged: _load),
        if (membership == null) JoinGuide(kind: 'community', mode: c['privacy'] == 'closed' ? 'request' : 'open'),
        if (can['view'] == false) ...[
          DiscussionsButton(type: 'community', id: intOf(c['id']), title: text(c['name'])),
          const SizedBox(height: 12),
          EmptyState(icon: LucideIcons.lock, title: tr('Це закрита група'), text: tr('Записи та учасників бачать лише учасники. Подайте заявку — адміністратори розглянуть її найближчим часом.')),
        ] else ...[
          Segmented(
            options: [
              SegmentOption('wall', tr('Стіна'), icon: LucideIcons.newspaper),
              SegmentOption('channels', tr('Канали'), icon: LucideIcons.hash),
              SegmentOption('sections', tr('Розділи'), icon: LucideIcons.layoutGrid),
            ],
            selected: view,
            onSelect: (v) => setState(() => view = v),
          ),
          const SizedBox(height: 12),
          if (view == 'channels') ...[
            if (membership?['status'] != 'active')
              EmptyState(icon: LucideIcons.hash, title: tr('Канали — для учасників'), text: tr('Вступіть у спільноту, щоб писати в канали й заходити в голосові кімнати.'))
            else ...[
              if (AppScope.read(context).session.pluginOn('community_channels')) ...[
                CommunityChannelsCard(key: ValueKey('channels-${c['id']}'), slug: widget.slug),
                const SizedBox(height: 12),
              ],
              VoiceRoomsPanel(
                key: ValueKey('voice-community-${c['id']}'),
                type: 'community',
                id: intOf(c['id']),
                label: text(c['name']) ?? '',
                route: '/communities/${widget.slug}',
              ),
              ListenRoomPanel(key: ValueKey('listen-community-${c['id']}'), type: 'community', id: intOf(c['id'])),
],
          ] else if (view == 'sections') ...[
            _sections(context, c, can, stats, membership, photos),
            const SizedBox(height: 10),
            DiscussionsButton(type: 'community', id: intOf(c['id']), title: text(c['name'])),
          // Жива вікторина — лише для учасників (як на сайті).
          if (membership?['status'] == 'active' && AppScope.read(context).session.pluginOn('community_quiz')) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Вікторина'), icon: LucideIcons.circleHelp, compact: true, onPressed: () => context.push('/communities/${widget.slug}/quiz')),
          ],
          // AMA: питання заздалегідь, голоси, закріплені відповіді (група 15).
          if (membership?['status'] == 'active' && AppScope.read(context).session.pluginOn('community_ama')) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('AMA: питайте що завгодно'), icon: LucideIcons.messageCircleQuestion, compact: true, onPressed: () => context.push('/communities/${widget.slug}/ama')),
          ],
          // Ролі при вступі, партнери, статистика й перенесення з Discord (група 15C).
          if (membership?['status'] == 'active' && (AppScope.read(context).session.pluginOn('community_roles') || AppScope.read(context).session.pluginOn('community_partners'))) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Ролі й партнери'), icon: LucideIcons.tags, compact: true, onPressed: () => context.push('/communities/${widget.slug}/growth')),
          ],
          if (can['manage'] != true) ...[
            const SizedBox(height: 8),
            GhostButton(label: tr('Поскаржитися на спільноту'), icon: LucideIcons.flag, compact: true, color: muted, onPressed: () => reportContent(context, 'community', intOf(c['id']))),
          ],
          ] else ...[
          if (maps(page?['queue']).isNotEmpty) ...[
            PostQueueCard(slug: widget.slug, posts: maps(page?['queue']), onChanged: _load),
          ],
          if (intOf(page?['my_pending']) > 0) ...[
            const SizedBox(height: 10),
            Text(tr('Ваших записів на перевірці: {count}', {'count': page?['my_pending']}), style: body(12.5, color: gold)),
          ],
          if (text(c['description']) != null || text(c['website']) != null || text(c['city']) != null) ...[
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(tr('Інформація'), icon: LucideIcons.info),
                const SizedBox(height: 10),
                if (text(c['description']) != null) Text(text(c['description'])!, style: body(14, color: soft).copyWith(height: 1.5)),
                if (text(c['city']) != null) Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [Icon(LucideIcons.mapPin, size: 16, color: muted), const SizedBox(width: 8), Text(text(c['city'])!, style: body(13.5, color: soft))])),
                if (text(c['website']) != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: GestureDetector(
                      onTap: () => launchUrl(Uri.parse(text(c['website'])!), mode: LaunchMode.externalApplication),
                      child: Row(children: [Icon(LucideIcons.link, size: 16, color: muted), const SizedBox(width: 8), Flexible(child: Text(text(c['website'])!.replaceFirst(RegExp(r'^https?://'), ''), style: body(13.5, color: const Color(0xFF9AA8FF))))]),
                    ),
                  ),
              ]),
            ),
          ],
          if (members.isNotEmpty) ...[
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(c['type'] == 'public' ? tr('Підписники') : tr('Учасники'), icon: LucideIcons.usersRound, trailing: compact(count), onTrailing: () => context.push('/communities/${widget.slug}/members')),
                const SizedBox(height: 12),
                Wrap(spacing: 14, runSpacing: 12, children: [
                  for (final user in members)
                    GestureDetector(
                      onTap: () => context.push('/u/${user['username']}'),
                      child: SizedBox(
                        width: 58,
                        child: Column(children: [
                          Avatar(url: text(user['avatar_url']), name: text(user['name']) ?? '?', size: 50, online: user['is_online'] == true),
                          const SizedBox(height: 6),
                          FitText(text(user['first_name']) ?? '', style: body(11.5, color: soft)),
                        ]),
                      ),
                    ),
                ]),
              ]),
            ),
          ],
          if (managers.isNotEmpty) ...[
            const SizedBox(height: 12),
            Glass(
              padding: const EdgeInsets.fromLTRB(12, 14, 12, 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Padding(padding: EdgeInsets.only(left: 4), child: CardTitle(tr('Керівники'), icon: LucideIcons.crown)),
                for (final user in managers) UserTile(user: user, subtitle: communityRoles[user['role']] ?? ''),
              ]),
            ),
          ],
          if (photos != null && (intOf(photos['count']) > 0 || photos['can_create'] == true)) ...[
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CardTitle(tr('Фотографії'), icon: LucideIcons.images, trailing: intOf(photos['count']) > 0 ? '${photos['count']}' : null, onTrailing: () => context.push('/communities/${widget.slug}/photos')),
                const SizedBox(height: 12),
                if (maps(photos['items']).isEmpty)
                  GhostButton(label: tr('Створити альбом'), icon: LucideIcons.imagePlus, onPressed: () => context.push('/communities/${widget.slug}/photos'))
                else
                  GridView.count(
                    crossAxisCount: 3,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: 4,
                    crossAxisSpacing: 4,
                    children: [
                      for (final photo in maps(photos['items']))
                        TapLabel(tr('Відкрити фото'), child: GestureDetector(onTap: () => context.push(_albumPath(text(photo['href']))), child: NetImage(text(photo['url']), radius: 10))),
                    ],
                  ),
              ]),
            ),
          ],
          if (can['post'] == true) ...[
            const SizedBox(height: 12),
            Composer(
              community: widget.slug,
              communityName: text(c['name']),
              communityAvatar: text(c['avatar_url']),
              canPostAsCommunity: can['post_as_community'] == true,
              onPosted: _load,
            ),
          ],
          const SizedBox(height: 12),
          if (pager.posts.isEmpty)
            EmptyState(
              icon: LucideIcons.messagesSquare,
              title: tr('Тут поки тихо'),
              text: can['post'] == true ? tr('Опублікуйте перший запис — розкажіть, про що ця спільнота.') : tr('Новини з’являться тут, щойно адміністратори щось опублікують.'),
            )
          else ...[
            for (final post in pager.posts) PostCard(key: ValueKey('c-${post['id']}'), post: post, onDeleted: () => pager.posts.remove(post)),
            LoadMore(more: pager.more, onMore: _more),
          ],
          ],
        ],
      ],
    );
  }
}

/// Канали спільноти просто на її сторінці — як бічна панель сервера Discord: категорії, # текстові,
/// 📣 оголошення, 🔊 голосові з тими, хто зараз у каналі, і лічильник непрочитаних.
class CommunityChannelsCard extends StatefulWidget {
  const CommunityChannelsCard({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityChannelsCard> createState() => _CommunityChannelsCardState();
}

class _CommunityChannelsCardState extends State<CommunityChannelsCard> {
  Map<String, dynamic>? data;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = await loadCommunityChannels(AppScope.read(context).session.api, widget.slug);
      if (mounted) setState(() => data = d);
    } catch (_) {
      if (mounted) setState(() => data = const {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return const ListSkeleton(id: 'community_channels_card', like: SkeletonLike.channels);
    final groups = communityChannelGroups(d);
    final api = AppScope.read(context).session.api;
    return Glass(
      padding: const EdgeInsets.fromLTRB(6, 10, 6, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: CardTitle(tr('Канали'), icon: LucideIcons.hash, trailing: tr('Усі'), onTrailing: () => context.push('/communities/${widget.slug}/channels')),
        ),
        if (groups.isEmpty)
          Padding(padding: const EdgeInsets.all(10), child: Text(tr('Каналів поки немає.'), style: body(13, color: muted))),
        for (final (i, (title, channels)) in groups.indexed)
          ChannelCategory(
            key: ValueKey((widget.slug, i, title)),
            title: title,
            channels: channels,
            onOpen: (ch) => openCommunityChannel(context, api, widget.slug, ch),
          ),
      ]),
    );
  }
}

/// `/albums/5?photo=9` → маршрут застосунку.
String _albumPath(String? href) {
  final uri = Uri.tryParse(href ?? '');
  if (uri == null) return '/photos';
  final segments = uri.pathSegments;
  if (segments.length >= 2 && segments.first == 'albums') return '/albums/${segments[1]}${uri.hasQuery ? '?${uri.query}' : ''}';
  if (segments.length >= 2 && segments.first == 'posts') return '/posts/${segments[1]}';
  return '/photos';
}

String albumPathFor(String? href) => _albumPath(href);

// ───────────────────────── Учасники ─────────────────────────

class CommunityMembersScreen extends StatefulWidget {
  const CommunityMembersScreen({required this.slug, this.tab = 'all', super.key});
  final String slug;
  final String tab;

  @override
  State<CommunityMembersScreen> createState() => _CommunityMembersScreenState();
}

class _CommunityMembersScreenState extends State<CommunityMembersScreen> {
  late String tab = widget.tab;
  final query = TextEditingController();
  Map<String, dynamic> page = {};
  final items = <Map<String, dynamic>>[];
  int current = 0;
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
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Api get api => AppScope.read(context).session.api;

  Future<void> _load({bool reset = false}) async {
    if (reset) {
      setState(() => loading = true);
      current = 0;
    }
    final params = Uri(queryParameters: {'tab': tab, if (query.text.trim().isNotEmpty) 'q': query.text.trim(), 'page': '${current + 1}'}).query;
    try {
      final data = await api.get(Api.site('/c/${widget.slug}/members?$params'));
      final listing = Listing.parse(data['members']);
      if (!mounted) return;
      setState(() {
        page = data;
        if (reset) items.clear();
        items.addAll(listing.items);
        current = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _act(Future<dynamic> Function() action) async {
    if (await attempt(context, action)) _load(reset: true);
  }

  /// Захист від нальоту: лише адміністраторам.
  Widget _raidCard(Map<String, dynamic> raid) {
    final active = raid['active'] == true;
    final count = intOf(raid['newcomers']);
    final until = DateTime.tryParse('${raid['until']}')?.toLocal();
    final time = until == null ? '' : '${until.hour.toString().padLeft(2, '0')}:${until.minute.toString().padLeft(2, '0')}';
    final path = Api.site('/c/${widget.slug}/raid');
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(active ? tr('Захист від нальоту діє до {time}', {'time': time}) : tr('Захист від нальоту'), icon: active ? LucideIcons.shieldAlert : LucideIcons.shieldCheck),
        const SizedBox(height: 4),
        Text(
          active
              ? tr('Вступ лише за заявкою, новачки не пишуть. Зайшло під час нальоту: {count}.', {'count': count})
              : tr('Вмикається сам, коли масово заходять чужі. Можна ввімкнути й вручну — на годину.'),
          style: body(13, color: muted),
        ),
        const SizedBox(height: 10),
        if (active && count > 0) ...[
          GhostButton(
            label: tr('Прибрати новачків'),
            icon: LucideIcons.userRoundMinus,
            color: dangerSoft,
            onPressed: () async {
              if (!await confirm(context, tr('Прибрати всіх, хто зайшов під час нальоту: {count}? Керівників це не зачепить.', {'count': count}), action: tr('Прибрати'), danger: true)) return;
              await _act(() => api.delete('$path/newcomers'));
            },
          ),
          const SizedBox(height: 8),
        ],
        GhostButton(label: active ? tr('Вимкнути') : tr('Увімкнути'), onPressed: () => _act(() => api.put(path, {'on': !active}))),
      ]),
    );
  }

  Future<void> _memberMenu(Map<String, dynamic> member) async {
    final myRole = text(mapOf(page['my'])['role']);
    final username = member['username'];
    final choice = await showGcSheet<String>(
      context,
      title: text(member['name']),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          SheetAction(icon: LucideIcons.userRound, label: tr('Відкрити профіль'), onTap: () => Navigator.pop(sheet, 'profile')),
          for (final role in ['admin', 'editor', 'member'])
            if (role != member['role']) SheetAction(icon: LucideIcons.idCard, label: tr('Зробити: {v}', {'v': communityRoles[role]}), onTap: () => Navigator.pop(sheet, 'role:$role')),
          if (myRole == 'owner') SheetAction(icon: LucideIcons.crown, label: tr('Передати права власника'), color: gold, onTap: () => Navigator.pop(sheet, 'role:owner')),
          if (AppScope.read(context).session.pluginOn('community_points')) SheetAction(icon: LucideIcons.star, label: tr('Додати або зняти бали'), onTap: () => Navigator.pop(sheet, 'points')),
          SheetAction(icon: LucideIcons.userRoundMinus, label: tr('Видалити зі спільноти'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'remove')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    if (choice == 'profile') {
      context.push('/u/$username');
    } else if (choice == 'points') {
      if (await grantCommunityPoints(context, api, widget.slug, member) && mounted) _load(reset: true);
    } else if (choice == 'remove') {
      if (await confirm(context, tr('Видалити {v}?', {'v': member['name']}), action: tr('Видалити'), danger: true)) await _act(() => api.delete(Api.site('/c/${widget.slug}/members/$username')));
    } else if (choice.startsWith('role:')) {
      final role = choice.substring(5);
      if (role == 'owner' && !await confirm(context, tr('Запропонувати лідерство {name}?', {'name': member['name']}), text: tr('Лідер зміниться, лише коли людина погодиться.'), action: tr('Запропонувати'), danger: true)) return;
      await _act(() => api.patch(Api.site('/c/${widget.slug}/members/$username'), {'role': role}));
    }
  }

  @override
  Widget build(BuildContext context) {
    final counts = mapOf(page['counts']);
    final admin = page['isAdmin'] == true;
    // Заявки бачить адмін або той, кому роль дає право їх розглядати.
    final review = page['canReview'] == true || admin;
    final community = mapOf(page['community']);
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        Row(children: [
          RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.pop()),
          const SizedBox(width: 8),
          Expanded(child: FitText(text(community['name']) ?? tr('Учасники'), style: display(18))),
        ]),
        const SizedBox(height: 12),
        Glass(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            Segmented(
              scroll: true,
              options: [
                SegmentOption('all', tr('Усі'), count: counts['all']),
                SegmentOption('managers', tr('Керівники'), count: counts['managers']),
                SegmentOption('friends', tr('Друзі'), count: counts['friends']),
                if (review) SegmentOption('requests', tr('Заявки'), count: intOf(counts['requests']) > 0 ? counts['requests'] : null),
              ],
              selected: tab,
              onSelect: (value) {
                setState(() => tab = value);
                _load(reset: true);
              },
            ),
            const SizedBox(height: 10),
            GcField(
              controller: query,
              label: tr('Пошук учасників'),
              icon: LucideIcons.search,
              dense: true,
              onChanged: (_) {
                debounce?.cancel();
                debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
          ]),
        ),
        if (page['raid'] is Map) ...[const SizedBox(height: 12), _raidCard(mapOf(page['raid']))],
        const SizedBox(height: 12),
        if (loading && items.isEmpty)
          const ListSkeleton(id: 'community_members', like: SkeletonLike.people, rows: 5)
        else if (items.isEmpty)
          QuietEmpty(icon: LucideIcons.usersRound, text: tab == 'requests' ? tr('Нових заявок немає') : tr('Нікого не знайдено'))
        else
          Glass(
            padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
            child: Column(children: [
              for (final member in items) ...[
                UserTile(
                  user: member,
                  subtitle: tab == 'requests' ? tr('Заявка {v}', {'v': ago(member['joined_at'])}) : (communityRoles[member['role']] ?? '') + (member['is_friend'] == true ? tr(' · ваш друг') : ''),
                  trailing: tab == 'requests'
                      ? Row(mainAxisSize: MainAxisSize.min, children: [
                          IconButton(tooltip: tr('Прийняти'), onPressed: () => _act(() => api.post(Api.site('/c/${widget.slug}/members/${member['username']}/approve'))), icon: Icon(LucideIcons.circleCheck, color: green)),
                          IconButton(tooltip: tr('Відхилити'), onPressed: () => _act(() => api.delete(Api.site('/c/${widget.slug}/members/${member['username']}/request'))), icon: const Icon(LucideIcons.circleX, color: dangerSoft)),
                        ])
                      : admin && member['role'] != 'owner' && intOf(member['id']) != AppScope.of(context).session.myId
                          ? IconButton(tooltip: tr('Дії з учасником'), onPressed: () => _memberMenu(member), icon: Icon(LucideIcons.ellipsis, color: muted))
                          : null,
                ),
                if (tab == 'requests') _RequestAnswers(answers: maps(member['answers'])),
              ],
            ]),
          ),
        LoadMore(more: more && !loading, onMore: _load),
      ],
    );
  }
}

/// Відповіді анкети під заявкою — щоб адмін бачив, що людина написала.
class _RequestAnswers extends StatelessWidget {
  const _RequestAnswers({required this.answers});
  final List<Map<String, dynamic>> answers;

  @override
  Widget build(BuildContext context) {
    if (answers.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(56, 0, 12, 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final a in answers) ...[
          Text(text(a['q']) ?? text(a['question']) ?? '', style: body(12, color: muted, weight: FontWeight.w600)),
          const SizedBox(height: 2),
          Text(text(a['a']) ?? text(a['answer']) ?? '', style: body(13, color: soft)),
          const SizedBox(height: 6),
        ],
      ]),
    );
  }
}

// ───────────────────────── Налаштування ─────────────────────────

class CommunitySettingsScreen extends StatefulWidget {
  const CommunitySettingsScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunitySettingsScreen> createState() => _CommunitySettingsScreenState();
}

class _CommunitySettingsScreenState extends State<CommunitySettingsScreen> {
  Map<String, dynamic>? page;
  final name = TextEditingController();
  final slug = TextEditingController();
  final status = TextEditingController();
  final description = TextEditingController();
  final website = TextEditingController();
  final city = TextEditingController();
  final joinQuestions = TextEditingController();
  String type = 'group';
  String privacy = 'open';
  String wall = 'open';
  String category = 'games';
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    for (final c in [name, slug, status, description, website, city, joinQuestions]) {
      c.dispose();
    }
    super.dispose();
  }

  Api get api => AppScope.read(context).session.api;

  Future<void> _load() async {
    try {
      final data = await api.get(Api.site('/c/${widget.slug}/settings'));
      final c = mapOf(data['community']);
      if (!mounted) return;
      setState(() {
        page = data;
        name.text = text(c['name']) ?? '';
        slug.text = text(c['slug']) ?? '';
        status.text = text(c['status']) ?? '';
        description.text = text(c['description']) ?? '';
        website.text = text(c['website']) ?? '';
        city.text = text(c['city']) ?? '';
        joinQuestions.text = text(mapOf(data['extras'])['join_questions']) ?? communityJoinQuestions(c).join('\n');
        type = text(c['type']) ?? 'group';
        privacy = text(c['privacy']) ?? 'open';
        wall = text(c['wall']) ?? 'open';
        category = text(c['category']) ?? 'games';
      });
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  /// Анкета живе в правилах спільноти (PATCH settings/rules), не в основній картці.
  Future<void> _saveQuestions() async {
    final extras = mapOf(page?['extras']);
    // Без уже збережених правил не шлемо патч: порожній набір затер би їх.
    if (!extras.containsKey('slow_mode')) return;
    await api.patch(Api.site('/c/${widget.slug}/settings/rules'), {
      'rules': extras['rules'] ?? '',
      'handbook': extras['handbook'] ?? '',
      'welcome': extras['welcome'] ?? '',
      'banned_words': extras['banned_words'] ?? '',
      'post_tags': extras['post_tags'] ?? '',
      'slow_mode': intOf(extras['slow_mode']),
      'premoderation': extras['premoderation'] == true,
      'weekly_digest': extras['weekly_digest'] == true,
      'join_questions': joinQuestions.text.trim(),
      'wiki_open': extras['wiki_open'] == true,
      'rules_accept': extras['rules_accept'] == true,
    });
  }

  Future<void> _save() async {
    setState(() => busy = true);
    try {
      final editQuestions = page?['isOwner'] == true && AppScope.read(context).session.pluginOn('join_forms');
      if (editQuestions) await _saveQuestions();
      if (!mounted) return;
      final result = await api.patch(Api.site('/c/${widget.slug}/settings'), {
        'name': name.text.trim(),
        'slug': slug.text.trim(),
        'type': type,
        'privacy': type == 'public' ? 'open' : privacy,
        'wall': wall,
        'category': category,
        'status': status.text.trim(),
        'description': description.text.trim(),
        'website': website.text.trim(),
        'city': city.text.trim(),
      });
      if (!mounted) return;
      toast(context, text(result['message']) ?? tr('Збережено.'));
      final redirect = text(result['redirect']);
      final nextSlug = redirect != null && redirect.startsWith('/c/') ? redirect.split('/')[2] : slug.text.trim();
      if (nextSlug != widget.slug) {
        context.go('/communities/$nextSlug');
      } else if (editQuestions) {
        await _load();
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _image(String field) async {
    final picked = await MediaPick.image(imageQuality: 90, maxWidth: field == 'cover' ? 2400 : 1000);
    if (picked == null || !mounted) return;
    final file = await http.MultipartFile.fromPath(field, picked.path, filename: picked.name);
    if (!mounted) return;
    if (await attempt(context, () => api.upload(Api.site('/c/${widget.slug}/images/$field'), {}, [file]))) _load();
  }

  Future<void> _delete() async {
    final slug = widget.slug;
    final typed = await askText(context, tr('Підтвердження видалення'), hint: tr('Введіть «{slug}»', {'slug': slug}), action: tr('Видалити'));
    if (typed == null || !mounted) return;
    if (typed.trim() != slug) {
      toast(context, tr('Введіть адресу спільноти, щоб підтвердити видалення.'));
      return;
    }
    if (await attempt(context, () => api.delete(Api.site('/c/$slug'), {'confirm': slug}))) {
      if (mounted) context.go('/communities');
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return const ScreenSkeleton(id: 'community_settings', like: SkeletonLike.form);
    final c = mapOf(data['community']);
    final categories = mapOf(data['categories']);
    return ScreenScroll(
      children: [
        Row(children: [
          RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.pop()),
          const SizedBox(width: 8),
          Expanded(child: Text(tr('Керування спільнотою'), style: display(18))),
          RoundIcon(icon: LucideIcons.history, onTap: () => context.push('/communities/${widget.slug}/log')),
        ]),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CardTitle(tr('Оформлення'), icon: LucideIcons.palette),
            const SizedBox(height: 12),
            Row(children: [
              Avatar(url: text(c['avatar_url']), name: text(c['name']) ?? '?', size: 64, square: true),
              const SizedBox(width: 12),
              Expanded(
                child: Column(children: [
                  GhostButton(label: tr('Змінити аватар'), icon: LucideIcons.camera, compact: true, onPressed: () => _image('avatar')),
                  const SizedBox(height: 8),
                  GhostButton(label: tr('Змінити обкладинку'), icon: LucideIcons.wallpaper, compact: true, onPressed: () => _image('cover')),
                ]),
              ),
            ]),
          ]),
        ),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Основне'), icon: LucideIcons.slidersHorizontal),
            const SizedBox(height: 12),
            LabeledField(label: tr('Назва'), child: GcField(controller: name, label: tr('Назва'))),
            const SizedBox(height: 10),
            LabeledField(label: tr('Адреса'), hint: 'gamecon.online/c/…', child: GcField(controller: slug, label: 'adresa', prefixText: '/c/')),
            const SizedBox(height: 10),
            LabeledField(label: tr('Статус'), child: GcField(controller: status, label: tr('Коротко про головне'))),
            const SizedBox(height: 10),
            LabeledField(label: tr('Опис'), child: GcField(controller: description, label: tr('Про що ця спільнота'), maxLines: 6, minLines: 3)),
            const SizedBox(height: 10),
            LabeledField(
              label: tr('Тематика'),
              child: GcSelect<String>(value: categories.containsKey(category) ? category : null, expand: true, items: [for (final e in categories.entries) (e.key, '${e.value}')], onChanged: (v) => setState(() => category = v ?? category)),
            ),
            const SizedBox(height: 10),
            LabeledField(label: tr('Сайт'), child: GcField(controller: website, label: 'https://', keyboard: TextInputType.url)),
            const SizedBox(height: 10),
            LabeledField(label: tr('Місто'), child: GcField(controller: city, label: tr('Місто'))),
            if (data['isOwner'] == true && AppScope.read(context).session.pluginOn('join_forms')) ...[
              const SizedBox(height: 10),
              LabeledField(
                label: tr('Анкета вступу'),
                hint: tr('Для закритої спільноти: до 5 питань, по одному в рядку. Відповіді — у заявці.'),
                child: GcField(
                  controller: joinQuestions,
                  label: tr('Питання для заявки'),
                  maxLines: 6,
                  minLines: 3,
                  onChanged: (value) {
                    if (value.length <= 1500) return;
                    joinQuestions.value = TextEditingValue(text: value.substring(0, 1500), selection: const TextSelection.collapsed(offset: 1500));
                  },
                ),
              ),
            ],
          ]),
        ),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Доступ'), icon: LucideIcons.lock),
            SizedBox(height: 12),
            Segmented(
              options: [SegmentOption('group', tr('Група')), SegmentOption('public', tr('Публічна сторінка'))],
              selected: type,
              onSelect: (v) => setState(() => type = v),
            ),
            if (type == 'group') ...[
              SizedBox(height: 10),
              Segmented(
                options: [SegmentOption('open', tr('Відкрита'), icon: LucideIcons.lockOpen), SegmentOption('closed', tr('Закрита'), icon: LucideIcons.lock)],
                selected: privacy,
                onSelect: (v) => setState(() => privacy = v),
              ),
            ],
            const SizedBox(height: 10),
            Text(tr('Хто публікує на стіні'), style: body(13, color: muted)),
            SizedBox(height: 6),
            Segmented(
              options: [SegmentOption('open', tr('Усі учасники')), SegmentOption('closed', tr('Лише керівники'))],
              selected: wall,
              onSelect: (v) => setState(() => wall = v),
            ),
          ]),
        ),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('Зберегти'), icon: LucideIcons.check, busy: busy, onPressed: _save),
        if (data['extras'] is Map) ...[
          const SizedBox(height: 14),
          CommunityRulesCard(
            key: ValueKey('rules-${data['extras'].hashCode}'),
            slug: widget.slug,
            extras: mapOf(data['extras']),
            slowModes: [for (final s in (data['slowModes'] as List? ?? const [])) intOf(s)],
            onSaved: _load,
          ),
        ],
        if (data['access'] is Map) ...[
          const SizedBox(height: 14),
          CommunityAccessCard(key: ValueKey('access-${data['access'].hashCode}'), slug: widget.slug, access: mapOf(data['access']), closed: c['privacy'] == 'closed', onSaved: _load),
        ],
        const SizedBox(height: 10),
        InviteShareButton(path: '/c/${widget.slug}/invite-link', name: text(c['name'])),
        const SizedBox(height: 10),
        GhostButton(label: tr('Учасники й заявки'), icon: LucideIcons.usersRound, onPressed: () => context.push('/communities/${widget.slug}/members')),
        if (intOf(mapOf(data['community'])['id']) > 0) ...[const SizedBox(height: 14), GroupBotsCard(type: 'community', id: intOf(mapOf(data['community'])['id']))],
        if (data['isOwner'] == true) ...[
          const SizedBox(height: 22),
          DangerButton(label: tr('Видалити спільноту'), icon: LucideIcons.trash2, expand: true, onPressed: _delete),
        ],
      ],
    );
  }
}

/// Журнал дій керівників спільноти — як «Журнал дій» на сайті (/c/{slug}/log).
class CommunityLogScreen extends StatefulWidget {
  const CommunityLogScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunityLogScreen> createState() => _CommunityLogScreenState();
}

class _CommunityLogScreenState extends State<CommunityLogScreen> {
  String group = '';

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    final slug = widget.slug;
    return Remote(id: 'community_log', like: SkeletonLike.listing,
      watch: group,
      load: () => api.get(Api.site('/c/$slug/log${group.isEmpty ? '' : '?group=$group'}')),
      builder: (d, reload) {
        final entries = maps(d['entries']);
        final groups = mapOf(d['groups']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Журнал дій'), subtitle: tr('Хто з керівників кого прийняв чи вигнав, змінив ролі, видалив повідомлення, додав ботів і що змінив у налаштуваннях.')),
            if (groups.isNotEmpty)
              ChipRow(
                options: [('', tr('Усі')), for (final g in groups.entries) (g.key, tr('${g.value}'))],
                selected: group,
                onSelect: (v) => setState(() => group = v),
              ),
            if (entries.isEmpty) EmptyState(icon: LucideIcons.history, title: tr('Поки порожньо'), text: tr('Тут з’являтимуться дії адміністраторів і редакторів.')),
            for (final e in entries)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Glass(
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Avatar(url: text(mapOf(e['actor'])['avatar_url']), name: text(mapOf(e['actor'])['name']) ?? '?', size: 36),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${text(mapOf(e['actor'])['name']) ?? tr('Система')} · ${tr(text(e['label']) ?? '')}${e['target'] is Map ? ' · ${text(mapOf(e['target'])['name'])}' : ''}', style: body(14)),
                        if (text(e['note']) != null) Text(text(e['note'])!, style: body(12, color: muted), maxLines: 2, overflow: TextOverflow.ellipsis),
                        Text(ago(e['at']), style: body(11, color: muted)),
                      ]),
                    ),
                  ]),
                ),
              ),
          ],
        );
      },
    );
  }
}
