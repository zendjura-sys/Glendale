import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'core/theme/glass_theme.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Картки-картинки розділів, як на сайті: картинка на всю картку, внизу назва на розмитті,
/// що плавно сходить у картинку, у куті — що зараз у розділі (матове скло).
/// Картинки — `assets/family_sections/<розділ>(-light).webp`, ті самі, що на сайті.

class SectionLive {
  const SectionLive(this.value, this.note, {this.hot = false});
  final String value;
  final String note;
  final bool hot;
}

String _when(String? iso) {
  final d = DateTime.tryParse(iso ?? '')?.toLocal();
  if (d == null) return '—';
  final now = DateTime.now();
  final day = DateUtils.isSameDay(d, now) ? tr('Сьогодні') : '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}';
  return '$day, ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
}

/// Що зараз у розділі — те саме, що показує сайт (section-tiles.tsx).
SectionLive sectionLive(String section, Map<String, dynamic> family, Map<String, dynamic> badges, Map<String, dynamic> pulse) {
  SectionLive n(int count, String note) => SectionLive('$count', note, hot: count > 0);
  final event = mapOf(pulse['event']);
  final shift = mapOf(pulse['shift']);
  return switch (section) {
    'overview' => SectionLive(tr('Головне'), tr('Тиждень, чат, голос')),
    'chat' => SectionLive('—', tr('Розмова всієї сім’ї')),
    'voice' => SectionLive('—', tr('Голосові кімнати сім’ї')),
    'listen' => SectionLive('—', tr('Музика разом у кімнаті')),
    'reports' => intOf(badges['my_pending']) > 0 ? n(intOf(badges['my_pending']), tr('моїх звітів на перевірці')) : SectionLive(tr('Подати'), tr('Звіт за роботу чи внесок')),
    'queue' => intOf(badges['queue']) > 0 ? n(intOf(badges['queue']), tr('чекають рішення')) : SectionLive('0', tr('Черга порожня')),
    'bank' => SectionLive(hryvniaShort(family['treasury']), tr('у скарбниці')),
    'warehouse' => intOf(badges['alerts']) > 0
        ? n(intOf(badges['alerts']), tr('підозрілих рухів за добу'))
        : intOf(pulse['low_stock']) > 0
            ? n(intOf(pulse['low_stock']), tr('позицій закінчуються'))
            : SectionLive(tr('Норма'), tr('Запасів вистачає')),
    'assets' => intOf(pulse['assets_mine']) > 0 ? SectionLive('${pulse['assets_mine']}', tr('видано мені')) : SectionLive('—', tr('Авто, будинки, бізнеси')),
    'shifts' => shift.isNotEmpty
        ? SectionLive(_when(text(shift['starts_at'])), text(shift['title']) ?? '')
        : intOf(pulse['swaps']) > 0
            ? n(intOf(pulse['swaps']), tr('шукають заміну'))
            : SectionLive('—', tr('Змін для вас немає')),
    'members' => intOf(badges['applications']) > 0 ? n(intOf(badges['applications']), tr('нових заявок')) : SectionLive('${intOf(family['members_count'])}', tr('учасників')),
    'discipline' => intOf(pulse['warns']) > 0 ? n(intOf(pulse['warns']), tr('діючих покарань у вас')) : SectionLive(tr('Чисто'), tr('Покарань немає')),
    'events' => event.isNotEmpty ? SectionLive(_when(text(event['starts_at'])), text(event['title']) ?? '') : SectionLive('—', tr('Подій не заплановано')),
    'rating' => SectionLive(tr('Топ'), tr('Хто найбільше вклався')),
    'charter' => intOf(pulse['charter']) > 0 ? SectionLive('${pulse['charter']}', tr('редакцій статуту')) : SectionLive('—', tr('Статут ще не написано')),
    'wiki' => SectionLive('${intOf(pulse['wiki'])}', tr('сторінок')),
    'polls' => intOf(pulse['polls']) > 0 ? n(intOf(pulse['polls']), tr('голосувань триває')) : SectionLive('0', tr('Відкритих голосувань немає')),
    'relations' => SectionLive('${intOf(pulse['alliances'])} / ${intOf(pulse['wars'])}', tr('союзів / воєн')),
    'history' => SectionLive(tr('Літопис'), tr('Важливі моменти сім’ї')),
    'audit' => SectionLive(tr('Журнал'), tr('Усі дії в сім’ї')),
    'settings' => SectionLive(tr('Доступи'), tr('Ранги й розділи')),
    _ => const SectionLive('', ''),
  };
}

