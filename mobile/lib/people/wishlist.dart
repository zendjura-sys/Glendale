import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../core/safe_state.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

/// Вішлист людини. Друг може позначити «Подарую я» — власник про це не дізнається (T113).
class WishlistScreen extends StatelessWidget {
  const WishlistScreen({required this.username, super.key});
  final String username;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'wishlist', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/u/$username/tab/wishlist')),
      builder: (d, reload) {
        final games = maps(d['games']);
        return ScreenScroll(onRefresh: reload, children: [
          PageTitle(tr('Вішлист'), subtitle: '@$username'),
          if (games.isEmpty) EmptyState(icon: LucideIcons.heart, title: tr('Вішлист порожній'), text: tr('Тут з’являться ігри, які людина хоче купити.')),
          if (games.any((g) => g['gift'] != null))
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Text(tr('Домовтеся, хто що дарує. Власник списку цього не бачить.'), style: body(13, color: muted)),
            ),
          for (final game in games)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Glass(
                onTap: () => context.push('/games/${game['slug']}'),
                child: Row(children: [
                  ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 48, height: 64, child: NetImage(text(game['cover'])))),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(game['name']) ?? '', style: body(15, weight: FontWeight.w700)),
                      if (game['gift'] != null) ...[
                        const SizedBox(height: 6),
                        _Gift(key: ValueKey('gift-${game['id']}-${game['gift']}'), username: username, slug: '${game['slug']}', initial: '${game['gift']}'),
                      ],
                    ]),
                  ),
                ]),
              ),
            ),
        ]);
      },
    );
  }
}

class _Gift extends StatefulWidget {
  const _Gift({required this.username, required this.slug, required this.initial, super.key});
  final String username;
  final String slug;
  final String initial;

  @override
  State<_Gift> createState() => _GiftState();
}

class _GiftState extends SafeState<_Gift> {
  late String gift = widget.initial;
  bool busy = false;

  Future<void> _toggle() async {
    final api = AppScope.read(context).session.api;
    final path = Api.site('/gifts/${widget.username}/${widget.slug}');
    setState(() => busy = true);
    try {
      final r = gift == 'mine' ? await api.delete(path) : await api.put(path, {});
      if (!mounted) return;
      setState(() => gift = text(r['gift']) ?? 'free');
      if (gift == 'mine') toast(context, tr('Домовились. {name} нічого не побачить.', {'name': '@${widget.username}'}));
    } on ApiException catch (e) {
      if (!mounted) return;
      // Хтось устиг раніше.
      if (e.status == 409) setState(() => gift = 'taken');
      toast(context, e);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (gift == 'taken') {
      return Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(LucideIcons.gift, size: 15, color: muted),
        const SizedBox(width: 6),
        Flexible(child: Text(tr('Уже дарують'), style: body(13, color: muted))),
      ]);
    }
    final mine = gift == 'mine';
    return Align(
      alignment: Alignment.centerLeft,
      child: GhostButton(label: mine ? tr('Дарую я') : tr('Подарую я'), icon: mine ? LucideIcons.check : LucideIcons.gift, compact: true, expand: false, onPressed: busy ? null : _toggle),
    );
  }
}
