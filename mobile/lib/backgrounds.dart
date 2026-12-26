import 'core/safe_state.dart';
import 'core/theme/glass_theme.dart';
import 'dart:io';
import 'dart:math' as math;
import 'package:cached_network_image/cached_network_image.dart';
import 'package:path_provider/path_provider.dart';
import 'media_pick.dart';
import 'platform.dart';

import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:video_player/video_player.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'subscription.dart';
import 'wallpaper_tone.dart';
import 'widgets.dart';

// Фон застосунку — той самий, що на сайті (App\Support\Backgrounds): фірмовий фон з Адмінка → Дизайн
// (картинка для телефона, інакше для комп'ютера) або сцена, обрана в Налаштування → Вигляд.
// Відеофон GameCon+ з бібліотеки адмінки грає беззвучно по колу за інтерфейсом, якщо ввімкнено «Рух фону»:
// на смартфоні — вертикальний файл, на планшеті — горизонтальний.

String backgroundLabel(String preset) => switch (preset) {
      'custom' => tr('Фірмовий'),
      'dune' => tr('Дюни'),
      'aurora' => tr('Сяйво'),
      'night' => tr('Зоряна ніч'),
      'ocean' => tr('Океан'),
      'mesh' => tr('Туман'),
      _ => tr('Без фону'),
    };

/// Сцена як набір градієнтів (без анімацій — заощаджує батарею).
List<Decoration> _scene(String preset) => switch (preset) {
      'dune' => const [
          BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFF3C4778), Color(0xFF8F6A8E), Color(0xFFE8916A), Color(0xFFF6B177)], stops: [0, 0.44, 0.7, 1])),
          BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x00000000), Color(0x8C1A1020)], stops: [0.55, 1])),
        ],
      'aurora' => const [
          BoxDecoration(color: Color(0xFF131313)),
          BoxDecoration(gradient: RadialGradient(center: Alignment(-0.8, -0.9), radius: 1.1, colors: [Color(0x6600D2FF), Color(0x0000D2FF)])),
          BoxDecoration(gradient: RadialGradient(center: Alignment(0.9, -0.2), radius: 0.9, colors: [Color(0x4D22C55E), Color(0x0022C55E)])),
          BoxDecoration(gradient: RadialGradient(center: Alignment(0, 1.1), radius: 1.0, colors: [Color(0x4D0A84FF), Color(0x000A84FF)])),
        ],
      'night' => const [
          BoxDecoration(gradient: RadialGradient(center: Alignment(0, 1.4), radius: 1.5, colors: [Color(0xFF1B2350), Color(0xFF0A0F2A), Color(0xFF03050F)], stops: [0, 0.45, 1])),
          BoxDecoration(gradient: LinearGradient(begin: Alignment(-1, 0.2), end: Alignment(1, -0.4), colors: [Color(0x00000000), Color(0x1F8C78FF), Color(0x14FFB4DC), Color(0x00000000)], stops: [0.38, 0.46, 0.52, 0.6])),
        ],
      'ocean' => const [
          BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFF0C5B7A), Color(0xFF08405E), Color(0xFF052A45), Color(0xFF031A2E)], stops: [0, 0.38, 0.7, 1])),
          BoxDecoration(gradient: RadialGradient(center: Alignment(-0.3, -1.1), radius: 1.0, colors: [Color(0x3380E0FF), Color(0x0080E0FF)])),
        ],
      'mesh' => const [
          BoxDecoration(color: Color(0xFF1A1418)),
          BoxDecoration(gradient: RadialGradient(center: Alignment(-0.9, -0.8), radius: 1.0, colors: [Color(0x8CE8875A), Color(0x00E8875A)])),
          BoxDecoration(gradient: RadialGradient(center: Alignment(1, -0.3), radius: 1.0, colors: [Color(0x8C8A6BD1), Color(0x008A6BD1)])),
          BoxDecoration(gradient: RadialGradient(center: Alignment(-0.2, 1.1), radius: 1.0, colors: [Color(0x66D16B8F), Color(0x00D16B8F)])),
        ],
      _ => const [],
    };

