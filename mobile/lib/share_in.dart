import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_cache_manager/flutter_cache_manager.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'app_lock.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'platform.dart';
import 'posts.dart';
import 'skeletons.dart';
import 'state.dart';
import 'stories.dart';
import 'theme.dart';
import 'widgets.dart';

typedef SharedFile = ({String path, String name, bool video});

/// Що надіслали в GameCon із системного «Поділитися»: текст чи посилання, фото, відео.
class Shared {
  const Shared({this.text = '', this.files = const [], this.chat, this.skipped = 0});

  static Shared? from(Map<String, dynamic>? data) {
    if (data == null) return null;
    final share = Shared(
      text: text0(data['text']),
      files: [
        for (final f in data['files'] as List? ?? const [])
          if (f is Map && f['path'] is String) (path: '${f['path']}', name: '${f['name']}', video: '${f['type']}'.startsWith('video/')),
      ],
      chat: data['chat'] is int ? data['chat'] as int : null,
      skipped: intOf(data['skipped']),
    );
    return share.text.isEmpty && share.files.isEmpty && share.skipped == 0 ? null : share;
  }

  static String text0(Object? value) => (value is String ? value : '').trim();

  final String text;
  final List<SharedFile> files;

  /// Бесіда, вибрана прямо в системному меню (Direct Share).
  final int? chat;

  /// Скільки файлів не взяли: понад 10, не фото й не відео, завеликі.
  final int skipped;

  bool get canStory => files.length == 1;
}

/// Приймає надіслане від Android (ShareIn.kt) і тримає, доки людина не вибере, куди. Не ввійшли чи закрито PIN —
/// чекає: екран вибору відкриває оболонка, а вона є лише після входу й під замком застосунку.
class ShareIn extends ChangeNotifier {
  ShareIn._();
  static final instance = ShareIn._();
  static const channel = MethodChannel('gamecon/share');

  Shared? pending;
  final _forChat = <int, Shared>{};

  Future<void> start() async {
    if (!isAndroid) return;
    channel.setMethodCallHandler((call) async {
      if (call.method == 'ready') await _take();
    });
    await _take();
  }

  Future<void> _take() async {
    try {
      final share = Shared.from(await channel.invokeMapMethod<String, dynamic>('take'));
      if (share == null) return;
      pending = share;
      notifyListeners();
    } catch (_) {
      // Годинник і фоновий запуск без вікна: ділитися нічим.
    }
  }

  void done() => pending = null;

  void toChat(int id, Shared share) => _forChat[id] = share;

  Shared? takeFor(int id) => _forChat.remove(id);

  static String? _shown;

  /// Близькі чати вгорі системного меню. Із замком PIN чи без входу їх там немає: назви бесід видно й без коду.
  static Future<void> showChats(Session session, List<Map<String, dynamic>> conversations) async {
    if (!isAndroid) return;
    final hidden = session.token == null || AppLock.enabled(session.prefs);
    final close = hidden ? const <Map<String, dynamic>>[] : conversations.where((c) => text(c['title']) != null && c['archived'] != true).take(4).toList();
    final mark = [for (final c in close) '${c['id']}:${c['title']}:${c['avatar_url']}'].join('|');
    if (mark == _shown) return;
    _shown = mark;
    try {
      await channel.invokeMethod<void>('chats', [
        for (final c in close) {'id': '${c['id']}', 'name': text(c['title']), 'icon': await _icon(absolute(c['avatar_url']))},
      ]);
    } catch (_) {
      _shown = null;
    }
  }

  static Future<void> clearChats() async {
    _shown = null;
    if (!isAndroid) return;
    try {
      await channel.invokeMethod<void>('chats', const <Map<String, String?>>[]);
    } catch (_) {}
  }

  static Future<String?> _icon(String? url) async {
    if (url == null) return null;
    try {
      return (await DefaultCacheManager().getSingleFile(url)).path;
    } catch (_) {
      return null;
    }
  }
}

/// «Куди надіслати»: що саме, допис чи історія, а нижче — бесіди.
class ShareInScreen extends StatefulWidget {
  const ShareInScreen({super.key});

  @override
  State<ShareInScreen> createState() => _ShareInScreenState();
}

class _ShareInScreenState extends SafeState<ShareInScreen> {
  final Shared? share = ShareIn.instance.pending;
  final query = TextEditingController();
  bool post = false;

