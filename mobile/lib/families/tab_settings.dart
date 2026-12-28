import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../core/safe_state.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../alerts.dart' show AlertPlacePickerPage;
import '../api.dart';
import '../families.dart';
import '../posts.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../media_pick.dart';
import 'tab_kit.dart';

// ───────────────────────── Налаштування ─────────────────────────

class SettingsTab extends StatefulWidget {
  const SettingsTab({required this.ctx, super.key});
  final FamilyContext ctx;

  @override
  State<SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends SafeState<SettingsTab> {
  late final profile = mapOf(widget.ctx.data['profile']);
  late final name = TextEditingController(text: text(profile['name']) ?? '');
  late final tag = TextEditingController(text: text(profile['tag']) ?? '');
  late final description = TextEditingController(text: text(profile['description']) ?? '');
  late bool recruiting = profile['is_recruiting'] == true;
  late final serverInfo = mapOf(widget.ctx.data['server']);
  late int? serverId = serverInfo['current'] is num ? (serverInfo['current'] as num).toInt() : null;
  XFile? logo;
  XFile? cover;

  /// Плоска копія налаштувань `group.key` → значення (числа редагуються текстом).
  late final Map<String, dynamic> values = {
    for (final group in mapOf(widget.ctx.data['settings']).entries)
      for (final item in mapOf(group.value).entries) '${group.key}.${item.key}': item.value,
  };
  late final Map<String, TextEditingController> numbers = {
    for (final e in values.entries)
      if (e.value is num) e.key: TextEditingController(text: _num(e.value)),
  };

  late final hooks = mapOf(widget.ctx.data['webhooks']);

  FamilyContext get ctx => widget.ctx;

  static String _num(dynamic v) => v is double && v == v.roundToDouble() ? '${v.toInt()}' : '$v';

  @override
  void dispose() {
    for (final c in [name, tag, description, ...numbers.values]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _saveProfile() async {
    final files = [
      if (logo != null) await http.MultipartFile.fromPath('logo', logo!.path, filename: logo!.name),
      if (cover != null) await http.MultipartFile.fromPath('cover', cover!.path, filename: cover!.name),
    ];
    if (!mounted) return;
    await ctx.act(context, () => ctx.api.upload(ctx.path('settings/profile'), {
          'name': name.text.trim(),
          'tag': tag.text.trim().toUpperCase(),
          'description': description.text.trim(),
          'is_recruiting': recruiting ? '1' : '0',
        }, files));
  }

  Future<void> _saveRules() async {
    final payload = <String, dynamic>{};
    for (final e in values.entries) {
      final parts = e.key.split('.');
      final group = (payload[parts[0]] ??= <String, dynamic>{}) as Map<String, dynamic>;
      group[parts[1]] = numbers.containsKey(e.key) ? (num.tryParse(numbers[e.key]!.text.trim().replaceAll(',', '.')) ?? e.value) : e.value;
    }
    await ctx.act(context, () => ctx.api.put(ctx.path('settings'), payload));
  }

  Widget _number(String key, String label) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: LabeledField(label: label, child: GcField(controller: numbers[key] ?? TextEditingController(), label: label, keyboard: const TextInputType.numberWithOptions(decimal: true), dense: true)),
      );

  Widget _toggle(String key, String label) => SwitchListTile(
        contentPadding: EdgeInsets.zero,
        dense: true,
        value: values[key] == true,
        title: Text(label, style: body(14)),
        onChanged: (v) => setState(() => values[key] = v),
      );

  Widget _group(String title, List<Widget> children) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(title, style: body(14, weight: FontWeight.w700)), const SizedBox(height: 10), ...children]),
      );

  @override
  Widget build(BuildContext context) {
    final digest = mapOf(ctx.data['digest']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      familyCard(
        title: tr('Профіль сім’ї'),
        icon: LucideIcons.settings,
        children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Column(children: [
              logo != null ? ClipRRect(borderRadius: BorderRadius.circular(20), child: Image(image: XFileImage(logo!), width: 84, height: 84, fit: BoxFit.cover)) : FamilyLogo(family: ctx.family, size: 84),
              const SizedBox(height: 8),
              GhostButton(label: tr('Логотип'), icon: LucideIcons.image, compact: true, expand: false, onPressed: () async {
                final p = await MediaPick.image(maxWidth: 1000, imageQuality: 90);
                if (p != null) setState(() => logo = p);
              }),
              const SizedBox(height: 6),
              GhostButton(label: cover == null ? tr('Обкладинка') : tr('Обрано'), icon: LucideIcons.wallpaper, compact: true, expand: false, onPressed: () async {
                final p = await MediaPick.image(maxWidth: 2400, imageQuality: 90);
                if (p != null) setState(() => cover = p);
              }),
            ]),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                LabeledField(label: tr('Назва'), child: GcField(controller: name, label: tr('Назва'), dense: true)),
                const SizedBox(height: 8),
                LabeledField(label: tr('Тег'), child: GcField(controller: tag, label: 'TAG', dense: true)),
              ]),
            ),
          ]),
          SizedBox(height: 8),
          LabeledField(label: tr('Опис'), child: GcField(controller: description, label: tr('Опис'), maxLines: 5, minLines: 3)),
          SwitchListTile(contentPadding: EdgeInsets.zero, value: recruiting, title: Text(tr('Набір відкрито'), style: body(14)), onChanged: (v) => setState(() => recruiting = v)),
          PrimaryButton(label: tr('Зберегти профіль'), onPressed: _saveProfile),
        ],
      ),
      // Сервер сім’ї: засновник переносить сім’ю на інший сервер (раз на тиждень, тег має бути вільним).
      if (serverInfo['can_change'] == true)
        familyCard(
          title: tr('Сервер сім’ї'),
          icon: LucideIcons.server,
          subtitle: tr('Перенесіть сім’ю на інший сервер. Тег має бути вільним на новому сервері; змінювати сервер можна раз на тиждень.'),
          children: [
            GcSelect<int>(
              expand: true,
              value: serverId,
              items: [for (final s in maps(serverInfo['servers'])) (intOf(s['id']), text(s['name']) ?? '')],
              onChanged: (v) => setState(() => serverId = v),
            ),
            const SizedBox(height: 10),
            PrimaryButton(
              label: tr('Змінити сервер'),
              icon: LucideIcons.arrowRightLeft,
              onPressed: serverId == null || serverId == intOf(serverInfo['current'])
                  ? null
                  : () async {
                      if (!await confirm(context, tr('Перенести сім’ю на інший сервер?'))) return;
                      if (!context.mounted) return;
                      await ctx.act(context, () => ctx.api.put(ctx.path('settings/server'), {'server_id': serverId}));
                    },
            ),
          ],
        ),
      // Шаблони: готовий стиль або налаштування сім’ї свого сервера одним дотиком (лише лідер).
      if (ctx.allowed('owner') && ctx.data['templates'] is Map)
        familyCard(
          title: tr('Шаблони сімей'),
          icon: LucideIcons.layoutTemplate,
          subtitle: tr('Ранги, ставки, цілі й статут одним кліком — готовий стиль або налаштування сім’ї вашого сервера.'),
          children: [
            for (final t in maps(mapOf(ctx.data['templates'])['list']))
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(text(t['name']) ?? '', style: body(14, weight: FontWeight.w600)),
                subtitle: Text(text(t['note']) ?? '', style: body(12, color: soft)),
                trailing: const Icon(LucideIcons.chevronRight, size: 18),
                onTap: () async {
                  if (!await confirm(context, tr('Застосувати шаблон «{name}»?', {'name': text(t['name']) ?? ''}), text: tr('Зміняться назви рангів, ставки звітів, тижневі цілі й статут (старий статут лишиться в історії версій). Склад і гроші не змінюються.'))) return;
                  if (!context.mounted) return;
                  await ctx.act(context, () => ctx.api.post(ctx.path('settings/template'), {'key': t['key']}));
                },
              ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: mapOf(ctx.data['templates'])['shared'] == true,
              title: Text(tr('Показувати наші ранги, ставки й статут сім’ям нашого сервера як шаблон'), style: body(14)),
              onChanged: (v) => ctx.act(context, () => ctx.api.post(ctx.path('settings/template/share'), {'share': v})),
            ),
          ],
        ),
      familyCard(
        title: tr('Правила й ставки'),
        icon: LucideIcons.listChecks,
        subtitle: tr('Кожна зміна записується в журнал аудиту (було → стало). Нові ставки діють для звітів, схвалених після збереження.'),
        children: [
          _group(tr('Ставки винагород'), [
            _number('rates.bizwar_win', tr('Бізвар — перемога, ₴')),
            _number('rates.bizwar_loss', tr('Бізвар — поразка, ₴')),
            _number('rates.contract_light', tr('Контракт легкий, ₴')),
            _number('rates.contract_medium', tr('Контракт середній, ₴')),
            _number('rates.contract_heavy', tr('Контракт важкий, ₴')),
            _number('rates.investment_cashback', tr('Кешбек з інвестицій, %')),
          ]),
          _group(tr('Звіти'), [
            _number('reports.deadline_hours', tr('Дедлайн подання, год')),
            _number('reports.contract_daily_limit', tr('Ліміт контрактів на день (кожного рівня)')),
            _toggle('reports.require_proof', tr('Скриншот обов’язковий')),
            _number('reports.max_proofs', tr('Максимум скриншотів')),
          ]),
          _group(tr('Депозити'), [
            _toggle('deposits.enabled', tr('Депозити увімкнено')),
            _number('deposits.daily_rate', tr('Ставка на день, %')),
            _number('deposits.weekly_rate', tr('Ставка на тиждень, %')),
            _number('deposits.min_amount', tr('Мінімальна сума, ₴')),
            _number('deposits.max_days', tr('Максимум днів')),
            _number('deposits.max_weeks', tr('Максимум тижнів')),
          ]),
          _group(tr('Рейтинг'), [
            _toggle('rating.bizwar', tr('Враховувати бізвари')),
            _toggle('rating.contracts', tr('Враховувати контракти')),
            _toggle('rating.investments', tr('Враховувати інвестиції')),
            _toggle('rating.events', tr('Враховувати події')),
            _number('rating.points_bizwar_win', tr('Бали: перемога')),
            _number('rating.points_bizwar_loss', tr('Бали: поразка')),
            _number('rating.points_contract_light', tr('Бали: легкий контракт')),
            _number('rating.points_contract_medium', tr('Бали: середній контракт')),
            _number('rating.points_contract_heavy', tr('Бали: важкий контракт')),
            _number('rating.points_per_1000', tr('Бали за кожні 1000 ₴ інвестицій')),
            _number('rating.points_event', tr('Бали за подію (типово)')),
          ]),
          _group(tr('Дисципліна'), [
            _number('discipline.warn_days', tr('Попередження діє, днів')),
            _number('discipline.warn_limit', tr('Ліміт попереджень')),
            LabeledField(
              label: tr('Після ліміту'),
              child: GcSelect<String>(
                value: '${values['discipline.escalation'] ?? 'demote'}',
                expand: true,
                items: [('demote', tr('Знизити ранг')), ('kick', tr('Виключити'))],
                onChanged: (v) => setState(() => values['discipline.escalation'] = v ?? 'demote'),
              ),
            ),
          ]),
          _group(tr('Виплати'), [_number('cashout.min_amount', tr('Найменша сума виплати, ₴'))]),
          _group(tr('Тижневий звіт'), [
            _toggle('digest.enabled', tr('Щотижневий звіт (нд 23:59)')),
            _toggle('digest.chat', tr('Публікувати в чат сім’ї')),
          ]),
          PrimaryButton(label: tr('Зберегти правила'), onPressed: _saveRules),
        ],
      ),
      familyCard(
        title: tr('Тривоги в чаті сім’ї'),
        icon: LucideIcons.siren,
        subtitle: tr('У чат сім’ї прийде повідомлення про початок і відбій тривоги в обраному місці.'),
        children: [
          // Те саме дерево місць, що й у розділі «Тривоги».
          LabeledField(
            label: tr('Місце'),
            hint: text(mapOf(hooks['alerts'])['path']),
            child: Row(children: [
              Expanded(
                child: GhostButton(
                  label: text(mapOf(hooks['alerts'])['name']) ?? tr('Оберіть місце'),
                  icon: LucideIcons.siren,
                  compact: true,
                  onPressed: () async {
                    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const AlertPlacePickerPage()));
                    if (id != null && context.mounted) await ctx.act(context, () => ctx.api.put(ctx.path('settings/webhooks'), {'alerts': id}));
                  },
                ),
              ),
              if (hooks['alerts'] != null)
                TextButton(onPressed: () => ctx.act(context, () => ctx.api.put(ctx.path('settings/webhooks'), {'clear': 'alerts'})), child: Text(tr('Вимкнути'), style: body(12.5, color: dangerSoft))),
            ]),
          ),
        ],
      ),
      familyCard(
        title: tr('Тижневий звіт'),
        icon: LucideIcons.clipboardList,
        subtitle: tr('Попередній перегляд: {v} учасників · разом {v2}', {'v': digest['members'] ?? 0, 'v2': hryvnia(digest['total'])}),
        trailing: GhostButton(
          label: tr('Надіслати зараз'),
          icon: LucideIcons.send,
          compact: true,
          expand: false,
          onPressed: () async {
            if (await confirm(context, tr('Надіслати тижневий звіт зараз?'), action: tr('Надіслати')) && context.mounted) {
              await ctx.act(context, () => ctx.api.post(ctx.path('settings/digest')));
            }
          },
        ),
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.25), borderRadius: BorderRadius.circular(12)),
            child: Text(text(digest['text']) ?? '', style: body(12.5, color: soft).copyWith(fontFamily: 'monospace', height: 1.4)),
          ),
        ],
      ),
      if (ctx.data['can_delete'] == true) ...[
        const SizedBox(height: 12),
        Glass(
          border: danger,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Видалення сім’ї'), icon: LucideIcons.trash2),
            const SizedBox(height: 8),
            Text(tr('Сім’я зникне для всіх учасників разом зі штабом, банком і складом.'), style: body(13, color: muted)),
            const SizedBox(height: 12),
            DangerButton(
              label: tr('Видалити сім’ю'),
              icon: LucideIcons.trash2,
              expand: true,
              onPressed: () async {
                final slug = text(ctx.family['slug']) ?? ctx.slug;
                final typed = await askText(context, tr('Підтвердження видалення'), hint: tr('Введіть «{slug}»', {'slug': slug}), action: tr('Видалити'));
                if (typed == null || !context.mounted) return;
                if (typed.trim() != slug) {
                  toast(context, tr('Введіть адресу сім’ї, щоб підтвердити видалення.'));
                  return;
                }
                if (await attempt(context, () => ctx.api.delete(familyPath(ctx.slug), {'confirm': slug})) && context.mounted) {
                  context.go('/families');
                }
              },
            ),
          ]),
        ),
      ],
    ]);
  }
}
