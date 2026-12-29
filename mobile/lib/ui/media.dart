import '../core/safe_state.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:video_player/video_player.dart';
import '../color_vision.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../plus.dart';
import '../seasonal.dart';
import '../theme.dart';
import '../thumb.dart';
import '../tint.dart';

// ───────────────────────── Люди ─────────────────────────

class Avatar extends StatelessWidget {
  const Avatar({required this.name, this.url, this.size = 44, this.online = false, this.ring = false, this.square = false, this.frame, super.key});
  final String? url;
  /// Рамка GameCon+ (кольори з `plus.frame`): тонке двоколірне кільце.
  final List<Color>? frame;
  final String name;
  final double size;
  final bool online;
  final bool ring;
  final bool square;

  static final _palette = [
    [Color(0xFF4A63D8), Color(0xFF6A7BEA)],
    [Color(0xFF2F66DB), Color(0xFF1787B8)],
    [Color(0xFF187BB3), Color(0xFF6272E0)],
    [Color(0xFF148562), Color(0xFF3A6EDB)],
    [Color(0xFFA9691A), Color(0xFFCC5230)],
  ];

  static String initials(String name) {
    // Лише літери й цифри, як на сайті: «[SCL] Scaletta» → «SS», а не «[S».
    final parts = name.split(RegExp(r'\s+')).map((p) => p.replaceAll(RegExp(r'[^\p{L}\p{N}]', unicode: true), '')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first.characters.take(2).toString().toUpperCase();
    return (parts[0].characters.first + parts[1].characters.first).toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final photo = absolute(url);
    final colors = _palette[name.hashCode.abs() % _palette.length];
    final radius = square ? BorderRadius.circular(size * 0.28) : BorderRadius.circular(size);
    final framed = frame != null && !ring && !square;
    final gap = framed ? (size * 0.035).clamp(1.5, 3.0) : 0.0;
    final inner = size - gap * 4;
    Widget face = ClipRRect(
      borderRadius: radius,
      child: photo == null
          ? Container(
              width: inner,
              height: inner,
              alignment: Alignment.center,
              decoration: BoxDecoration(gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight)),
              child: Text(initials(name), style: display(inner * 0.34, color: Colors.white)),
            )
          : ThumbImage(
              photo,
              pixels: (inner * MediaQuery.devicePixelRatioOf(context)).ceil(),
              width: inner,
              height: inner,
              error: Container(color: raised),
            ),
    );
    if (framed) {
      face = Container(
        padding: EdgeInsets.all(gap),
        decoration: BoxDecoration(borderRadius: radius, gradient: LinearGradient(colors: frame!.length > 1 ? frame! : [frame!.first, frame!.first], begin: Alignment.topLeft, end: Alignment.bottomRight)),
        child: Container(padding: EdgeInsets.all(gap), decoration: BoxDecoration(borderRadius: radius, color: voidColor), child: face),
      );
    }
    if (ring) {
      final rim = frame == null ? brand : LinearGradient(colors: frame!.length > 1 ? frame! : [frame!.first, frame!.first], begin: Alignment.topLeft, end: Alignment.bottomRight);
      face = Container(
        padding: EdgeInsets.all(size * 0.03),
        decoration: BoxDecoration(borderRadius: radius, gradient: rim),
        child: Container(
          padding: EdgeInsets.all(size * 0.03),
          decoration: BoxDecoration(borderRadius: radius, color: voidColor),
          child: face,
        ),
      );
    }
    final dot = (size * 0.24).clamp(10.0, 26.0);
    return SizedBox(
      width: ring ? null : size,
      height: ring ? null : size,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          face,
          if (online)
            Positioned(
              right: ring ? size * 0.06 : 0,
              bottom: ring ? size * 0.06 : 0,
              child: Container(
                width: dot,
                height: dot,
                decoration: BoxDecoration(color: green, shape: BoxShape.circle),
                // Режим для дальтоників: онлайн — ще й галочкою, не лише кольором.
                child: cvdMarks ? Icon(LucideIcons.check, size: dot * 0.5, color: Colors.white) : null,
              ),
            ),
          // Новий рік: шапка Санти на аватарах (крім дрібних і квадратних), як на сайті.
          if (!square && size >= 28)
            ValueListenableBuilder<String?>(
              valueListenable: currentSeason,
              builder: (_, season, _) => season == 'newyear' ? SantaHat(size: size) : const Positioned(left: 0, top: 0, child: SizedBox.shrink()),
            ),
        ],
      ),
    );
  }
}

class UserTile extends StatelessWidget {
  const UserTile({required this.user, this.trailing, this.subtitle, this.size = 46, this.onTap, super.key});
  final Map<String, dynamic> user;
  final Widget? trailing;
  final String? subtitle;
  final double size;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final name = text(user['name']) ?? 'GameCon';
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap ??
          () {
            final username = text(user['username']);
            if (username != null) context.push('/u/$username');
          },
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 8, horizontal: 4),
        child: Row(
          children: [
            Avatar(url: text(user['avatar_url']), name: name, size: size, online: user['is_online'] == true, frame: avatarFrameOf(user)),
            SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  PlusNameRow(user: user, style: body(15, weight: FontWeight.w600)),
                  FitText(
                    subtitle ?? '@${text(user['username']) ?? ''}',
                    style: body(12.5, color: muted),
                  ),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      ),
    );
  }
}

