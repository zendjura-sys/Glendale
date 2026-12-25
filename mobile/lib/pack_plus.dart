import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'direct_billing.dart';
import 'i18n.dart';
import 'play_billing.dart';
import 'subscription_mark.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Вкладка «Назва+» у розділі («Студія+», «Клан+»): що дає пакет і покупка для поточної збірки.
/// Пакет уже діє — сіра неактивна кнопка «Активно».
class PackPlusPanel extends StatefulWidget {
  const PackPlusPanel({required this.title, this.pack, this.input = const {}, this.icon = LucideIcons.sparkles, this.mark, super.key});

  final String title;

  /// Стан пакета з сервера (Packs::clanCard / studioCard). null — підвантажити «Студія+» з /settings/partner.
  final Map<String, dynamic>? pack;
  final Map<String, Object> input;
  final IconData icon;

  /// Знак підписки замість піктограми (Клан+, Гільдія+).
  final SubscriptionKind? mark;

  @override
  State<PackPlusPanel> createState() => _PackPlusPanelState();
}

class _PackPlusPanelState extends SafeState<PackPlusPanel> {
  Map<String, dynamic>? pack;
  PlayBilling? _billing;
  int _seen = 0;

  @override
  void initState() {
    super.initState();
    pack = widget.pack;
    if (pack == null) _load();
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
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = mapOf(await AppScope.read(context).session.api.get(Api.site('/settings/partner')));
      final next = mapOf(r['studio']);
      if (widget.input['clan_id'] != null) {
        final clan = [for (final c in (r['clans'] as List? ?? const [])) mapOf(c)].where((c) => c['id'] == widget.input['clan_id']);
        if (clan.isNotEmpty) {
          if (mounted) setState(() => pack = mapOf(clan.first['plus']));
          return;
        }
      }
      if (mounted) setState(() => pack = next);
    } catch (_) {}
  }

  void _onBilling() {
    final b = _billing;
    if (b == null || !mounted) return;
    if (b.itemVersion != _seen) {
      _seen = b.itemVersion;
      if (b.itemMessage != null) toast(context, b.itemMessage!);
      _load();
    } else if (b.error != null && !b.busy) {
      toast(context, b.error!);
      b.error = null;
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final p = pack;
    if (p == null || p.isEmpty) return const SizedBox.shrink();
    final active = p['active'] == true;
    final details = _billing?.itemPrices[text(p['product']) ?? ''];
    final until = text(p['until']);
    return Glass(
      padding: const EdgeInsets.all(18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.mark case final mark?)
          Row(children: [
            SubscriptionMark(mark, size: 30),
            const SizedBox(width: 10),
            Expanded(child: CardTitle(widget.title)),
          ])
        else
          CardTitle(widget.title, icon: widget.icon),
        const SizedBox(height: 4),
        Text(
          active
              ? (p['by_partner'] == true
                  ? tr('Діє за партнерською програмою')
                  : until != null
                      ? tr('Діє до {date}', {'date': _date(until)})
                      : tr('Діє'))
              : tr('Пакет на {days} днів', {'days': '${intOf(p['days'])}'}),
          style: body(12.5, color: muted),
        ),
        if (!active && directApk && p['enabled'] == true && p['price'] is int) ...[
          const SizedBox(height: 10),
          Text("${p['price']} ₴", style: display(26)),
        ],
        const SizedBox(height: 16),
        for (final f in (p['features'] as List? ?? const []))
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(LucideIcons.check, size: 16, color: accent),
              const SizedBox(width: 8),
              Expanded(child: Text(tr('$f'), style: body(13.5))),
            ]),
          ),
        const SizedBox(height: 8),
        if (active)
          // Сіра неактивна кнопка: пакет уже діє.
          FilledButton(
            onPressed: null,
            style: FilledButton.styleFrom(disabledBackgroundColor: raised, disabledForegroundColor: muted, minimumSize: const Size.fromHeight(44)),
            child: Text(tr('Активно')),
          )
        else if (directApk && p['enabled'] != false && text(p['product']) != null)
          PrimaryButton(
            label: tr('Купити'),
            onPressed: () => directCheckout(context, text(p['product'])!, input: widget.input, onPaid: _load),
          )
        else if (details != null && PlayBilling.supported) ...[
          Text(details.price, style: body(15, weight: FontWeight.w600)),
          const SizedBox(height: 8),
          PrimaryButton(
            label: tr('Купити'),
            onPressed: (_billing?.busy ?? false) ? null : () => _billing!.buyItem(text(p['product']) ?? '', input: widget.input),
          ),
        ] else
          Text(tr('Зараз не продається в застосунку.'), style: body(12.5, color: muted)),
      ]),
    );
  }
}

String _date(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return iso;
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}.${two(d.month)}.${d.year}';
}
