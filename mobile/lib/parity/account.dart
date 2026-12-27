import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

// ───────────────────────── Посилання в профілі ─────────────────────────

class BioLinksScreen extends StatefulWidget {
  const BioLinksScreen({super.key});

  @override
  State<BioLinksScreen> createState() => _BioLinksScreenState();
}

class _BioLinksScreenState extends SafeState<BioLinksScreen> with FirstLoad {
  List<(TextEditingController, TextEditingController, int)>? rows;
  String? url;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = await AppScope.read(context).session.api.get(Api.site('/settings/links'));
      if (!mounted) return;
      setState(() {
        url = text(d['url']);
        rows = [for (final l in maps(d['links'])) (TextEditingController(text: text(l['title']) ?? ''), TextEditingController(text: text(l['url']) ?? ''), intOf(l['clicks']))];
      });
    } catch (e) {
      if (mounted) loadFailed(e, first: rows == null);
    }
  }

  @override
  void dispose() {
    for (final r in rows ?? const <(TextEditingController, TextEditingController, int)>[]) {
      r.$1.dispose();
      r.$2.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    await attempt(
      context,
      () => AppScope.read(context).session.api.put(Api.site('/settings/links'), {
        'links': [for (final r in rows!) if (r.$2.text.trim().isNotEmpty) {'title': r.$1.text.trim(), 'url': r.$2.text.trim()}],
      }),
      success: tr('Посилання збережено.'),
    );
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final list = rows;
    if (list == null) return firstLoad(const ScreenSkeleton(id: 'bio_links', like: SkeletonLike.form), _load);
    return ScreenScroll(children: [
      PageTitle(tr('Посилання в профілі'), subtitle: tr('Одна адреса з усіма вашими посиланнями — Twitch, YouTube, Discord.')),
      if (url != null)
        Glass(
          onTap: () async {
            await Clipboard.setData(ClipboardData(text: url!));
            if (context.mounted) toast(context, tr('Скопійовано.'));
          },
          child: Row(children: [Icon(LucideIcons.link, color: accent), const SizedBox(width: 10), Expanded(child: Text(url!, style: body(14, color: accent))), Icon(LucideIcons.copy, size: 16, color: muted)]),
        ),
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final (i, r) in list.indexed)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(children: [
                Expanded(child: Column(children: [GcField(controller: r.$1, label: tr('Назва'), dense: true), const SizedBox(height: 6), GcField(controller: r.$2, label: 'https://…', dense: true, keyboard: TextInputType.url)])),
                Column(children: [
                  IconButton(tooltip: tr('Прибрати'), onPressed: () => setState(() => list.removeAt(i)), icon: NeonIcon(LucideIcons.x, color: muted)),
                  Text(tr('{n} клік.', {'n': '${r.$3}'}), style: body(11, color: faint)),
                ]),
              ]),
            ),
          if (list.length < 12) GhostButton(label: tr('Додати посилання'), icon: LucideIcons.plus, compact: true, onPressed: () => setState(() => list.add((TextEditingController(), TextEditingController(), 0)))),
          const SizedBox(height: 10),
          PrimaryButton(label: tr('Зберегти'), icon: LucideIcons.check, busy: busy, onPressed: _save),
        ]),
      ),
    ]);
  }
}

// ───────────────────────── Тип акаунта й верифікація ─────────────────────────

class AccountTypeScreen extends StatefulWidget {
  const AccountTypeScreen({super.key});

  @override
  State<AccountTypeScreen> createState() => _AccountTypeScreenState();
}

class _AccountTypeScreenState extends SafeState<AccountTypeScreen> {
  String? type;
  final fields = <String, TextEditingController>{};

