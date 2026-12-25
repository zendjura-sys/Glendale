import 'dart:async';
import 'dart:math' as math;

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import 'achievements.dart' show achievementIcons;
import 'api.dart';
import 'core/safe_state.dart';
import 'core/theme/motion_tokens.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/flat_glass.dart';
import 'voice_room.dart';
import 'widgets.dart';

/// Рідкісне досягнення — у стількох відсотків людей або менше (як у панелі досягнень).
const _rareShare = 10;

/// Питає сервер про новий рівень і бейджі й показує їх, коли людина нічим не зайнята.
class AchievementWatch extends StatefulWidget {
  const AchievementWatch({required this.session, required this.child, super.key});
  final Session session;
  final Widget child;

  @override
  State<AchievementWatch> createState() => _AchievementWatchState();
}

class _AchievementWatchState extends SafeState<AchievementWatch> {
  late final Timer _tick = Timer.periodic(const Duration(seconds: 45), (_) => _check());
  DateTime? _asked;

  @override
  void initState() {
    super.initState();
    _tick;
  }

  @override
  void dispose() {
    _tick.cancel();
    super.dispose();
  }

  /// Дзвінок, набір тексту, гра поверх екрана чи відкрите вікно — момент зачекає: сервер віддає його лише раз,
  /// тож спершу перевіряємо спокій, а вже тоді питаємо.
  bool get _quiet {
    if (VoiceCall.instance.active || widget.session.streamerMode) return false;
    final life = WidgetsBinding.instance.lifecycleState;
    if (life != null && life != AppLifecycleState.resumed) return false;
    if (MediaQuery.viewInsetsOf(context).bottom > 0 || FocusManager.instance.primaryFocus?.context?.findAncestorStateOfType<EditableTextState>() != null) return false;
    return ModalRoute.of(context)?.isCurrent ?? true;
  }

