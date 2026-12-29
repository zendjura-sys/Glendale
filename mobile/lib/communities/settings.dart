import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../chat_bots.dart';
import '../community_admin.dart';
import '../invite_share.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../media_pick.dart';
import 'labels.dart';

// ───────────────────────── Налаштування ─────────────────────────

class CommunitySettingsScreen extends StatefulWidget {
  const CommunitySettingsScreen({required this.slug, super.key});
  final String slug;

  @override
  State<CommunitySettingsScreen> createState() => _CommunitySettingsScreenState();
}

class _CommunitySettingsScreenState extends SafeState<CommunitySettingsScreen> with FirstLoad {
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
      if (mounted) loadFailed(e, first: page == null);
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
    if (data == null) return firstLoad(const ScreenSkeleton(id: 'community_settings', like: SkeletonLike.form), _load);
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

class _CommunityLogScreenState extends SafeState<CommunityLogScreen> {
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
              ...[ChipRow(
                options: [('', tr('Усі')), for (final g in groups.entries) (g.key, tr('${g.value}'))],
                selected: group,
                onSelect: (v) => setState(() => group = v),
              ), const SizedBox(height: 12)],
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
