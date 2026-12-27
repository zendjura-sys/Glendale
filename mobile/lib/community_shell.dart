import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/animated_lucide_icon.dart';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:share_plus/share_plus.dart';
import 'api.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'core/theme/glass_theme.dart';
import 'core/theme/motion_tokens.dart';
import 'core/widgets/notched_card.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';
import 'ui/big_text.dart';

/// «Лобі v2» — спільні елементи сторінок сім’ї, клану й гільдії (docs/plans/lobby-v2-redesign.md):
/// компактна шапка-ідентичність, особиста панель із капсулою в куті, 4 швидкі дії, сегментовані
/// вкладки з підрозділами-чипами і значок верифікації за заявкою. Без стіни плиток і без FAB.

/// Шапка спільноти: емблема, `[TAG]`, назва, значок верифікації, один рядок мети й дві дії.
class CommunityIdentity extends StatelessWidget {
  const CommunityIdentity({required this.logo, required this.tag, required this.name, required this.meta, this.verified = false, this.shareUrl, this.onSettings, super.key});
  final Widget logo;
  final String? tag;
  final String name;
  final String meta;
  final bool verified;
  final String? shareUrl;
  final VoidCallback? onSettings;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 4, 0, 4),
      child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        ClipRRect(borderRadius: BorderRadius.circular(16), child: SizedBox(width: 52, height: 52, child: logo)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              if (tag != null && tag!.isNotEmpty) Text('[$tag] ', style: body(16, color: accent, weight: FontWeight.w800)),
              Flexible(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(17, weight: FontWeight.w700))),
              if (verified)
                Padding(
                  padding: const EdgeInsets.only(left: 5),
                  child: Tooltip(message: tr('Верифіковано'), child: Icon(LucideIcons.badgeCheck, size: 17, color: accent)),
                ),
            ]),
            const SizedBox(height: 2),
            Text(meta, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12.5, color: muted).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
          ]),
        ),
        if (shareUrl != null)
          IconButton(
            tooltip: tr('Поділитися'),
            onPressed: () => SharePlus.instance.share(ShareParams(text: shareUrl!, subject: name)),
            icon: Icon(LucideIcons.share2, size: 19, color: muted),
          ),
        if (onSettings != null)
          IconButton(tooltip: tr('Налаштування'), onPressed: onSettings, icon: Icon(LucideIcons.settings, size: 19, color: muted)),
      ]),
    );
  }
}

/// Особиста панель: нік і ранг ліворуч, баланс смарагдом, кнопка чату; стан (зміна, лідер) —
/// капсулою в куті картки, тож текст ніколи не заходить під неї.
class CommunityPersonalPanel extends StatelessWidget {
  const CommunityPersonalPanel({required this.nick, required this.rank, this.balance, this.status, this.statusLive = false, this.onChat, this.chatCount = 0, super.key});
  final String nick;
  final Widget rank;
  final String? balance;
  final String? status;
  final bool statusLive;
  final VoidCallback? onChat;
  final int chatCount;

  @override
  Widget build(BuildContext context) {
    if (status == null && onChat == null) {
      return Glass(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(nick, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
              const SizedBox(height: 5),
              rank,
            ]),
          ),
          if (balance != null)
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(tr('Баланс'), style: body(11.5, color: muted)),
              Text(balance!, maxLines: 1, style: body(18, color: green, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
            ]),
        ]),
      );
    }
    return NotchedCard(
      radius: 22,
      gap: 8,
      padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
      badge: status == null ? null : NotchBadge(status!, dot: statusLive ? green : faint),
      title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(nick, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
        const SizedBox(height: 5),
        rank,
      ]),
      child: (balance == null && onChat == null)
          ? null
          : Row(children: [
              if (balance != null)
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(tr('Баланс'), style: body(11.5, color: muted)),
                    Text(balance!, maxLines: 1, style: body(18, color: green, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
                  ]),
                )
              else
                const Spacer(),
              if (onChat != null)
                GhostButton(
                  label: chatCount > 0 ? tr('Чат · {n}', {'n': chatCount}) : tr('Чат'),
                  icon: LucideIcons.messagesSquare,
                  compact: true,
                  expand: false,
                  onPressed: onChat,
                ),
            ]),
    );
  }
}

