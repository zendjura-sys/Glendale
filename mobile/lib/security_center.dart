import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'gcid.dart';
import 'i18n.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

/// Перевірка безпеки одним екраном + довірені друзі для відновлення акаунта.
class SecurityCheckScreen extends StatefulWidget {
  const SecurityCheckScreen({super.key});

  @override
  State<SecurityCheckScreen> createState() => _SecurityCheckScreenState();
}

class _SecurityCheckScreenState extends SafeState<SecurityCheckScreen> {
  final _trusted = GlobalKey();

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'security_check', like: SkeletonLike.table,
      load: () async => {
        'check': await api.get(Api.site('/settings/security-check')),
        'trusted': await api.get(Api.site('/settings/trusted-friends')),
      },
      builder: (data, reload) {
        final check = mapOf(data['check']);
        return ScreenScroll(onRefresh: reload, belowHeader: true, children: [Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          PageTitle('GC ID Protect', trailing: const GcIdShield(size: 44), subtitle: tr('Перевірка безпеки: виконано {score} з {total}', {'score': '${check['score']}', 'total': '${check['total']}'})),
          Glass(
            padding: const EdgeInsets.all(12),
            child: Column(children: [
              for (final i in maps(check['items']))
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    i['ok'] == true ? LucideIcons.circleCheck : (i['level'] == 'danger' ? LucideIcons.shieldAlert : LucideIcons.circleAlert),
                    color: i['ok'] == true ? const Color(0xFF6EE7B7) : (i['level'] == 'danger' ? const Color(0xFFFCA5A5) : gold),
                  ),
                  title: Text(text(i['label']) ?? '', style: body(14, weight: i['ok'] == true ? FontWeight.w500 : FontWeight.w700)),
                  subtitle: i['ok'] == true ? null : Text(text(i['hint']) ?? '', style: body(12.5, color: muted)),
                  onTap: i['ok'] == true ? null : switch (i['href']) {
                    '/settings/security#trusted' => () {
                      final target = _trusted.currentContext;
                      if (target != null) Scrollable.ensureVisible(target, duration: const Duration(milliseconds: 280));
                    },
                    '/settings/security' => () => context.push('/settings?tab=security'),
                    '/settings/account' => () => context.push('/settings?tab=account'),
                    '/settings/connected-apps' => () => context.push('/settings/connected-apps'),
                    '/settings/profile' => () => launchUrl(Uri.parse('${Api.root}/settings/profile'), mode: LaunchMode.externalApplication),
                    _ => null,
                  },
                ),
            ]),
          ),
          const SizedBox(height: 12),
          KeyedSubtree(key: _trusted, child: _TrustedFriends(initial: mapOf(data['trusted']))),
        ])]);
      },
    );
  }
}

class _TrustedFriends extends StatefulWidget {
  const _TrustedFriends({required this.initial});
  final Map<String, dynamic> initial;

  @override
  State<_TrustedFriends> createState() => _TrustedFriendsState();
}

class _TrustedFriendsState extends SafeState<_TrustedFriends> {
  late Set<int> picked = {for (final c in maps(widget.initial['contacts'])) intOf(c['id'])};
  bool busy = false;

  Future<void> _save() async {
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    await attempt(context, () => api.put(Api.site('/settings/trusted-friends'), {'contacts': picked.toList()}), success: tr('Довірених друзів збережено.'));
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final friends = maps(widget.initial['friends']);
    final min = intOf(widget.initial['min']);
    final max = intOf(widget.initial['max']);
    return Glass(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Довірені друзі'), icon: LucideIcons.usersRound),
        Text(tr('Оберіть 3–5 друзів. Якщо забудете пароль, вони дадуть коди — і ви повернете акаунт. Доступу до акаунта друзі не мають.'), style: body(12.5, color: muted)),
        const SizedBox(height: 10),
        if (friends.isEmpty) Text(tr('Спершу додайте друзів.'), style: body(13, color: muted)),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final f in friends)
            FilterChip(
              label: Text(text(f['name']) ?? '', style: body(13)),
              selected: picked.contains(intOf(f['id'])),
              onSelected: (on) => setState(() {
                if (on && picked.length < max) {
                  picked.add(intOf(f['id']));
                } else {
                  picked.remove(intOf(f['id']));
                }
              }),
            ),
        ]),
        const SizedBox(height: 10),
        PrimaryButton(
          label: tr('Зберегти ({n} з {max})', {'n': '${picked.length}', 'max': '$max'}),
          busy: busy,
          onPressed: picked.isNotEmpty && picked.length < min ? null : _save,
        ),
      ]),
    );
  }
}

/// Друг просить допомогти відновити акаунт: код — лише після явного підтвердження.
class RecoveryVouchScreen extends StatelessWidget {
  const RecoveryVouchScreen({super.key, required this.id});
  final int id;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'recovery_vouch', like: SkeletonLike.form,
      load: () => api.get(Api.site('/recovery/vouch/$id')),
      builder: (data, reload) {
        final user = data['user'] is Map ? mapOf(data['user']) : null;
        return ScreenScroll(onRefresh: reload, children: [
          PageTitle(tr('Допомогти відновити акаунт'), subtitle: tr('Ви серед довірених друзів цієї людини')),
          if (user != null) UserTile(user: user),
          const SizedBox(height: 10),
          Text(tr('Шахраї можуть видавати себе за друга. Спершу зателефонуйте або поговоріть наживо — і лише тоді продиктуйте код.'), style: body(13.5, color: gold)),
          const SizedBox(height: 16),
          if (data['active'] != true)
            Text(tr('Запит уже неактивний.'), style: body(14, color: muted))
          else if (text(data['code']) != null)
            SelectableText(text(data['code'])!, style: body(34, weight: FontWeight.w700).copyWith(letterSpacing: 8))
          else
            PrimaryButton(
              label: tr('Я переконався — показати код'),
              icon: LucideIcons.keyRound,
              onPressed: () async {
                if (await attempt(context, () => api.post(Api.site('/recovery/vouch/$id')))) await reload();
              },
            ),
        ]);
      },
    );
  }
}
