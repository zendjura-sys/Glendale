import 'package:material_ui/material_ui.dart';

/// The artwork occupies the trailing half. Keep the leading text readable
/// even with large system fonts or a custom community cover.
class IllustratedBanner extends StatelessWidget {
  const IllustratedBanner({required this.asset, required this.child, this.mark = false, super.key});
  final String asset;
  final Widget child;
  final bool mark;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(22),
      child: Stack(
        alignment: Alignment.centerLeft,
        children: [
          Positioned.fill(
            child: Image.asset(asset, fit: BoxFit.cover, alignment: const Alignment(0.52, 0), excludeFromSemantics: true),
          ),
          if (mark)
            Positioned.fill(
              child: Align(
                alignment: const Alignment(0.61, 0),
                child: FractionallySizedBox(widthFactor: 0.14, heightFactor: 0.36, child: Image.asset('assets/brand/logo-mark.png', excludeFromSemantics: true)),
              ),
            ),
          const Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(colors: [Color(0xCC101634), Color(0x77141840), Color(0x00141840)], stops: [0, 0.47, 0.68]),
              ),
            ),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 148),
            child: FractionallySizedBox(
              widthFactor: 1,
              alignment: Alignment.centerLeft,
              child: FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: 0.59,
                child: Padding(padding: const EdgeInsets.fromLTRB(16, 16, 0, 16), child: child),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