/// Швидка дія: перша — індиго (головна дія розділу), решта — тихі поверхні з лічильником.
class QuickAction {
  const QuickAction(this.label, this.icon, this.onTap, {this.count, this.hint});
  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final int? count;
  final String? hint;
}

class QuickActionsRow extends StatelessWidget {
  const QuickActionsRow({required this.actions, super.key});
  final List<QuickAction> actions;

  @override
  Widget build(BuildContext context) {
    return Row(children: [
      for (final (i, a) in actions.indexed) ...[
        if (i > 0) const SizedBox(width: 8),
        Expanded(child: _QuickTile(action: a, primary: i == 0)),
      ],
    ]);
  }
}

class _QuickTile extends StatelessWidget {
  const _QuickTile({required this.action, required this.primary});
  final QuickAction action;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    final fgColor = ink;
    return Semantics(
      button: true,
      label: action.label,
      child: GlassOption(
 selected: primary, radius: 16,
          onTap: action.onTap,
          child: SizedBox(
            height: 68,
            child: Stack(children: [
              Center(
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  AnimatedLucideIcon(trigger: action.count, child: Icon(action.icon, size: 20, color: accent)),
                  const SizedBox(height: 6),
                  Text(action.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: fgColor, weight: FontWeight.w600)),
                ]),
              ),
              if ((action.count ?? 0) > 0 || action.hint != null)
                Positioned(
                  top: 6,
                  right: 6,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                    decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(99)),
                    child: Text(action.hint ?? '${action.count}', style: body(10.5, color: accent, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
                  ),
                ),
            ]),
          ),
        ),
    );
  }
}

/// Підрозділ вкладки: ключ розділу, назва, значок і лічильник (заявки, перевірка…).
typedef SubSection = (String key, String label, IconData icon, int count);

/// Чипи підрозділів під сегментованими вкладками — горизонтальна стрічка без переносу.
class SubSectionChips extends StatefulWidget {
  const SubSectionChips({required this.items, required this.selected, required this.onSelect, this.loading, super.key});
  final List<SubSection> items;
  final String selected;
  final ValueChanged<String> onSelect;
  final String? loading;

  @override
  State<SubSectionChips> createState() => _SubSectionChipsState();
}

class _SubSectionChipsState extends SafeState<SubSectionChips> {
  final _active = GlobalKey();

  @override
  void initState() {
    super.initState();
    _reveal(jump: true);
  }

  @override
  void didUpdateWidget(SubSectionChips old) {
    super.didUpdateWidget(old);
    if (old.selected != widget.selected) _reveal();
  }

  /// Відкритий розділ завжди видно в стрічці, навіть коли він останній.
  void _reveal({bool jump = false}) => WidgetsBinding.instance.addPostFrameCallback((_) {
        final chip = _active.currentContext;
        if (!mounted || chip == null) return;
        final strip = Scrollable.maybeOf(chip);
        final box = chip.findRenderObject();
        if (strip == null || box == null) return;
        strip.position.ensureVisible(box, alignment: 0.5, duration: jump ? Duration.zero : context.motion(MotionDurations.standard), curve: MotionCurves.easeOutCubic);
      });

  @override
  Widget build(BuildContext context) {
    final SubSectionChips(:items, :selected, :loading, :onSelect) = widget;
    return SizedBox(
      height: grow(context, 38),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 6, children: [for (final item in items) Builder(key: item.$1 == selected ? _active : null, builder: (context) {
          final (key, label, icon, count) = item;
          final on = key == selected;
          final glass = GlassThemeExtension.of(context);
          final onInk = palette.isLight ? Colors.white : const Color(0xFF0F1115);
          // Пласка пігулка як SelectPill: активна — інвертована ахроматична, решта — вкладене скло, без обводки.
          return Semantics(
            button: true,
            selected: on,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                if (!on) Haptics.select();
                onSelect(key);
              },
              child: AnimatedContainer(
                duration: context.motion(MotionDurations.standard),
                curve: MotionCurves.easeOutCubic,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                decoration: BoxDecoration(color: on ? glass.textPrimary : glass.nestedFill, borderRadius: BorderRadius.circular(999)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (loading == key)
                    SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: on ? onInk : muted))
                  else
                    AnimatedLucideIcon(active: on, child: Icon(icon, size: 16, color: on ? onInk : muted)),
                  const SizedBox(width: 6),
                  Text(label, style: body(13, color: on ? onInk : soft, weight: on ? FontWeight.w600 : FontWeight.w500)),
                  if (count > 0) ...[
                    const SizedBox(width: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                      decoration: BoxDecoration(color: danger, borderRadius: BorderRadius.circular(99)),
                      child: Text('$count', style: body(10.5, color: Colors.white, weight: FontWeight.w700)),
                    ),
                  ],
                ]),
              ),
            ),
          );
        })]),
      ),
    );
  }
}