/// Фон під усім застосунком — за налаштуванням із /me (`background`).
class UserBackdrop extends StatelessWidget {
  const UserBackdrop({required this.session, this.path = "", super.key});
  final String path;
  final Session session;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final bg = mapOf(session.me?['background']);
        final preset = text(bg['preset']) ?? 'none';
        final image = mapOf(bg['image']);
        final url = text(image['mobile']) ?? text(image['desktop']);
        final video = mapOf(bg['video']);
        final src = videoSourceFor(context, video);
        final poster = text(video['poster']);
        final skin = isAndroid ? session.skinFor(path) : null;
        final local = isAndroid ? session.localWallpaper : null;
        // Нерухоме фото, яке можна виміряти; відео й градієнтні сцени лишаються зі звичайним затемненням.
        (String, ImageProvider)? photo;
        Widget scene;
        if (bg.isEmpty) {
          photo = ('asset:lobby', const AssetImage('assets/brand/lobby.webp'));
          // Login artwork is the fallback only. Respect an explicit "none".
          scene = Image.asset('assets/brand/lobby.webp', fit: BoxFit.cover, alignment: const Alignment(.4, 0),
              errorBuilder: (_, _, _) => const SizedBox.shrink());
        } else if (src != null && bg['motion'] != false && !MediaQuery.disableAnimationsOf(context)) {
          scene = _VideoBackdrop(key: ValueKey(src), url: src, poster: poster);
        } else if (poster != null) {
          photo = (poster, NetworkImage(poster));
          scene = Image.network(poster, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink());
        } else if (preset == 'custom' && url != null) {
          photo = (url, NetworkImage(url));
          scene = Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink());
        } else if (text(bg['wallpaper']) case final picked?) {
          // Колекція GameCon: файл лишається на телефоні, тож фон є й без мережі.
          photo = (picked, CachedNetworkImageProvider(picked));
          scene = Image(image: photo.$2, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, _, _) => const SizedBox.shrink());
        } else {
          final layers = _scene(preset);
          if (layers.isEmpty && skin == null && local == null) return const SizedBox.shrink();
          scene = Stack(fit: StackFit.expand, children: [for (final d in layers) DecoratedBox(decoration: d)]);
        }
        // Use the previous scene as a fallback while loading, including failed downloads.
        Widget over(ImageProvider provider, Widget fallback, String id) => Image(
          key: ValueKey(id), image: provider, fit: BoxFit.cover, excludeFromSemantics: true,
          frameBuilder: (_, child, frame, _) => frame == null ? fallback : child,
          errorBuilder: (_, _, _) => fallback,
        );
        if (local != null) {
          photo = (local, FileImage(File(local)));
          scene = over(photo.$2, scene, 'personal-wallpaper');
        }
        if (skin != null) {
          photo = (skin, CachedNetworkImageProvider(skin));
          scene = over(photo.$2, scene, 'profile-wallpaper');
        }
        // Затемнення (у світлій темі — висвітлення) рівно таке, щоб текст читався саме на цьому фоні.
        return Stack(fit: StackFit.expand, children: [
          ColorFiltered(
            colorFilter: palette.isLight ? FrostedGlassTheme.wallpaperLight : FrostedGlassTheme.wallpaperDark,
            child: scene,
          ),
          WallpaperVeil(prefs: session.prefs, light: palette.isLight, id: photo?.$1, provider: photo?.$2),
        ]);
      },
    );
  }
}

/// Файл відеофону під екран: смартфон — вертикальний, планшет (ширша сторона ≥ 600) — горизонтальний.
String? videoSourceFor(BuildContext context, Map<String, dynamic> video) {
  final tablet = MediaQuery.sizeOf(context).shortestSide >= 600;
  final mobile = text(video['mobile']);
  final desktop = text(video['desktop']);
  return tablet ? (desktop ?? mobile) : (mobile ?? desktop);
}

