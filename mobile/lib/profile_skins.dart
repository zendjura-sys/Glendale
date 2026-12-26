import 'dart:math' as math;
import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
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

class _ProfileSkinPickerState extends SafeState<ProfileSkinPicker> {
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
          ? Glass(child: ListTile(contentPadding: EdgeInsets.zero, title: Text(tr('Скін профілю'), style: body(14, weight: FontWeight.w600)), subtitle: Text(tr('Не вдалося завантажити скіни. Натисніть, щоб повторити.'), style: body(12.5, color: muted)), onTap: _load))
          : const SizedBox.shrink();
    }
    final skins = [for (final s in (d['skins'] as List? ?? const [])) mapOf(s)];
    final selected = text(d['selected']);

    Widget tile({required String label, String? hint, required bool on, required bool locked, List<Color>? colors, String? image, VoidCallback? onTap, IconData? lockIcon, required double width}) {
      return Semantics(
        button: true,
        selected: on,
        enabled: !locked,
        label: hint == null ? label : '$label. $hint',
        child: GestureDetector(
          onTap: onTap,
          child: SizedBox(
            width: width,
            child: Column(children: [
              Container(
                height: width * 0.62,
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  color: colors == null || colors.isEmpty ? palette.voidColor : null,
                  gradient: colors == null || colors.length < 2 ? null : LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight),
                  // Частина картинки скіна — видно, яким стане профіль.
                  image: image == null ? null : DecorationImage(image: NetworkImage(image), fit: BoxFit.cover),
                ),
                foregroundDecoration: locked ? BoxDecoration(borderRadius: BorderRadius.circular(10), color: Colors.black.withValues(alpha: 0.45)) : null,
                child: Stack(children: [
                  if (colors == null && image == null) Center(child: Icon(LucideIcons.ban, size: 18, color: muted)),
                  if (on) Positioned(top: 6, right: 6, child: CircleAvatar(radius: 10, backgroundColor: primary, child: Icon(LucideIcons.check, size: 12, color: onPrimary))),
                  if (lockIcon != null) Positioned(top: 6, right: 6, child: Icon(lockIcon, size: 15, color: Colors.white)), // contrast:ok — на фото
                ]),
              ),
              const SizedBox(height: 4),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: on ? ink : muted, weight: on ? FontWeight.w700 : FontWeight.w500)),
              if (hint != null) Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(10.5, color: faint)),
            ]),
          ),
        ),
      );
    }

    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Скін профілю'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Кольори сторінки, візерунок і анімований банер. Ваш рівень: {n}', {'n': intOf(d['level'])}), style: body(13, color: muted)),
        const SizedBox(height: 12),
        LayoutBuilder(builder: (context, box) {
          final cols = math.max(3, (box.maxWidth / 110).floor());
          final w = (box.maxWidth - (cols - 1) * 8) / cols;
          return Wrap(spacing: 8, runSpacing: 10, children: [
            tile(label: tr('Без скіна'), on: selected == null, locked: false, onTap: () => _pick(null), width: w),
            for (final s in skins)
              tile(
                width: w,
                label: text(s['name']) ?? '',
                hint: s['locked'] == true ? skinLockHint(s) : (s['header'] != null ? tr('Живий банер') : null),
                on: selected == s['id'],
                locked: s['locked'] == true,
                lockIcon: s['locked'] == true ? (s['unlock'] == 'plus' ? LucideIcons.crown : LucideIcons.lock) : null,
                colors: [for (final c in (s['colors'] as List? ?? const [])) hexColor(c, accent)],
                image: absolute(s['thumb']),
                onTap: s['locked'] == true ? () => toast(context, skinLockHint(s)) : () => _pick(text(s['id'])),
              ),
          ]);
        }),
        if (skins.any((s) => s['track'] != null)) ...[
          const SizedBox(height: 8),
          _musicSwitch(tr('Музика скіна на моїй сторінці'), tr('Гості чують саундтрек вашого скіна (якщо в нього є трек).'), 'music', d['music'] == true),
          _musicSwitch(tr('Слухати музику скінів інших'), tr('Вимкніть — і на чужих сторінках буде тихо.'), 'listen', d['listen'] != false),
          if (d['listen'] != false) _musicSwitch(tr('Автоплей'), tr('Музика вмикається сама, щойно відкрито сторінку; інакше — кнопкою ▶.'), 'autoplay', d['autoplay'] != false),
        ],
      ]),
    );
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

/// Значки поверх обкладинки профілю: білі, без підкладки (темніє сама обкладинка — див. [ProfileToolShade]).
ButtonStyle profileToolStyle() => IconButton.styleFrom(
  foregroundColor: Colors.white,
  minimumSize: const Size.square(44),
  iconSize: 22,
);

/// М’яке затемнення правого краю обкладинки: білі значки видно й на світлому фото, без плям під кожним.
class ProfileToolShade extends StatelessWidget {
  const ProfileToolShade({super.key});

  @override
  Widget build(BuildContext context) => const IgnorePointer(
        child: DecoratedBox(
          decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.centerRight, end: Alignment.centerLeft, colors: [Color(0x80000000), Color(0x40000000), Color(0x00000000)], stops: [0, .45, 1])),
        ),
      );
}

/// The URL and autoplay preference form the widget key on the profile.
class SkinMusicButton extends StatefulWidget {
  const SkinMusicButton({required this.track, super.key});
  final Map<String, dynamic> track;

  @override
  State<SkinMusicButton> createState() => _SkinMusicButtonState();
}

class _SkinMusicButtonState extends SafeState<SkinMusicButton> {
  AudioPlayer? player;
  bool playing = false;
  bool loading = false;

  @override
  void initState() {
    super.initState();
    if (widget.track['autoplay'] != false) unawaited(_toggle());
  }

  Future<void> _toggle() async {
    final url = absolute(widget.track['url']);
    if (url == null || loading) return;
    try {
      final audio = player ??= AudioPlayer();
      if (playing) {
        await audio.pause();
        return;
      }
      if (audio.audioSource == null) {
        loading = true;
        audio.playingStream.listen((v) {
          if (mounted && audio == player) setState(() => playing = v);
        });
        await audio.setUrl(url);
        if (!mounted) return;
        await audio.setLoopMode(LoopMode.one);
        await audio.setVolume(0.35);
        loading = false;
      }
      if (mounted) await audio.play();
    } catch (_) {
      loading = false;
      if (!mounted) return;
      final failed = player;
      player = null;
      setState(() => playing = false);
      await failed?.dispose();
    }
  }

  @override
  void dispose() {
    player?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return IconButton(
      style: profileToolStyle(),
      tooltip: playing ? tr('Пауза: музика скіна') : tr('Грати музику скіна'),
      onPressed: _toggle,
      icon: Icon(playing ? LucideIcons.pause : LucideIcons.play),
    );
  }
}