/// Значок верифікації сім’ї, клану чи гільдії — окремо від створення, за заявкою власника.
/// Спільнота працює й без нього; GameCon+ дає значок одразу.
class CommunityVerificationCard extends StatefulWidget {
  const CommunityVerificationCard({required this.type, required this.id, super.key});
  final String type;
  final int id;

  @override
  State<CommunityVerificationCard> createState() => _CommunityVerificationCardState();
}

class _CommunityVerificationCardState extends SafeState<CommunityVerificationCard> {
  Map<String, dynamic>? state;

  String get _path => Api.site('/communities/${widget.type}/${widget.id}/verification');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = mapOf(await AppScope.read(context).session.api.get(_path));
      if (mounted) setState(() => state = r);
    } catch (_) {
      // Немає доступу чи мосту — картку просто не показуємо.
    }
  }

  Future<void> _request() async {
    final kinds = mapOf(state?['kinds']);
    if (kinds.isEmpty) return;
    var kind = state?['plus'] == true && kinds.containsKey('plus') ? 'plus' : kinds.keys.firstWhere((k) => k != 'plus', orElse: () => kinds.keys.first);
    final link = TextEditingController();
    final note = TextEditingController();
    await showGcSheet<void>(
      context,
      form: true,
      title: tr('Значок верифікації'),
      subtitle: tr('Спільнота вже працює повністю — значок лише показує, що її підтверджено.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (final entry in kinds.entries)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: GlassOption(
 selected: kind == entry.key, radius: 16,
                    onTap: () => setSheet(() => kind = entry.key),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(children: [
                        Icon(entry.key == 'plus' ? LucideIcons.sparkles : LucideIcons.badgeCheck, size: 18, color: accent),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(tr(text(mapOf(entry.value)['label']) ?? entry.key), style: body(14, weight: FontWeight.w600)),
                            Text(tr(text(mapOf(entry.value)['hint']) ?? ''), style: body(12, color: muted)),
                          ]),
                        ),
                        if (kind == entry.key) Icon(LucideIcons.check, size: 18, color: accent),
                      ]),
                    ),
                  ),
              ),
            if (kind != 'plus') ...[
              const SizedBox(height: 4),
              GcField(controller: link, label: tr('Посилання (канал, профіль команди, сторінка сервера)'), keyboard: TextInputType.url),
              const SizedBox(height: 10),
              GcField(controller: note, label: tr('Коротко — чому (необов’язково)'), maxLines: 3, minLines: 2),
            ],
            const SizedBox(height: 14),
            PrimaryButton(
              label: kind == 'plus' ? tr('Отримати значок') : tr('Надіслати заявку'),
              onPressed: () async {
                try {
                  final r = mapOf(await AppScope.read(sheet).session.api.post(_path, {
                    'kind': kind,
                    if (link.text.trim().isNotEmpty) 'link': link.text.trim(),
                    if (note.text.trim().isNotEmpty) 'note': note.text.trim(),
                  }));
                  if (!sheet.mounted) return;
                  Navigator.pop(sheet);
                  if (mounted) {
                    setState(() => state = {...?state, ...r});
                    toast(context, text(r['message']) ?? tr('Готово'));
                  }
                } catch (e) {
                  if (sheet.mounted) toast(sheet, e);
                }
              },
            ),
          ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = state;
    if (s == null) return const SizedBox.shrink();
    final verified = s['verified'] == true;
    final request = s['request'] is Map ? mapOf(s['request']) : null;
    final pending = request?['status'] == 'pending';
    if (!verified && s['can_request'] != true) return const SizedBox.shrink();
    final (String title, String subtitle, String? badge, Color dot) = verified
        ? (tr('Верифіковано'), tr(text(s['kind_label']) ?? ''), tr('Значок'), green)
        : pending
            ? (tr('Заявку на значок надіслано'), tr(text(request?['kind_label']) ?? ''), tr('На розгляді'), gold)
            : request?['status'] == 'rejected'
                ? (tr('Заявку відхилено'), text(request?['review_note']) ?? '', null, danger)
                : (tr('Значок верифікації'), tr('Необов’язково: для стримерів, офіційних і кіберкоманд. З GameCon+ — одразу.'), null, faint);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: NotchedCard(
        radius: 22,
        gap: 8,
        badge: badge == null ? null : NotchBadge(badge, dot: dot),
        title: Row(children: [
          Icon(LucideIcons.badgeCheck, size: 18, color: verified ? accent : muted),
          const SizedBox(width: 8),
          Flexible(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14.5, weight: FontWeight.w600))),
        ]),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (subtitle.isNotEmpty) Text(subtitle, style: body(12.5, color: muted)),
          if (!verified && !pending && s['can_request'] == true) ...[
            const SizedBox(height: 10),
            Align(alignment: Alignment.centerLeft, child: GhostButton(label: tr('Подати заявку'), icon: LucideIcons.send, compact: true, expand: false, onPressed: _request)),
          ],
        ]),
      ),
    );
  }
}


