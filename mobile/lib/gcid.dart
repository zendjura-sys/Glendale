import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Щит GC ID і напис PROTECT для обох тем.
class GcIdLogo extends StatelessWidget {
  const GcIdLogo({this.size = 28, this.color, super.key});

  /// Приблизна висота літер; картинка — у 1,5 раза вища.
  final double size;

  /// Бажаний колір напису визначає світлий або темний варіант.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final light = color == null ? palette.isLight : color!.computeLuminance() < 0.5;
    // Source viewBox is 1936 × 512. Split at the clear margin before
    // the P (x=496), so the gap scales independently of the original artwork.
    const split = 480 / 1936;
    final logo = Image.asset(
      light ? 'assets/gcid/gcid-logo.png' : 'assets/gcid/gcid-logo-dark.png',
      color: color ?? ink,
      colorBlendMode: BlendMode.srcIn,
      height: size * 1.5,
      width: size * 1.5 * 1936 / 512,
      filterQuality: FilterQuality.medium,
    );
    return Semantics(
      label: 'GC ID Protect',
      excludeSemantics: true,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(mainAxisSize: MainAxisSize.min, textDirection: TextDirection.ltr, children: [
          ClipRect(child: Align(alignment: Alignment.centerLeft, widthFactor: split, child: logo)),
          SizedBox(width: size * .24),
          ClipRect(child: Align(alignment: Alignment.centerRight, widthFactor: 1 - split, child: logo)),
        ]),
      ),
    );
  }
}

/// Лише щит GC ID — для тісних місць (вхід на смартфоні: «щит × Вхід»).
class GcIdShield extends StatelessWidget {
  const GcIdShield({this.size = 40, super.key});
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'GC ID',
    excludeSemantics: true,
    child: Image.asset('assets/gcid/gcid-shield.png', height: size, filterQuality: FilterQuality.medium),
  );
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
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
            side: BorderSide.none,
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
          child: Row(
            children: [
              Checkbox(
                value: terms,
                onChanged: (v) => onTerms(v ?? false),
                side: BorderSide(color: color.withValues(alpha: 0.6)),
              ),
              Expanded(
                child: Text(tr('Я приймаю правила й політику приватності GameCon'), style: body(13.5, color: color)),
              ),
            ],
          ),
        ),
      ],
    );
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            children: [
              const GcIdLogo(size: 26),
              if (id.isNotEmpty)
                TextButton.icon(
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: id));
                    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(tr('Номер GC ID скопійовано'))));
                  },
                  icon: Icon(LucideIcons.copy, size: 14, color: muted),
                  label: Text(
                    id,
                    overflow: TextOverflow.ellipsis,
                    style: body(13, color: muted, weight: FontWeight.w600),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Text(tr('Один акаунт для всього GameCon: {apps}.', {'apps': apps.map(tr).join(', ')}), style: body(13, color: muted)),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final m in methods)
                Chip(
                  avatar: Icon(m['connected'] == true ? LucideIcons.circleCheck : LucideIcons.circle, size: 16, color: m['connected'] == true ? primary : faint),
                  label: Text(tr(text(m['label']) ?? text(m['provider']) ?? ''), style: body(13, color: ink)),
                  backgroundColor: field,
                  side: BorderSide.none,
                  shape: const StadiumBorder(),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
