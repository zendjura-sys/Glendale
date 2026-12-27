import '../core/safe_state.dart';
import '../core/theme/motion_tokens.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../community_shell.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../feed.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../ui/glass_controls.dart';
import '../ui/big_text.dart';
import 'labels.dart';

// ───────────────────────── Каталог ─────────────────────────

class CommunitiesScreen extends StatefulWidget {
  const CommunitiesScreen({super.key});

  @override
  State<CommunitiesScreen> createState() => _CommunitiesScreenState();
}

class _CommunitiesScreenState extends SafeState<CommunitiesScreen> {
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
          trailing: PrimaryButton(label: tr('Створити'), icon: LucideIcons.plus, expand: false, compact: true, onPressed: _create),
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
                SegmentOption('mine', tr('Мої'), icon: LucideIcons.userRoundCheck, count: intOf(counts['mine']) > 0 ? counts['mine'] : null),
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
              height: grow(context, 36),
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

class _JoinButtonState extends SafeState<JoinButton> {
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
      form: true,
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
            padding: EdgeInsets.zero,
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
      form: true,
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
            padding: EdgeInsets.zero,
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

class _CreateCommunityState extends SafeState<_CreateCommunity> {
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
