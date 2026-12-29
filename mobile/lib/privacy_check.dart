import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'settings.dart' show SettingsGroupLabel;
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

const _icons = <String, IconData>{
  'profile': LucideIcons.eye,
  'posts': LucideIcons.fileText,
  'city': LucideIcons.mapPin,
  'nearby': LucideIcons.mapPinned,
  'search': LucideIcons.search,
  'listening': LucideIcons.music2,
  'online': LucideIcons.radio,
  'messages': LucideIcons.messageCircle,
  'calls': LucideIcons.phoneCall,
  'groups': LucideIcons.usersRound,
  'phone': LucideIcons.phone,
  'second_factor': LucideIcons.keyRound,
  'sessions': LucideIcons.monitorSmartphone,
  'apps': LucideIcons.appWindow,
  'parental': LucideIcons.baby,
};

/// Сторінки сайту, які в застосунку живуть на вкладках налаштувань.
String _appPath(String href) => switch (href) {
  '/settings/profile' => '/settings',
  '/settings/security' => '/settings?tab=security',
  '/settings/account' => '/settings?tab=account',
  _ => href,
};

/// Перевірка приватності: що про людину бачать інші, одним списком. Ті самі налаштування, що й на сайті.
class PrivacyCheckScreen extends StatelessWidget {
  const PrivacyCheckScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return Remote(id: 'privacy_check', like: SkeletonLike.settings,
      load: () => api.get(Api.site('/settings/privacy-check')),
      builder: (data, reload) => ScreenScroll(onRefresh: reload, belowHeader: true, children: [_PrivacyCheck(initial: data)]),
    );
  }
}

class _PrivacyCheck extends StatefulWidget {
  const _PrivacyCheck({required this.initial});
  final Map<String, dynamic> initial;

  @override
  State<_PrivacyCheck> createState() => _PrivacyCheckState();
}

class _PrivacyCheckState extends SafeState<_PrivacyCheck> {
  late Map<String, dynamic> state = widget.initial;
  bool saving = false;

  @override
  void didUpdateWidget(_PrivacyCheck old) {
    super.didUpdateWidget(old);
    if (!identical(old.initial, widget.initial)) state = widget.initial;
  }

  Future<void> _save(String field, Object value) async {
    if (saving) return;
    final session = AppScope.read(context).session;
    setState(() => saving = true);
    await attempt(context, () async {
      final next = await session.api.put(Api.site('/settings/privacy-check'), {field: value});
      if (mounted) setState(() => state = next);
    }, success: tr('Збережено.'));
    if (mounted) setState(() => saving = false);
    // Форма налаштувань читає профіль із сесії: без цього вона показала б старі значення.
    try {
      await session.refreshMe();
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final tips = intOf(state['tips']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      PageTitle(
        tr('Перевірка приватності'),
        subtitle: tips == 0
            ? tr('Тут видно, що про вас бачать інші. Зараз радити нічого, усе гаразд.')
            : tr('Тут видно, що про вас бачать інші. Порад зараз: {n}.', {'n': '$tips'}),
      ),
      if (AppScope.of(context).session.pluginOn('profile_preview')) ...[
        const SizedBox(height: 4),
        GhostButton(label: tr('Як мене бачать'), icon: LucideIcons.eye, onPressed: () => context.push('/profile/preview?as=guest')),
      ],
      for (final group in maps(state['groups'])) ...[
        SettingsGroupLabel(text(group['title']) ?? ''),
        Glass(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
          child: Column(children: [
            for (final (index, card) in maps(group['cards']).indexed) ...[
              if (index > 0) Divider(height: 1, color: line),
              _card(card),
            ],
          ]),
        ),
      ],
    ]);
  }

  Widget _card(Map<String, dynamic> card) {
    final tip = text(card['tip']);
    final link = card['link'] is Map ? mapOf(card['link']) : null;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 13),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(top: 2), child: Icon(_icons[card['key']] ?? LucideIcons.eye, size: 18, color: muted)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(text(card['title']) ?? '', style: body(15, weight: FontWeight.w600)),
            const SizedBox(height: 2),
            Text(text(card['state']) ?? '', style: body(13.5, color: muted)),
            if (tip != null)
              Container(
                margin: const EdgeInsets.only(top: 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: primary.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(LucideIcons.lightbulb, size: 16, color: primary),
                  const SizedBox(width: 8),
                  Expanded(child: Text(tip, style: body(13.5))),
                ]),
              ),
            for (final control in maps(card['controls'])) _control(control),
            if (link != null)
              Container(
                margin: const EdgeInsets.only(top: 10),
                alignment: Alignment.centerLeft,
                child: TextButton(
                  style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 16), minimumSize: const Size(48, 44), foregroundColor: primary),
                  onPressed: () => context.push(_appPath(text(link['href']) ?? '/settings')),
                  child: Text(text(link['label']) ?? ''),
                ),
              ),
          ]),
        ),
      ]),
    );
  }

  Widget _control(Map<String, dynamic> control) {
    final field = text(control['field']) ?? '';
    final label = text(control['label']) ?? '';
    if (control['type'] == 'switch') {
      return SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: control['value'] == true,
        title: Text(label, style: body(14)),
        onChanged: saving ? null : (value) => _save(field, value),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Semantics(
        container: true,
        label: label,
        child: Segmented(
          options: [for (final o in maps(control['options'])) SegmentOption(text(o['value']) ?? '', text(o['label']) ?? '')],
          selected: text(control['value']) ?? '',
          onSelect: (value) {
            if (value != control['value']) _save(field, value);
          },
        ),
      ),
    );
  }
}