  @override
  void dispose() {
    for (final c in fields.values) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'account_type', like: SkeletonLike.form,
      load: () => api.get(Api.site('/settings/account-type')),
      builder: (d, reload) {
        final types = maps(d['types']);
        final current = mapOf(d['current']);
        type ??= text(current['type']) ?? 'personal';
        final details = mapOf(current['details']);
        final chosen = types.firstWhere((t) => t['key'] == type, orElse: () => types.isEmpty ? <String, dynamic>{} : types.first);
        final defs = chosen['fields'] is Map ? Map<String, dynamic>.from(chosen['fields'] as Map) : <String, dynamic>{};
        for (final k in defs.keys) {
          fields.putIfAbsent(k, () => TextEditingController(text: text(details[k]) ?? ''));
        }
        final verification = mapOf(d['verification']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Тип акаунта'), subtitle: tr('Стрімер, команда, бізнес — і відповідна позначка в профілі.')),
            if (maps(d['invitations']).isNotEmpty) ...[
              Glass(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  CardTitle(tr('Запрошення до складу'), icon: LucideIcons.usersRound),
                  for (final item in maps(d['invitations']))
                    Padding(
                      padding: const EdgeInsets.only(top: 10),
                      child: Row(children: [
                        Avatar(url: text(item['avatar_url']), name: text(item['name']) ?? '?', size: 38),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(text(item['name']) ?? '', style: body(14, weight: FontWeight.w600)),
                            Text([text(item['owner_type']), text(item['role'])].whereType<String>().join(' · '), style: body(12.5, color: muted)),
                          ]),
                        ),
                        if (item['link_status'] == 'pending') ...[
                          IconButton(
                            tooltip: tr('Підтвердити'),
                            icon: Icon(LucideIcons.check, color: green),
                            onPressed: () async {
                              await attempt(context, () => api.post(Api.site('/settings/account-type/links/${item['link_id']}'), {'accept': true}), success: tr('Збережено.'));
                              await reload();
                            },
                          ),
                          IconButton(
                            tooltip: tr('Відхилити'),
                            icon: Icon(LucideIcons.x, color: dangerSoft),
                            onPressed: () async {
                              await attempt(context, () => api.post(Api.site('/settings/account-type/links/${item['link_id']}'), {'accept': false}));
                              await reload();
                            },
                          ),
                        ] else
                          TextButton(
                            onPressed: () async {
                              if (!await confirm(context, tr('Вийти зі складу?'), action: tr('Вийти'), danger: true) || !context.mounted) return;
                              await attempt(context, () => api.delete(Api.site('/settings/account-type/links/${item['link_id']}')));
                              await reload();
                            },
                            child: Text(tr('Вийти')),
                          ),
                      ]),
                    ),
                ]),
              ),
              const SizedBox(height: 12),
            ],
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final t in types)
                    SelectPill(label: text(t['label']) ?? '', selected: t['key'] == type, onTap: () => setState(() => type = text(t['key']))),
                ]),
                for (final e in defs.entries) Padding(padding: const EdgeInsets.only(top: 10), child: GcField(controller: fields[e.key]!, label: '${e.value}')),
                const SizedBox(height: 12),
                PrimaryButton(
                  label: tr('Зберегти'),
                  icon: LucideIcons.check,
                  onPressed: () async {
                    await attempt(context, () => api.put(Api.site('/settings/account-type'), {'type': type, 'details': {for (final k in defs.keys) k: fields[k]!.text.trim()}}), success: tr('Збережено.'));
                    await reload();
                  },
                ),
              ]),
            ),
            const SizedBox(height: 12),
            Glass(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                CardTitle(tr('Верифікація'), icon: LucideIcons.badgeCheck),
                if (verification['verified'] == true)
                  Text(tr('Акаунт підтверджено.'), style: body(14, color: green, weight: FontWeight.w600))
                else ...[
                  for (final r in maps(verification['requirements']))
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: Row(children: [
                        Icon(r['ok'] == true ? LucideIcons.circleCheck : LucideIcons.circle, size: 18, color: r['ok'] == true ? green : faint),
                        const SizedBox(width: 8),
                        Expanded(child: Text(text(r['label']) ?? '', style: body(13.5))),
                      ]),
                    ),
                  if (mapOf(verification['request']).isNotEmpty) Text(tr('Заявку надіслано — чекайте відповіді.'), style: body(13, color: accent)),
                  if (mapOf(verification['request']).isEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: GhostButton(
                        label: tr('Подати заявку'),
                        icon: LucideIcons.send,
                        onPressed: () async {
                          final kinds = mapOf(verification['kinds']);
                          await attempt(context, () => api.post(Api.site('/settings/verification'), {'kind': kinds.keys.isEmpty ? 'identity' : kinds.keys.first}), success: tr('Заявку надіслано.'));
                          await reload();
                        },
                      ),
                    ),
                ],
              ]),
            ),
          ],
        );
      },
    );
  }
}
