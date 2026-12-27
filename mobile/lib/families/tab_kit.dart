import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import '../api.dart';
import '../families.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';

/// Дані відкритого розділу сім’ї (props сторінки сайту) і спосіб його перезавантажити.
class FamilyContext {
  FamilyContext({required this.slug, required this.data, required this.can, required this.reload, required this.api, this.open, this.going});
  final String slug;
  final Map<String, dynamic> data;
  final Map<String, dynamic> can;
  final Future<void> Function({Map<String, String>? extra}) reload;

  /// Перейти в інший розділ сім’ї з фільтрами (напр. журнал за людиною).
  final Future<void> Function(String section, Map<String, String> extra)? open;
  final Api api;

  /// Вибір, який уже натиснули, але дані ще в дорозі: вкладка підсвічується одразу від дотику.
  final Map<String, String>? going;
  String picked(String key, String current) => going?[key] ?? current;

  bool allowed(String permission) => can[permission] == true;
  Map<String, dynamic> get me => mapOf(data['me']);
  Map<String, dynamic> get family => mapOf(data['family']);
  String path(String section) => familyPath(slug, section);

  /// Дія сайту з тостом; після успіху перезавантажує розділ з тими самими фільтрами.
  Future<bool> act(BuildContext context, Future<dynamic> Function() action, {Map<String, String>? keep}) async {
    final ok = await attempt(context, action);
    if (ok) await reload(extra: keep);
    return ok;
  }
}

class TransactionRow extends StatelessWidget {
  const TransactionRow({required this.tx, this.family = false, super.key});
  final Map<String, dynamic> tx;
  final bool family;

  @override
  Widget build(BuildContext context) {
    final amount = intOf(tx['amount']);
    final treasury = intOf(tx['treasury_delta']);
    final shown = family && amount == 0 ? treasury : amount;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(tx['type_label']) ?? '', style: body(13.5, weight: FontWeight.w600)),
            if (family && text(tx['member']) != null) Text(text(tx['member'])!, style: body(12, color: soft)),
            if (text(tx['comment']) != null) Text(text(tx['comment'])!, style: body(12, color: muted)),
            Text('${shortStamp(tx['created_at'])} ${clock(tx['created_at'])}${text(tx['actor']) != null ? ' · ${tx['actor']}' : ''}', style: body(11.5, color: faint)),
          ]),
        ),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('${shown > 0 ? '+' : ''}${hryvnia(shown)}', style: body(13.5, color: shown > 0 ? green : (shown < 0 ? dangerSoft : muted), weight: FontWeight.w700)),
          if (!family && tx['balance_after'] != null) Text('= ${hryvnia(tx['balance_after'])}', style: body(11.5, color: faint)),
          if (family && tx['treasury_after'] != null && treasury != 0) Text(tr('казна {v}', {'v': hryvnia(tx['treasury_after'])}), style: body(11.5, color: faint)),
        ]),
      ]),
    );
  }
}

class AuditRow extends StatefulWidget {
  const AuditRow({required this.entry, this.compact = false, super.key});
  final Map<String, dynamic> entry;
  final bool compact;

  @override
  State<AuditRow> createState() => _AuditRowState();
}

class _AuditRowState extends SafeState<AuditRow> {
  bool open = false;

  @override
  Widget build(BuildContext context) {
    final AuditRow(:entry, :compact) = widget;
    final details = entry['details'];
    final more = !compact && details is Map && details.isNotEmpty;
    final row = Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(width: 6, height: 6, margin: const EdgeInsets.only(top: 6, right: 10), decoration: BoxDecoration(color: green, shape: BoxShape.circle)),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text.rich(TextSpan(children: [
              TextSpan(text: text(entry['action_label']) ?? '', style: body(13, weight: FontWeight.w700)),
              if (text(entry['target']) != null) TextSpan(text: ' → ${entry['target']}', style: body(12.5, color: soft)),
            ])),
            Text('${text(entry['actor']) ?? '—'} · ${ago(entry['created_at'])}', style: body(11.5, color: muted)),
            if (open && details is Map)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  details.entries.map((e) => '${e.key}: ${_short(e.value)}').join('\n'),
                  style: body(11.5, color: faint),
                ),
              ),
          ]),
        ),
        if (more) Icon(open ? LucideIcons.chevronUp : LucideIcons.chevronDown, size: 16, color: faint),
      ]),
    );
    if (!more) return row;
    return Semantics(
      button: true,
      child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => setState(() => open = !open), child: row),
    );
  }

  static String _short(dynamic value) {
    if (value is Map && value.containsKey('from') && value.containsKey('to')) return '${_short(value['from'])} → ${_short(value['to'])}';
    final raw = '$value';
    return raw.length > 120 ? '${raw.substring(0, 120)}…' : raw;
  }
}

Widget familyCard({required String title, required IconData icon, required List<Widget> children, Widget? trailing, String? subtitle}) {
  return Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: CardTitle(title, icon: icon, caps: false)),
          ?trailing,
        ]),
        if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(subtitle, style: body(12.5, color: muted).copyWith(height: 1.4))),
        const SizedBox(height: 10),
        ...children,
      ]),
    ),
  );
}
