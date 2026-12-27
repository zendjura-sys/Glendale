import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../families.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../media_pick.dart';
import 'tab_kit.dart';

// ───────────────────────── Склад ─────────────────────────

class WarehouseTab extends StatelessWidget {
  const WarehouseTab({required this.ctx, super.key});
  final FamilyContext ctx;

  Future<void> _move(BuildContext context, Map<String, dynamic> item, String action) async {
    final quantity = TextEditingController(text: '1');
    final comment = TextEditingController();
    XFile? proof;
    Future<bool> send() async {
      final files = [if (proof != null) await http.MultipartFile.fromPath('proof', proof!.path, filename: proof!.name)];
      if (!context.mounted || !filled(context, {tr('Кількість'): quantity})) return false;
      return ctx.act(
        context,
        () => ctx.api.upload(ctx.path('warehouse/move'), {'item_id': '${item['id']}', 'action': action, 'quantity': quantity.text.trim(), if (comment.text.trim().isNotEmpty) 'comment': comment.text.trim()}, files),
      );
    }

    await showGcSheet<bool>(
      context,
      form: true,
      title: '${action == 'take' ? tr('Взяти') : tr('Покласти')}: ${item['name']}',
      subtitle: tr('На складі {v} {v2}{v3}', {'v': item['quantity'], 'v2': item['unit'] ?? tr('шт'), 'v3': item['hourly_quota'] != null ? ' · ${tr('квота {n}/год', {'n': item['hourly_quota']})}' : ''}),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: quantity, label: tr('Кількість'), keyboard: TextInputType.number),
            const SizedBox(height: 8),
            GcField(controller: comment, label: tr('Коментар (необов’язково)')),
            const SizedBox(height: 8),
            GhostButton(
              label: proof == null ? tr('Скриншот (необов’язково)') : tr('Скриншот додано'),
              icon: LucideIcons.image,
              onPressed: () async {
                final picked = await MediaPick.image(imageQuality: 90);
                if (picked != null) set(() => proof = picked);
              },
            ),
            const SizedBox(height: 14),
            SendButton(label: action == 'take' ? tr('Взяти') : tr('Покласти'), send: send),
          ]),
      ),
    );
  }

  Future<void> _editItem(BuildContext context, {Map<String, dynamic>? item}) async {
    final categories = mapOf(ctx.data['categories']);
    final name = TextEditingController(text: text(item?['name']) ?? '');
    final unit = TextEditingController(text: text(item?['unit']) ?? '');
    final quantity = TextEditingController(text: item == null ? '0' : '${item['quantity']}');
    final quota = TextEditingController(text: item?['hourly_quota'] == null ? '' : '${item!['hourly_quota']}');
    final minStock = TextEditingController(text: item?['min_stock'] == null ? '' : '${item!['min_stock']}');
    final comment = TextEditingController();
    var category = text(item?['category']) ?? (categories.keys.isEmpty ? 'other' : categories.keys.first);
    var archived = item?['is_archived'] == true;
    Future<bool> send() async {
      if (!filled(context, {tr('Назва'): name})) return false;
      final payload = {
        'category': category,
        'name': name.text.trim(),
        'unit': unit.text.trim().isEmpty ? null : unit.text.trim(),
        'quantity': int.tryParse(quantity.text.trim()),
        'hourly_quota': int.tryParse(quota.text.trim()),
        'min_stock': int.tryParse(minStock.text.trim()),
        if (item != null) 'is_archived': archived,
        if (item != null && comment.text.trim().isNotEmpty) 'comment': comment.text.trim(),
      };
      return ctx.act(context, () => item == null ? ctx.api.post(ctx.path('warehouse/items'), payload) : ctx.api.patch(ctx.path('warehouse/items/${item['id']}'), payload));
    }

    await showGcSheet<bool>(
      context,
      title: item == null ? tr('Нова позиція') : tr('Редагувати позицію'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, set) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcSelect<String>(value: categories.containsKey(category) ? category : null, expand: true, items: [for (final e in categories.entries) (e.key, '${e.value}')], onChanged: (v) => set(() => category = v ?? category)),
            const SizedBox(height: 8),
            GcField(controller: name, label: tr('Назва')),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GcField(controller: quantity, label: tr('Кількість'), keyboard: TextInputType.number, dense: true)),
              const SizedBox(width: 8),
              Expanded(child: GcField(controller: unit, label: tr('Одиниця (шт)'), dense: true)),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GcField(controller: quota, label: tr('Квота за годину'), keyboard: TextInputType.number, dense: true)),
              const SizedBox(width: 8),
              Expanded(child: GcField(controller: minStock, label: tr('Мінімальний залишок'), keyboard: TextInputType.number, dense: true)),
            ]),
            if (item != null) ...[
              const SizedBox(height: 8),
              GcField(controller: comment, label: tr('Коментар до інвентаризації'), dense: true),
              SwitchListTile(contentPadding: EdgeInsets.zero, value: archived, title: Text(tr('В архіві'), style: body(14)), onChanged: (v) => set(() => archived = v)),
            ],
            const SizedBox(height: 12),
            SendButton(label: tr('Зберегти'), send: send),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tab = text(ctx.data['tab']) ?? 'stock';
    final items = maps(ctx.data['items']);
    final categories = mapOf(ctx.data['categories']);
    final logs = maps(ctx.data['logs']);
    final takers = maps(ctx.data['top_takers']);
    final manage = ctx.allowed('warehouse.manage');
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final item in items) {
      grouped.putIfAbsent('${item['category']}', () => []).add(item);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (ctx.allowed('warehouse.logs'))
        Segmented(
          options: [
            SegmentOption('stock', tr('Залишки')),
            SegmentOption('log', tr('Журнал')),
            SegmentOption('alerts', tr('Підозрілі'), count: intOf(mapOf(ctx.data['badges'])['alerts']) > 0 ? mapOf(ctx.data['badges'])['alerts'] : null),
          ],
          selected: ctx.picked('tab', tab),
          onSelect: (v) => ctx.reload(extra: {'tab': v}),
        ),
      const SizedBox(height: 10),
      Swap(id: tab, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (tab == 'stock') ...[
        if (manage) Align(alignment: Alignment.centerRight, child: GhostButton(label: tr('Позиція'), icon: LucideIcons.plus, compact: true, expand: false, onPressed: () => _editItem(context))),
        const SizedBox(height: 10),
        if (items.isEmpty) Glass(child: QuietEmpty(icon: LucideIcons.package, text: tr('Склад порожній'))),
        for (final entry in grouped.entries)
          familyCard(
            title: '${categories[entry.key] ?? entry.key}',
            icon: LucideIcons.package,
            children: [
              // На телефоні — одна позиція в ряд (кнопки з підписами вміщаються), на планшеті — дві.
              LayoutBuilder(
                builder: (context, constraints) {
                  final tileW = constraints.maxWidth < 560 ? constraints.maxWidth : (constraints.maxWidth - 8) / 2;
                  return Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final item in entry.value)
                        SizedBox(
                          width: tileW,
                          child: Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: item['low'] == true
                                  ? danger.withValues(alpha: 0.1)
                                  : (item['is_archived'] == true ? raised.withValues(alpha: 0.5) : raised),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Row(children: [
                                  Expanded(
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                      FitText('${item['name']}${item['is_archived'] == true ? ' (архів)' : ''}', style: body(14, weight: FontWeight.w600), maxLines: 2),
                                      if (item['hourly_quota'] != null) Text(tr('квота {v}/год', {'v': item['hourly_quota']}), style: body(12, color: muted)),
                                    ]),
                                  ),
                                  Text('${item['quantity']} ${text(item['unit']) ?? tr('шт')}', style: display(16, color: item['low'] == true ? dangerSoft : ink)),
                                ]),
                                const SizedBox(height: 8),
                                Row(children: [
                                  Expanded(
                                    child: GhostButton(
                                      label: tr('Взяти'),
                                      icon: LucideIcons.upload,
                                      compact: true,
                                      onPressed: intOf(item['quantity']) > 0 && item['is_archived'] != true ? () => _move(context, item, 'take') : null,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: GhostButton(
                                      label: tr('Покласти'),
                                      icon: LucideIcons.download,
                                      compact: true,
                                      onPressed: item['is_archived'] != true ? () => _move(context, item, 'put') : null,
                                    ),
                                  ),
                                  if (manage)
                                    IconButton(tooltip: tr('Редагувати'), 
                                      visualDensity: VisualDensity.compact,
                                      onPressed: () => _editItem(context, item: item),
                                      icon: Icon(LucideIcons.pencil, size: 16, color: muted),
                                    ),
                                ]),
                              ],
                            ),
                          ),
                        ),
                    ],
                  );
                },
              ),
            ],
          ),
      ],
      if (takers.isNotEmpty && tab != 'stock')
        familyCard(
          title: tr('Найбільше брали за добу'),
          icon: LucideIcons.trendingUp,
          children: [
            for (final t in takers)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(children: [
                  Expanded(child: Text(text(t['display']) ?? '', style: body(13))),
                  Text(tr('{v} шт · {v2} раз', {'v': t['total'], 'v2': t['times']}), style: body(12, color: muted)),
                ]),
              ),
          ],
        ),
      familyCard(
        title: tab == 'stock' ? tr('Мої останні дії') : (tab == 'alerts' ? tr('Підозріла активність') : tr('Журнал складу')),
        icon: tab == 'alerts' ? LucideIcons.triangleAlert : LucideIcons.history,
        children: [
          if (logs.isEmpty) QuietEmpty(icon: LucideIcons.package, text: tr('Записів немає')),
          for (final l in logs)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(
                  l['action'] == 'take' ? LucideIcons.upload : (l['action'] == 'put' ? LucideIcons.download : LucideIcons.boxes),
                  size: 18,
                  color: l['is_suspicious'] == true ? dangerSoft : muted,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${l['action_label']} ${l['quantity']} × ${l['item']}', style: body(13.5, weight: FontWeight.w600)),
                    if (text(l['member']) != null) Text(text(l['member'])!, style: body(12, color: soft)),
                    if (text(l['comment']) != null) Text(text(l['comment'])!, style: body(12, color: muted)),
                    Text(tr('Залишок {v} · {v2}', {'v': l['quantity_after'], 'v2': ago(l['created_at'])}), style: body(11.5, color: faint)),
                  ]),
                ),
                if (text(l['proof_url']) != null)
                  IconButton(tooltip: tr('Відкрити скриншот'), visualDensity: VisualDensity.compact, onPressed: () => openAuthImages(context, [sitePathOf(text(l['proof_url'])!)], 0), icon: Icon(LucideIcons.image, size: 18, color: muted)),
              ]),
            ),
        ],
      ),
      ])),
    ]);
  }
}
