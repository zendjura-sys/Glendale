import 'dart:async';
import 'dart:typed_data';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'chat_reminders.dart' show remindTime;
import 'core/safe_state.dart';
import 'gcid.dart' show isoDate;
import 'i18n.dart';
import 'media_pick.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/glass_controls.dart';
import 'widgets.dart';

/// «Зберегти листування»: дні, фото — і файл, що відкривається без інтернету (як на сайті).
Future<void> showChatSave(BuildContext context, int conversationId) => showGcSheet<void>(
      context,
      title: tr('Зберегти листування'),
      subtitle: tr('Отримаєте один файл, який відкривається без інтернету. Зникаючі, видалені й «на один перегляд» повідомлення туди не потрапляють.'),
      builder: (_) => ChatSave(conversationId: conversationId),
    );

class ChatSave extends StatefulWidget {
  const ChatSave({required this.conversationId, super.key});
  final int conversationId;

  @override
  State<ChatSave> createState() => _ChatSaveState();
}

class _ChatSaveState extends SafeState<ChatSave> {
  String preset = '7';
  late DateTime from = _ago(7);
  DateTime to = DateTime.now();
  bool photos = true;
  bool busy = false;
  int? taking;
  Map<String, dynamic>? state;
  Object? error;
  Timer? poll;

  Api get api => AppScope.read(context).session.api;
  String get _path => Api.site('/messages/${widget.conversationId}/exports');

  static DateTime _ago(int days) {
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day - days);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    poll = Timer.periodic(const Duration(seconds: 3), (_) {
      if (maps(state?['exports']).any((e) => e['status'] == 'pending')) _load();
    });
  }

  @override
  void dispose() {
    poll?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final fresh = await api.get(_path);
      if (mounted) setState(() => (state = fresh, error = null));
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  void _preset(String value) => setState(() {
        preset = value;
        final days = int.tryParse(value);
        if (days != null) {
          from = _ago(days);
          to = DateTime.now();
        }
      });

  Future<void> _pick({required bool first}) async {
    final day = await pickGlassDate(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime.now(),
      initialDate: first ? from : to,
      helpText: first ? tr('Перший день') : tr('Останній день'),
    );
    if (day == null || !mounted) return;
    setState(() {
      first ? from = day : to = day;
      // Дні переплутали місцями — другий підтягується за першим.
      if (from.isAfter(to)) first ? to = day : from = day;
    });
  }

  Future<void> _save() async {
    setState(() => busy = true);
    try {
      final fresh = await api.post(_path, {'from': isoDate(from), 'to': isoDate(to), 'photos': photos});
      if (mounted) setState(() => state = fresh);
    } catch (e) {
      if (mounted) toast(context, e);
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> _take(Map<String, dynamic> item) async {
    setState(() => taking = intOf(item['id']));
    try {
      final bytes = await api.bytes(Api.site('/messages/exports/${item['id']}'));
      final saved = await MediaPick.saveFile(fileName: text(item['name']) ?? 'chat.html', bytes: Uint8List.fromList(bytes));
      if (saved != null && mounted) toast(context, tr('Файл збережено.'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
    if (mounted) setState(() => taking = null);
  }

  String _size(int bytes) => bytes >= 1048576 ? tr('{n} МБ', {'n': (bytes / 1048576).toStringAsFixed(1)}) : tr('{n} КБ', {'n': '${(bytes / 1024).ceil()}'});

  @override
  Widget build(BuildContext context) {
    final left = state == null ? null : intOf(state!['left']);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Segmented(
          scroll: true,
          selected: preset,
          onSelect: _preset,
          options: [
            SegmentOption('7', tr('Тиждень')),
            SegmentOption('30', tr('Місяць')),
            SegmentOption('365', tr('Рік')),
            SegmentOption('own', tr('Свої дні')),
          ],
        ),
        if (preset == 'own') ...[
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: GhostButton(label: fullDate(isoDate(from)), icon: LucideIcons.calendar, compact: true, onPressed: () => _pick(first: true))),
            const SizedBox(width: 8),
            Expanded(child: GhostButton(label: fullDate(isoDate(to)), icon: LucideIcons.calendar, compact: true, onPressed: () => _pick(first: false))),
          ]),
        ],
        const SizedBox(height: 12),
        MergeSemantics(
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('Разом із фото'), style: body(15, weight: FontWeight.w600)),
                Text(tr('Файл буде більший.'), style: body(13, color: muted)),
              ]),
            ),
            GcSwitch(value: photos, onChanged: (v) => setState(() => photos = v)),
          ]),
        ),
        const SizedBox(height: 12),
        PrimaryButton(label: tr('Зберегти'), icon: LucideIcons.download, busy: busy, onPressed: busy || left == 0 ? null : _save),
        const SizedBox(height: 8),
        if (error != null) Text('$error', textAlign: TextAlign.center, style: body(13, color: dangerSoft)),
        if (left != null)
          Text(
            left == 0 ? tr('На сьогодні досить: до трьох файлів на добу.') : tr('Сьогодні можна ще {count}.', {'count': '$left ${left == 1 ? tr('раз') : tr('рази')}'}),
            textAlign: TextAlign.center,
            style: body(13, color: muted),
          ),
        for (final item in maps(state?['exports'])) ...[
          const SizedBox(height: 12),
          Row(children: [
            Icon(LucideIcons.fileText, size: 20, color: muted),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(item['from'] == item['to'] ? fullDate(item['from']) : '${fullDate(item['from'])} — ${fullDate(item['to'])}', style: body(14, weight: FontWeight.w600)),
                Text(
                  switch (text(item['status'])) {
                    'pending' => tr('Готуємо. Можна закрити — повідомимо.'),
                    'failed' => tr('Не вийшло. Спробуйте ще раз.'),
                    _ => tr('{size} · до {time}', {'size': _size(intOf(item['size'])), 'time': remindTime(item['expires_at'])}),
                  },
                  style: body(12.5, color: muted),
                ),
              ]),
            ),
            if (item['status'] == 'ready') ...[
              const SizedBox(width: 8),
              GhostButton(label: tr('Завантажити'), compact: true, expand: false, onPressed: taking == null ? () => _take(item) : null),
            ],
          ]),
        ],
      ]),
    );
  }
}
