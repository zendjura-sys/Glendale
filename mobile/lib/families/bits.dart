import '../core/safe_state.dart';
import 'dart:async';
import 'dart:typed_data';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

/// Шлях сторінки сім’ї на мосту сайту: `/api/v1/site/f/{slug}/{section}`.
String familyPath(String slug, [String section = '']) => Api.site('/f/$slug${section.isEmpty || section == 'overview' ? '' : '/$section'}');

const rankColors = {10: gold, 9: Color(0xFFB79CFF), 8: Color(0xFF9AA6FF)};

class RankPill extends StatelessWidget {
  const RankPill({required this.rank, this.title, super.key});
  final dynamic rank;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final r = intOf(rank);
    final color = palette.isLight && rankColors.containsKey(r)
        ? (r == 10 ? const Color(0xff864600) : const Color(0xff533899))
        : rankColors[r] ?? soft;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(8)),
      child: Text('$r ${title ?? ''}'.trim(), style: body(11, color: color, weight: FontWeight.w700)),
    );
  }
}

class FamilyLogo extends StatelessWidget {
  const FamilyLogo({required this.family, this.size = 56, super.key});
  final Map<String, dynamic> family;
  final double size;

  @override
  Widget build(BuildContext context) {
    final logo = text(family['logo_url']);
    if (logo != null) return SizedBox(width: size, height: size, child: NetImage(logo, radius: size * 0.24));
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.24),
        gradient: const LinearGradient(
          begin: Alignment.topLeft, end: Alignment.bottomRight,
          colors: [Color(0xff6657df), Color(0xff233370), Color(0xff121a39)],
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(4),
        child: FittedBox(child: Text('${family['tag'] ?? '?'}'.toUpperCase(), style: display(size * 0.3).copyWith(color: Colors.white))),
      ),
    );
  }
}

/// Зображення з авторизацією (докази звітів, підтвердження виплат) — йдуть через міст.
class AuthImage extends StatefulWidget {
  const AuthImage({required this.path, this.fit = BoxFit.cover, this.radius = 10, super.key});
  final String path;
  final BoxFit fit;
  final double radius;

  @override
  State<AuthImage> createState() => _AuthImageState();
}

class _AuthImageState extends SafeState<AuthImage> {
  static final _cache = <String, Uint8List>{};
  Future<Uint8List>? future;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    future ??= _load();
  }

  Future<Uint8List> _load() async {
    final cached = _cache[widget.path];
    if (cached != null) return cached;
    final bytes = Uint8List.fromList(await AppScope.read(context).session.api.bytes(widget.path));
    _cache[widget.path] = bytes;
    return bytes;
  }

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.radius),
      child: FutureBuilder<Uint8List>(
        future: future,
        builder: (context, snapshot) {
          if (snapshot.hasData) return Image.memory(snapshot.data!, fit: widget.fit);
          return Container(
            color: raised,
            alignment: Alignment.center,
            child: snapshot.hasError ? Icon(LucideIcons.imageOff, color: faint) : const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
          );
        },
      ),
    );
  }
}

/// `/f/black/proofs/3` → `/api/v1/site/f/black/proofs/3`.
String sitePathOf(String url) => url.startsWith('/api/') ? url : Api.site(url);

void openAuthImages(BuildContext context, List<String> paths, int index) {
  Navigator.of(context).push(MaterialPageRoute<void>(
    fullscreenDialog: true,
    builder: (_) => Scaffold(
      backgroundColor: Colors.black,
      extendBodyBehindAppBar: true,
      appBar: const ArcticGlassAppBar(),
      body: PageView(
        controller: PageController(initialPage: index),
        children: [for (final p in paths) InteractiveViewer(maxScale: 5, child: Center(child: AuthImage(path: p, fit: BoxFit.contain, radius: 0)))],
      ),
    ),
  ));
}
