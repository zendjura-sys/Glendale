import '../core/safe_state.dart';
import 'package:material_ui/material_ui.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../theme.dart';
import 'feedback.dart';

// ───────────────────────── Кнопки ─────────────────────────

/// Головна кнопка: сапфіровий градієнт (ArcticGlassButton).
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({required this.label, required this.onPressed, this.icon, this.expand = true, this.compact = false, this.busy = false, super.key});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool expand;
  final bool compact;
  final bool busy;

  @override
  Widget build(BuildContext context) =>
      ArcticGlassButton(label: label, onPressed: onPressed, icon: icon, expand: expand, compact: compact, busy: busy);
}

/// Головна кнопка форми в шторці: чекає відповіді сервера й закриває шторку лише після успіху.
/// Не вийшло — форма лишається з усім, що людина ввела.
class SendButton extends StatefulWidget {
  const SendButton({required this.label, required this.send, this.icon, super.key});
  final String label;
  final IconData? icon;

  /// `true` — надіслано; `null` замість дії — кнопка вимкнена.
  final Future<bool> Function()? send;

  @override
  State<SendButton> createState() => _SendButtonState();
}

class _SendButtonState extends SafeState<SendButton> {
  bool busy = false;

  Future<void> _press() async {
    if (busy) return;
    setState(() => busy = true);
    var ok = false;
    try {
      ok = await widget.send!();
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
    }
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop(true);
    } else {
      setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PrimaryButton(label: widget.label, icon: widget.icon, busy: busy, onPressed: widget.send == null ? null : _press);
}

/// Скляна другорядна кнопка («Редагувати профіль», «Написати»).
class GhostButton extends StatelessWidget {
  GhostButton({required this.label, required this.onPressed, this.icon, this.leading, this.expand = true, this.compact = false, Color? color, this.iconColor, super.key}) : color = color ?? ink;
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final Widget? leading;
  final bool expand;
  final bool compact;
  final Color color;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) => ArcticGlassButton(
    label: label,
    onPressed: onPressed,
    icon: icon,
    leading: leading,
    kind: ArcticButtonKind.glass,
    expand: expand,
    compact: compact,
    color: color,
    iconColor: iconColor,
  );
}

class DangerButton extends StatelessWidget {
  const DangerButton({required this.label, required this.onPressed, this.icon, this.expand = false, super.key});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool expand;

  @override
  Widget build(BuildContext context) =>
      ArcticGlassButton(label: label, onPressed: onPressed, icon: icon, kind: ArcticButtonKind.danger, expand: expand, compact: true);
}
