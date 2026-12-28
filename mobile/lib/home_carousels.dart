import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Головна: угорі каруселі — ігри; ще нижче музика (топ тижня).
/// Лише розділи, увімкнені людині; трек грає одразу, гра відкривають сторінку.
class HomeCarousels extends StatefulWidget {
  const HomeCarousels({super.key});

  @override
  State<HomeCarousels> createState() => HomeCarouselsState();
}

class HomeCarouselsState extends SafeState<HomeCarousels> {
  List<Map<String, dynamic>> games = const [];
  List<Map<String, dynamic>> tracks = const [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(reload()));
  }

  Future<void> reload() async {
    final session = AppScope.read(context).session;
    final modules = session.modules;
    bool on(String m) => modules == null || modules.contains(m);
    final api = session.api;
    Future<Map<String, dynamic>> safe(String path) => api.get(path).catchError((_) => <String, dynamic>{});
    final results = await Future.wait([
      on('games') ? safe('/api/v1/games?sort=popular') : Future.value(<String, dynamic>{}),
      on('music') ? safe(Api.site('/music/charts')) : Future.value(<String, dynamic>{}),
    ]);
    if (!mounted) return;
    setState(() {
      games = maps(mapOf(results[0]['games'])['data']);
      tracks = maps(mapOf(results[1]['charts'])['week']);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (games.isNotEmpty)
        _Row(
          title: tr('Ігри'),
          icon: LucideIcons.gamepad2,
          onMore: () => context.go('/games'),
          media: 184 * 215 / 460,
          children: [
            for (final g in games.take(20))
              _Tile(
                width: 184,
                ratio: 460 / 215,
                image: text(g['cover']),
                icon: LucideIcons.gamepad2,
                title: text(g['name']) ?? '',
                subtitle: text(g['category_label']) ?? '',
                onTap: () => context.push('/games/${text(g['slug'])}'),
              ),
          ],
        ),
      if (tracks.isNotEmpty)
        _Row(
          title: tr('Музика · топ тижня'),
          icon: LucideIcons.music,
          onMore: () => context.go('/music'),
          media: 124,
          children: [
            for (final (i, t) in tracks.take(20).indexed)
              _Tile(
                width: 124,
                ratio: 1,
                image: text(t['cover_url']),
                icon: LucideIcons.music,
                title: text(t['title']) ?? '',
                subtitle: text(t['artist']) ?? '',
                badge: '#${i + 1}',
                play: true,
                onTap: () => unawaited(AppScope.read(context).player.playList(tracks, i)),
              ),
          ],
        ),
    ]);
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.title, required this.icon, required this.children, required this.media, this.onMore});
  final String title;
  final IconData icon;
  final List<Widget> children;

  /// Висота картинки; підписи під нею ростуть разом зі шрифтом системи.
  final double media;
  final VoidCallback? onMore;

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.textScalerOf(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        padding: const EdgeInsets.only(top: 4, bottom: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          TapLabel(null, child: InkWell(
            onTap: onMore,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Row(children: [
                  Icon(icon, size: 18, color: soft),
                  const SizedBox(width: 10),
                  Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: display(16))),
                  if (onMore != null) ...[
                    Text(tr('Усі'), style: body(13, color: soft, weight: FontWeight.w600)),
                    const SizedBox(width: 4),
                    Icon(LucideIcons.chevronRight, size: 16, color: muted),
                  ],
                ]),
              ),
            ),
          )),
          SizedBox(
            height: media + 11 + (scale.scale(13) + scale.scale(11.5)) * 1.45,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              itemCount: children.length,
              separatorBuilder: (_, _) => const SizedBox(width: 10),
              itemBuilder: (_, i) => children[i],
            ),
          ),
        ]),
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.width, required this.ratio, required this.image, required this.icon, required this.title, required this.subtitle, required this.onTap, this.badge, this.play = false});
  final double width;
  final double ratio;
  final String? image;
  final IconData icon;
  final String title;
  final String subtitle;
  final String? badge;
  final bool play;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final placeholder = Container(
      color: raised,
      child: Center(child: Icon(icon, color: muted)),
    );
    return SizedBox(
      width: width,
      child: GestureDetector(
        onTap: onTap,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          AspectRatio(
            aspectRatio: ratio,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: Stack(fit: StackFit.expand, children: [
                image == null ? placeholder : Image.network(image!, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder),
                if (badge != null)
                  Positioned(
                    top: 6,
                    left: 6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(6)),
                      child: Text(badge!, style: body(11, color: Colors.white, weight: FontWeight.w700)),
                    ),
                  ),
                if (play)
                  const Positioned(right: 6, bottom: 6, child: CircleAvatar(radius: 15, backgroundColor: Colors.white, child: Icon(LucideIcons.play, size: 15, color: Colors.black))),
              ]),
            ),
          ),
          const SizedBox(height: 7),
          Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, weight: FontWeight.w600)),
          Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11.5, color: muted)),
        ]),
      ),
    );
  }
}
