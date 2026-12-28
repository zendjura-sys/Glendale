import 'dart:async';

import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'i18n.dart';

/// Подвійний дотик ставить улюблену реакцію. Звичайний дотик не чекає другого: рахуємо самі,
/// тому кнопки, посилання й фото всередині спрацьовують одразу, як і раніше.
class DoubleTapReact extends StatefulWidget {
  const DoubleTapReact({required this.onReact, required this.child, this.emoji = '', this.onLongPress, this.behavior, super.key});

  /// null — реакції вимкнено (плагіном, налаштуванням або правами).
  final VoidCallback? onReact;
  final VoidCallback? onLongPress;
  final HitTestBehavior? behavior;
  final String emoji;
  final Widget child;

  @override
  State<DoubleTapReact> createState() => _DoubleTapReactState();
}

class _DoubleTapReactState extends SafeState<DoubleTapReact> {
  Timer? _first;
  Offset _at = Offset.zero;

  void _tap(TapUpDetails details) {
    final second = _first?.isActive ?? false;
    _first?.cancel();
    if (second && (details.globalPosition - _at).distance < 48) {
      HapticFeedback.lightImpact();
      widget.onReact?.call();
      return;
    }
    _first = Timer(const Duration(milliseconds: 320), () {});
    _at = details.globalPosition;
  }

  @override
  void dispose() {
    _first?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
    onLongPress: widget.onLongPress,
    customSemanticsActions: widget.onReact == null ? null : {CustomSemanticsAction(label: tr('Реакція {emoji}', {'emoji': widget.emoji})): widget.onReact!},
    child: GestureDetector(
      excludeFromSemantics: true,
      behavior: widget.behavior,
      onTapUp: widget.onReact == null ? null : _tap,
      onLongPress: widget.onLongPress,
      child: widget.child,
    ),
  );
}

/// Реакції дописів інші, ніж у чаті: найближча за змістом.
String? postReactionFor(String emoji) => switch (emoji) {
  '❤️' || '👍' || '😮' => 'like',
  '🔥' => 'fire',
  '😂' => 'laugh',
  '🎉' => 'gg',
  '😢' => 'sad',
  _ => null,
};
