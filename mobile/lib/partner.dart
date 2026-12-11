import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Партнерська програма: заявка, статус і привілеї (той самий /settings/partner, що на сайті).
/// Пакети «Студія+» і «Клан+» купуються у вкладках своїх розділів (pack_plus.dart).
class PartnerCard extends StatefulWidget {
  const PartnerCard({super.key});

  @override
  State<PartnerCard> createState() => _PartnerCardState();
}

class _PartnerCardState extends State<PartnerCard> {
  static final _path = Api.site('/settings/partner');
  Map<String, dynamic>? state;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = mapOf(await AppScope.read(context).session.api.get(_path));
      if (mounted) setState(() => state = r);
    } catch (_) {
      // Мосту ще немає — картку не показуємо.
    }
  }

  Future<void> _request() async {
    final programs = [for (final p in (state?['programs'] as List? ?? const [])) mapOf(p)];
    if (programs.isEmpty) return;
    var program = text(programs.first['key']) ?? '';
    final link = TextEditingController();
    final note = TextEditingController();
    await showGcSheet<void>(
      context,
      title: tr('Партнерська програма'),
      subtitle: tr('Програма відкриває свої платні функції безкоштовно. Кожну заявку розглядає адміністрація.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (final p in programs)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Material(
                  color: program == p['key'] ? indigo.withValues(alpha: 0.14) : raised,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: program == p['key'] ? indigo.withValues(alpha: 0.5) : line)),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () => setSheet(() => program = text(p['key']) ?? program),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(tr(text(p['label']) ?? ''), style: body(14, weight: FontWeight.w600)),
                            Text(tr(text(p['hint']) ?? ''), style: body(12, color: muted)),
                          ]),
                        ),
                        if (program == p['key']) Icon(LucideIcons.check, size: 18, color: accent),
                      ]),
                    ),
                  ),
                ),
              ),
            const SizedBox(height: 4),
            GcField(controller: link, label: tr('Посилання: канал, сайт, репозиторій, сервер'), keyboard: TextInputType.url),
            const SizedBox(height: 10),
            GcField(controller: note, label: tr('Коротко про себе й чому ця програма'), maxLines: 3, minLines: 2),
            const SizedBox(height: 14),
            PrimaryButton(
              label: tr('Подати заявку'),
              onPressed: () async {
                try {
                  final r = mapOf(await AppScope.read(sheet).session.api.post(_path, {
                    'program': program,
                    if (link.text.trim().isNotEmpty) 'link': link.text.trim(),
                    if (note.text.trim().isNotEmpty) 'note': note.text.trim(),
                  }));
                  if (!sheet.mounted) return;
                  Navigator.pop(sheet);
                  if (mounted) {
                    setState(() => state = r);
                    toast(context, text(r['message']) ?? tr('Готово'));
                  }
                } catch (e) {
                  if (sheet.mounted) toast(sheet, e);
                }
              },
            ),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = state;
    if (s == null) return const SizedBox.shrink();
    final perks = [for (final p in (s['perks'] as List? ?? const [])) mapOf(p)];
    final grants = [for (final g in (s['grants'] as List? ?? const [])) mapOf(g)];
    final active = grants.where((g) => g['working'] == true).toList();
    final pending = s['pending'] == true;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Партнерство'), icon: LucideIcons.handshake),
        const SizedBox(height: 6),
        Text(
          active.isNotEmpty
              ? active.map((g) => tr(text(g['program_label']) ?? '')).join(' · ')
              : pending
                  ? tr('Заявка на розгляді — відповідь прийде в сповіщення.')
                  : tr('Для авторів, стрімерів, лідерів спільнот і розробників: програма відкриває платні функції безкоштовно.'),
          style: body(13, color: muted),
        ),
        if (perks.isNotEmpty) ...[
          const SizedBox(height: 10),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final p in perks)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(color: indigo.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(99)),
                child: Text(tr(text(p['label']) ?? ''), style: body(12, color: accent, weight: FontWeight.w600)),
              ),
          ]),
        ],
        if (!pending) ...[
          const SizedBox(height: 12),
          GhostButton(label: tr('Подати заявку'), icon: LucideIcons.send, compact: true, onPressed: _request),
        ],
      ]),
    );
  }
}