  Future<void> _check() async {
    final session = widget.session, now = DateTime.now();
    if (session.me == null || session.needsEmailVerification || !_quiet || (_asked != null && now.difference(_asked!) < const Duration(minutes: 5))) return;
    _asked = now;
    try {
      final data = await session.api.post(Api.site('/level/fresh'));
      if (mounted) showAchievements(context, data, username: session.username);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// Новий рівень чи рідкісний бейдж — скляна медаль; звичайні бейджі — одна капсула вгорі, без зупинки.
void showAchievements(BuildContext context, Map<String, dynamic> data, {String? username}) {
  final badges = maps(data['badges']);
  final level = data['level'] is Map ? mapOf(data['level']) : null;
  bool isRare(Map<String, dynamic> b) => b['rarity'] is num && (b['rarity'] as num) <= _rareShare;
  badges.sort((a, b) => (a['rarity'] as num? ?? 100).compareTo(b['rarity'] as num? ?? 100));
  if (level == null && badges.isEmpty) return;
  final names = [for (final b in badges) tr(text(b['title']) ?? '')];
  if (level == null && !badges.any(isRare)) {
    toast(context, names.length == 1 ? tr('Нове досягнення: {name}', {'name': names.first}) : tr('Нові досягнення: {names}', {'names': _short(names)}), kind: ToastKind.success);
    return;
  }
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  final title = level == null ? names.first : tr('Рівень {n}', {'n': intOf(level['level'])});
  final rest = level == null ? names.skip(1).toList() : names;
  final hint = [
    if (level != null) tr(text(level['title']) ?? ''),
    if (level == null) tr('Рідкісне досягнення'),
    if (rest.isNotEmpty) tr('і ще: {names}', {'names': _short(rest)}),
  ].join(' · ');
  late final OverlayEntry entry;
  entry = OverlayEntry(
    builder: (_) => AchievementMoment(
      icon: level == null ? achievementIcons[badges.first['icon']] ?? LucideIcons.award : null,
      level: level == null ? null : intOf(level['level']),
      title: title,
      hint: hint,
      shareText: '$title — $hint\n${Api.root}${username == null ? '' : '/u/$username'}',
      onDone: () {
        entry.remove();
        entry.dispose();
      },
    ),
  );
  overlay.insert(entry);
}

String _short(List<String> names) => names.length <= 2 ? names.join(', ') : '${names.take(2).join(', ')} +${names.length - 2}';

class AchievementMoment extends StatefulWidget {
  const AchievementMoment({required this.title, required this.hint, required this.shareText, required this.onDone, this.icon, this.level, super.key});
  final IconData? icon;
  final int? level;
  final String title, hint, shareText;
  final VoidCallback onDone;

  @override
  State<AchievementMoment> createState() => _AchievementMomentState();
}

class _AchievementMomentState extends SafeState<AchievementMoment> with TickerProviderStateMixin {
  /// Дві секунди: медаль робить два оберти, гальмуючи, як підкинута монета.
  late final spin = AnimationController(vsync: this, duration: const Duration(seconds: 2));
  late final show = AnimationController(vsync: this, duration: MotionDurations.hero, reverseDuration: MotionDurations.exit);
  Timer? _leave;
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    Haptics.success();
    if (context.reduceMotion) {
      show.value = 1;
      spin.value = 1;
    } else {
      show.forward();
      spin.forward();
    }
    // Ще кілька секунд після оберту — щоб устигнути натиснути «Поділитися». З TalkBack чекаємо на людину.
    if (!MediaQuery.accessibleNavigationOf(context)) _leave = Timer(const Duration(milliseconds: 5200), _close);
  }

  @override
  void dispose() {
    _leave?.cancel();
    spin.dispose();
    show.dispose();
    super.dispose();
  }

  Future<void> _close() async {
    _leave?.cancel();
    if (!context.reduceMotion) await show.reverse().orCancel.catchError((_) {});
    if (mounted) widget.onDone();
  }

  Future<void> _share() async {
    final done = _close();
    await SharePlus.instance.share(ShareParams(text: widget.shareText));
    await done;
  }

  @override
  Widget build(BuildContext context) {
    final appear = CurvedAnimation(parent: show, curve: MotionCurves.emphasizedDecelerate, reverseCurve: Curves.easeInCubic);
    return Positioned(
      left: 0,
      right: 0,
      top: MediaQuery.viewPaddingOf(context).top + MediaQuery.sizeOf(context).height * .13,
      // Масштаб, а не прозорість: шар прозорості відрізав би скло від фону.
      child: ScaleTransition(
        scale: appear,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 340),
            child: Semantics(
              liveRegion: true,
              container: true,
              child: GestureDetector(
                onVerticalDragEnd: (d) => (d.primaryVelocity ?? 0) < -200 ? _close() : null,
                child: Material(
                  type: MaterialType.transparency,
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    AnimatedBuilder(animation: spin, builder: (_, _) => _Medal(turn: Curves.easeOutCubic.transform(spin.value), icon: widget.icon, level: widget.level)),
                    const SizedBox(height: 16),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: FlatFrostedGlass(
                        radius: 26,
                        floating: true,
                        padding: const EdgeInsets.fromLTRB(18, 14, 18, 12),
                        child: Column(mainAxisSize: MainAxisSize.min, children: [
                          Text(widget.title, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: display(20)),
                          const SizedBox(height: 3),
                          Text(widget.hint, textAlign: TextAlign.center, maxLines: 3, overflow: TextOverflow.ellipsis, style: body(13.5, color: soft)),
                          const SizedBox(height: 10),
                          Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
                            GhostButton(label: tr('Поділитися'), icon: LucideIcons.share2, compact: true, expand: false, onPressed: _share),
                            GhostButton(label: tr('Закрити'), compact: true, expand: false, onPressed: _close),
                          ]),
                        ]),
                      ),
                    ),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Скляна медаль: крізь неї видно розмитий фон екрана, по грані біжить відблиск, що залежить від повороту.
class _Medal extends StatelessWidget {
  const _Medal({required this.turn, this.icon, this.level});
  final double turn;
  final IconData? icon;
  final int? level;

  static const _size = 132.0, _depth = 9.0;

  @override
  Widget build(BuildContext context) {
    final angle = turn * math.pi * 4;
    final front = math.cos(angle) >= 0;
    Matrix4 at(double z) => Matrix4.identity()
      ..setEntry(3, 2, .0014)
      ..rotateY(angle)
      ..multiply(Matrix4.translationValues(0, 0, z));
    // Товщина: далека й ближня грані, між ними — світла крайка.
    Widget layer(double z, Widget child) => Transform(alignment: Alignment.center, transform: at(z), child: child);
    final near = front ? -_depth / 2 : _depth / 2;
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: _size,
        child: Stack(fit: StackFit.expand, children: [
          layer(-near, const CustomPaint(painter: _Rim(.35, 2))),
          layer(0, const CustomPaint(painter: _Rim(.28, 3))),
          layer(
            near,
            FlatFrostedGlass(
              radius: _size / 2,
              floating: true,
              child: Stack(alignment: Alignment.center, fit: StackFit.expand, children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(
                      begin: Alignment(-1.6 + math.sin(angle) * 2.2, -1),
                      end: Alignment(.6 + math.sin(angle) * 2.2, 1),
                      colors: [Colors.white.withValues(alpha: 0), Colors.white.withValues(alpha: .5), Colors.white.withValues(alpha: 0)],
                      stops: const [.35, .5, .65],
                    ),
                  ),
                ),
                const Padding(padding: EdgeInsets.all(9), child: CustomPaint(painter: _Rim(.4, 1))),
                // Зворот не дзеркалить знак.
                Transform.flip(
                  flipX: !front,
                  child: Center(child: level == null ? Icon(icon, size: 54, color: ink) : Text('$level', textScaler: TextScaler.noScaling, style: display(48))),
                ),
              ]),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Світлова крайка медалі — частина малюнка.
class _Rim extends CustomPainter {
  const _Rim(this.alpha, this.width);
  final double alpha, width;

  @override
  void paint(Canvas canvas, Size size) => canvas.drawCircle(
        size.center(Offset.zero),
        (size.shortestSide - width) / 2,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = width
          ..color = Colors.white.withValues(alpha: alpha),
      );

  @override
  bool shouldRepaint(_Rim old) => old.alpha != alpha || old.width != width;
}
