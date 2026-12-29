import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// Капсула над списком: «До останніх», «5 нових записів». Число змінюється — екранний диктор читає [hint] чи напис.
class TrailPill extends StatelessWidget {
  const TrailPill({required this.icon, required this.label, required this.onTap, this.hint, super.key});
  final IconData icon;
  final String label;
  final String? hint;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: hint ?? label,
        excludeSemantics: true,
        child: Material(
          color: primary,
          shape: const StadiumBorder(),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: onTap,
            child: Container(
              constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 16, color: onPrimary),
                const SizedBox(width: 6),
                Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13.5, color: onPrimary, weight: FontWeight.w700))),
              ]),
            ),
          ),
        ),
      );
}