/// Блок статистики на місці hero у каталогах (сім’ї, клани, спільноти): заголовок, рядок і три плитки.
class CatalogStatsCard extends StatelessWidget {
  const CatalogStatsCard({required this.title, required this.text, required this.tiles, super.key});
  final String title;
  final String text;
  final List<(String, String)> tiles;

  /// Велике число гравців — круглимо вниз до десятків і додаємо «+».
  static String players(Object? value) {
    final n = (value as num?)?.toInt() ?? 0;
    return n >= 100 ? '${compact(n ~/ 10 * 10)}+' : compact(n);
  }

  @override
  Widget build(BuildContext context) {
    Widget tile((String, String) t) => Expanded(
          child: Glass(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
            child: Column(children: [
              FitText(t.$1, style: display(22), maxLines: 1),
              const SizedBox(height: 2),
              FitText(t.$2, style: body(12, color: muted), maxLines: 1),
            ]),
          ),
        );
    return Glass(
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: display(20)),
        const SizedBox(height: 6),
        Text(text, style: body(13.5, color: soft)),
        const SizedBox(height: 14),
        Row(children: [
          for (var i = 0; i < tiles.length; i++) ...[
            if (i > 0) const SizedBox(width: 10),
            tile(tiles[i]),
          ],
        ]),
      ]),
    );
  }
}

/// Картка з обкладинкою в каталогах: смуга-обкладинка, логотип, що наїжджає на неї, назва, опис і рядок фактів.
class CoverCard extends StatelessWidget {
  const CoverCard({required this.cover, required this.logo, required this.title, this.description, this.trailing, required this.footer, this.onTap, super.key});
  final String? cover;
  final Widget logo;
  final InlineSpan title;
  final String? description;
  final Widget? trailing;
  final List<Widget> footer;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Glass(
      padding: EdgeInsets.zero,
      onTap: onTap,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(
          height: 70,
          width: double.infinity,
          child: ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
            child: cover != null ? NetImage(cover) : ColoredBox(color: raised),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Transform.translate(
              offset: const Offset(0, -24),
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                logo,
                const SizedBox(width: 10),
                Expanded(child: Text.rich(title, maxLines: 2, overflow: TextOverflow.ellipsis)),
                ?trailing,
              ]),
            ),
            if (description != null) Transform.translate(offset: const Offset(0, -14), child: FitText(description!, style: body(13, color: soft), maxLines: 2)),
            Row(children: footer),
          ]),
        ),
      ]),
    );
  }
}