/// Відеообкладинка профілю: той самий тихий відеопрогравач по колу (кадр обкладинки лишається під ним).
class CoverVideo extends StatelessWidget {
  const CoverVideo(this.url, {this.poster, super.key});
  final String url;
  final String? poster;

  @override
  Widget build(BuildContext context) => MediaQuery.disableAnimationsOf(context) ? (poster == null ? const SizedBox.shrink() : NetImage(poster)) : _VideoBackdrop(url: url, poster: poster);
}

/// Відеофон GameCon+: файл з бібліотеки, без звуку, по колу, на весь екран (обрізаний як cover).
class _VideoBackdrop extends StatefulWidget {
  const _VideoBackdrop({required this.url, this.poster, super.key});
  final String url;
  final String? poster;

  @override
  State<_VideoBackdrop> createState() => _VideoBackdropState();
}

class _VideoBackdropState extends SafeState<_VideoBackdrop> with WidgetsBindingObserver {
  late final VideoPlayerController controller;
  bool ready = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // mixWithOthers: фон не забирає аудіофокус у музики й дзвінків.
    controller = VideoPlayerController.networkUrl(Uri.parse(widget.url), videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true));
    controller.initialize().then((_) async {
      await controller.setVolume(0);
      await controller.setLooping(true);
      await controller.play();
      if (mounted) setState(() => ready = true);
    }).catchError((Object _) {});
  }

  // Застосунок згорнуто — відео на паузі, щоб не їсти батарею.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!ready) return;
    state == AppLifecycleState.resumed ? controller.play() : controller.pause();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final poster = widget.poster;
    return IgnorePointer(
      child: Stack(fit: StackFit.expand, children: [
        if (poster != null) Image.network(poster, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink()),
        if (ready)
          FittedBox(
            fit: BoxFit.cover,
            clipBehavior: Clip.hardEdge,
            child: SizedBox(width: controller.value.size.width, height: controller.value.size.height, child: VideoPlayer(controller)),
          ),
      ]),
    );
  }
}

/// Налаштування → Вигляд → «Фон»: сцени як на сайті; фірмовий — якщо адмін його завантажив.
class BackgroundPicker extends StatefulWidget {
  const BackgroundPicker({super.key});

  @override
  State<BackgroundPicker> createState() => _BackgroundPickerState();
}

class _BackgroundPickerState extends SafeState<BackgroundPicker> {
  String? busy;

