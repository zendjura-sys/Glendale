import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import '../gcid.dart';
import '../theme.dart';
import '../i18n.dart';
import 'flat_glass.dart';

class GcIdAuthShell extends StatelessWidget {
  const GcIdAuthShell({required this.child, this.background, this.onClose, this.embedded = false, super.key});
  final Widget child;
  final ImageProvider? background;
  final VoidCallback? onClose;
  final bool embedded;

  @override
  Widget build(BuildContext context) {
    if (embedded) return GlassDialog(child: child);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final color = dark ? Colors.white : const Color(0xff111827);
    return Scaffold(
      body: Stack(fit: StackFit.expand, children: [
        const AmbientBackdrop(child: SizedBox.expand()),
        Image(image: background ?? const AssetImage('assets/brand/lobby.webp'),
          fit: BoxFit.cover, alignment: const Alignment(.4, 0),
          errorBuilder: (_, _, _) => const SizedBox.shrink()),
        ColoredBox(color: dark ? const Color(0x4d000000) : const Color(0x80ffffff)),
        SafeArea(child: Column(children: [
          if (onClose != null)
            Align(alignment: AlignmentDirectional.centerStart,
              child: IconButton(tooltip: tr('Закрити'), onPressed: onClose, icon: Icon(Icons.close, color: color))),
          Expanded(child: Center(child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
            child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 440),
              child: GlassDialog(child: Column(mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Center(child: GcIdLogo(size: 27, color: color)),
                  const SizedBox(height: 18),
                  child,
                ])),
            ),
          ))),
        ])),
      ]),
    );
  }
}

/// One native field keeps system paste, accessibility and autofill in sync.
class GcOtp extends StatelessWidget {
  const GcOtp({required this.controller, required this.onSubmit, super.key});
  final TextEditingController controller;
  final VoidCallback onSubmit;
  @override
  Widget build(BuildContext context) => Stack(alignment: Alignment.center, children: [
    ExcludeSemantics(child: ValueListenableBuilder(
      valueListenable: controller,
      builder: (_, value, _) => Row(children: [
        for (var i = 0; i < 6; i++)
          Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 2),
            child: FlatGlass(radius: 14, pressed: i == value.text.length,
              child: SizedBox(height: 54, child: Center(child: Text(
                i < value.text.length ? value.text[i] : '·', style: display(21))))))),
      ]),
    )),
    Positioned.fill(child: TextField(
      autofocus: true, controller: controller, keyboardType: TextInputType.number,
      autofillHints: const [AutofillHints.oneTimeCode],
      inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
      showCursor: false, style: const TextStyle(color: Colors.transparent),
      decoration: InputDecoration(border: InputBorder.none, filled: false, hintText: tr('Код'), hintStyle: const TextStyle(color: Colors.transparent)),
      onSubmitted: (_) => onSubmit(),
    )),
  ]);
}
