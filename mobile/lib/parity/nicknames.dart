import '../core/safe_state.dart';
import 'dart:async';
import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../i18n.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

// ───────────────────────── Генератор ніків ─────────────────────────

const _nickStyles = {
  'cyber': (label: 'Кібер', a: ['Neo', 'Hex', 'Byte', 'Glitch', 'Volt', 'Zero', 'Cyber', 'Pixel', 'Nano', 'Synth', 'Flux', 'Static'], b: ['Runner', 'Ghost', 'Core', 'Pulse', 'Wire', 'Shade', 'Drift', 'Node', 'Spark', 'Byte', 'Viper', 'Echo']),
  'fantasy': (label: 'Фентезі', a: ['Shadow', 'Storm', 'Frost', 'Iron', 'Raven', 'Ember', 'Moon', 'Thorn', 'Ash', 'Silver', 'Wild', 'Dusk'], b: ['blade', 'heart', 'wolf', 'fang', 'born', 'whisper', 'warden', 'song', 'spire', 'claw', 'mane', 'veil']),
  'ua': (label: 'Українське', a: ['Kozak', 'Vovk', 'Sokil', 'Grim', 'Bureviy', 'Zhar', 'Lys', 'Charivnyk', 'Kharakternyk', 'Dub', 'Mavka', 'Vedmid'], b: ['UA', 'Kyiv', 'Lviv', 'Steppe', 'Dnipro', 'Volya', 'Karpaty', 'Sich', 'Polissia', 'Zoria', 'Grom', 'Viter']),
  'funny': (label: 'Смішне', a: ['Lazy', 'Sneaky', 'Angry', 'Sleepy', 'Crispy', 'Salty', 'Laggy', 'Noob', 'Tilted', 'Spicy', 'Chill', 'Wobbly'], b: ['Potato', 'Varenyk', 'Toaster', 'Pelmen', 'Cactus', 'Banana', 'Duck', 'Borscht', 'Kitten', 'Pancake', 'Goose', 'Dumpling']),
};

const _clanA = ['Iron', 'Night', 'Crimson', 'Silent', 'Frost', 'Golden', 'Black', 'Steel', 'Wild', 'Storm', 'Neon', 'Ghost'];

const _clanB = ['Wolves', 'Legion', 'Ravens', 'Order', 'Guard', 'Syndicate', 'Hunters', 'Phoenix', 'Vipers', 'Titans', 'Rebels', 'Kozaky'];

/// Генератор ніків і назв кланів — як на сайті: усе на телефоні, сервер лише каже, чи вільна адреса.
class NicknamesScreen extends StatefulWidget {
  const NicknamesScreen({super.key});

  @override
  State<NicknamesScreen> createState() => _NicknamesScreenState();
}

class _NicknamesScreenState extends SafeState<NicknamesScreen> {
  final seed = TextEditingController();
  final random = math.Random();
  String style = 'cyber';
  List<String> nicks = [];
  Set<String>? free;
  (String, String)? clan;

  T _pick<T>(List<T> list) => list[random.nextInt(list.length)];

  String _nick() {
    final s = _nickStyles[style]!;
    final base = seed.text.trim().isEmpty ? _pick(s.a) : seed.text.trim().replaceAll(RegExp(r'\s+'), '');
    final variants = [
      '$base${_pick(s.b)}',
      '${_pick(s.a)}${base == _pick(s.a) ? _pick(s.b) : base}',
      '${base}_${_pick(s.b)}',
      '$base${random.nextInt(90) + 10}',
      'x$base${_pick(s.b)}x',
    ];
    final out = _pick(variants);
    return out.length > 20 ? out.substring(0, 20) : out;
  }

  Future<void> _generate() async {
    final next = {for (var i = 0; i < 24 && true; i++) _nick()}.take(8).toList();
    setState(() {
      nicks = next;
      free = null;
    });
    try {
      final r = await AppScope.read(context).session.api.post(Api.site('/tools/nicknames/check'), {'names': next});
      // Адреси на GameCon без урахування регістру: сервер відповідає малими літерами.
      if (mounted) setState(() => free = {for (final n in (r['free'] as List? ?? const [])) '$n'.toLowerCase()});
    } catch (_) {}
  }

  void _clan() {
    final name = '${_pick(_clanA)} ${_pick(_clanB)}';
    final tag = (name.split(' ').map((w) => w[0]).join() + _pick(['', 'X', 'Z', 'UA', ''])).toUpperCase();
    setState(() => clan = (name, tag.length > 5 ? tag.substring(0, 5) : tag));
  }

  @override
  void dispose() {
    seed.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(children: [
      PageTitle(tr('Генератор ніків'), subtitle: tr('Придумайте нік і назву клану; покажемо, чи вільна адреса на GameCon.')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Segmented(scroll: true, options: [for (final e in _nickStyles.entries) SegmentOption(e.key, tr(e.value.label))], selected: style, onSelect: (v) => setState(() => style = v)),
          const SizedBox(height: 10),
          GcField(controller: seed, label: tr('Основа (необов’язково): ваше ім’я чи слово')),
          const SizedBox(height: 10),
          PrimaryButton(label: tr('Згенерувати'), icon: LucideIcons.sparkles, onPressed: _generate),
          if (nicks.isNotEmpty) const SizedBox(height: 12),
          for (final n in nicks)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(n, style: body(15.5, weight: FontWeight.w600)),
              subtitle: free == null ? null : Text(free!.contains(n.toLowerCase()) ? tr('Адреса вільна') : tr('Уже зайнято'), style: body(12, color: free!.contains(n.toLowerCase()) ? greenSoft : (palette.isLight ? danger : dangerSoft))),
              trailing: IconButton(
                tooltip: tr('Копіювати'),
                icon: Icon(LucideIcons.copy, color: muted, size: 18),
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: n));
                  if (context.mounted) toast(context, tr('Скопійовано.'));
                },
              ),
            ),
        ]),
      ),
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Назва клану'), icon: LucideIcons.swords),
          if (clan != null) ...[
            Text(clan!.$1, style: display(20)),
            Text('[${clan!.$2}]', style: body(14, color: accent, weight: FontWeight.w700)),
            const SizedBox(height: 10),
          ],
          GhostButton(label: tr('Придумати назву'), icon: LucideIcons.dices, onPressed: _clan),
        ]),
      ),
    ]);
  }
}
