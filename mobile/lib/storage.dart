import 'dart:async';
import 'dart:io';

import 'package:flutter_cache_manager/flutter_cache_manager.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/safe_state.dart';
import 'downloads.dart';
import 'i18n.dart';
import 'offline.dart';
import 'platform.dart' show isAndroid;
import 'theme.dart';
import 'widgets.dart';

/// Скільки займають копії, без яких застосунок обійдеться (байти).
typedef StorageSizes = ({int photos, int video, int other});

/// Кеш застосунку на телефоні. Чіпає лише тимчасову теку й копії для читання без мережі. Чернетки, черга
/// надсилання, свій фон, звук тривоги й завантажена музика лежать окремо — сюди не потрапляють.
abstract final class Storage {
  static const autoKey = 'storage.auto_clean';
  static const _lastKey = 'storage.last_clean';

  /// Свіжі файли можуть бути щойно вибраним фото в незакінченому дописі — їх не чіпаємо.
  static const keepFresh = Duration(days: 1);
  static const stale = Duration(days: 30);

  @visibleForTesting
  static Directory? temp;
  static const _images = 'libCachedImageData';

  /// Лише телефон: на комп’ютері тимчасова тека спільна з іншими програмами.
  static bool get supported => isAndroid || temp != null;

  static Future<Directory> _temp() async => temp ?? await getTemporaryDirectory();
  static Future<Directory> _offline() async => OfflineCache.dir ?? Directory('${(await getApplicationSupportDirectory()).path}/offline');

  static final _video = RegExp(r'\.(mp4|webm|mov|mkv|m4v|3gp|m4a|aac|mp3|ogg|opus|wav)$', caseSensitive: false);

  static Future<List<(File, FileStat)>> _files(Directory root, {Set<String> skip = const {}}) async {
    final found = <(File, FileStat)>[];
    try {
      await for (final entry in root.list(followLinks: false)) {
        final name = entry.path.split('/').last;
        if (entry is File) {
          found.add((entry, await entry.stat()));
        } else if (entry is Directory && !skip.contains(name) && !name.startsWith('WebView') && !name.startsWith('org.chromium')) {
          found.addAll(await _files(entry));
        }
      }
    } catch (_) {
      // Теки ще немає або файл зник під час обходу.
    }
    return found;
  }

  static Future<StorageSizes> measure() async {
    if (!supported) return (photos: 0, video: 0, other: 0);
    final root = await _temp();
    var video = 0, other = 0;
    for (final (file, stat) in await _files(root, skip: {_images})) {
      _video.hasMatch(file.path) ? video += stat.size : other += stat.size;
    }
    int sum(List<(File, FileStat)> files) => files.fold(0, (total, f) => total + f.$2.size);
    return (
      photos: sum(await _files(Directory('${root.path}/$_images'))),
      video: video,
      other: other + sum(await _files(await _offline(), skip: const {'outbox'})),
    );
  }

  static Future<void> clearPhotos() async {
    await DefaultCacheManager().emptyCache();
    PaintingBinding.instance.imageCache.clear();
  }

  static Future<void> clearVideo() => _sweep(keepFresh, only: (path) => _video.hasMatch(path));

  static Future<void> clearOther() async {
    await _sweep(keepFresh, only: (path) => !_video.hasMatch(path));
    await _sweepOffline(Duration.zero);
  }

  /// Прибирання старішого за 30 днів — не частіше ніж раз на добу, після запуску.
  static Future<void> autoClean(SharedPreferences prefs, {DateTime? now}) async {
    if (!supported) return;
    final today = now ?? DateTime.now();
    final last = DateTime.tryParse(prefs.getString(_lastKey) ?? '');
    if (!(prefs.getBool(autoKey) ?? true) || (last != null && today.difference(last) < const Duration(days: 1))) return;
    await prefs.setString(_lastKey, today.toIso8601String());
    await _sweep(stale, now: today);
    await _sweepOffline(stale, now: today);
  }

  static Future<void> _sweep(Duration age, {bool Function(String path)? only, DateTime? now}) async {
    if (!supported) return;
    final waiting = {for (final job in Outbox.instance.jobs) for (final f in job.files) f['path']};
    await _delete([
      // Кеш фото веде свій журнал — його прибирає лише сам менеджер кешу.
      for (final (file, stat) in await _files(await _temp(), skip: {_images}))
        if (!waiting.contains(file.path) && (only?.call(file.path) ?? true) && (now ?? DateTime.now()).difference(stat.modified) >= age) file,
    ]);
  }

  static Future<void> _sweepOffline(Duration age, {DateTime? now}) async => _delete([
        for (final (file, stat) in await _files(await _offline(), skip: const {'outbox'}))
          if ((now ?? DateTime.now()).difference(stat.modified) >= age) file,
      ]);

