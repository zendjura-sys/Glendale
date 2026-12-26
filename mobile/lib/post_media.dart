part of 'posts.dart';

bool _isVideoName(String name) => RegExp(r'\.(mp4|webm|mov|m4v|3gp)$', caseSensitive: false).hasMatch(name);

/// Медіа поста як `MediaGrid` сайту: 1 — на всю ширину, 2 — поруч, 3 — мозаїка, 4–10 — карусель-альбом.
class MediaGrid extends StatelessWidget {
  const MediaGrid({required this.items, this.preview = false, super.key});
  final bool preview;
  final List<Map<String, dynamic>> items;

  static bool isVideo(Map<String, dynamic> item) => item['type'] == 'video';

  void _open(BuildContext context, int index) {
    final item = items[index];
    if (isVideo(item)) {
      Navigator.of(context).push(
        MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => PostVideoView(url: absolute(item['url'])!)),
      );
      return;
    }
    // Переглядач гортає лише фото; відео відкриваються окремо.
    final photos = [for (final i in items) if (!isVideo(i)) i];
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (_) => PhotoViewer(urls: [for (final p in photos) absolute(p['url'])!], initial: photos.indexOf(item)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (items.length > 3) return _MediaCarousel(items: items, onOpen: (i) => _open(context, i));
    final shown = items.take(4).toList();
    Widget tile(int i, {double? height}) => TapLabel(tr('Відкрити фото {n}', {'n': i + 1}), child: GestureDetector(
      onTap: () => _open(context, i),
      child: MediaThumb(item: shown[i], height: height),
    ));
    if (preview && shown.length == 1 && !isVideo(shown.first)) {
      final width = intOf(shown.first['width']);
      final height = intOf(shown.first['height']);
      return Center(
        child: FractionallySizedBox(
          widthFactor: .5,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: AspectRatio(
              aspectRatio: width > 0 && height > 0 ? width / height : 4 / 3,
              child: TapLabel(tr('Відкрити фото'), child: GestureDetector(
                onTap: () => _open(context, 0),
                child: NetImage(text(shown.first['url']), tint: text(shown.first['tint']), fit: BoxFit.contain),
              )),
            ),
          ),
        ),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: switch (shown.length) {
        1 => () {
          final w = intOf(shown[0]['width']);
          final h = intOf(shown[0]['height']);
          final ratio = w > 0 && h > 0 ? (w / h).clamp(0.75, 1.9) : 4 / 3;
          return AspectRatio(aspectRatio: ratio.toDouble(), child: tile(0));
        }(),
        2 => SizedBox(
          height: 220,
          child: Row(
            children: [
              Expanded(child: tile(0, height: 220)),
              const SizedBox(width: 3),
              Expanded(child: tile(1, height: 220)),
            ],
          ),
        ),
        3 => SizedBox(
          height: 260,
          child: Row(
            children: [
              Expanded(flex: 2, child: tile(0, height: 260)),
              const SizedBox(width: 3),
              Expanded(
                child: Column(
                  children: [
                    Expanded(child: tile(1)),
                    const SizedBox(height: 3),
                    Expanded(child: tile(2)),
                  ],
                ),
              ),
            ],
          ),
        ),
        _ => const SizedBox.shrink(),
      },
    );
  }
}

/// Прев’ю вкладення: фото або темна плитка відео з кнопкою «відтворити».
class MediaThumb extends StatelessWidget {
  const MediaThumb({required this.item, this.height, super.key});
  final Map<String, dynamic> item;
  final double? height;

  @override
  Widget build(BuildContext context) {
    if (!MediaGrid.isVideo(item)) return NetImage(text(item['url']), tint: text(item['tint']), height: height, width: double.infinity);
    return Container(
      height: height,
      width: double.infinity,
      color: Colors.black,
      alignment: Alignment.center,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: const BoxDecoration(color: Colors.white24, shape: BoxShape.circle),
        child: const Icon(LucideIcons.play, color: Colors.white),
      ),
    );
  }
}

