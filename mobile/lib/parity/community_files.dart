import 'dart:async';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../core/safe_state.dart';
import '../i18n.dart';
import '../media_pick.dart';
import '../reports.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../ui/menu.dart';
import '../widgets.dart';

String _size(int size) => size > 1024 * 1024 ? tr('{v} МБ', {'v': (size / 1024 / 1024).toStringAsFixed(1)}) : tr('{v} КБ', {'v': (size / 1024).ceil()});

/// Файли спільноти: моди, архіви й гайди. Керівник вмикає розділ, закриває файл чи забирає доступ.
class CommunityFilesScreen extends StatelessWidget {
  const CommunityFilesScreen({required this.slug, super.key});
  final String slug;

  String get _base => Api.site('/c/$slug/files');

  Future<void> _form(BuildContext context, Map<String, dynamic> limits, Map<String, dynamic>? file, Future<void> Function() reload) async {
    final saved = await showGcSheet<bool>(
      context,
      form: true,
      title: file == null ? tr('Додати файл') : tr('Змінити файл'),
      builder: (sheet) => _FileForm(base: _base, limits: limits, file: file),
    );
    if (saved == true) await reload();
  }

  Future<void> _access(BuildContext context, Map<String, dynamic> access, Future<void> Function() reload) async {
    await showGcSheet<void>(context, form: true, title: tr('Доступ до файлів'), builder: (sheet) => _FileAccess(base: _base, access: access));
    await reload();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'community_files', like: SkeletonLike.listing,
      load: () async {
        // Усі сторінки одразу: у спільноті зазвичай десятки файлів, не тисячі.
        final first = await api.get(_base);
        final files = maps(first['files']);
        final last = intOf(mapOf(first['pages'])['last']);
        for (var page = 2; page <= last && page <= 10; page++) {
          files.addAll(maps((await api.get('$_base?page=$page'))['files']));
        }
        return {...first, 'files': files};
      },
      builder: (d, reload) {
        final files = maps(d['files']);
        final can = mapOf(d['can']);
        final access = d['access'] is Map ? mapOf(d['access']) : null;
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Файли'), subtitle: text(mapOf(d['community'])['name'])),
            if (can['upload'] == true || access != null)
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (can['upload'] == true)
                  GhostButton(label: tr('Додати файл'), icon: LucideIcons.plus, expand: false, compact: true, onPressed: () => _form(context, mapOf(d['limits']), null, reload)),
                if (access != null)
                  GhostButton(label: tr('Доступ'), icon: LucideIcons.settings2, expand: false, compact: true, onPressed: () => _access(context, access, reload)),
              ]),
            const SizedBox(height: 12),
            if (access != null && access['on'] != true) ...[
              Text(tr('Вимкнено: файли бачать лише керівники. Самі файли нікуди не зникають.'), style: body(13, color: muted)),
              const SizedBox(height: 12),
            ],
            if (files.isEmpty) QuietEmpty(icon: LucideIcons.fileArchive, text: tr('Коли хтось поділиться модом чи архівом, він з’явиться тут.')),
            for (final file in files)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _FileRow(
                  key: ValueKey(file['id']),
                  base: _base,
                  file: file,
                  manages: can['manage'] == true,
                  onEdit: () => _form(context, mapOf(d['limits']), file, reload),
                  reload: reload,
                ),
              ),
            if (files.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(tr('Файли додають люди, а не GameCon. Перед відкриттям перевірте архів антивірусом.'), style: body(12, color: muted)),
            ],
          ],
        );
      },
    );
  }
}

class _FileRow extends StatefulWidget {
  const _FileRow({required this.base, required this.file, required this.manages, required this.onEdit, required this.reload, super.key});
  final String base;
  final Map<String, dynamic> file;
  final bool manages;
  final VoidCallback onEdit;
  final Future<void> Function() reload;

  @override
  State<_FileRow> createState() => _FileRowState();
}

class _FileRowState extends SafeState<_FileRow> {
  bool busy = false;

