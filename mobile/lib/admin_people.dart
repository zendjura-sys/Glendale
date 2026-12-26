import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'core/safe_state.dart';
import 'admin.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

String _roleLabel(String? role) => switch (role) {
  'admin' => tr('Адміністратор'),
  'moderator' => tr('Модератор'),
  _ => tr('Учасник'),
};

/// Люди: пошук за іменем, ніком (і старим), поштою чи номером; блокування, позначка, роль.
class AdminUsersScreen extends StatefulWidget {
  const AdminUsersScreen({super.key});

  @override
  State<AdminUsersScreen> createState() => _AdminUsersScreenState();
}

class _AdminUsersScreenState extends SafeState<AdminUsersScreen> with AdminPaged {
  final search = TextEditingController();
  String status = '';

  @override
  String get listKey => 'users';
  @override
  String get listPath => '/admin/users?q=${Uri.encodeQueryComponent(search.text.trim())}${status.isEmpty ? '' : '&status=$status'}';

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

  Future<void> _save(Map<String, dynamic> u, Map<String, dynamic> data) async {
    if (await attempt(context, () => api.patch(Api.site('/admin/users/${u['username']}'), data))) await load();
  }

  Future<void> _manage(Map<String, dynamic> u) async {
    final banned = u['banned_at'] != null;
    final verified = u['is_verified'] == true || u['verified'] == true;
    final self = u['id'] == AppScope.read(context).session.me?['id'];
    final action = await showGcSheet<String>(
      context,
      title: text(u['name']),
      subtitle: '@${u['username']} · ${text(u['email']) ?? ''}',
      builder: (sheet) => SheetActions(children: [
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 6, children: [
            for (final (label, value) in [
              (tr('Номер'), '${u['id']}'),
              (tr('Роль'), _roleLabel(text(u['role']))),
              (tr('У GameCon з'), fullDate(u['created_at'])),
              (tr('Заходить'), u['last_seen_at'] == null ? tr('ще не було') : ago(u['last_seen_at'])),
              (tr('Записів'), '${intOf(u['posts_count'])}'),
              (tr('Пошта'), u['email_verified'] == true ? tr('підтверджена') : tr('не підтверджена')),
              (tr('Вхід у два кроки'), u['two_factor'] == true ? tr('увімкнено') : tr('вимкнено')),
              if (u['previous_usernames'] case final List old when old.isNotEmpty) (tr('Старі ніки'), old.join(', ')),
              if (text(u['ban_reason']) case final reason?) (tr('Причина блокування'), reason),
            ])
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(flex: 2, child: Text(label, style: body(13, color: muted))),
                Expanded(flex: 3, child: Text(value, style: body(13.5, weight: FontWeight.w600))),
              ]),
          ]),
        ),
        SheetAction(icon: LucideIcons.userRound, label: tr('Відкрити профіль'), onTap: () => Navigator.pop(sheet, 'open')),
        SheetAction(icon: LucideIcons.badgeCheck, label: verified ? tr('Зняти позначку') : tr('Дати позначку «перевірено»'), onTap: () => Navigator.pop(sheet, 'verify')),
        if (!self) SheetAction(icon: LucideIcons.shieldHalf, label: tr('Змінити роль'), onTap: () => Navigator.pop(sheet, 'role')),
        SheetAction(icon: LucideIcons.externalLink, label: tr('Відкрити на сайті'), onTap: () => Navigator.pop(sheet, 'site')),
        if (!self)
          banned
              ? SheetAction(icon: LucideIcons.lockOpen, label: tr('Розблокувати'), onTap: () => Navigator.pop(sheet, 'unban'))
              : SheetAction(icon: LucideIcons.ban, label: tr('Заблокувати'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'ban')),
      ]),
    );
    if (action == null || !mounted) return;
    switch (action) {
      case 'open':
        await context.push('/u/${u['username']}');
      case 'site':
        await launchUrl(Uri.parse('${Api.root}/admin/users?q=${Uri.encodeQueryComponent('${u['username']}')}'), mode: LaunchMode.externalApplication);
      case 'verify':
        await _save(u, {'is_verified': !verified});
      case 'unban':
        await _save(u, {'banned': false});
      case 'ban':
        final reason = await askReason(context, tr('Заблокувати {name}?', {'name': '${u['name']}'}), action: 'Заблокувати', required: true);
        if (reason != null && mounted) await _save(u, {'banned': true, 'ban_reason': reason});
      case 'role':
        await _role(u);
    }
  }

  Future<void> _role(Map<String, dynamic> u) async {
    final role = await showGcSheet<String>(
      context,
      title: tr('Роль'),
      subtitle: text(u['name']),
      builder: (sheet) => SheetActions(children: [
        for (final (id, icon) in [('user', LucideIcons.userRound), ('moderator', LucideIcons.shieldHalf), ('admin', LucideIcons.crown)])
          MenuTile(
            icon: icon,
            label: _roleLabel(id),
            trailing: u['role'] == id ? Icon(LucideIcons.check, size: 18, color: ink) : null,
            onTap: () => Navigator.pop(sheet, id),
          ),
      ]),
    );
    if (role == null || role == u['role'] || !mounted) return;
    final sure = await confirm(
      context,
      tr('Змінити роль на «{role}»?', {'role': _roleLabel(role)}),
      text: role == 'admin' ? tr('Адміністратор бачить усе й керує всім сайтом.') : null,
      action: 'Змінити',
      danger: role == 'admin',
    );
    if (sure && mounted) await _save(u, {'role': role});
  }

  @override
  Widget build(BuildContext context) => ScreenScroll(
    onRefresh: load,
    children: [
      PageTitle(tr('Люди'), subtitle: total > 0 ? tr('Знайдено: {n}', {'n': total}) : null, back: true),
      GcField(controller: search, label: tr('Ім’я, нік, пошта або номер'), icon: LucideIcons.search, pill: true, dense: true, onSubmit: load),
      const SizedBox(height: 10),
      Segmented(
        scroll: true,
        options: [
          SegmentOption('', tr('Усі')),
          SegmentOption('online', tr('Онлайн')),
          SegmentOption('banned', tr('Заблоковані')),
          SegmentOption('verified', tr('З позначкою')),
        ],
        selected: status,
        onSelect: (v) {
          status = v;
          rows.clear();
          load();
        },
      ),
      const SizedBox(height: 12),
      if (rows.isNotEmpty)
        MenuGroup(children: [
          for (final u in rows)
            MenuTile(
              leading: Avatar(url: absolute(u['avatar_url']), name: text(u['name']) ?? '', size: 38),
              label: text(u['name']) ?? '',
              hint: [
                '@${u['username']}',
                if (u['role'] != 'user') _roleLabel(text(u['role'])),
                if (u['banned_at'] != null) tr('заблоковано'),
              ].join(' · '),
              chevron: true,
              onTap: () => _manage(u),
            ),
        ]),
      ...tail(icon: LucideIcons.searchX, empty: tr('Нікого не знайдено')),
    ],
  );
}