  @override
  void initState() {
    super.initState();
    ShareIn.instance.done();
  }

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> _story(Shared share) async {
    final file = share.files.single;
    final done = await showStoryComposer(context, AppScope.read(context).session.api, shared: XFile(file.path, name: file.name), sharedVideo: file.video);
    if (done == true && mounted) context.go('/feed');
  }

  void _chat(Shared share, int id) {
    ShareIn.instance.toChat(id, share);
    context.pushReplacement('/messages/$id');
  }

  @override
  Widget build(BuildContext context) {
    final share = this.share;
    if (share == null || (share.text.isEmpty && share.files.isEmpty)) {
      return ScreenScroll(children: [
        PageTitle(tr('Поділитися'), back: true),
        EmptyState(
          icon: LucideIcons.fileX,
          title: tr('Файл не вдалося прочитати'),
          text: tr('GameCon приймає текст, посилання, фото й відео до 200 МБ.'),
          action: tr('До чатів'),
          onAction: () => context.go('/messages'),
        ),
      ]);
    }
    if (post) {
      return ScreenScroll(children: [
        PageTitle(tr('Новий пост'), back: true),
        Composer(initialText: share.text, initialImages: [for (final f in share.files) XFile(f.path, name: f.name)], onPosted: () => context.go('/feed')),
      ]);
    }
    final api = AppScope.read(context).session.api;
    return ScreenScroll(children: [
      PageTitle(tr('Куди надіслати'), back: true),
      _Preview(share: share),
      if (share.skipped > 0)
        Padding(
          padding: const EdgeInsets.only(top: 8, left: 4),
          child: Text(tr('Не взято файлів: {n}. Можна до 10 фото й відео, кожне до 200 МБ.', {'n': share.skipped}), style: body(12.5, color: muted)),
        ),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: PrimaryButton(label: tr('Допис'), icon: LucideIcons.squarePen, onPressed: () => setState(() => post = true))),
        if (share.canStory) ...[
          const SizedBox(width: 10),
          Expanded(child: PrimaryButton(label: tr('Історія'), icon: LucideIcons.circlePlus, onPressed: () => _story(share))),
        ],
      ]),
      const SizedBox(height: 12),
      GcField(controller: query, label: tr('Пошук бесіди'), icon: LucideIcons.search, dense: true, onChanged: (_) => setState(() {})),
      const SizedBox(height: 12),
      Remote(id: 'share.chats', like: SkeletonLike.conversations,
        load: () => api.get('/api/v1/messages'),
        builder: (data, _) {
          final q = query.text.trim().toLowerCase();
          final shown = maps(data['conversations']).where((c) => (text(c['title']) ?? '').toLowerCase().contains(q)).take(40).toList();
          if (shown.isEmpty) return QuietEmpty(icon: LucideIcons.searchX, text: tr('Нічого не знайдено'));
          return Glass(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Material(
              type: MaterialType.transparency,
              child: Column(children: [
                for (final chat in shown)
                  ListTile(
                    leading: Avatar(url: text(chat['avatar_url']), name: text(chat['title']) ?? '?', square: chat['type'] == 'group', size: 42),
                    title: Text(text(chat['title']) ?? tr('Бесіда'), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w600)),
                    onTap: () => _chat(share, intOf(chat['id'])),
                  ),
              ]),
            ),
          );
        },
      ),
    ]);
  }
}

class _Preview extends StatelessWidget {
  const _Preview({required this.share});
  final Shared share;

  @override
  Widget build(BuildContext context) => Glass(
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (share.files.isNotEmpty)
        SizedBox(
          height: 92,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: share.files.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (_, i) {
              final file = share.files[i];
              Widget icon(IconData icon) => ColoredBox(color: fg.withValues(alpha: .08), child: Center(child: Icon(icon, color: soft)));
              return ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: SizedBox(
                  width: 92,
                  child: Semantics(
                    label: file.video ? tr('Відео') : tr('Фото'),
                    child: file.video ? icon(LucideIcons.video) : Image.file(File(file.path), fit: BoxFit.cover, cacheWidth: 280, errorBuilder: (_, _, _) => icon(LucideIcons.image)),
                  ),
                ),
              );
            },
          ),
        ),
      if (share.files.isNotEmpty && share.text.isNotEmpty) const SizedBox(height: 10),
      if (share.text.isNotEmpty) Text(share.text, maxLines: 4, overflow: TextOverflow.ellipsis, style: body(14.5)),
    ]),
  );
}