  Future<void> _photo(Session session, {bool clear = false}) async {
    final account = session.myId;
    if (account == null) return;
    setState(() => busy = 'photo');
    try {
      final old = session.localWallpaper;
      final dir = await getApplicationSupportDirectory();
      String? next;
      if (!clear) {
        final image = await MediaPick.image(maxWidth: 2160, maxHeight: 2560, imageQuality: 90);
        if (image == null || !mounted || session.myId != account) return;
        next = '${dir.path}/wallpaper-$account-${DateTime.now().microsecondsSinceEpoch}.img';
        await image.saveTo(next);
      }
      await session.setLocalWallpaper(account, next);
      if (old != null && old.startsWith('${dir.path}/wallpaper-$account-')) {
        final file = File(old);
        await FileImage(file).evict();
        if (await file.exists()) await file.delete();
      }
    } catch (error) {
      if (mounted) toast(context, error);
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<void> _save(Session session, Map<String, dynamic> body, {String key = 'motion'}) async {
    final account = session.myId;
    setState(() => busy = key);
    final ok = await attempt(context, () => session.api.put(Api.site('/settings/appearance/background'), body), success: tr('Фон збережено.'));
    if (ok && mounted && account == session.myId) {
      if (isAndroid && session.localWallpaper != null && (body.containsKey('background_video') || body.containsKey('background'))) {
        await _photo(session, clear: true);
      }
      await session.refreshMe();
    }
    if (mounted) setState(() => busy = null);
  }

  /// Перегляд на весь екран зі справжнім склом; «Поставити фон» повертає обраний.
  Future<void> _open(Session session, List<Map<String, dynamic>> items, int index) async {
    final id = await Navigator.of(context, rootNavigator: true).push<String>(MaterialPageRoute(
      fullscreenDialog: true,
      builder: (_) => WallpaperPreview(items: items, initial: index, prefs: session.prefs),
    ));
    if (id != null && mounted) await _pick(session, id);
  }

  Future<void> _pick(Session session, String preset) =>
      _save(session, {'background': preset, 'background_video': null}, key: preset);

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final bg = mapOf(session.me?['background']);
    final presets = [for (final p in (bg['presets'] is List ? bg['presets'] as List : const ['dune', 'aurora', 'night', 'ocean', 'mesh', 'none'])) '$p'];
    final current = text(bg['preset']) ?? 'aurora';
    final image = mapOf(bg['image']);
    final url = text(image['mobile']) ?? text(image['desktop']);
    final plus = session.me?['plus'] != null;
    final collection = [for (final g in (bg['collection'] is List ? bg['collection'] as List : const [])) mapOf(g)];
    final videos = [for (final v in (bg['videos'] is List ? bg['videos'] as List : const [])) mapOf(v)];
    final local = isAndroid ? session.localWallpaper : null;
    final currentVideo = local == null ? mapOf(bg['video'])['id'] : null;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Фон'), style: body(16, weight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(tr('Фон застосунку налаштовується окремо від сайту.'), style: body(13, color: muted)),
        if (isAndroid) ...[
          const SizedBox(height: 12),
          Row(children: [
            if (local != null) ...[
              ClipRRect(borderRadius: BorderRadius.circular(12),
                child: Image.file(File(local), width: 54, height: 54, fit: BoxFit.cover, cacheWidth: 140,
                  errorBuilder: (_, _, _) => const Icon(LucideIcons.imageOff))),
              const SizedBox(width: 10),
            ],
            Expanded(child: GhostButton(label: local == null ? tr('Вибрати фото') : tr('Замінити фото'),
              icon: LucideIcons.image, onPressed: busy == null ? () => _photo(session) : null)),
            if (local != null)
              IconButton(tooltip: tr('Прибрати фото'), icon: const Icon(LucideIcons.x),
                onPressed: busy == null ? () => _photo(session, clear: true) : null),
          ]),
          const SizedBox(height: 6),
          Text(tr('Фото зберігається лише на цьому пристрої для вашого акаунта.'), style: body(12, color: muted)),
        ],
        const SizedBox(height: 12),
        LayoutBuilder(builder: (context, box) {
          final cols = math.max(3, (box.maxWidth / 110).floor());
          final w = (box.maxWidth - (cols - 1) * 8) / cols;
          return Wrap(spacing: 8, runSpacing: 8, children: [
            for (final p in presets)
              GestureDetector(
                // Сцена замінює відеофон.
                onTap: busy == null && (local != null || p != current || currentVideo != null) ? () => _pick(session, p) : null,
                child: SizedBox(
                  width: w,
                  child: Column(children: [
                    Container(
                      height: w * 0.62,
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(
                        color: palette.voidColor,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Stack(fit: StackFit.expand, children: [
                        if (p == 'custom' && url != null)
                          Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink())
                        else
                          for (final d in _scene(p)) DecoratedBox(decoration: d),
                        if (p == 'none') Center(child: Icon(LucideIcons.ban, size: 18, color: muted)),
                        if (local == null && p == current && currentVideo == null)
                          const Positioned(top: 5, right: 5, child: Icon(LucideIcons.circleCheck, size: 18, color: Colors.white, shadows: [Shadow(blurRadius: 6)])),
                        if (busy == p) const Center(child: Icon(LucideIcons.loader, size: 18, color: Colors.white)),
                      ]),
                    ),
                    const SizedBox(height: 4),
                    Text(backgroundLabel(p), style: body(12, color: p == current ? ink : muted, weight: local == null && p == current ? FontWeight.w700 : FontWeight.w500)),
                  ]),
                ),
              ),
          ]);
        }),
        for (final group in collection) ...[
          const SizedBox(height: 16),
          Text(tr(text(group['name']) ?? ''), style: body(14.5, weight: FontWeight.w600)),
          const SizedBox(height: 8),
          _WallpaperRow(
            items: maps(group['items']),
            current: local == null && currentVideo == null ? current : null,
            onOpen: busy != null ? null : (index) => _open(session, maps(group['items']), index),
          ),
        ],
        const SizedBox(height: 10),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: bg['motion'] != false,
          title: Text(tr('Рух фону'), style: body(14.5, weight: FontWeight.w600)),
          subtitle: Text(tr('Відеофон грає, лише коли рух увімкнено.'), style: body(12.5, color: muted)),
          onChanged: busy != null ? null : (v) => _save(session, {'background_motion': v}),
        ),
        if (videos.isNotEmpty) ...[
          const SizedBox(height: 6),
          Row(children: [
            Icon(LucideIcons.clapperboard, size: 16, color: primary),
            const SizedBox(width: 8),
            Expanded(child: Text(tr('Відеофон · GameCon+'), style: body(14, weight: FontWeight.w600))),
          ]),
          const SizedBox(height: 4),
          Text(
            plus ? tr('Відео без звуку грає по колу замість сцени.') : tr('Відеофони — привілей GameCon+.'),
            style: body(12.5, color: muted),
          ),
          const SizedBox(height: 10),
          LayoutBuilder(builder: (context, box) {
            final cols = math.max(2, (box.maxWidth / 160).floor());
            final w = (box.maxWidth - (cols - 1) * 8) / cols;
            return Wrap(spacing: 8, runSpacing: 8, children: [
              for (final v in videos)
                _VideoTile(
                  width: w,
                  video: v,
                  active: v['id'] == currentVideo,
                  busy: busy == 'video${v['id']}',
                  locked: !plus,
                  onTap: busy != null
                      ? null
                      : !plus
                          ? () => showProFeatures(context)
                          : () => _save(session, {'background_video': v['id'] == currentVideo ? null : v['id']}, key: 'video${v['id']}'),
                ),
            ]);
          }),
          if (!plus) ...[
            const SizedBox(height: 10),
            GhostButton(label: tr('Відкрити GameCon+'), icon: LucideIcons.sparkles, onPressed: () => showProFeatures(context)),
          ],
        ],
      ]),
    );
  }
}