/// Заявки на позначку «перевірено».
class AdminVerificationScreen extends StatefulWidget {
  const AdminVerificationScreen({super.key});

  @override
  State<AdminVerificationScreen> createState() => _AdminVerificationScreenState();
}

class _AdminVerificationScreenState extends SafeState<AdminVerificationScreen> with AdminPaged {
  String status = 'pending';

  @override
  String get listKey => 'requests';
  @override
  String get listPath => '/admin/verification?status=$status';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (page == 0 && !loading) WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? load() : null);
  }

  Future<void> _decide(Map<String, dynamic> r, String decision) async {
    String? reason;
    if (decision != 'approve') {
      reason = await askReason(context, decision == 'reject' ? tr('Відхилити заявку?') : tr('Що уточнити?'), action: 'Надіслати', required: true);
      if (reason == null || !mounted) return;
    } else if (!await confirm(context, tr('Дати позначку «перевірено»?')) || !mounted) {
      return;
    }
    if (await attempt(context, () => api.post(Api.site('/admin/verification/${r['id']}'), {'decision': decision, 'reason': ?reason}))) await load();
  }

  @override
  Widget build(BuildContext context) => ScreenScroll(
    onRefresh: load,
    children: [
      PageTitle(tr('Верифікація'), back: true),
      Segmented(
        scroll: true,
        options: [
          SegmentOption('pending', tr('Нові')),
          SegmentOption('needs_info', tr('Чекаємо відповіді')),
          SegmentOption('approved', tr('Схвалені')),
          SegmentOption('rejected', tr('Відхилені')),
        ],
        selected: status,
        onSelect: (v) {
          status = v;
          rows.clear();
          load();
        },
      ),
      const SizedBox(height: 12),
      for (final r in rows) ...[
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (mapOf(r['user']).isNotEmpty) UserTile(user: mapOf(r['user']), subtitle: '${tr(text(r['kind_label']) ?? '')} · ${ago(r['created_at'])}', size: 42),
            if (text(r['note']) case final note?) ...[const SizedBox(height: 8), Text(note, style: body(14.5))],
            if (r['links'] case final List links)
              for (final link in links)
                if (Uri.tryParse('$link') case final uri? when uri.isScheme('https') || uri.isScheme('http'))
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(onPressed: () => launchUrl(uri, mode: LaunchMode.externalApplication), child: Text('$link', style: body(13.5, color: accent))),
                  ),
            if (r['has_document'] == true) ...[
              const SizedBox(height: 6),
              Text(tr('Є документ — перегляньте його в адмінці на сайті.'), style: body(13, color: muted)),
            ],
            if (text(r['reason']) case final reason?) ...[const SizedBox(height: 6), Text(tr('Причина: {text}', {'text': reason}), style: body(13, color: muted))],
            if (r['status'] == 'pending' || r['status'] == 'needs_info') ...[
              const SizedBox(height: 12),
              PrimaryButton(label: tr('Схвалити'), icon: LucideIcons.badgeCheck, compact: true, onPressed: () => _decide(r, 'approve')),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: GhostButton(label: tr('Уточнити'), compact: true, onPressed: () => _decide(r, 'needs_info'))),
                const SizedBox(width: 10),
                Expanded(child: GhostButton(label: tr('Відхилити'), color: dangerSoft, compact: true, onPressed: () => _decide(r, 'reject'))),
              ]),
            ],
          ]),
        ),
        const SizedBox(height: 10),
      ],
      ...tail(icon: LucideIcons.badgeCheck, empty: tr('Заявок немає')),
    ],
  );
}
