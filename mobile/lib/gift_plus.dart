import 'package:in_app_purchase/in_app_purchase.dart' show ProductDetails;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'play_billing.dart';
import 'skeletons.dart';
import 'state.dart';
import 'subscription_mark.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'widgets.dart';

// Подарувати підписку: другу, своїй сім’ї, клану чи гільдії. Лише через Google Play: ціни дає магазин,
// покупку перевіряє сервер. У збірці з сайту цього пункту немає.

/// Чи продає зараз Google Play хоч один подарунок.
bool giftsOnSale(PlayBilling billing) =>
    PlayBilling.supported && ['gift_', 'family_', 'clan_'].any((prefix) => billing.itemPrices.keys.any((id) => id.startsWith(prefix)));

Future<void> openGiftPlus(BuildContext context) => showGcSheet<void>(
      context,
      title: tr('Подарувати підписку'),
      subtitle: tr('Оплата разова, далі з вас нічого не спишеться.'),
      builder: (_) => const GiftPlus(),
    );

class GiftPlus extends StatefulWidget {
  const GiftPlus({super.key});

  @override
  State<GiftPlus> createState() => _GiftPlusState();
}

class _GiftPlusState extends SafeState<GiftPlus> {
  final _search = TextEditingController();
  final _wish = TextEditingController();
  PlayBilling? _billing;
  Map<String, dynamic>? _targets;
  Object? _error;
  int _seen = 0;
  String _kind = 'friend';
  String? _friend;
  int? _group;

  @override
  void initState() {
    super.initState();
    _load();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _billing = AppScope.read(context).session.subscription.billing..addListener(_onBilling);
      _seen = _billing!.itemVersion;
      _billing!.loadItems();
    });
  }

  @override
  void dispose() {
    _billing?.removeListener(_onBilling);
    _search.dispose();
    _wish.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final r = mapOf(await AppScope.read(context).session.api.get(Api.site('/plus/gift-targets')));
      if (mounted) setState(() => _targets = r);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  void _onBilling() {
    final b = _billing;
    if (b == null || !mounted) return;
    if (b.itemVersion != _seen) {
      _seen = b.itemVersion;
      toast(context, tr('Подарунок надіслано'));
      Navigator.pop(context);
      return;
    }
    if (b.error != null && !b.busy) {
      toast(context, b.error!);
      b.error = null;
    }
    setState(() {});
  }

  /// Товари Google Play для вибраного отримувача, від дешевшого.
  List<ProductDetails> get _plans {
    final prefix = switch (_kind) { 'family' => 'family_', 'clan' => 'clan_', _ => 'gift_' };
    return [
      for (final p in _billing?.itemPrices.values ?? const <ProductDetails>[])
        if (p.id.startsWith(prefix)) p,
    ]..sort((a, b) => a.rawPrice.compareTo(b.rawPrice));
  }

  void _buy(ProductDetails plan) {
    final wish = _wish.text.trim();
    _billing!.buyItem(plan.id, input: switch (_kind) {
      'friend' => {'username': _friend!, if (wish.isNotEmpty) 'gift_message': wish},
      _ => {'${_kind}_id': _group!, 'as_gift': 1},
    });
  }

  @override
  Widget build(BuildContext context) {
    final targets = _targets;
    if (targets == null) {
      return _error == null
          ? const LoadingSkeleton(like: SkeletonLike.rows)
          : Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
              child: GhostButton(label: tr('Спробувати ще раз'), icon: LucideIcons.refreshCw, onPressed: _load),
            );
    }
    final families = maps(targets['families']);
    final clans = maps(targets['clans']);
    final groups = _kind == 'family' ? families : clans;
    final ready = _kind == 'friend' ? _friend != null : _group != null;
    final busy = _billing?.busy ?? false;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (families.isNotEmpty || clans.isNotEmpty) ...[
          Segmented(
            options: [
              SegmentOption('friend', tr('Другу')),
              if (families.isNotEmpty) SegmentOption('family', tr('Сім’ї')),
              if (clans.isNotEmpty) SegmentOption('clan', tr('Клану')),
            ],
            selected: _kind,
            onSelect: (v) => setState(() {
              _kind = v;
              final list = v == 'family' ? families : clans;
              _group = v != 'friend' && list.length == 1 ? intOf(list.first['id']) : null;
            }),
          ),
          const SizedBox(height: 12),
        ],
        if (_kind == 'friend') ..._friends(maps(targets['friends'])) else ..._groups(groups),
        const SizedBox(height: 14),
        if (_plans.isEmpty)
          Text(tr('Зараз не продається в застосунку.'), style: body(13, color: muted))
        else
          for (final plan in _plans)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: PrimaryButton(
                label: '${plan.id.endsWith('_year') ? tr('На рік') : tr('На місяць')} · ${plan.price}',
                icon: LucideIcons.gift,
                busy: busy,
                onPressed: ready ? () => _buy(plan) : null,
              ),
            ),
      ]),
    );
  }

  List<Widget> _friends(List<Map<String, dynamic>> all) {
    final query = _search.text.trim().replaceFirst('@', '').toLowerCase();
    final found = all.where((f) {
      final name = '${f['name']} ${f['username']}'.toLowerCase();
      return query.isEmpty || name.contains(query);
    }).take(6);
    if (all.isEmpty) {
      return [Text(tr('Подарувати можна друзям, а друзів поки немає.'), style: body(14, color: muted))];
    }
    return [
      if (all.length > 6) ...[
        GcField(controller: _search, label: tr('Знайти друга'), icon: LucideIcons.search, pill: true, dense: true, onChanged: (_) => setState(() {})),
        const SizedBox(height: 10),
      ],
      for (final f in found)
        _option(
          selected: _friend == text(f['username']),
          onTap: () => setState(() => _friend = text(f['username'])),
          leading: Avatar(name: text(f['name']) ?? '', url: text(f['avatar_url']), size: 36),
          title: text(f['name']) ?? '',
          note: '@${f['username']}',
        ),
      const SizedBox(height: 6),
      GcField(controller: _wish, label: tr('Побажання (необов’язково)'), maxLines: 3, minLines: 1),
    ];
  }

  List<Widget> _groups(List<Map<String, dynamic>> all) => [
        for (final g in all)
          _option(
            selected: _group == intOf(g['id']),
            onTap: () => setState(() => _group = intOf(g['id'])),
            leading: SubscriptionMark(
              switch (text(g['type'])) { 'clan' => SubscriptionKind.clan, 'guild' => SubscriptionKind.guild, _ => SubscriptionKind.gamecon },
              size: 30,
            ),
            title: text(g['name']) ?? '',
            note: text(g['until']) == null ? tr('Підписки ще немає') : tr('Діє до {date}', {'date': _day(text(g['until'])!)}),
          ),
        const SizedBox(height: 4),
        Text(tr('Підписка ввімкнеться одразу для всіх, а лідер дізнається, що це ваш подарунок.'), style: body(12.5, color: muted)),
      ];

  Widget _option({required bool selected, required VoidCallback onTap, required Widget leading, required String title, required String note}) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: GlassOption(
          selected: selected,
          radius: 16,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Row(children: [
              leading,
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
                  Text(note, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
                ]),
              ),
              if (selected) Icon(LucideIcons.check, size: 18, color: accent),
            ]),
          ),
        ),
      );
}

String _day(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return iso;
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}.${two(d.month)}.${d.year}';
}