/// Карусель альбому: гортається пальцем, лічильник угорі й крапки знизу — як на сайті.
class _MediaCarousel extends StatefulWidget {
  const _MediaCarousel({required this.items, required this.onOpen});
  final List<Map<String, dynamic>> items;
  final void Function(int index) onOpen;

  @override
  State<_MediaCarousel> createState() => _MediaCarouselState();
}

class _MediaCarouselState extends SafeState<_MediaCarousel> {
  int current = 0;

  @override
  Widget build(BuildContext context) {
    final items = widget.items;
    return Column(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(18),
          child: AspectRatio(
            aspectRatio: 4 / 3,
            child: Stack(
              children: [
                PageView.builder(
                  itemCount: items.length,
                  onPageChanged: (i) => setState(() => current = i),
                  itemBuilder: (_, i) => TapLabel(tr('Відкрити фото {n}', {'n': i + 1}), child: GestureDetector(
                    onTap: () => widget.onOpen(i),
                    child: MediaThumb(item: items[i], height: double.infinity),
                  )),
                ),
                Positioned(
                  top: 10,
                  right: 10,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(99)),
                    child: Text('${current + 1} / ${items.length}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < items.length; i++)
              AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                margin: const EdgeInsets.symmetric(horizontal: 3),
                height: 6,
                width: i == current ? 16 : 6,
                decoration: BoxDecoration(
                  color: i == current ? Theme.of(context).colorScheme.primary : Colors.white24,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// Відео з поста на весь екран: торкання — пауза/відтворення.
class PostVideoView extends StatefulWidget {
  const PostVideoView({required this.url, super.key});
  final String url;

  @override
  State<PostVideoView> createState() => _PostVideoViewState();
}

class _PostVideoViewState extends SafeState<PostVideoView> {
  late final VideoPlayerController controller = VideoPlayerController.networkUrl(Uri.parse(widget.url));

  @override
  void initState() {
    super.initState();
    controller.initialize().then((_) {
      if (!mounted) return;
      setState(() {});
      controller.play();
    });
    controller.addListener(_tick);
  }

  void _tick() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    controller.removeListener(_tick);
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ready = controller.value.isInitialized;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white),
      body: TapLabel(controller.value.isPlaying ? tr('Пауза') : tr('Відтворити'), child: GestureDetector(
        onTap: () => controller.value.isPlaying ? controller.pause() : controller.play(),
        child: Center(
          child: !ready
              ? const CircularProgressIndicator()
              : Stack(
                  alignment: Alignment.center,
                  children: [
                    AspectRatio(aspectRatio: controller.value.aspectRatio, child: VideoPlayer(controller)),
                    if (!controller.value.isPlaying) const Icon(LucideIcons.play, color: Colors.white, size: 56),
                    Positioned(left: 0, right: 0, bottom: 0, child: VideoProgressIndicator(controller, allowScrubbing: true)),
                  ],
                ),
        ),
      )),
    );
  }
}

class PhotoViewer extends StatefulWidget {
  const PhotoViewer({required this.urls, this.initial = 0, this.captions, super.key});
  final List<String> urls;
  final int initial;
  final List<String?>? captions;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends SafeState<PhotoViewer> {
  late final controller = PageController(initialPage: widget.initial);
  late int index = widget.initial;
  bool zoomed = false;

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final caption = widget.captions != null && index < widget.captions!.length ? widget.captions![index] : null;
    return Scaffold(
      backgroundColor: Colors.black,
      extendBodyBehindAppBar: true,
      appBar: ArcticGlassAppBar(title: tr('{v} з {v2}', {'v': index + 1, 'v2': widget.urls.length})),
      body: Stack(
        children: [
          PageView.builder(
            controller: controller,
            itemCount: widget.urls.length,
            onPageChanged: (value) => setState(() {
              index = value;
              zoomed = false;
            }),
            physics: zoomed ? const NeverScrollableScrollPhysics() : null,
            itemBuilder: (_, i) => ZoomPhoto(widget.urls[i], onZoom: (on) => setState(() => zoomed = on)),
          ),
          if (caption != null && caption.isNotEmpty)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 24, 16, 28),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Colors.black87]),
                ),
                child: Text(caption, style: body(14)),
              ),
            ),
        ],
      ),
    );
  }
}