/// Ряд фонів одного набору; на мініатюрі вже намальована скляна картка.
class _WallpaperRow extends StatelessWidget {
  const _WallpaperRow({required this.items, required this.current, this.onOpen});
  final List<Map<String, dynamic>> items;
  final String? current;
  final ValueChanged<int>? onOpen;

  @override
  Widget build(BuildContext context) {
    const width = 84.0;
    final label = MediaQuery.textScalerOf(context).scale(12) * 1.35;
    return SizedBox(
      height: width * 13 / 6 + 5 + label * 2,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: items.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, i) {
          final active = text(items[i]['id']) == current;
          final name = tr(text(items[i]['name']) ?? '');
          return Semantics(
            button: true,
            selected: active,
            label: name,
            excludeSemantics: true,
            child: GestureDetector(
              onTap: onOpen == null ? null : () => onOpen!(i),
              child: SizedBox(
                width: width,
                child: Column(children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: SizedBox(
                      height: width * 13 / 6,
                      width: width,
                      child: Stack(fit: StackFit.expand, children: [
                        NetImage(text(items[i]['thumb'])),
                        if (active) const Positioned(top: 6, right: 6, child: Icon(LucideIcons.circleCheck, size: 20, color: Colors.white, shadows: [Shadow(blurRadius: 6)])),
                      ]),
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(name, maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: body(12, color: active ? ink : muted, weight: active ? FontWeight.w700 : FontWeight.w500)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Перегляд фону на весь екран: те саме затемнення й скло, що в застосунку. Гортання — інші фони набору.
class WallpaperPreview extends StatefulWidget {
  const WallpaperPreview({required this.items, required this.initial, required this.prefs, super.key});
  final List<Map<String, dynamic>> items;
  final int initial;
  final SharedPreferences prefs;

  @override
  State<WallpaperPreview> createState() => _WallpaperPreviewState();
}

class _WallpaperPreviewState extends SafeState<WallpaperPreview> {
  late final pages = PageController(initialPage: widget.initial);
  late int index = widget.initial;

  @override
  void dispose() {
    pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.items[index];
    return Scaffold(
      backgroundColor: palette.voidColor,
      body: Stack(fit: StackFit.expand, children: [
        PageView.builder(
          controller: pages,
          itemCount: widget.items.length,
          onPageChanged: (i) => setState(() => index = i),
          itemBuilder: (_, i) {
            final url = text(widget.items[i]['url']) ?? '';
            final provider = CachedNetworkImageProvider(url);
            return Stack(fit: StackFit.expand, children: [
              ColorFiltered(
                colorFilter: palette.isLight ? FrostedGlassTheme.wallpaperLight : FrostedGlassTheme.wallpaperDark,
                child: Image(image: provider, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, _, _) => const SizedBox.shrink()),
              ),
              WallpaperVeil(prefs: widget.prefs, light: palette.isLight, id: url, provider: provider),
            ]);
          },
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(children: [
              Align(
                alignment: Alignment.centerLeft,
                child: RoundIcon(icon: LucideIcons.x, tooltip: tr('Закрити'), onTap: () => Navigator.of(context).pop()),
              ),
              const Spacer(),
              Glass(
                padding: const EdgeInsets.all(18),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text(tr(text(item['name']) ?? ''), style: display(21)),
                  const SizedBox(height: 6),
                  Text(tr('Так виглядатимуть картки й текст. Гортайте вбік, щоб побачити інші фони набору.'), style: body(14, color: soft)),
                  const SizedBox(height: 16),
                  PrimaryButton(label: tr('Поставити фон'), onPressed: () => Navigator.of(context).pop(text(item['id']))),
                ]),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Плитка відеофону: обкладинка (кадр), назва, позначка вибору чи замка.
class _VideoTile extends StatelessWidget {
  const _VideoTile({required this.width, required this.video, required this.active, required this.busy, required this.locked, this.onTap});
  final double width;
  final Map<String, dynamic> video;
  final bool active;
  final bool busy;
  final bool locked;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final poster = text(video['poster']);
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: width,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            height: width * 0.62,
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: Colors.black,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Stack(fit: StackFit.expand, children: [
              if (poster != null)
                Image.network(poster, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink())
              else
                Center(child: Icon(LucideIcons.clapperboard, size: 20, color: Colors.white.withValues(alpha: 0.5))),
              if (locked) Positioned(top: 6, right: 6, child: Icon(LucideIcons.lock, size: 14, color: Colors.white.withValues(alpha: 0.85))),
              if (active) const Positioned(top: 6, right: 6, child: Icon(LucideIcons.circleCheck, size: 18, color: Colors.white, shadows: [Shadow(blurRadius: 6)])),
              if (busy) const Center(child: Icon(LucideIcons.loader, size: 18, color: Colors.white)),
            ]),
          ),
          const SizedBox(height: 4),
          Text(text(video['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: active ? ink : muted, weight: active ? FontWeight.w700 : FontWeight.w500)),
        ]),
      ),
    );
  }
}
