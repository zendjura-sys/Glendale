import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'people.dart';
import 'profile_social.dart' show forgetPreviewSocial;
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Чиїми очима відкрито мою сторінку. Блоки профілю, що питають сервер самі, додають це до адреси ([of]).
class PreviewAs extends InheritedWidget {
  const PreviewAs({required this.kind, required super.child, super.key});
  final String kind;

  static String of(BuildContext context, String path) {
    final kind = context.getInheritedWidgetOfExactType<PreviewAs>()?.kind;
    return kind == null ? path : '$path${path.contains('?') ? '&' : '?'}as=$kind';
  }

  static bool on(BuildContext context) => context.getInheritedWidgetOfExactType<PreviewAs>() != null;

  @override
  bool updateShouldNotify(PreviewAs old) => kind != old.kind;
}

/// «Як мене бачать»: моя сторінка очима гостя, учасника, друга чи близького друга. Лише перегляд —
/// інакше людина ставила б уподобання сама собі від свого імені.
class ProfilePreviewScreen extends StatefulWidget {
  const ProfilePreviewScreen({this.kind = 'member', super.key});
  final String kind;

  @override
  State<ProfilePreviewScreen> createState() => _ProfilePreviewScreenState();
}

class _ProfilePreviewScreenState extends SafeState<ProfilePreviewScreen> {
  late String kind = widget.kind;
  final _bar = GlobalKey();
  double _barHeight = 132;

  @override
  void initState() {
    super.initState();
    forgetPreviewSocial();
  }

  void _measure() {
    final height = _bar.currentContext?.size?.height;
    if (height != null && height != _barHeight && mounted) setState(() => _barHeight = height);
  }

  @override
  Widget build(BuildContext context) {
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
    final bottom = ShellChrome.bottomOf(context);
    void only() => toast(context, tr('Це лише перегляд: кнопки тут не працюють.'));
    return Stack(children: [
      Positioned.fill(
        child: ShellChrome(
          bottom: bottom + _barHeight + 12,
          child: PreviewAs(kind: kind, child: ProfileScreen(key: ValueKey(kind), username: AppScope.of(context).session.username)),
        ),
      ),
      // Ловить натискання раніше за сторінку, а гортання пропускає.
      Positioned.fill(
        child: ExcludeSemantics(child: GestureDetector(behavior: HitTestBehavior.translucent, onTap: only, onLongPress: only, onDoubleTap: only)),
      ),
      Positioned(
        left: 14,
        right: 14,
        bottom: bottom + 8,
        child: DecoratedBox(
          key: _bar,
          decoration: BoxDecoration(color: popover, borderRadius: BorderRadius.circular(22)),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 10, 10, 12),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Icon(LucideIcons.eye, size: 20, color: muted),
                const SizedBox(width: 10),
                Expanded(
                  child: Semantics(
                    liveRegion: true,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(tr('Так бачать вашу сторінку'), style: body(15, weight: FontWeight.w600)),
                      Text(_hint(kind), style: body(12.5, color: muted)),
                    ]),
                  ),
                ),
                IconButton(
                  tooltip: tr('Вийти'),
                  onPressed: () => context.canPop() ? context.pop() : context.go('/profile'),
                  icon: const Icon(LucideIcons.x, size: 20),
                ),
              ]),
              const SizedBox(height: 10),
              Segmented(
                scroll: true,
                selected: kind,
                onSelect: (next) => setState(() => kind = next),
                options: [
                  SegmentOption('guest', tr('Гість')),
                  SegmentOption('member', tr('Учасник')),
                  SegmentOption('friend', tr('Друг')),
                  SegmentOption('close', tr('Близький друг')),
                ],
              ),
            ]),
          ),
        ),
      ),
    ]);
  }

  static String _hint(String kind) => switch (kind) {
        'guest' => tr('Людина без акаунта або пошуковик.'),
        'friend' => tr('Людина з вашого списку друзів.'),
        'close' => tr('Друг, якого ви додали до близьких.'),
        _ => tr('Будь-хто з акаунтом GameCon, хто вам не друг.'),
      };
}
