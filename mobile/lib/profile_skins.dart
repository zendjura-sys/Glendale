import 'dart:async';

import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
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
  bool failed = false;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = await api.get(Api.site('/settings/profile-skin'));
      if (mounted) {
        setState(() {
          data = mapOf(d);
          failed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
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
    // Не мовчимо: якщо каталог не завантажився — видно, що сталось, і можна повторити.
    if (d == null) {
      return failed
          ? ListTile(contentPadding: EdgeInsets.zero, title: Text(tr('Скін профілю'), style: body(14, weight: FontWeight.w600)), subtitle: Text(tr('Не вдалося завантажити скіни. Натисніть, щоб повторити.'), style: body(12.5, color: muted)), onTap: _load)
          : const SizedBox.shrink();
    }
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
      if (skins.any((s) => s['track'] != null)) ...[
          const SizedBox(height: 8),
          _musicSwitch(tr('Музика скіна на моїй сторінці'), tr('Гості чують саундтрек вашого скіна (якщо в нього є трек).'), 'music', d['music'] == true),
          _musicSwitch(tr('Слухати музику скінів інших'), tr('Вимкніть — і на чужих сторінках буде тихо.'), 'listen', d['listen'] != false),
          if (d['listen'] != false) _musicSwitch(tr('Автоплей'), tr('Музика вмикається сама, щойно відкрито сторінку; інакше — кнопкою ▶.'), 'autoplay', d['autoplay'] != false),
      ],
    ]);
  }

  Widget _musicSwitch(String title, String subtitle, String key, bool value) => SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: value,
        title: Text(title, style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(subtitle, style: body(12.5, color: muted)),
        onChanged: (v) async {
          setState(() => data![key] = v);
          if (!await attempt(context, () => api.put(Api.site('/settings/profile-skin'), {key: v})) && mounted) setState(() => data![key] = !v);
        },
      );
}

/// Саундтрек скіна на сторінці людини: тихо по колу, з автоплеєм (якщо гість його не вимкнув).
/// Іде з екрана — музика зупиняється.
class SkinMusicChip extends StatefulWidget {
  const SkinMusicChip({required this.track, super.key});
  final Map<String, dynamic> track;

  @override
  State<SkinMusicChip> createState() => _SkinMusicChipState();
}

class _SkinMusicChipState extends State<SkinMusicChip> {
  final player = AudioPlayer();
  bool playing = false;

  @override
  void initState() {
    super.initState();
    player.playingStream.listen((v) {
      if (mounted) setState(() => playing = v);
    });
    _start();
  }

  Future<void> _start() async {
    final url = absolute(widget.track['url']);
    if (url == null) return;
    try {
      await player.setUrl(url);
      await player.setLoopMode(LoopMode.one);
      await player.setVolume(0.35);
      if (widget.track['autoplay'] != false && mounted) unawaited(player.play());
    } catch (_) {}
  }

  @override
  void dispose() {
    player.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final title = text(widget.track['title']) ?? tr('Музика скіна');
    return Semantics(
      button: true,
      label: playing ? tr('Пауза: музика скіна') : tr('Грати музику скіна'),
      child: GestureDetector(
        onTap: () => playing ? player.pause() : player.play(),
        child: Container(
          padding: const EdgeInsets.fromLTRB(4, 4, 12, 4),
          decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(99), border: Border.all(color: Colors.white.withValues(alpha: 0.15))),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            CircleAvatar(radius: 12, backgroundColor: Colors.white.withValues(alpha: 0.15), child: Icon(playing ? LucideIcons.pause : LucideIcons.play, size: 13, color: Colors.white)),
            const SizedBox(width: 8),
            const Icon(LucideIcons.music2, size: 13, color: Colors.white),
            const SizedBox(width: 6),
            ConstrainedBox(constraints: const BoxConstraints(maxWidth: 180), child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: Colors.white))),
          ]),
        ),
      ),
    );
  }
}