/// Смужка завантаження картки: розганяється до ~90 % і чекає даних (як на сайті).
class _CardProgress extends StatelessWidget {
  const _CardProgress();

  @override
  Widget build(BuildContext context) {
    final still = MediaQuery.disableAnimationsOf(context);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: still ? 0.9 : 0.04, end: 0.9),
      duration: const Duration(milliseconds: 2400),
      curve: const Cubic(0.1, 0.7, 0.2, 1),
      builder: (context, t, _) => Container(
        height: 3,
        color: Colors.white.withValues(alpha: 0.12),
        alignment: Alignment.centerLeft,
        child: FractionallySizedBox(
          widthFactor: t,
          child: Container(decoration: BoxDecoration(color: accent)),
        ),
      ),
    );
  }
}

/// Картинка розділу під поточну тему (світла — світла картинка).
String sectionArt(String key) => 'assets/family_sections/$key${palette.isLight ? '-light' : ''}.webp';

/// Одна картка-картинка: [image] на всю площу, назва внизу на розмитті з плавним переходом.
class ImageCard extends StatelessWidget {
  const ImageCard({required this.image, required this.title, required this.icon, required this.onTap, this.note, this.value, this.hot = false, this.selected = false, this.compactText = false, this.loading = false, super.key});

  /// Розділ довантажується перед розкриттям — унизу картки біжить неонова смужка.
  final bool loading;

  /// Вузька картка: підпис плавно зникає, лишається сама картинка.
  final bool compactText;
  final ImageProvider image;
  final String title;
  final IconData icon;
  final String? note;
  final String? value;
  final bool hot;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final light = palette.isLight;
    final textColor = light ? ink : Colors.white;
    final noteColor = light ? muted : Colors.white.withValues(alpha: 0.74);
    return Semantics(
      button: true,
      label: [title, ?note].join(', '),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: Material(
          color: raised,
          child: InkWell(
            onTap: onTap,
            child: Stack(fit: StackFit.expand, children: [
              Image(image: image, fit: BoxFit.cover, alignment: const Alignment(0.7, -0.3)),
              // Розмиття під назвою: маска робить перехід у чисту картинку плавним.
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                top: 0,
                child: ShaderMask(
                  blendMode: BlendMode.dstIn,
                  shaderCallback: (rect) => const LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [Colors.black, Colors.black, Colors.transparent],
                    stops: [0, 0.3, 0.62],
                  ).createShader(rect),
                  child: ClipRect(
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium),
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.bottomCenter,
                            end: Alignment.topCenter,
                            colors: light
                                ? [Colors.white.withValues(alpha: 0.72), Colors.white.withValues(alpha: 0.2)]
                                : [const Color(0xFF080A10).withValues(alpha: 0.62), const Color(0xFF080A10).withValues(alpha: 0.15)],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              if (value != null && value!.isNotEmpty && value != '—' && !compactText)
                Positioned(
                  top: 8,
                  left: 8,
                  right: 8,
                  child: Align(
                    alignment: Alignment.topLeft,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: BackdropFilter(
                        filter: ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: hot ? primary : (light ? Colors.white.withValues(alpha: 0.48) : Colors.white.withValues(alpha: 0.12)),
                            borderRadius: BorderRadius.circular(99),
                            border: Border.all(color: hot ? Colors.transparent : Colors.white.withValues(alpha: light ? 0.8 : 0.16)),
                          ),
                          child: Text(value!, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: hot ? Colors.white : textColor, weight: FontWeight.w700)),
                        ),
                      ),
                    ),
                  ),
                ),
              Positioned(
                left: 10,
                right: 10,
                bottom: 8,
                child: AnimatedOpacity(
                  opacity: compactText ? 0 : 1,
                  duration: const Duration(milliseconds: 250),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Row(children: [
                    Icon(icon, size: 14, color: textColor),
                    const SizedBox(width: 5),
                    Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: textColor, weight: FontWeight.w700))),
                  ]),
                  if (note != null && note!.isNotEmpty) Text(note!, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11.5, color: noteColor)),
                ]),
                ),
              ),
              if (loading) const Positioned(left: 0, right: 0, bottom: 0, child: _CardProgress()),
              if (selected)
                IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: accent, width: 2)),
                  ),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Розділи сім’ї бенто-сіткою: [columns] колонок, ряди завжди повні — бракує плиток до кінця