  Future<void> _download() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final bytes = await AppScope.read(context).session.api.bytes('${widget.base}/${widget.file['id']}/download');
      final saved = await MediaPick.saveFile(fileName: text(widget.file['name']) ?? 'file', bytes: bytes is Uint8List ? bytes : Uint8List.fromList(bytes));
      if (saved != null && mounted) toast(context, tr('Файл збережено.'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> _menu() async {
    final file = widget.file;
    final author = mapOf(file['author']);
    final closed = file['is_closed'] == true;
    final api = AppScope.read(context).session.api;
    final mine = intOf(author['id']) == AppScope.read(context).session.myId;
    final picked = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          if (file['can_edit'] == true) SheetAction(icon: LucideIcons.pencil, label: tr('Змінити або оновити'), onTap: () => Navigator.pop(sheet, 'edit')),
          if (widget.manages) SheetAction(icon: closed ? LucideIcons.lockOpen : LucideIcons.lock, label: closed ? tr('Відкрити доступ') : tr('Закрити доступ'), onTap: () => Navigator.pop(sheet, 'access')),
          if (widget.manages && !mine) SheetAction(icon: LucideIcons.userX, label: tr('Забрати доступ в автора'), onTap: () => Navigator.pop(sheet, 'person')),
          if (!mine) SheetAction(icon: LucideIcons.flag, label: tr('Поскаржитися'), onTap: () => Navigator.pop(sheet, 'report')),
          if (file['can_edit'] == true) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
        ]),
      ),
    );
    if (picked == null || !mounted) return;
    final path = '${widget.base}/${file['id']}';
    switch (picked) {
      case 'edit':
        widget.onEdit();
      case 'report':
        await reportContent(context, 'community_file', intOf(file['id']));
      case 'access':
        if (await attempt(context, () => api.put('$path/access', {'closed': !closed}))) await widget.reload();
      case 'person':
        if (!await confirm(context, tr('Забрати в {name} доступ до файлів спільноти?', {'name': text(author['name']) ?? ''}), action: 'Забрати', danger: true) || !mounted) return;
        if (await attempt(context, () => api.put('${widget.base}/person', {'username': author['username'], 'blocked': true}), success: tr('Доступ забрано.'))) await widget.reload();
      case 'delete':
        if (!await confirm(context, tr('Видалити файл «{name}»?', {'name': text(file['title']) ?? ''}), action: 'Видалити', danger: true) || !mounted) return;
        if (await attempt(context, () => api.delete(path))) await widget.reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final file = widget.file;
    final about = text(file['description']);
    final version = text(file['version']);
    return Glass(
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text([text(file['title']) ?? '', ?version].join(' · '), style: body(15, weight: FontWeight.w600)),
            if (file['is_closed'] == true) Text(tr('Доступ закрито'), style: body(12.5, color: dangerSoft)),
            if (about != null) ...[
              const SizedBox(height: 4),
              Text(about, maxLines: 4, overflow: TextOverflow.ellipsis, style: body(13.5, color: muted)),
            ],
            const SizedBox(height: 6),
            Text(
              [?text(mapOf(file['author'])['name']), ago(file['updated_at']), _size(intOf(file['size'])), tr('Завантажень: {n}', {'n': intOf(file['downloads'])})].join(' · '),
              style: body(12, color: muted),
            ),
          ]),
        ),
        if (file['can_download'] == true)
          busy
              ? const Padding(padding: EdgeInsets.all(14), child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)))
              : IconButton(tooltip: tr('Завантажити'), onPressed: _download, icon: Icon(LucideIcons.download, size: 20, color: accent)),
        IconButton(tooltip: tr('Дії з файлом'), onPressed: _menu, icon: Icon(LucideIcons.ellipsisVertical, size: 20, color: muted)),
      ]),
    );
  }
}

/// Новий файл або нова версія наявного. Великий файл іде частинами й переживає обрив зв’язку.
class _FileForm extends StatefulWidget {
  const _FileForm({required this.base, required this.limits, this.file});
  final String base;
  final Map<String, dynamic> limits;
  final Map<String, dynamic>? file;

  @override
  State<_FileForm> createState() => _FileFormState();
}

class _FileFormState extends SafeState<_FileForm> {
  late final title = TextEditingController(text: text(widget.file?['title']) ?? '');
  late final version = TextEditingController(text: text(widget.file?['version']) ?? '');
  late final about = TextEditingController(text: text(widget.file?['description']) ?? '');
  PickedFile? picked;
  double? progress;

  List<String> get _types => [for (final t in widget.limits['types'] as List? ?? const []) '$t'];

  @override
  void dispose() {
    title.dispose();
    version.dispose();
    about.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    final files = await MediaPick.files();
    if (files.isEmpty || !mounted) return;
    final file = files.first;
    // Перевіряємо самі: системний вибір не знає розширень rar, cfg чи ini й ховав би їх.
    if (!_types.contains(file.name.split('.').last.toLowerCase())) {
      return toast(context, tr('Такий файл не приймаємо. Можна: {types}.', {'types': _types.join(', ')}));
    }
    setState(() {
      picked = file;
      if (title.text.trim().isEmpty) title.text = file.name.replaceFirst(RegExp(r'\.[^.]+$'), '');
    });
  }

