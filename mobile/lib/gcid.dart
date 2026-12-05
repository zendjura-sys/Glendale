import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Лого GC ID без зайвого тексту: синє градієнтне «GC», «ID» кольору тексту і значок «GC + відбиток».
/// Той самий малюнок, що на сайті й у ПК-програмі.
class GcIdLogo extends StatelessWidget {
  const GcIdLogo({this.size = 28, this.color, super.key});
  final double size;

  /// Колір «ID» і значка; без нього — колір тексту теми.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? ink;
    final style = TextStyle(fontFamily: 'Onest', fontSize: size, fontWeight: FontWeight.w800, letterSpacing: -size * 0.04, height: 1);
    return Semantics(
      label: 'GC ID',
      excludeSemantics: true,
      child: Padding(
        padding: EdgeInsets.only(top: size * 0.32, right: size * 0.5),
        child: Stack(clipBehavior: Clip.none, children: [
          Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
            ShaderMask(
              blendMode: BlendMode.srcIn,
              shaderCallback: (r) => const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF3B82F6), Color(0xFF4F63E8), Color(0xFF6366F1)],
                stops: [0, 0.55, 1],
              ).createShader(r),
              child: Text('GC', style: style.copyWith(color: Colors.white)),
            ),
            SizedBox(width: size * 0.18),
            Text('ID', style: style.copyWith(color: c)),
          ]),
          Positioned(
            top: -size * 0.32,
            right: -size * 0.5,
            child: CustomPaint(size: Size(size * 0.7, size * 0.42), painter: _BadgePainter(primary)),
          ),
        ]),
      ),
    );
  }
}

/// Значок «GC + відбиток» у кутку слова ID.
class _BadgePainter extends CustomPainter {
  _BadgePainter(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 30;
    canvas.scale(k, k);
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..color = color.withValues(alpha: 0.55);
    canvas.drawRRect(RRect.fromLTRBR(0.75, 0.75, 29.25, 17.25, const Radius.circular(4)), stroke);
    final tp = TextPainter(
      text: TextSpan(text: 'GC', style: TextStyle(fontFamily: 'Onest', fontSize: 7, fontWeight: FontWeight.w700, color: color.withValues(alpha: 0.8))),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset(4, 9 - tp.height / 2));
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1
      ..strokeCap = StrokeCap.round
      ..color = color.withValues(alpha: 0.75);
    for (final r in [1.3, 3.0, 4.6]) {
      canvas.drawArc(Rect.fromCircle(center: const Offset(21, 10.6), radius: r), 3.4, 3.0, false, arc);
    }
  }

  @override
  bool shouldRepaint(_BadgePainter old) => old.color != color;
}

/// Найпізніша дата народження для мінімального віку.
DateTime latestBirthday(int minAge) {
  final now = DateTime.now();
  return DateTime(now.year - minAge, now.month, now.day);
}

String isoDate(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Дата народження й згода з правилами — обов’язкові для GC ID (від 13 років).
class GcIdConsent extends StatelessWidget {
  const GcIdConsent({required this.birthday, required this.onBirthday, required this.terms, required this.onTerms, this.minAge = 13, this.color = Colors.white, super.key});
  final DateTime? birthday;
  final ValueChanged<DateTime> onBirthday;
  final bool terms;
  final ValueChanged<bool> onTerms;
  final int minAge;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final b = birthday;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      OutlinedButton.icon(
        onPressed: () async {
          final last = latestBirthday(minAge);
          final picked = await showDatePicker(
            context: context,
            initialDate: b ?? DateTime(last.year - 5, last.month, last.day),
            firstDate: DateTime(1900),
            lastDate: last,
            helpText: tr('Дата народження'),
          );
          if (picked != null) onBirthday(picked);
        },
        icon: Icon(LucideIcons.cake, size: 18, color: color),
        label: Text(
          b == null ? tr('Дата народження') : '${b.day.toString().padLeft(2, '0')}.${b.month.toString().padLeft(2, '0')}.${b.year}',
          style: body(15, color: color, weight: FontWeight.w600),
        ),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(52),
          shape: const StadiumBorder(),
          side: BorderSide(color: color.withValues(alpha: 0.4)),
          backgroundColor: color.withValues(alpha: 0.06),
          alignment: Alignment.centerLeft,
          padding: const EdgeInsets.symmetric(horizontal: 18),
        ),
      ),
      const SizedBox(height: 4),
      Text(tr('GC ID — з {age} років.', {'age': minAge}), style: body(12, color: color.withValues(alpha: 0.7))),
      const SizedBox(height: 8),
      InkWell(
        onTap: () => onTerms(!terms),
        borderRadius: BorderRadius.circular(12),
        child: Row(children: [
          Checkbox(value: terms, onChanged: (v) => onTerms(v ?? false), side: BorderSide(color: color.withValues(alpha: 0.6))),
          Expanded(child: Text(tr('Я приймаю правила й політику приватності GameCon'), style: body(13.5, color: color))),
        ]),
      ),
    ]);
  }
}

/// GC ID у «Налаштування → Акаунт»: номер, способи входу й застосунки.
class GcIdCard extends StatelessWidget {
  const GcIdCard({required this.gcid, super.key});
  final Map<String, dynamic> gcid;

  @override
  Widget build(BuildContext context) {
    final id = text(gcid['id']) ?? '';
    final methods = maps(gcid['methods']);
    final apps = (gcid['apps'] as List? ?? const []).map((e) => '$e').toList();
    return Glass(
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const GcIdLogo(size: 26),
          const Spacer(),
          if (id.isNotEmpty)
            TextButton.icon(
              onPressed: () {
                Clipboard.setData(ClipboardData(text: id));
                ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(tr('Номер GC ID скопійовано'))));
              },
              icon: Icon(LucideIcons.copy, size: 14, color: muted),
              label: Text(id, style: body(13, color: muted, weight: FontWeight.w600)),
            ),
        ]),
        const SizedBox(height: 8),
        Text(tr('Один акаунт для всього GameCon: {apps}.', {'apps': apps.map(tr).join(', ')}), style: body(13, color: muted)),
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final m in methods)
            Chip(
              avatar: Icon(m['connected'] == true ? LucideIcons.circleCheck : LucideIcons.circle, size: 16, color: m['connected'] == true ? primary : faint),
              label: Text(tr(text(m['label']) ?? text(m['provider']) ?? ''), style: body(13, color: ink)),
              backgroundColor: field,
              side: BorderSide(color: line),
              shape: const StadiumBorder(),
            ),
        ]),
      ]),
    );
  }
}
