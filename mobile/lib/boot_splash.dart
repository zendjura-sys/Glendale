import 'dart:async';
import 'dart:ui' show ImageFilter, TileMode;

import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/theme/glass_theme.dart';
import 'i18n.dart';
import 'sound_fx.dart';

/// Стартовий екран iOS 27: безбарвне матове скло, неонова «G»,
/// срібляста смужка прогресу й статус. Після першого кадру м'яко розчиняється (320 мс)
/// і лунає акорд запуску (раз за запуск, якщо звуки ввімкнені).
class BootSplash extends StatefulWidget {
  const BootSplash({required this.child, super.key});
  final Widget child;

  @override
  State<BootSplash> createState() => _BootSplashState();
}

class _BootSplashState extends SafeState<BootSplash> with TickerProviderStateMixin {
  static bool _shown = false;
  late final fade = AnimationController(vsync: this, duration: const Duration(milliseconds: 320));
  late final beam = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));
  int line = 0;
  Timer? lines;
  bool gone = false;

  @override
  void initState() {
    super.initState();
    if (_shown) {
      gone = true;
      return;
    }
    _shown = true;
    lines = Timer.periodic(const Duration(milliseconds: 700), (_) => setState(() => line = (line + 1) % 2));
    // Коротка пауза, поки застосунок будує перший екран; страховка — не довше 2.2 с.
    Future.delayed(const Duration(milliseconds: 900), _hide);
    Future.delayed(const Duration(milliseconds: 2200), _hide);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (gone) return;
    if (MediaQuery.disableAnimationsOf(context)) {
      beam.stop();
    } else if (!beam.isAnimating) {
      beam.repeat();
    }
  }

  Future<void> _hide() async {
    if (!mounted || fade.isAnimating || gone) return;
    GcSoundEngine.instance.bootChime();
    if (!MediaQuery.disableAnimationsOf(context)) await fade.forward();
    if (!mounted) return;
    setState(() => gone = true);
    lines?.cancel();
    beam.stop();
  }

  @override
  void dispose() {
    lines?.cancel();
    fade.dispose();
    beam.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (gone) return widget.child;
    final reduce = MediaQuery.disableAnimationsOf(context);
    final status = [tr('Відкриваємо GameCon…'), tr('Завантажуємо профіль…')][line];
    return Stack(
      textDirection: TextDirection.ltr,
      children: [
        widget.child,
        Positioned.fill(
          child: AnimatedBuilder(
            animation: fade,
            builder: (context, child) {
              final t = Curves.easeOutCubic.transform(fade.value);
              return IgnorePointer(
                ignoring: fade.value > 0.5,
                child: Opacity(opacity: 1 - t, child: Transform.scale(scale: reduce ? 1.0 : 1 + 0.02 * t, child: child)),
              );
            },
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaPopup, sigmaY: GlassThemeExtension.sigmaPopup, tileMode: TileMode.clamp),
              child: ColoredBox(
                color: FrostedGlassTheme.of(context).popup,
                child: Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(26),
                      child: BackdropFilter(
                        filter: ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium, tileMode: TileMode.clamp),
                        child: Container(
                          width: 92,
                          height: 92,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.06),
                            borderRadius: BorderRadius.circular(26),
                          ),
                          child: AnimatedBuilder(
                            animation: beam,
                            child: Image.asset('assets/brand/logo-mark.png', width: 88, height: 88, filterQuality: FilterQuality.medium),
                            builder: (context, child) {
                              final pulse = Curves.easeInOut.transform(1 - (2 * beam.value - 1).abs());
                              return Transform.scale(scale: reduce ? 1.0 : 0.96 + 0.08 * pulse, child: child);
                            },
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 26),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: SizedBox(
                        width: 136,
                        height: 3,
                        child: ColoredBox(
                          color: Colors.white.withValues(alpha: 0.08),
                          child: reduce
                              ? null
                              : AnimatedBuilder(
                                  animation: beam,
                                  builder: (context, _) => FractionalTranslation(
                                    translation: Offset(beam.value * 2 - 1, 0),
                                    child: const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(colors: [Colors.transparent, Color.fromRGBO(255, 255, 255, 0.75), Colors.transparent]))),
                                  ),
                                ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(status, style: TextStyle(fontFamily: 'Onest', fontSize: 12, fontWeight: FontWeight.w500, color: Colors.white.withValues(alpha: 0.55), decoration: TextDecoration.none)),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
