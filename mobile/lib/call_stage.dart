import 'dart:async';

import 'package:flutter_webrtc/flutter_webrtc.dart' show RTCVideoRenderer;
import 'package:material_ui/material_ui.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'screen_draw.dart';
import 'theme.dart';
import 'voice_room.dart';
import 'widgets.dart';

/// Повноекранна сцена відеодзвінка поверх оболонки: камери й демонстрація екрана.
class CallStage extends StatefulWidget {
  const CallStage({super.key});

  @override
  State<CallStage> createState() => _CallStageState();
}

class _CallStageState extends SafeState<CallStage> {
  DrawTool? _picked;

  @override
  Widget build(BuildContext context) {
    final call = VoiceCall.instance;
    return ListenableBuilder(
      listenable: Listenable.merge([call, call.draw.permission]),
      builder: (context, _) {
        if (!call.hasVideo) return const SizedBox.shrink();
        final tiles = List<CallVideoTile>.from(call.videos);
        tiles.sort((a, b) {
          if (a.screen != b.screen) return a.screen ? -1 : 1;
          if (a.local != b.local) return a.local ? 1 : -1;
          return a.name.compareTo(b.name);
        });
        final screen = tiles.first;
        final canDraw = screen.screen && call.canDraw;
        final allowed = canDraw && call.draw.isAllowed(screen.identity);
        // Дозвіл забрали — олівець гасне сам.
        if (!allowed) _picked = null;
        final top = MediaQuery.viewPaddingOf(context).top;
        return Positioned(
          top: top + siteBarHeight + 8,
          left: 10,
          right: 10,
          bottom: MediaQuery.viewPaddingOf(context).bottom + islandExtent + voiceBarExtent + miniPlayerExtent + 12,
          child: IgnorePointer(
            ignoring: false,
            child: Material(
              color: Colors.black.withValues(alpha: 0.72),
              borderRadius: BorderRadius.circular(22),
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(14, 10, 8, 8),
                    child: Row(
                      children: [
                        const Icon(LucideIcons.video, size: 16, color: Colors.white70),
                        const SizedBox(width: 8),
                        Expanded(child: Text(call.roomName, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w700, color: Colors.white))),
                        if (canDraw && screen.local) DrawAllowButton(on: allowed, onTap: () => call.draw.allow(!allowed)),
                        if (allowed && !screen.local) DrawToolButtons(tool: _picked, onPick: (tool) => setState(() => _picked = tool)),
                        if (call.cameraOn)
                          IconButton(
                            tooltip: tr('Перемкнути камеру'),
                            onPressed: () => call.flipCamera(),
                            icon: const Icon(LucideIcons.switchCamera, size: 18, color: Colors.white70),
                          ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: LayoutBuilder(
                      builder: (context, box) {
                        final primary = tiles.first;
                        final rest = tiles.skip(1).toList();
                        return Stack(
                          children: [
                            Positioned.fill(child: primary.screen ? _ScreenTile(key: ValueKey(primary.id), tile: primary, tool: allowed && !primary.local ? _picked : null) : _Tile(tile: primary, large: true)),
                            if (rest.isNotEmpty)
                              Positioned(
                                right: 10,
                                bottom: 10,
                                child: SizedBox(
                                  width: box.maxWidth < 420 ? 112 : 140,
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      for (final tile in rest.take(3))
                                        Padding(
                                          padding: const EdgeInsets.only(top: 8),
                                          child: SizedBox(height: 96, child: _Tile(tile: tile, large: false)),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                          ],
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Те саме відео на все віконце «картинка в картинці»: без підписів, екран — цілком, без обрізання.
class PipVideo extends StatelessWidget {
  const PipVideo({required this.tile, super.key});
  final CallVideoTile? tile;

  @override
  Widget build(BuildContext context) {
    final shown = tile;
    return ColoredBox(
      color: const Color(0xFF12141A),
      child: shown == null
          ? const Center(child: Icon(LucideIcons.videoOff, color: Colors.white70))
          : VideoTrackRenderer(
              key: ValueKey(shown.id),
              shown.track,
              fit: shown.screen ? VideoViewFit.contain : VideoViewFit.cover,
              mirrorMode: shown.local && !shown.screen ? VideoViewMirrorMode.mirror : VideoViewMirrorMode.off,
            ),
    );
  }
}

/// Кнопка того, хто показує екран. Типово вимкнено.
class DrawAllowButton extends StatelessWidget {
  const DrawAllowButton({required this.on, required this.onTap, super.key});
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => _DrawButton(icon: LucideIcons.pencil, label: on ? tr('Малюють на екрані') : tr('Дозволити малювати'), on: on, onTap: onTap, wide: true);
}

/// Олівець і стрілка; ще один дотик — вимкнути.
class DrawToolButtons extends StatelessWidget {
  const DrawToolButtons({required this.tool, required this.onPick, super.key});
  final DrawTool? tool;
  final ValueChanged<DrawTool?> onPick;

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        for (final (key, icon, label) in [(DrawTool.pencil, LucideIcons.pencil, tr('Олівець')), (DrawTool.arrow, LucideIcons.moveUpRight, tr('Стрілка'))])
          Padding(
            padding: const EdgeInsets.only(left: 6),
            child: _DrawButton(icon: icon, label: label, on: tool == key, onTap: () => onPick(tool == key ? null : key)),
          ),
      ]);
}

class _DrawButton extends StatelessWidget {
  const _DrawButton({required this.icon, required this.label, required this.on, required this.onTap, this.wide = false});
  final IconData icon;
  final String label;
  final bool on;
  final bool wide;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        toggled: on,
        label: label,
        excludeSemantics: true,
        child: Tooltip(
          message: label,
          child: Material(
            color: on ? Colors.white : Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(14),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: onTap,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minWidth: 48, minHeight: 44),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(icon, size: 18, color: on ? Colors.black : Colors.white),
                    if (wide) ...[
                      const SizedBox(width: 8),
                      Text(label, style: body(12.5, weight: FontWeight.w600, color: on ? Colors.black : Colors.white)),
                    ],
                  ]),
                ),
              ),
            ),
          ),
        ),
      );
}

/// Показ екрана: цілком, з полями, і з малюнками поверх. Розмір кадру дає сам програвач — він змінюється,
/// коли телефон того, хто показує, повертають.
class _ScreenTile extends StatefulWidget {
  const _ScreenTile({required this.tile, required this.tool, super.key});
  final CallVideoTile tile;
  final DrawTool? tool;

  @override
  State<_ScreenTile> createState() => _ScreenTileState();
}

class _ScreenTileState extends SafeState<_ScreenTile> {
  final _renderer = RTCVideoRenderer();
  final _frame = ValueNotifier(Size.zero);
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    _renderer.addListener(_measure);
    unawaited(_renderer.initialize().then((_) => setState(() => _ready = true)));
  }

  void _measure() {
    final v = _renderer.value;
    _frame.value = v.width > 0 && v.height > 0 ? Size(v.aspectRatio, 1) : Size.zero;
  }

  @override
  void dispose() {
    _renderer.removeListener(_measure);
    unawaited(_renderer.dispose());
    _frame.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(
        fit: StackFit.expand,
        children: [
          ColoredBox(
            color: const Color(0xFF12141A),
            child: _ready ? VideoTrackRenderer(widget.tile.track, cachedRenderer: _renderer, mirrorMode: VideoViewMirrorMode.off) : null,
          ),
          DrawLayer(draw: VoiceCall.instance.draw, sharer: widget.tile.identity, frame: _frame, tool: widget.tool),
          Positioned(left: 8, bottom: 8, right: 8, child: IgnorePointer(child: _TileName(tile: widget.tile))),
        ],
      );
}

class _TileName extends StatelessWidget {
  const _TileName({required this.tile});
  final CallVideoTile tile;

  @override
  Widget build(BuildContext context) => Align(
        alignment: Alignment.centerLeft,
        child: Glass(
          radius: 10,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Text(
            tile.screen ? '${tile.name} · ${tr('Екран')}' : (tile.local ? tr('Ви') : tile.name),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: body(11.5, weight: FontWeight.w600, color: Colors.white),
          ),
        ),
      );
}

class _Tile extends StatelessWidget {
  const _Tile({required this.tile, required this.large});
  final CallVideoTile tile;
  final bool large;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(large ? 0 : 14),
      child: Stack(
        fit: StackFit.expand,
        children: [
          ColoredBox(
            color: const Color(0xFF12141A),
            child: VideoTrackRenderer(
              tile.track,
              fit: tile.screen ? VideoViewFit.contain : VideoViewFit.cover,
              mirrorMode: tile.local && !tile.screen ? VideoViewMirrorMode.mirror : VideoViewMirrorMode.off,
            ),
          ),
          Positioned(
            left: 8,
            bottom: 8,
            right: 8,
            child: _TileName(tile: tile),
          ),
        ],
      ),
    );
  }
}
