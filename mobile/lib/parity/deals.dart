import '../core/safe_state.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'dates.dart';

// ───────────────────────── Знижки й роздачі ─────────────────────────

class DealsScreen extends StatefulWidget {
  const DealsScreen({super.key});

  @override
  State<DealsScreen> createState() => _DealsScreenState();
}

class _DealsScreenState extends SafeState<DealsScreen> {
  bool? subscribed;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'deals', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/games/deals')),
      builder: (d, reload) {
        final giveaways = maps(d['giveaways']);
        final wishlist = maps(d['wishlist']);
        final on = subscribed ?? d['subscribed'] == true;
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Знижки й роздачі'), subtitle: tr('Безкоштовні ігри та ціни на ігри з вашого бажаного.')),
            Glass(
              child: Row(children: [
                Icon(LucideIcons.bellRing, color: accent),
                const SizedBox(width: 10),
                Expanded(child: Text(tr('Сповіщати про нові роздачі'), style: body(14.5, weight: FontWeight.w600))),
                GcSwitch(
                  value: on,
                  onChanged: (v) async {
                    setState(() => subscribed = v);
                    await attempt(context, () => api.post(Api.site('/games/deals/subscribe'), {'on': v}));
                  },
                ),
              ]),
            ),
            const SizedBox(height: 14),
            SectionLabel(tr('Роздачі')),
            if (giveaways.isEmpty) QuietEmpty(icon: LucideIcons.gift, text: tr('Зараз безкоштовних ігор немає.')),
            for (final g in giveaways)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Glass(
                  padding: EdgeInsets.zero,
                  onTap: text(g['url']) == null ? null : () => launchUrl(Uri.parse(text(g['url'])!), mode: LaunchMode.externalApplication),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (text(g['image']) case final img?) ClipRRect(borderRadius: const BorderRadius.vertical(top: Radius.circular(AppRadii.card)), child: AspectRatio(aspectRatio: 16 / 7, child: NetImage(img))),
                    Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(text(g['title']) ?? '', style: body(15.5, weight: FontWeight.w700)),
                        const SizedBox(height: 6),
                        Wrap(spacing: 8, runSpacing: 6, children: [
                          Pill(label: tr('Безкоштовно'), color: green),
                          if (text(g['store_label']) case final s?) Pill(label: s, color: muted),
                          if (text(g['worth']) case final w?) Pill(label: tr('Ціна була {w}', {'w': w}), color: muted),
                          if (g['ends_at'] != null) Pill(label: tr('До {d}', {'d': siteDate(g['ends_at'], time: false)}), icon: LucideIcons.clock, color: gold),
                        ]),
                      ]),
                    ),
                  ]),
                ),
              ),
            const SizedBox(height: 8),
            SectionLabel(tr('Бажане')),
            if (d['wishlist_visibility'] != null) ...[
              LabeledField(
                label: tr('Хто бачить бажане в профілі'),
                child: Segmented(
                  options: [SegmentOption('all', tr('Усі')), SegmentOption('friends', tr('Друзі')), SegmentOption('none', tr('Ніхто'))],
                  selected: '${d['wishlist_visibility']}',
                  onSelect: (v) async {
                    if (await attempt(context, () => api.put(Api.site('/me/wishlist-visibility'), {'visibility': v}))) await reload();
                  },
                ),
              ),
            ],
            if (wishlist.isEmpty) QuietEmpty(icon: LucideIcons.heart, text: tr('Додайте гру в бажане на її сторінці — тут з’являться ціни.')),
            for (final w in wishlist)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Glass(
                  onTap: () => context.push('/games/${mapOf(w['game'])['slug']}'),
                  child: Row(children: [
                    ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 48, height: 64, child: NetImage(text(mapOf(w['game'])['cover'])))),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(text(mapOf(w['game'])['name']) ?? '', style: body(15, weight: FontWeight.w700)),
                        const SizedBox(height: 4),
                        if (mapOf(w['best']).isNotEmpty)
                          Text(tr('Найкраща ціна: \${p} (було \${n})', {'p': '${mapOf(w['best'])['salePrice'] ?? ''}', 'n': '${mapOf(w['best'])['normalPrice'] ?? ''}'}), style: body(13, color: green))
                        else
                          Text(tr('Ціну ще шукаємо'), style: body(13, color: faint)),
                        if (w['target_price'] != null) Text(tr('Сповістимо, коли буде до \${t}', {'t': '${w['target_price']}'}), style: body(12, color: muted)),
                      ]),
                    ),
                  ]),
                ),
              ),
          ],
        );
      },
    );
  }
}
