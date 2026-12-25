import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'state.dart';
import 'sticker_maker.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

/// Стікери групи: учасники надсилають їх у чатах, керівники додають, дають коди й прибирають.
/// `type: 'user'` — особистий набір: ним користується лише власник.
Future<void> showGroupStickers(BuildContext context, {required String type, required int id}) => showGcSheet<void>(
      context,
      title: type == 'user' ? tr('Мої стікери') : tr('Стікери й емодзі групи'),
      subtitle: tr('Стікер із кодом — ще й емодзі: напишіть :код: у повідомленні.'),
      builder: (_) => _GroupStickers(path: Api.site('/stickers/group/$type/$id'), own: type == 'user'),
    );

class _GroupStickers extends StatefulWidget {
  const _GroupStickers({required this.path, required this.own});
  final String path;
  final bool own;

  @override
  State<_GroupStickers> createState() => _GroupStickersState();
}

class _GroupStickersState extends SafeState<_GroupStickers> {
  Map<String, dynamic>? data;
  Object? error;
  bool busy = false;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final d = await api.get(widget.path);
      if (mounted) setState(() => data = d);
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> _upload(int room) async {
    final picked = await MediaPick.files(type: FileType.custom, allowedExtensions: ['png', 'webp', 'gif', 'webm'], allowMultiple: true);
    if (picked.isEmpty || !mounted) return;
    setState(() => busy = true);
    final ok = await attempt(context, () async {
      final files = [for (final f in picked.take(room.clamp(1, 20))) await http.MultipartFile.fromPath('stickers[]', f.path, filename: f.name)];
      return api.upload(widget.path, {}, files);
    });
    if (ok) await _load();
    if (mounted) setState(() => busy = false);
  }

  /// Стікер зі свого фото: вирізаний на телефоні одразу йде в цей набір.
  Future<void> _fromPhoto() async {
    final bytes = await makeSticker(context);
    if (bytes == null || !mounted) return;
    setState(() => busy = true);
    final ok = await attempt(context, () => api.upload(widget.path, {}, [http.MultipartFile.fromBytes('stickers[]', bytes, filename: 'sticker.png')]), success: tr('Стікер додано.'));
    if (ok) await _load();
    if (mounted) setState(() => busy = false);
  }

  Future<void> _edit(Map<String, dynamic> sticker) async {
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          SheetAction(icon: LucideIcons.smile, label: tr('Код емодзі'), onTap: () => Navigator.pop(sheet, 'code')),
          SheetAction(icon: LucideIcons.trash2, label: tr('Видалити стікер'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
        ]),
      ),
    );
    if (choice == null || !mounted) return;
    final path = '${widget.path}/${sticker['id']}';
    if (choice == 'delete') {
      if (!await confirm(context, tr('Видалити стікер?'), action: tr('Видалити'), danger: true) || !mounted) return;
      if (await attempt(context, () => api.delete(path))) await _load();
      return;
    }
    final code = await askText(context, tr('Код емодзі'), hint: tr('Латиниця, цифри, «_». Порожньо — прибрати.'), initial: text(sticker['shortcode']) ?? '', action: tr('Зберегти'));
    if (code == null || !mounted) return;
    final value = code.trim().toLowerCase().replaceAll(':', '');
    if (await attempt(context, () => api.patch(path, {'shortcode': value.isEmpty ? null : value}))) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return Padding(padding: const EdgeInsets.all(20), child: Text(error == null ? tr('Завантаження…') : '$error', style: body(14, color: muted)));
    final stickers = maps(mapOf(d['pack'])['stickers']);
    final manage = d['can_manage'] == true;
    final room = intOf(d['limit']) - stickers.length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (stickers.isEmpty)
          QuietEmpty(icon: LucideIcons.sticker, text: widget.own ? tr('Виберіть фото — застосунок сам виріже людину чи предмет.') : manage ? tr('Завантажте перші стікери — і їх зможуть надсилати всі учасники.') : tr('Керівники ще не додали стікерів.'))
        else
          GridView.count(
            crossAxisCount: 4,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 0.8,
            children: [
              for (final s in stickers)
                TapLabel(
                  text(s['shortcode']) ?? tr('Стікер'),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: manage ? () => _edit(s) : null,
                    child: Column(children: [
                      Expanded(child: StickerView(text(s['url']))),
                      FitText(text(s['shortcode']) != null ? ':${s['shortcode']}:' : (manage ? tr('+ код') : ''), style: body(11, color: muted)),
                    ]),
                  ),
                ),
            ],
          ),
        if (manage) ...[
          const SizedBox(height: 14),
          if (AppScope.read(context).session.pluginOn('personal_stickers')) ...[
            PrimaryButton(label: tr('Створити з фото'), icon: LucideIcons.scissors, busy: busy, onPressed: room <= 0 ? null : _fromPhoto),
            const SizedBox(height: 8),
            GhostButton(label: tr('Додати готові файли'), icon: LucideIcons.upload, onPressed: busy || room <= 0 ? null : () => _upload(room)),
          ] else
            PrimaryButton(label: tr('Додати стікери'), icon: LucideIcons.upload, busy: busy, onPressed: room <= 0 ? null : () => _upload(room)),
          const SizedBox(height: 6),
          Text(tr('PNG, WebP, GIF або WebM до 512 КБ. Лишилося місць: {n}', {'n': room < 0 ? 0 : room}), textAlign: TextAlign.center, style: body(12, color: muted)),
        ],
      ]),
    );
  }
}
