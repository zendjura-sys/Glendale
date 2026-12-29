import '../core/safe_state.dart';
import 'flat_glass.dart';
import 'package:material_ui/material_ui.dart';
import '../theme.dart';
import '../i18n.dart';
import 'format.dart';

/// Назва мови для підпису «Оригінал: …».
String languageName(String code) => switch (code) {
      'uk' => tr('Українська'),
      'en' => 'English',
      'de' => 'Deutsch',
      'fr' => 'Français',
      'es' => 'Español',
      'ru' => tr('Російська'),
      'kk' => 'Қазақ тілі',
      'zh' => '中文',
      'ja' => '日本語',
      _ => code,
    };

/// Панель незбережених змін, як на сайті (settings/pending-bar.tsx): «3 зміни · Скасувати · Зберегти».
/// Зміни видно одразу як попередній перегляд, але записуються лише після «Зберегти».
/// Стоїть над нижнім островом і міні-плеєром; з'являється знизу (RISE).
class PendingBar extends StatelessWidget {
  const PendingBar({required this.count, required this.busy, required this.onDiscard, required this.onSave, super.key});
  final int count;
  final bool busy;
  final VoidCallback onDiscard;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    final shown = count > 0;
    final saveColor = ink;
    return IgnorePointer(
      ignoring: !shown,
      child: AnimatedSlide(
        offset: shown || reduce ? Offset.zero : const Offset(0, 0.4),
        duration: reduce ? Duration.zero : const Duration(milliseconds: 380),
        curve: shown ? Curves.easeOutBack : Curves.easeInCubic,
        child: AnimatedScale(
          scale: shown || reduce ? 1 : 0.98,
          duration: reduce ? Duration.zero : const Duration(milliseconds: 380),
          child: AnimatedOpacity(
            opacity: shown ? 1 : 0,
            duration: reduce ? Duration.zero : const Duration(milliseconds: 220),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 560),
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(18),
                    child: GlassSurface(
                      radius: 24, floating: true,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                        child: Row(children: [
                          _PulseDot(animate: !reduce),
                          const SizedBox(width: 12),
                          Expanded(
                            child: AnimatedSwitcher(
                              duration: reduce ? Duration.zero : const Duration(milliseconds: 200),
                              transitionBuilder: (child, animation) => FadeTransition(
                                opacity: animation,
                                child: SlideTransition(position: Tween(begin: const Offset(0, -0.3), end: Offset.zero).animate(animation), child: child),
                              ),
                              layoutBuilder: (current, previous) => Stack(alignment: Alignment.centerLeft, children: [...previous, ?current]),
                              child: Text(
                                '$count ${plural(count, tr('зміна'), tr('зміни'), tr('змін'))}',
                                key: ValueKey(count),
                                maxLines: 1,
                                style: body(14, color: ink.withValues(alpha: 0.8)).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
                              ),
                            ),
                          ),
                          TextButton(
                            onPressed: busy ? null : onDiscard,
                            style: TextButton.styleFrom(foregroundColor: ink.withValues(alpha: 0.6), minimumSize: const Size(0, 38), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                            child: Text(tr('Скасувати'), style: body(14, weight: FontWeight.w500)),
                          ),
                          const SizedBox(width: 4),
                          FilledButton(
                            onPressed: busy ? null : onSave,
                            style: FilledButton.styleFrom(foregroundColor: saveColor, minimumSize: const Size(0, 38), padding: const EdgeInsets.symmetric(horizontal: 16), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                            child: Text(busy ? tr('Зберігаємо…') : tr('Зберегти'), style: body(14, color: saveColor, weight: FontWeight.w600)),
                          ),
                        ]),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PulseDot extends StatefulWidget {
  const _PulseDot({required this.animate});
  final bool animate;

  @override
  State<_PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends SafeState<_PulseDot> with SingleTickerProviderStateMixin {
  late final pulse = AnimationController(vsync: this, duration: const Duration(seconds: 1));

  @override
  void initState() {
    super.initState();
    if (widget.animate) pulse.repeat();
  }

  @override
  void dispose() {
    pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: 8,
      child: AnimatedBuilder(
        animation: pulse,
        builder: (_, _) => Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          Transform.scale(
            scale: 1 + pulse.value * 1.5,
            child: Container(decoration: BoxDecoration(shape: BoxShape.circle, color: primary.withValues(alpha: 0.6 * (1 - pulse.value)))),
          ),
          Container(decoration: BoxDecoration(shape: BoxShape.circle, color: primary)),
        ]),
      ),
    );
  }
}
