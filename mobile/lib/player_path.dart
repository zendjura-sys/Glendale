import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Шлях гравця»: сім’ї й клани, період і останній ранг. Те саме, що lib/player-path.ts на сайті.

/// «бер. 2026 — трав. 2026», «з бер. 2026»; вступ і вихід одного місяця — без повтору.
String pathPeriod(Object? from, Object? to) {
  final start = text(from) == null ? null : monthYear(from);
  final end = text(to) == null ? null : monthYear(to);
  if (start == null) return end == null ? '' : tr('до {date}', {'date': end});
  if (end == null) return tr('з {date}', {'date': start});
  return start == end ? start : '$start — $end';
}

class _PathRow extends StatelessWidget {
  const _PathRow({required this.row, this.onTap, this.trailing});
  final Map<String, dynamic> row;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final closed = row['closed'] == true;
    final logo = text(row['logo']);
    final about = [text(row['rank']), pathPeriod(row['from'], row['to'])].whereType<String>().where((s) => s.isNotEmpty).join(' · ');
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(children: [
          if (logo != null)
            SizedBox(width: 40, height: 40, child: NetImage(logo, radius: 12))
          else
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
              child: Icon(closed ? LucideIcons.lock : row['kind'] == 'family' ? LucideIcons.shield : LucideIcons.swords, size: 18, color: soft),
            ),
          const SizedBox(width: 12),
          Expanded(
            child: Opacity(
              opacity: row['hidden'] == true ? 0.55 : 1,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(closed ? tr('Закрита сім’я') : text(row['name']) ?? '', style: body(14.5, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                if (about.isNotEmpty) Text(about, style: body(13, color: muted)),
              ]),
            ),
          ),
          ?trailing,
        ]),
      ),
    );
  }
}

/// Блок у профілі.
class PlayerPathCard extends StatefulWidget {
  const PlayerPathCard({required this.rows, super.key});
  final List<Map<String, dynamic>> rows;

  @override
  State<PlayerPathCard> createState() => _PlayerPathCardState();
}

class _PlayerPathCardState extends SafeState<PlayerPathCard> {
  bool all = false;

  @override
  Widget build(BuildContext context) {
    final rows = widget.rows;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Шлях гравця'), icon: LucideIcons.route),
        const SizedBox(height: 6),
        for (final row in rows.take(all ? rows.length : 5)) _PathRow(row: row, onTap: text(row['url']) == null ? null : () => context.push(text(row['url'])!)),
        if (rows.length > 5 && !all)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(onPressed: () => setState(() => all = true), child: Text(tr('Показати всі ({n})', {'n': rows.length}), style: body(13, color: accent))),
          ),
      ]),
    );
  }
}

/// Налаштування «Моя сторінка»: увімкнути блок і сховати окремі періоди.
class PlayerPathSettings extends StatefulWidget {
  const PlayerPathSettings({required this.data, super.key});
  final Map<String, dynamic> data;

  @override
  State<PlayerPathSettings> createState() => _PlayerPathSettingsState();
}

class _PlayerPathSettingsState extends SafeState<PlayerPathSettings> {
  late bool on = widget.data['on'] == true;
  late final items = [for (final row in maps(widget.data['items'])) Map<String, dynamic>.of(row)];

  Future<void> _patch(String path, Map<String, dynamic> body, void Function(bool back) put) async {
    setState(() => put(false));
    try {
      await AppScope.read(context).session.api.patch(Api.site(path), body);
    } catch (e) {
      if (!mounted) return;
      setState(() => put(true));
      toast(context, e);
    }
  }

  void _toggle(bool value) => _patch('/settings/social', {'show_path': value}, (back) => on = back ? !value : value);

  void _hide(Map<String, dynamic> row) {
    final hidden = row['hidden'] != true;
    _patch('/settings/social/path/${row['id']}', {'hidden': hidden}, (back) => row['hidden'] = back ? !hidden : hidden);
  }

  @override
  Widget build(BuildContext context) {
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('Показувати в профілі'), style: body(14.5, weight: FontWeight.w600)),
              Text(tr('Закрита сім’я для сторонніх — без назви.'), style: body(12.5, color: muted)),
            ]),
          ),
          ControlLabel(tr('Показувати в профілі'), child: Switch(value: on, onChanged: _toggle)),
        ]),
        const SizedBox(height: 6),
        Text(tr('Сім’ї й клани, де ви були: коли та з яким рангом. Причин виходу й покарань тут немає.'), style: body(12.5, color: muted)),
        if (on && items.isEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(tr('Щойно ви вступите в сім’ю чи клан, період з’явиться тут.'), style: body(13.5, color: soft))),
        if (on)
          for (final row in items)
            _PathRow(
              row: row,
              trailing: IconButton(
                tooltip: row['hidden'] == true ? tr('Показати: {name}', {'name': text(row['name']) ?? ''}) : tr('Сховати: {name}', {'name': text(row['name']) ?? ''}),
                onPressed: () => _hide(row),
                icon: Icon(row['hidden'] == true ? LucideIcons.eyeOff : LucideIcons.eye, size: 18, color: soft),
              ),
            ),
      ]),
    );
  }
}