/// Плитка-обкладинка з градієнтом (немає фото/постера).
class CoverPlaceholder extends StatelessWidget {
  const CoverPlaceholder({required this.seed, this.icon = LucideIcons.music, this.radius = 14, this.iconSize = 22, super.key});
  final Object seed;
  final IconData icon;
  final double radius;
  final double iconSize;

  static const _gradients = [
    [Color(0xFF38E1FF), Color(0xFF4F8BFF)],
    [Color(0xFF6B8AFD), Color(0xFF4F8BFF)],
    [Color(0xFF38BDF8), Color(0xFFF0734A)],
    [Color(0xFF8FA5FF), Color(0xFF6B8AFD)],
    [Color(0xFF34D399), Color(0xFF38E1FF)],
  ];

  @override
  Widget build(BuildContext context) {
    final colors = _gradients['$seed'.hashCode.abs() % _gradients.length];
    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(radius), gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight)),
      child: Center(child: Icon(icon, color: Colors.white, size: iconSize)),
    );
  }
}

/// Картинка мережі: спершу легка копія під потрібні [pixels], не вийшло — оригінал.
class ThumbImage extends StatelessWidget {
  const ThumbImage(this.url, {required this.pixels, required this.error, this.fit = BoxFit.cover, this.width, this.height, this.tint, super.key});

  /// Колірна пляма фото, доки воно вантажиться (tint.dart).
  final String? tint;
  final String url;
  final int? pixels;
  final Widget error;
  final BoxFit fit;
  final double? width;
  final double? height;

  @override
  Widget build(BuildContext context) {
    final src = Thumbs.of(url, pixels);
    return _image(src, (_, _, _) {
      if (src == url) return error;
      Thumbs.failed(src);
      return _image(url, (_, _, _) => error);
    });
  }

  Widget _image(String src, LoadingErrorWidgetBuilder onError) => CachedNetworkImage(
        imageUrl: src,
        fit: fit,
        width: width,
        height: height,
        memCacheWidth: pixels,
        placeholder: (_, _) => TintBox(tint, fallback: raised),
        errorWidget: onError,
      );
}

class NetImage extends StatelessWidget {
  const NetImage(this.url, {this.fit = BoxFit.cover, this.width, this.height, this.radius = 0, this.tint, super.key});
  final String? tint;
  final String? url;
  final BoxFit fit;
  final double? width;
  final double? height;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final src = absolute(url);
    final image = src == null
        ? Container(width: width, height: height, color: raised)
        : LayoutBuilder(
            builder: (context, box) {
              // Декодуємо під розмір на екрані, а не повне фото: аватарка 40 px не тримає в пам'яті
              // 3000-піксельний кадр, і прокрутка стрічки не смикається на декодуванні.
              final pixels = decodeWidth(width ?? box.maxWidth, height ?? box.maxHeight, MediaQuery.devicePixelRatioOf(context));
              return ThumbImage(
                src,
                pixels: pixels,
                fit: fit,
                width: width,
                height: height,
                tint: tint,
                error: Container(color: raised, child: Icon(LucideIcons.imageOff, color: faint)),
              );
            },
          );
    return radius == 0 ? image : ClipRRect(borderRadius: BorderRadius.circular(radius), child: image);
  }

  /// Ширина декодування: більша сторона місця (щоб «cover» не розмивався) × щільність екрана,
  /// округлена вгору до 64 px — сусідні розміри ділять один кеш. Невідомий розмір — повне фото.
  static int? decodeWidth(double width, double height, double dpr) {
    final w = width.isFinite && width > 0 ? width : null;
    final h = height.isFinite && height > 0 ? height : null;
    final side = [?w, ?h].fold<double>(0, (a, b) => b > a ? b : a);
    if (side <= 0) return null;
    final px = (side * dpr / 64).ceil() * 64;
    return px >= 4096 ? null : px;
  }
}

/// Стікер із набору: картинка (PNG, GIF, WebP) або відеостікер WebM — беззвучно й по колу.
/// Коли в системі вимкнено анімації, відео стоїть на першому кадрі.
class StickerView extends StatefulWidget {
  const StickerView(this.url, {super.key});
  final String? url;

  static bool isVideo(String? url) => url != null && RegExp(r'\.webm(\?|$)', caseSensitive: false).hasMatch(url);

  @override
  State<StickerView> createState() => _StickerViewState();
}

class _StickerViewState extends SafeState<StickerView> {
  VideoPlayerController? _video;

  @override
  void initState() {
    super.initState();
    final src = absolute(widget.url);
    if (src != null && StickerView.isVideo(src)) {
      final controller = VideoPlayerController.networkUrl(Uri.parse(src), videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true));
      _video = controller;
      controller.initialize().then((_) {
        if (!mounted) return;
        controller
          ..setVolume(0)
          ..setLooping(true);
        if (!MediaQuery.of(context).disableAnimations) controller.play();
        setState(() {});
      }).catchError((_) {});
    }
  }

  @override
  void dispose() {
    _video?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final video = _video;
    if (video == null) return NetImage(widget.url, fit: BoxFit.contain);
    if (!video.value.isInitialized) return const SizedBox.shrink();
    return FittedBox(
      fit: BoxFit.contain,
      child: SizedBox(width: video.value.size.width, height: video.value.size.height, child: VideoPlayer(video)),
    );
  }
}
