import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'connect.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'full_player.dart';
import 'i18n.dart';
import 'state.dart';
import 'track_edit.dart';
import 'theme.dart';
import 'widgets.dart';

export 'full_player.dart' show showFullPlayer;

class TrackCover extends StatelessWidget {
  const TrackCover({required this.url, required this.seed, this.size = 48, this.radius = 14, super.key});
  final String? url;
  final Object seed;
  final double size;
  final double radius;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: url == null ? CoverPlaceholder(seed: seed, radius: radius, iconSize: size * 0.42) : NetImage(url, radius: radius, width: size, height: size),
    );
  }
}

/// «Закрити плеєр»: зупинити тут і забути місце на всіх пристроях, щоб він не повертався сам.
void closePlayer(TrackPlayer player) {
  unawaited(player.stop());
  final connect = GameConnect.instance;
  if (connect != null) unawaited(connect.forgetSaved());
}

/// Плеєр над нижнім меню (як плаваюча панель на сайті).
class MiniPlayer extends StatelessWidget {
  const MiniPlayer({required this.player, super.key});
  final TrackPlayer player;

  @override
  Widget build(BuildContext context) {
    final track = player.current!;
    final total = player.duration.inMilliseconds;
    final progress = total == 0 ? 0.0 : (player.position.inMilliseconds / total).clamp(0.0, 1.0);
    Widget control(String tooltip, IconData icon, VoidCallback onPressed, {Color? color, double size = 24}) => SizedBox.square(
          dimension: 40,
          child: IconButton(tooltip: tooltip, padding: EdgeInsets.zero, onPressed: onPressed, icon: Icon(icon, color: color ?? soft, size: size)),
        );
    return SizedBox(
      height: miniPlayerExtent,
      child: Padding(
        padding: ArcticDock.sidesOf(context).copyWith(bottom: 8),
        child: GestureDetector(
          onTap: () => showFullPlayer(context, player),
          // Свайп міні-плеєра вбік — інший трек.
          onHorizontalDragEnd: (d) {
            final v = d.primaryVelocity ?? 0;
            if (v < -400) player.next();
            if (v > 400) player.prev();
          },
          // Глибоке матове скло iOS 27, як у нижньої панелі; плеєр завжди стоїть над нею.
          child: MatteGlass(
            borderRadius: barRadius,
            child: Stack(
              children: [
                Positioned.fill(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 11),
                    child: Row(
                      children: [
                        TrackCover(url: track.cover, seed: track.id ?? track.title, size: 46, radius: 12),
                        const SizedBox(width: 11),
                        Expanded(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              FitText(track.title, style: body(14.5, weight: FontWeight.w700).copyWith(height: 1.2), wrap: false),
                              const SizedBox(height: 2),
                              FitText(artistOf(track.artist), style: body(12.5, color: muted).copyWith(height: 1.2), wrap: false),
                            ],
                          ),
                        ),
                        control(tr('Попередня пісня'), LucideIcons.skipBack, player.prev),
                        RoundIcon(icon: player.playing ? LucideIcons.pause : LucideIcons.play, onTap: player.toggle, filled: true, size: 44, animate: player.playing),
                        control(tr('Наступна пісня'), LucideIcons.skipForward, player.next),
                        control(tr('Закрити плеєр'), LucideIcons.x, () => closePlayer(player), color: muted, size: 20),
                      ],
                    ),
                  ),
                ),
                // Тонка смужка прогресу внизу, у межах скла (макет застосунку).
                Positioned(
                  left: 18,
                  right: 18,
                  bottom: 5,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(2),
                    child: LinearProgressIndicator(value: progress, minHeight: 2.5, backgroundColor: fg.withValues(alpha: 0.08), color: primary),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