  Future<void> _send() async {
    final api = AppScope.read(context).session.api;
    final file = picked;
    if (file == null && widget.file == null) return toast(context, tr('Оберіть файл.'));
    if (title.text.trim().length < 2) return toast(context, tr('Напишіть назву.'));
    setState(() => progress = 0);
    final ok = await attempt(context, () async {
      final part = file == null ? null : await http.MultipartFile.fromPath('file', file.path, filename: file.name);
      final limit = intOf(widget.limits['mb']);
      if (part != null && limit > 0 && part.length > limit * 1024 * 1024) throw ApiException(tr('Файл більший за {n} МБ.', {'n': limit}));
      return api.upload(
        widget.file == null ? widget.base : '${widget.base}/${widget.file!['id']}',
        {'title': title.text.trim(), 'version': version.text.trim(), 'description': about.text.trim()},
        [?part],
        onProgress: (v) {
          if (mounted) setState(() => progress = v);
        },
      );
    }, success: tr('Збережено.'));
    if (!mounted) return;
    if (ok) return Navigator.pop(context, true);
    setState(() => progress = null);
  }

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    GhostButton(
      label: picked?.name ?? (widget.file == null ? tr('Обрати файл') : tr('Обрати нову версію файлу')),
      icon: LucideIcons.fileUp,
      onPressed: progress == null ? _pick : null,
    ),
    const SizedBox(height: 6),
    Text(tr('До {mb} МБ: {types}.', {'mb': widget.limits['mb'] ?? '', 'types': _types.join(', ')}), style: body(12, color: muted)),
    const SizedBox(height: 12),
    GcField(controller: title, label: tr('Назва')),
    const SizedBox(height: 10),
    GcField(controller: version, label: tr('Версія')),
    const SizedBox(height: 10),
    GcField(controller: about, label: tr('Що всередині та як установити'), maxLines: 5, minLines: 3),
    const SizedBox(height: 12),
    if (progress != null) ...[LinearProgressIndicator(value: progress! > 0 ? progress!.clamp(0, 1) : null), const SizedBox(height: 12)],
    PrimaryButton(label: widget.file == null ? tr('Додати') : tr('Зберегти'), icon: LucideIcons.check, onPressed: progress == null ? _send : null),
  ]);
}

/// Увімкнути розділ, хто додає, хто завантажує, у кого доступ забрали. Зберігається одразу.
class _FileAccess extends StatefulWidget {
  const _FileAccess({required this.base, required this.access});
  final String base;
  final Map<String, dynamic> access;

  @override
  State<_FileAccess> createState() => _FileAccessState();
}

class _FileAccessState extends SafeState<_FileAccess> {
  late Map<String, dynamic> access = {...widget.access};
  final nick = TextEditingController();

  @override
  void dispose() {
    nick.dispose();
    super.dispose();
  }

  Future<void> _save(Map<String, dynamic> change) async {
    final before = access;
    setState(() => access = {...access, ...change});
    final api = AppScope.read(context).session.api;
    final ok = await attempt(context, () => api.put('${widget.base}/settings', {'on': access['on'] == true, 'upload': access['upload'], 'view': access['view']}));
    if (!ok && mounted) setState(() => access = before);
  }

  Future<void> _person(String username, bool blocked) async {
    final api = AppScope.read(context).session.api;
    final ok = await attempt(context, () => api.put('${widget.base}/person', {'username': username, 'blocked': blocked}), success: blocked ? tr('Доступ забрано.') : null);
    if (!ok || !mounted) return;
    nick.clear();
    final fresh = await api.get(widget.base);
    if (mounted && fresh['access'] is Map) setState(() => access = mapOf(fresh['access']));
  }

  Widget _choice(String title, String key, List<SegmentOption> options) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Text(title, style: body(13, color: muted)),
    const SizedBox(height: 6),
    Segmented(options: options, selected: '${access[key]}', onSelect: (v) => _save({key: v})),
    const SizedBox(height: 14),
  ]);

  @override
  Widget build(BuildContext context) {
    final on = access['on'] == true;
    final blocked = maps(access['blocked']);
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      MergeSemantics(
        child: Row(children: [
          Expanded(child: Text(tr('Обмін файлами'), style: body(15, weight: FontWeight.w600))),
          GcSwitch(value: on, onChanged: (v) => _save({'on': v})),
        ]),
      ),
      const SizedBox(height: 12),
      if (on) ...[
        _choice(tr('Хто додає'), 'upload', [SegmentOption('members', tr('Учасники')), SegmentOption('managers', tr('Керівники'))]),
        _choice(tr('Хто завантажує'), 'view', [SegmentOption('members', tr('Учасники')), SegmentOption('everyone', tr('Усі'))]),
      ],
      Text(tr('Забрати доступ в людини'), style: body(15, weight: FontWeight.w600)),
      const SizedBox(height: 2),
      Text(tr('Людина лишається в спільноті, але не бачить файлів і не додає нових.'), style: body(12.5, color: muted)),
      const SizedBox(height: 8),
      GcField(controller: nick, label: tr('Нік')),
      const SizedBox(height: 8),
      GhostButton(
        label: tr('Забрати'),
        icon: LucideIcons.userX,
        onPressed: () {
          final name = nick.text.trim();
          if (name.isNotEmpty) unawaited(_person(name, true));
        },
      ),
      for (final person in blocked)
        Row(children: [
          Expanded(child: Text(text(person['name']) ?? '', style: body(14))),
          TextButton(onPressed: () => _person('${person['username']}', false), child: Text(tr('Повернути доступ'), style: body(13.5, color: accent))),
        ]),
    ]);
  }
}
