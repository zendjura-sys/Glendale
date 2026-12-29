import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'data_saver.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'thumb.dart';
import 'widgets.dart';

/// Показ альбому (T111): фото «для дорослих» сервер сюди не дає.
Future<void> openSlideshow(BuildContext context, int album) async {
  List<Map<String, dynamic>>? slides;
  final api = AppScope.read(context).session.api;
  if (!await attempt(context, () async => slides = maps((await api.get(Api.site('/albums/$album/slides')))['slides'])) || !context.mounted) return;
  if (slides!.isEmpty) return toast(context, tr('Немає фото для показу.'));
  await Navigator.of(context).push(MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => SlideshowScreen(slides: slides!)));
}

class SlideshowScreen extends StatefulWidget {
  const SlideshowScreen({required this.slides, @visibleForTesting this.image, super.key});

  /// Картинка замість мережевої — у тестах.
  final ImageProvider Function(String url)? image;
  final List<Map<String, dynamic>> slides;

  static const seconds = [3, 5, 10];

  @override
  State<SlideshowScreen> createState() => _SlideshowScreenState();
}

class _SlideshowScreenState extends SafeState<SlideshowScreen> with WidgetsBindingObserver {
  static const _native = MethodChannel('gamecon/app');
  int index = 0;
  bool playing = true;
  bool controls = true;
  int seconds = 5;
  bool loop = true;
  int failed = 0;
  Timer? _next;
  Timer? _hide;
  ImageStream? _stream;
  ImageStreamListener? _listener;
  bool _started = false;

  int get count => widget.slides.length;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky));
    SharedPreferences.getInstance().then((p) {
      if (!mounted) return;
      setState(() {
        final s = p.getInt('slideshow_seconds');
        seconds = SlideshowScreen.seconds.contains(s) ? s! : 5;
        loop = p.getBool('slideshow_loop') ?? true;
      });
      _show();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _awake(true);
    _quiet();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Згорнули застосунок — показ стоїть, а не біжить у фоні.
    if (state != AppLifecycleState.resumed && playing) _pause();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _next?.cancel();
    _hide?.cancel();
    _unlisten();
    _awake(false);
    unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge));
    super.dispose();
  }

  void _awake(bool on) => unawaited(_native.invokeMethod<void>('keepScreenOn', on && count > 1).catchError((_) {}));

  void _quiet() {
    _hide?.cancel();
    if (playing) _hide = Timer(const Duration(seconds: 3), () => setState(() => controls = false));
  }

  ImageProvider _image(int i) {
    final url = absolute(text(widget.slides[i]['url'])) ?? '';
    final saver = DataSaver.on(AppScope.read(context).session.me?['prefs']);
    // Екран більший за 1920 px по довшому боку — рідкість: зайві пікселі лише гріють пам’ять.
    return ResizeImage(widget.image?.call(url) ?? CachedNetworkImageProvider(saver ? Thumbs.of(url, 1280) : url), width: 1920, height: 1920, policy: ResizeImagePolicy.fit);
  }

  void _unlisten() {
    if (_listener != null) _stream?.removeListener(_listener!);
    _stream = null;
    _listener = null;
  }

  int? _step(int delta) {
    final to = index + delta;
    if (to >= 0 && to < count) return to;
    return loop ? (to + count) % count : null;
  }

  /// Відлік починається, коли фото вже на екрані: повільна мережа кадрів не з’їдає.
  void _show() {
    _next?.cancel();
    _unlisten();
    final stream = _image(index).resolve(ImageConfiguration.empty);
    _listener = ImageStreamListener((_, _) {
      if (!mounted) return;
      _unlisten();
      failed = 0;
      final next = _step(1);
      if (next != null && next != index) unawaited(precacheImage(_image(next), context, onError: (_, _) {}));
      if (playing && count > 1) _next = Timer(Duration(seconds: seconds), () => _go(1));
    }, onError: (_, _) {
      if (!mounted) return;
      _unlisten();
      failed++;
      if (failed >= count) {
        _pause();
      } else {
        _go(1);
      }
    });
    _stream = stream;
    stream.addListener(_listener!);
  }

  void _go(int delta) {
    final to = _step(delta);
    if (to == null) return _pause();
    setState(() => index = to);
    _show();
  }

  void _pause() {
    _next?.cancel();
    _hide?.cancel();
    _awake(false);
    if (!mounted) return;
    setState(() {
      playing = false;
      controls = true;
    });
  }

  void _toggle() {
    if (playing) return _pause();
    setState(() {
      // «Далі» наприкінці — спочатку.
      if (_step(1) == null) index = 0;
      playing = true;
    });
    _awake(true);
    _quiet();
    _show();
  }

  Future<void> _save({int? s, bool? l}) async {
    setState(() {
      seconds = s ?? seconds;
      loop = l ?? loop;
    });
    if (playing) {
      _show();
      _quiet();
    }
    final p = await SharedPreferences.getInstance();
    await p.setInt('slideshow_seconds', seconds);
    await p.setBool('slideshow_loop', loop);
  }

  Widget _button(IconData icon, String label, VoidCallback onTap, {bool on = false}) => IconButton(
        tooltip: label,
        isSelected: on,
        style: IconButton.styleFrom(minimumSize: const Size(46, 46), backgroundColor: on ? Colors.white : Colors.white.withValues(alpha: 0.12)),
        icon: Icon(icon, size: 21, color: on ? Colors.black : Colors.white),
        onPressed: onTap,
      );

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context);
    final slide = widget.slides[index];
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(fit: StackFit.expand, children: [
        Semantics(
          button: true,
          label: playing ? tr('Пауза') : tr('Далі'),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: _toggle,
            onHorizontalDragEnd: (d) {
              final v = d.primaryVelocity ?? 0;
              if (v.abs() > 200) _go(v < 0 ? 1 : -1);
            },
            child: AnimatedSwitcher(
              duration: still ? Duration.zero : const Duration(milliseconds: 500),
              child: SizedBox.expand(
                key: ValueKey(slide['id']),
                child: Image(image: _image(index), fit: BoxFit.contain, semanticLabel: text(slide['alt']), errorBuilder: (_, _, _) => const SizedBox.shrink()),
              ),
            ),
          ),
        ),
        if (controls)
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 14),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text('${index + 1} / $count', style: body(13, color: Colors.white)),
                  const SizedBox(height: 8),
                  if (count > 1) ...[
                    Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      _button(LucideIcons.chevronLeft, tr('Попереднє фото'), () => _go(-1)),
                      const SizedBox(width: 8),
                      _button(playing ? LucideIcons.pause : LucideIcons.play, playing ? tr('Пауза') : tr('Далі'), _toggle, on: true),
                      const SizedBox(width: 8),
                      _button(LucideIcons.chevronRight, tr('Наступне фото'), () => _go(1)),
                    ]),
                    const SizedBox(height: 8),
                    Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      for (final s in SlideshowScreen.seconds)
                        Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(label: Text(tr('{n} с', {'n': s})), selected: seconds == s, onSelected: (_) => _save(s: s)),
                        ),
                      _button(LucideIcons.repeat, tr('По колу'), () => _save(l: !loop), on: loop),
                    ]),
                  ],
                ]),
              ),
            ),
          ),
        if (controls)
          Positioned(top: 0, right: 0, child: SafeArea(child: Padding(padding: const EdgeInsets.all(12), child: _button(LucideIcons.x, tr('Закрити'), () => Navigator.pop(context))))),
      ]),
    );
  }
}
