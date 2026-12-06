import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'music_ui.dart' show hexColor;
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Як відкрити закритий скін — той самий текст, що на сайті й у ПК.
String skinLockHint(Map<String, dynamic> skin) =>
    skin['unlock'] == 'plus' ? tr('У GameCon+') : tr('З {n} рівня профілю', {'n': intOf(skin['level'])});

/// «Скін профілю»: кольори сторінки, візерунок і живий банер (GET/PUT /settings/profile-skin).
class ProfileSkinPicker extends StatefulWidget {
  const ProfileSkinPicker({super.key});

  @override
  State<ProfileSkinPicker> createState() => _ProfileSkinPickerState();
}

class _ProfileSkinPickerState extends State<ProfileSkinPicker> {
  Map<String, dynamic>? data;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = await api.get(Api.site('/settings/profile-skin'));
      if (mounted) setState(() => data = mapOf(d));
    } catch (_) {}
  }

  Future<void> _pick(String? id) async {
    final prev = data!['selected'];
    setState(() => data!['selected'] = id);
    if (!await attempt(context, () => api.put(Api.site('/settings/profile-skin'), {'skin': id})) && mounted) {
      setState(() => data!['selected'] = prev);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return const SizedBox.shrink();
    final skins = [for (final s in (d['skins'] as List? ?? const [])) mapOf(s)];
    final selected = text(d['selected']);

    Widget tile({required String label, String? hint, required bool on, required bool locked, List<Color>? colors, String? image, VoidCallback? onTap, IconData? lockIcon}) {
      return Semantics(
        button: true,
        selected: on,
        enabled: !locked,
        label: hint == null ? label : '$label. $hint',
        child: GestureDetector(
          onTap: onTap,
          child: Container(
            width: 104,
            height: 78,
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              color: colors == null ? Colors.white.withValues(alpha: 0.05) : null,
              gradient: colors == null ? null : LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight),
              // Частина картинки скіна — видно, яким стане профіль.
              image: image == null ? null : DecorationImage(image: NetworkImage(image), fit: BoxFit.cover, colorFilter: ColorFilter.mode(Colors.black.withValues(alpha: 0.22), BlendMode.darken)),
              border: Border.all(color: on ? accent : Colors.white.withValues(alpha: 0.08), width: on ? 2 : 1),
            ),
            foregroundDecoration: locked ? BoxDecoration(borderRadius: BorderRadius.circular(12), color: Colors.black.withValues(alpha: 0.4)) : null,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.end, children: [
              Row(children: [
                if (on) const Padding(padding: EdgeInsets.only(right: 4), child: Icon(LucideIcons.check, size: 13, color: Colors.white)),
                Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, weight: FontWeight.w600, color: Colors.white))),
              ]),
              if (hint != null)
                Row(children: [
                  if (lockIcon != null) Padding(padding: const EdgeInsets.only(right: 3), child: Icon(lockIcon, size: 11, color: Colors.white70)),
                  Flexible(child: Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(10.5, color: Colors.white70))),
                ]),
            ]),
          ),
        ),
      );
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.only(top: 10, bottom: 4),
        child: Text(tr('Скін профілю'), style: body(14, weight: FontWeight.w600)),
      ),
      Text(tr('Кольори сторінки, візерунок і анімований банер. Ваш рівень: {n}', {'n': intOf(d['level'])}), style: body(12.5, color: muted)),
      const SizedBox(height: 8),
      Wrap(spacing: 6, runSpacing: 6, children: [
        tile(label: tr('Без скіна'), on: selected == null, locked: false, onTap: () => _pick(null)),
        for (final s in skins)
          tile(
            label: text(s['name']) ?? '',
            hint: s['locked'] == true ? skinLockHint(s) : (s['header'] != null ? tr('Живий банер') : null),
            on: selected == s['id'],
            locked: s['locked'] == true,
            lockIcon: s['locked'] == true ? (s['unlock'] == 'plus' ? LucideIcons.crown : LucideIcons.lock) : null,
            colors: [for (final c in (s['colors'] as List? ?? const [])) hexColor(c, accent)],
            image: absolute(s['thumb']),
            onTap: s['locked'] == true ? () => toast(context, skinLockHint(s)) : () => _pick(text(s['id'])),
          ),
      ]),
    ]);
  }
}