/// Трек у записі: локальний грає в програвачі застосунку, Spotify відкривається в Spotify.
class MusicAttachment extends StatelessWidget {
  const MusicAttachment({required this.track, this.list, this.onRemove, super.key});
  final Map<String, dynamic> track;
  final List<Map<String, dynamic>>? list;
  final VoidCallback? onRemove;

  bool get spotify => text(track['source']) == 'spotify';

  Future<void> _play(BuildContext context) async {
    if (spotify) {
      final link = text(track['url']) ?? text(track['external_url']) ?? 'https://open.spotify.com/track/${track['id']}';
      await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication);
      return;
    }
    final player = AppScope.read(context).player;
    final items = list ?? [track];
    await player.playList(items, items.indexWhere((t) => '${t['id']}' == '${track['id']}').clamp(0, items.length - 1));
  }

  @override
  Widget build(BuildContext context) {
    final player = AppScope.of(context).player;
    return ListenableBuilder(
      listenable: player,
      builder: (context, _) {
        final current = !spotify && player.isCurrent(track['id']);
        final playing = current && player.playing;
        return Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: current ? primary.withValues(alpha: 0.1) : fg.withValues(alpha: 0.04),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              GestureDetector(
                onTap: () => _play(context),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    TrackCover(url: absolute(track['cover_url']), seed: track['id'] ?? track['title'] ?? '', size: 48, radius: 12),
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(12)),
                      child: Icon(playing ? LucideIcons.pause : LucideIcons.play, color: Colors.white),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FitText(text(track['title']) ?? tr('Трек'), style: body(14.5, weight: FontWeight.w700)),
                    FitText(artistOf(track['artist']), style: body(12.5, color: muted)),
                  ],
                ),
              ),
              if (spotify) const Padding(padding: EdgeInsets.only(right: 6), child: SpotifyMark(size: 18)),
              if (!spotify && intOf(track['duration']) > 0) Text(duration(track['duration']), style: body(12, color: muted)),
              if (onRemove != null)
                IconButton(tooltip: tr('Прибрати'), 
                  onPressed: onRemove,
                  icon: NeonIcon(LucideIcons.x, color: muted, size: 20),
                ),
            ],
          ),
        );
      },
    );
  }
}

class SpotifyMark extends StatelessWidget {
  const SpotifyMark({this.size = 20, super.key});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(color: Color(0xFF1ED760), shape: BoxShape.circle),
      child: Icon(LucideIcons.audioLines, size: size * 0.66, color: Colors.black),
    );
  }
}

/// `XFile` як ImageProvider (прев’ю перед відправкою).
class XFileImage extends FileImageProxy {
  XFileImage(XFile file) : super(file.path);
}

class FileImageProxy extends ResizeImage {
  FileImageProxy(String path) : super(FileImageLoader(path), width: 240);
}

class FileImageLoader extends ImageProvider<FileImageLoader> {
  FileImageLoader(this.path);
  final String path;

  @override
  Future<FileImageLoader> obtainKey(ImageConfiguration configuration) async => this;

  @override
  ImageStreamCompleter loadImage(FileImageLoader key, ImageDecoderCallback decode) {
    return OneFrameImageStreamCompleter(_load(decode));
  }

  Future<ImageInfo> _load(ImageDecoderCallback decode) async {
    final bytes = await XFile(path).readAsBytes();
    final buffer = await ImmutableBuffer.fromUint8List(bytes);
    final codec = await decode(buffer);
    final frame = await codec.getNextFrame();
    return ImageInfo(image: frame.image);
  }

  @override
  bool operator ==(Object other) => other is FileImageLoader && other.path == path;

  @override
  int get hashCode => path.hashCode;
}