/// ряду, і найважливіші (гарячі, щоденні) стають удвічі ширшими.
class SectionTilesGrid extends StatelessWidget {
  const SectionTilesGrid({required this.sections, required this.onOpen, this.family = const {}, this.badges = const {}, this.pulse = const {}, this.live, this.art, this.wide, this.active, this.columns = 3, this.rowHeight = 104, this.open, this.openChild, this.onClose, this.loading, super.key});

  /// Готове «що зараз» по розділах — для клану, гільдії й інших спільнот (замість даних сім’ї).
  final Map<String, SectionLive>? live;

  /// Картинка розділу, якщо назва інша (внески клану → bank).
  final Map<String, String>? art;

  /// Широкі плитки (за замовчуванням — щоденні розділи сім’ї).
  final Set<String>? wide;

  SectionLive _live(String key) => live?[key] ?? (live != null ? const SectionLive('—', '') : sectionLive(key, family, badges, pulse));
  String _art(String key) => sectionArt(art?[key] ?? key);

  /// Розділ, що зараз довантажується (смужка на його картці).
  final String? loading;

  /// Розкритий розділ: його картка на всю ширину з [openChild] усередині, решта — квадратики 1:1.
  final String? open;
  final Widget? openChild;
  final VoidCallback? onClose;

  /// (ключ, назва, іконка).
  final List<(String, String, IconData)> sections;
  final Map<String, dynamic> family;
  final Map<String, dynamic> badges;
  final Map<String, dynamic> pulse;
  final ValueChanged<String> onOpen;
  final String? active;
  final int columns;
  final double rowHeight;

  static const _daily = ['chat', 'voice', 'reports', 'queue', 'bank', 'shifts', 'events'];

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 320),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: SizeTransition(sizeFactor: animation, alignment: Alignment.topCenter, child: child),
      ),
      child: KeyedSubtree(key: ValueKey(open), child: open == null ? _bento() : _opened(context)),
    );
  }

  /// Розкрито: квадратики до розкритої картки, сама картка на всю ширину, далі — решта.
  Widget _opened(BuildContext context) {
    final index = sections.indexWhere((s) => s.$1 == open);
    final current = index < 0 ? null : sections[index];
    final before = index < 0 ? sections : sections.sublist(0, index);
    final after = index < 0 ? const <(String, String, IconData)>[] : sections.sublist(index + 1);
    final info = current == null ? null : _live(current.$1);

    Widget minis(List<(String, String, IconData)> list) => LayoutBuilder(builder: (context, box) {
          final per = math.max(4, (box.maxWidth / 84).floor());
          final size = (box.maxWidth - 6 * (per - 1)) / per;
          return Wrap(spacing: 6, runSpacing: 6, children: [
            for (final s in list)
              SizedBox.square(
                dimension: size,
                child: ImageCard(
                  image: AssetImage(_art(s.$1)),
                  title: s.$2,
                  icon: s.$3,
                  // Квадратик вузький — текст не влазить, лишаємо саму картинку.
                  compactText: size < 112,
                  loading: loading == s.$1,
                  onTap: () => onOpen(s.$1),
                ),
              ),
          ]);
        });

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (before.isNotEmpty) ...[minis(before), const SizedBox(height: 6)],
      if (current != null)
        ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: ColoredBox(
            color: raised,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(
                height: 104,
                child: Stack(fit: StackFit.expand, children: [
                  ImageCard(image: AssetImage(_art(current.$1)), title: current.$2, icon: current.$3, note: info == null ? null : [if (info.value != '—') info.value, info.note].join(' · '), onTap: () {}),
                  Positioned(top: 8, right: 8, child: NeonIconButton(icon: LucideIcons.x, label: tr('Закрити розділ'), onTap: onClose)),
                ]),
              ),
              Padding(padding: const EdgeInsets.all(10), child: openChild ?? const SizedBox.shrink()),
            ]),
          ),
        ),
      if (after.isNotEmpty) ...[const SizedBox(height: 6), minis(after)],
    ]);
  }

  Widget _bento() {
    final cards = [for (final s in sections) (s, _live(s.$1))];
    final daily = this.wide ?? _daily.toSet();
    final wide = <String>{
      for (final c in cards)
        if (daily.contains(c.$1.$1) || c.$2.hot) c.$1.$1,
    };
    int units() => cards.length + wide.length;
    for (final c in [...cards.where((c) => c.$2.hot), ...cards.where((c) => !c.$2.hot)]) {
      if (units() % columns == 0) break;
      wide.add(c.$1.$1);
    }
    while (units() % columns != 0 && wide.isNotEmpty) {
      wide.remove(wide.last);
    }

    // Розкладка по рядах (щільно, як grid dense): широка плитка не влазить — переносимо.
    final rows = <List<((String, String, IconData), SectionLive, int)>>[];
    var row = <((String, String, IconData), SectionLive, int)>[];
    var used = 0;
    final queue = [for (final c in cards) (c.$1, c.$2, wide.contains(c.$1.$1) ? 2 : 1)];
    while (queue.isNotEmpty) {
      final fit = queue.indexWhere((c) => used + c.$3 <= columns);
      if (fit < 0) {
        rows.add(row);
        row = [];
        used = 0;
        continue;
      }
      final c = queue.removeAt(fit);
      row.add(c);
      used += c.$3;
      if (used == columns) {
        rows.add(row);
        row = [];
        used = 0;
      }
    }
    if (row.isNotEmpty) rows.add(row);

    return Column(children: [
      for (final r in rows)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: SizedBox(
            height: rowHeight,
            child: Row(children: [
              for (final (i, c) in r.indexed) ...[
                if (i > 0) const SizedBox(width: 6),
                Expanded(
                  flex: c.$3,
                  child: ImageCard(
                    image: AssetImage(_art(c.$1.$1)),
                    title: c.$1.$2,
                    icon: c.$1.$3,
                    note: c.$2.note,
                    value: c.$2.value,
                    hot: c.$2.hot,
                    selected: active == c.$1.$1,
                    loading: loading == c.$1.$1,
                    onTap: () => onOpen(c.$1.$1),
                  ),
                ),
              ],
              // Неповний останній ряд (буває лише без широких плиток) — тримаємо ширину колонок.
              if (r.fold<int>(0, (s, c) => s + c.$3) < columns) Spacer(flex: columns - r.fold<int>(0, (s, c) => s + c.$3)),
            ]),
          ),
        ),
    ]);
  }
}