  static Future<void> _delete(List<File> files) async {
    for (final file in files) {
      try {
        await file.delete();
      } catch (_) {}
    }
  }
}

/// «Сховище»: скільки місця займає GameCon і що з цього можна прибрати.
class StorageScreen extends StatefulWidget {
  const StorageScreen({super.key});

  @override
  State<StorageScreen> createState() => _StorageScreenState();
}

class _StorageScreenState extends SafeState<StorageScreen> {
  StorageSizes? sizes;
  String? busy;
  bool auto = true;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted) setState(() => auto = prefs.getBool(Storage.autoKey) ?? true);
    });
    unawaited(_measure());
  }

  Future<void> _measure() async {
    final found = await Storage.measure();
    if (mounted) setState(() => sizes = found);
  }

  Future<void> _clear(String key, Future<void> Function() action) async {
    if (busy != null) return;
    setState(() => busy = key);
    try {
      await action();
      await _measure();
      if (mounted) toast(context, tr('Готово, місце звільнено.'), kind: ToastKind.success);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<void> _clearMusic(Downloads music) async {
    if (!await confirm(context, tr('Видалити завантажену музику?'), text: tr('Пісні залишаться у вашій музиці, але без інтернету не гратимуть.'), action: tr('Видалити'), danger: true)) return;
    await _clear('music', music.clearAll);
  }

  @override
  Widget build(BuildContext context) {
    final music = Downloads.instance;
    final found = sizes;
    return ListenableBuilder(
      listenable: music ?? Listenable.merge(const []),
      builder: (context, _) {
        final songs = music?.totalBytes ?? 0;
        final rows = [
          if (music != null && (music.musicEnabled || songs > 0)) ('music', LucideIcons.music2, tr('Музика'), tr('Завантажені пісні'), songs, () => _clearMusic(music)),
          ('photos', LucideIcons.image, tr('Фото'), tr('Картинки, які ви вже бачили'), found?.photos, () => _clear('photos', Storage.clearPhotos)),
          ('video', LucideIcons.video, tr('Відео й голосові'), tr('Тимчасові копії'), found?.video, () => _clear('video', Storage.clearVideo)),
          ('other', LucideIcons.folder, tr('Інше'), tr('Сторінки й чати для читання без інтернету'), found?.other, () => _clear('other', Storage.clearOther)),
        ];
        final total = songs + (found == null ? 0 : found.photos + found.video + found.other);
        return ScreenScroll(belowHeader: true, children: [
          PageTitle(tr('Сховище'), back: true, fallback: '/settings'),
          const SizedBox(height: 12),
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(found == null ? '…' : bytesLabel(total), style: display(30)),
              const SizedBox(height: 4),
              Text(tr('займають файли GameCon на цьому пристрої'), style: body(13, color: muted)),
              const SizedBox(height: 14),
              ClipRRect(
                borderRadius: BorderRadius.circular(5),
                child: SizedBox(
                  height: 10,
                  child: ColoredBox(
                    color: raised,
                    child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      for (final (i, row) in rows.indexed)
                        if ((row.$5 ?? 0) > 0) Expanded(flex: (row.$5! * 1000 / total).ceil(), child: ColoredBox(color: ink.withValues(alpha: 0.9 - i * 0.22))),
                    ]),
                  ),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 12),
          Glass(
            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 14),
            child: Column(children: [
              for (final (key, icon, name, hint, size, clear) in rows)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(children: [
                    Icon(icon, size: 20, color: soft),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(name, style: body(14.5, weight: FontWeight.w600)),
                        Text(size == null ? hint : '${bytesLabel(size)} · $hint', style: body(12.5, color: muted)),
                      ]),
                    ),
                    const SizedBox(width: 8),
                    TextButton(
                      onPressed: busy == null && (size ?? 0) > 0 ? clear : null,
                      child: Text(busy == key ? '…' : tr('Очистити'), semanticsLabel: '${tr('Очистити')}: $name'),
                    ),
                  ]),
                ),
            ]),
          ),
          const SizedBox(height: 12),
          Glass(
            child: SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(tr('Прибирати непотрібне старше 30 днів'), style: body(14.5, weight: FontWeight.w600)),
              subtitle: Text(tr('Завантажена музика лишається.'), style: body(12.5, color: muted)),
              value: auto,
              onChanged: (on) {
                setState(() => auto = on);
                SharedPreferences.getInstance().then((prefs) => prefs.setBool(Storage.autoKey, on));
              },
            ),
          ),
          const SizedBox(height: 12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6),
            child: Text(tr('Чернетки, ненадіслані повідомлення й ваш фон не стираються. Файли за останню добу теж лишаються: вони можуть бути в незакінченому дописі.'), style: body(12.5, color: muted)),
          ),
        ]);
      },
    );
  }
}