/// Обкладинка огляду: картинка сім’ї (своя чи тематична) і на склі цифри тижня й графік звітів.
class FamilyHeroCard extends StatelessWidget {
  const FamilyHeroCard({required this.family, required this.hero, super.key});
  final Map<String, dynamic> family;
  final Map<String, dynamic> hero;

  @override
  Widget build(BuildContext context) {
    final light = palette.isLight;
    final textColor = light ? ink : Colors.white;
    final dim = light ? muted : Colors.white.withValues(alpha: 0.72);
    final days = [for (final d in (hero['days'] is List ? hero['days'] as List : const [])) intOf(d)];
    final peak = days.fold<int>(1, math.max);
    final cover = text(family['cover_url']);
    final place = hero['place'] == null ? null : intOf(hero['place']);

    Widget chip(String label, [IconData? icon]) => ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
              decoration: BoxDecoration(
                color: light ? Colors.white.withValues(alpha: 0.48) : Colors.white.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(99),
                border: Border.all(color: Colors.white.withValues(alpha: light ? 0.85 : 0.16)),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                if (icon != null) ...[Icon(icon, size: 13, color: textColor), const SizedBox(width: 4)],
                Text(label, style: body(12, color: textColor, weight: FontWeight.w700)),
              ]),
            ),
          ),
        );

    Widget stat(String label, String value) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text(label, style: body(11.5, color: dim)),
          Text(value, maxLines: 1, style: body(21, color: textColor, weight: FontWeight.w800)),
        ]);

    return Semantics(
      label: tr('Сім’я за тиждень'),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: SizedBox(
          height: 228,
          child: Stack(fit: StackFit.expand, children: [
            if (cover != null) NetImage(cover) else Image.asset(sectionArt('hero'), fit: BoxFit.cover, alignment: const Alignment(0.85, -0.2)),
            ShaderMask(
              blendMode: BlendMode.dstIn,
              shaderCallback: (rect) => const LinearGradient(
                begin: Alignment.bottomCenter,
                end: Alignment.topCenter,
                colors: [Colors.black, Colors.black, Colors.transparent],
                stops: [0, 0.45, 0.75],
              ).createShader(rect),
              child: ClipRect(
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: GlassThemeExtension.sigmaMedium, sigmaY: GlassThemeExtension.sigmaMedium),
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.topCenter,
                        colors: light ? [Colors.white.withValues(alpha: 0.74), Colors.white.withValues(alpha: 0.25)] : [const Color(0xFF080A10).withValues(alpha: 0.66), const Color(0xFF080A10).withValues(alpha: 0.2)],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 10,
              left: 10,
              right: 10,
              child: Wrap(spacing: 6, runSpacing: 6, children: [
                chip(place != null ? tr('{place} місце в сезоні', {'place': '$place'}) : tr('Поза рейтингом сезону'), LucideIcons.trophy),
                chip(tr('{score} очок', {'score': '${intOf(hero['score'])}'})),
              ]),
            ),
            Positioned(
              left: 14,
              right: 14,
              bottom: 12,
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(
                  child: Wrap(spacing: 18, runSpacing: 6, children: [
                    stat(tr('Скарбниця'), hryvniaShort(family['treasury'])),
                    stat(tr('Виплачено за тиждень'), hryvniaShort(hero['week_reward'])),
                    stat(tr('Звітів схвалено'), '${intOf(hero['week_reports'])}'),
                    stat(tr('Активні'), '${intOf(hero['active'])}/${intOf(family['members_count'])}'),
                  ]),
                ),
                if (days.isNotEmpty)
                  Semantics(
                    label: tr('Звіти за 7 днів'),
                    child: SizedBox(
                      height: 56,
                      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                        for (final d in days)
                          Container(
                            width: 9,
                            height: math.max(5, 56 * d / peak),
                            margin: const EdgeInsets.only(left: 4),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(4),
                              color: d > 0 ? accent : textColor.withValues(alpha: 0.22),
                            ),
                          ),
                      ]),
                    ),
                  ),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}


/// Неонова кнопка-іконка (×, ›, ✓…), як на сайті: з’являється з поворотом, світиться акцентом
/// і м’яко пульсує (лише сам значок, без кола); натиск — коротке стискання. Без анімацій, якщо їх вимкнено в системі.
class NeonIconButton extends StatefulWidget {
  const NeonIconButton({required this.icon, required this.label, required this.onTap, this.size = 38, super.key});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final double size;

  @override
  State<NeonIconButton> createState() => _NeonIconButtonState();
}

class _NeonIconButtonState extends State<NeonIconButton> with TickerProviderStateMixin {
  late final AnimationController _enter = AnimationController(vsync: this, duration: const Duration(milliseconds: 500));
  late final AnimationController _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400));
  bool _down = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _enter.value = 1;
      _pulse.stop();
    } else if (!_enter.isAnimating && _enter.value == 0) {
      _enter.forward().then((_) {
        if (mounted) _pulse.repeat(reverse: true);
      });
    }
  }

  @override
  void dispose() {
    _enter.dispose();
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final light = palette.isLight;
    final glow = accent;
    return Semantics(
      button: true,
      label: widget.label,
      child: GestureDetector(
        onTapDown: (_) => setState(() => _down = true),
        onTapCancel: () => setState(() => _down = false),
        onTapUp: (_) => setState(() => _down = false),
        onTap: widget.onTap,
        child: AnimatedBuilder(
          animation: Listenable.merge([_enter, _pulse]),
          builder: (context, _) {
            final t = Curves.easeOutCubic.transform(_enter.value);
            final p = Curves.easeInOut.transform(_pulse.value);
            return Opacity(
              opacity: t,
              child: Transform.rotate(
                angle: (1 - t) * -math.pi,
                child: AnimatedScale(
                  scale: (_down ? 0.9 : 1) * (0.4 + 0.6 * t),
                  duration: const Duration(milliseconds: 120),
                  // Лише сам значок, без кола й обводки: світиться лінія.
                  child: SizedBox(
                    width: widget.size,
                    height: widget.size,
                    child: Icon(
                      widget.icon,
                      size: widget.size * 0.6,
                      color: light ? primary : Colors.white,
                      shadows: [Shadow(color: glow, blurRadius: 5 + 5 * p), Shadow(color: glow, blurRadius: 12 + 10 * p)],
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}
