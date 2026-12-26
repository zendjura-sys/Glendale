import 'core/safe_state.dart';
import 'ui/flat_glass.dart' show GlassSurface;
import 'widgets.dart' show toast;
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' show Random;

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'i18n.dart';
import 'theme.dart';

/// Застосунок без мережі (група 14D): останні відповіді стрічки, чатів і сім’ї лежать на диску.
/// Немає зв’язку — `Api.get` віддає збережене з позначкою `_offline` замість помилки.
class OfflineCache {
  OfflineCache._();

  /// Тека кешу; у тестах підміняється тимчасовою.
  static Directory? dir;

  /// Чий кеш: короткий відбиток токена, щоб акаунти не бачили чуже.
  static String owner = 'guest';

  static const _limit = 320;
  static const _maxBytes = 40 * 1024 * 1024;

  static const _roots = [
    '/api/v1/feed', '/api/v1/posts', '/api/v1/messages', '/api/v1/users/', '/api/v1/friends',
    '/api/v1/site/feed', '/api/v1/site/u/', '/api/v1/site/families', '/api/v1/site/f/', '/api/v1/site/clans',
    '/api/v1/site/c/', '/api/v1/site/music/library', '/api/v1/site/music/playlists', '/api/v1/site/music/albums', '/api/v1/site/music/artists',
  ];

  /// Що варто тримати без мережі: стрічка, чати, люди, сім’ї, клани, спільноти, своя музика. Пошук — ні.
  static bool cacheable(String path) {
    final p = path.split('?').first;
    if (p.contains('/history') || p.contains('/search') || RegExp(r'[?&]q=').hasMatch(path)) return false;
    return p == '/api/v1/me' || p == '/api/v1/site/music' || _roots.any(p.startsWith);
  }

  /// Стабільний відбиток рядка (FNV-1a 32) — для імен файлів і власника.
  static String fingerprint(String value) {
    var hash = 0x811c9dc5;
    for (final unit in utf8.encode(value)) {
      hash ^= unit;
      hash = (hash * 0x01000193) & 0xffffffff;
    }
    return hash.toRadixString(16).padLeft(8, '0');
  }

  static void setOwner(String? token) => owner = token == null || token.isEmpty ? 'guest' : fingerprint(token);

  static Future<Directory?> _root(String account) async {
    try {
      final base = dir ?? Directory('${(await getApplicationSupportDirectory()).path}/offline');
      final mine = Directory('${base.path}/$account');
      if (!mine.existsSync()) mine.createSync(recursive: true);
      return mine;
    } catch (_) {
      return null;
    }
  }

  static Future<void> save(String path, Map<String, dynamic> json) async {
    if (!cacheable(path)) return;
    final key = (owner, path);
    final pending = _pending[key];
    final write = _write(key.$1, path, json, pending);
    _pending[key] = write;
    try {
      await write;
    } finally {
      if (identical(_pending[key], write)) _pending.remove(key);
    }
  }

  // Не затримуємо відображення відповіді мережі. Лише операції з одним файлом чекають одна на одну.
  static final _pending = <(String, String), Future<void>>{};

  static Future<void> _write(String account, String path, Map<String, dynamic> json, Future<void>? previous) async {
    if (previous != null) await previous;
    final root = await _root(account);
    if (root == null) return;
    try {
      await File('${root.path}/${fingerprint(path)}.json').writeAsString(jsonEncode({'at': DateTime.now().toIso8601String(), 'data': json}));
      _prune(root);
    } catch (_) {}
  }

  static Future<Map<String, dynamic>?> read(String path) async {
    if (!cacheable(path)) return null;
    final account = owner;
    await _pending[(account, path)];
    final root = await _root(account);
    if (root == null) return null;
    try {
      final file = File('${root.path}/${fingerprint(path)}.json');
      if (!file.existsSync()) return null;
      final stored = jsonDecode(await file.readAsString());
      if (stored is! Map || stored['data'] is! Map) return null;
      return {...Map<String, dynamic>.from(stored['data'] as Map), '_offline': true, '_cached_at': stored['at']};
    } catch (_) {
      return null;
    }
  }

  static int _writes = 0;
  static void _prune(Directory root) {
    if (++_writes % 20 != 0) return;
    try {
      final files = root.listSync().whereType<File>().toList()..sort((a, b) => b.lastModifiedSync().compareTo(a.lastModifiedSync()));
      var bytes = 0;
      for (final (i, file) in files.indexed) {
        bytes += file.lengthSync();
        if (i >= _limit || bytes > _maxBytes) file.deleteSync();
      }
    } catch (_) {}
  }

  /// Вихід з акаунта — кеш цього акаунта стирається.
  static Future<void> clear() async {
    final account = owner;
    await Future.wait([for (final entry in _pending.entries) if (entry.key.$1 == account) entry.value]);
    final root = await _root(account);
    try {
      if (root != null && root.existsSync()) root.deleteSync(recursive: true);
    } catch (_) {}
  }
}

/// Що чекає відправлення: повідомлення й звіти, написані без мережі.
class OutboxJob {
  OutboxJob({required this.id, required this.kind, required this.path, required this.fields, required this.files, required this.label, required this.created, this.owner = ''});

  factory OutboxJob.fromJson(Map<String, dynamic> json) => OutboxJob(
        id: '${json['id']}',
        kind: '${json['kind']}',
        path: '${json['path']}',
        fields: Map<String, String>.from((json['fields'] as Map?)?.map((k, v) => MapEntry('$k', '$v')) ?? const {}),
        files: [for (final f in (json['files'] as List? ?? const [])) if (f is Map) Map<String, String>.from(f.map((k, v) => MapEntry('$k', '$v')))],
        label: '${json['label'] ?? ''}',
        created: DateTime.tryParse('${json['created']}') ?? DateTime.now(),
        owner: '${json['owner'] ?? ''}',
      );

  final String id;

  /// message | report
  final String kind;
  final String path;
  final Map<String, String> fields;

  /// [{field, path, name}] — копії файлів у теці застосунку.
  final List<Map<String, String>> files;
  final String label;
  final DateTime created;

  /// Відбиток акаунта: з черги йде лише від того, хто писав.
  final String owner;

  Map<String, dynamic> toJson() => {'id': id, 'kind': kind, 'path': path, 'fields': fields, 'files': files, 'label': label, 'created': created.toIso8601String(), 'owner': owner};
}

class Outbox extends ChangeNotifier {
  Outbox._();
  static final instance = Outbox._();

  static const _key = 'gc_outbox_v1';

  final List<OutboxJob> jobs = [];
  Api? _api;
  SharedPreferences? _prefs;
  Timer? _timer;
  StreamSubscription<List<ConnectivityResult>>? _net;
  bool _flushing = false;

  /// Що відповів сервер на відкладене (показує оболонка): «Звіт надіслано», «не прийнято: …».
  final results = ValueNotifier<String?>(null);

  Iterable<OutboxJob> of(String kind, [String? path]) => jobs.where((j) => j.kind == kind && (path == null || j.path == path));

  Future<void> attach(Api api, SharedPreferences prefs, {bool listen = true}) async {
    _api = api;
    _prefs = prefs;
    jobs
      ..clear()
      ..addAll(_load(prefs));
    notifyListeners();
    if (!listen) return;
    Api.online.addListener(_onOnline);
    _timer ??= Timer.periodic(const Duration(seconds: 30), (_) => _tick());
    try {
      _net ??= Connectivity().onConnectivityChanged.listen((r) {
        if (!r.contains(ConnectivityResult.none)) unawaited(flush());
      });
    } catch (_) {}
    unawaited(flush());
  }

  static List<OutboxJob> _load(SharedPreferences prefs) {
    try {
      final raw = jsonDecode(prefs.getString(_key) ?? '[]');
      return [for (final j in raw as List) if (j is Map) OutboxJob.fromJson(Map<String, dynamic>.from(j))];
    } catch (_) {
      return [];
    }
  }

  Future<void> _store() async => _prefs?.setString(_key, jsonEncode([for (final j in jobs) j.toJson()]));

  /// Покласти в чергу з фонового процесу (відповідь зі шторки без мережі): застосунок підхопить її при наступному запуску.
  static Future<void> enqueueStored(SharedPreferences prefs, {required String token, required String path, required Map<String, String> fields, String label = ''}) async {
    await prefs.reload();
    final stored = _load(prefs);
    final id = '${DateTime.now().microsecondsSinceEpoch}';
    stored.add(OutboxJob(id: id, kind: 'message', path: path, fields: fields, files: const [], label: label, created: DateTime.now(), owner: OfflineCache.fingerprint(token)));
    await prefs.setString(_key, jsonEncode([for (final j in stored) j.toJson()]));
    // Якщо застосунок відкритий — його черга теж знає про нове.
    if (instance._prefs != null) {
      instance.jobs
        ..clear()
        ..addAll(stored);
      instance.notifyListeners();
    }
  }

  void _onOnline() {
    if (Api.online.value) {
      _wake?.cancel();
      _wake = null;
      unawaited(flush());
    } else if (Api.updating) {
      // Оновлення сайту триває секунди: питаємо частіше, ніж без мережі.
      _wake ??= Timer.periodic(const Duration(seconds: 4), (_) async {
        if (!await Api.awake()) return;
        Api.updating = false;
        Api.online.value = true;
      });
    }
  }

  Timer? _wake;

  /// Без мережі раз на 30 с пробуємо: є черга — відправляємо, нема — легкий запит, щоб помітити зв’язок.
  Future<void> _tick() async {
    if (Api.online.value && jobs.isEmpty) return;
    if (jobs.isNotEmpty) {
      await flush();
      return;
    }
    try {
      await _api?.get('/api/v1/me');
    } catch (_) {}
  }

  /// Покласти в чергу. Файли копіюються, бо тимчасові знімки камери можуть зникнути.
  Future<OutboxJob> add({required String kind, required String path, required Map<String, String> fields, List<({String field, String path, String name})> files = const [], String label = ''}) async {
    final id = '${DateTime.now().microsecondsSinceEpoch}';
    // Сервер міг зберегти запис до обриву зв’язку: той самий ключ не дасть йому створити дубль.
    fields = {'client_key': clientKey(), ...fields};
    final kept = <Map<String, String>>[];
    for (final (i, f) in files.indexed) {
      kept.add({'field': f.field, 'path': await _keep(f.path, '$id-$i-${f.name}'), 'name': f.name});
    }
    final job = OutboxJob(id: id, kind: kind, path: path, fields: fields, files: kept, label: label, created: DateTime.now(), owner: OfflineCache.owner);
    jobs.add(job);
    await _store();
    notifyListeners();
    return job;
  }

  static Future<String> _keep(String source, String name) async {
    try {
      final base = OfflineCache.dir ?? Directory('${(await getApplicationSupportDirectory()).path}/offline');
      final dir = Directory('${base.path}/outbox');
      if (!dir.existsSync()) dir.createSync(recursive: true);
      return (await File(source).copy('${dir.path}/${name.replaceAll(RegExp(r'[^\w.-]'), '_')}')).path;
    } catch (_) {
      return source;
    }
  }

  /// Тимчасова відмова: повторити той самий запис пізніше. Решта (4xx) — остаточна.
  static bool waits(ApiException e) => e.status == null || e.status! >= 500 || const {401, 408, 425, 429}.contains(e.status);

  /// Ключ одного надсилання; повтор із ним сервер віддає першою відповіддю (middleware `once`).
  static String clientKey() {
    final random = Random.secure();
    return [for (var i = 0; i < 16; i++) random.nextInt(256).toRadixString(16).padLeft(2, '0')].join();
  }

  Future<void> remove(OutboxJob job) async {
    jobs.removeWhere((j) => j.id == job.id);
    for (final f in job.files) {
      try {
        if (f['path']!.contains('/outbox/')) File(f['path']!).deleteSync();
      } catch (_) {}
    }
    await _store();
    notifyListeners();
  }

  /// Відправити все по черзі. Немає зв’язку — зупиняємось і чекаємо; сервер відмовив — прибираємо й кажемо чому.
  Future<int> flush() async {
    final api = _api;
    if (api == null || _flushing || jobs.isEmpty) return 0;
    _flushing = true;
    var sent = 0;
    try {
      for (final job in [...jobs]) {
        if (job.owner.isNotEmpty && job.owner != OfflineCache.owner) continue;
        try {
          final parts = <http.MultipartFile>[
            for (final f in job.files)
              if (File(f['path']!).existsSync()) await http.MultipartFile.fromPath(f['field']!, f['path']!, filename: f['name']),
          ];
          final result = await api.upload(job.path, job.fields, parts);
          sent++;
          await remove(job);
          if (job.kind == 'report') results.value = text(result['message']) ?? tr('Звіт із черги надіслано.');
        } on ApiException catch (e) {
          // Без мережі, сервер оновлюється чи просить зачекати — лишаємо в черзі, а не губимо написане.
          if (waits(e)) break;
          await remove(job);
          results.value = tr('Не надіслано «{what}»: {why}', {'what': job.label.isEmpty ? tr('з черги') : job.label, 'why': e.message});
        }
      }
      if (sent > 0 && jobs.isEmpty && results.value == null) results.value = tr('Усе з черги надіслано.');
    } finally {
      _flushing = false;
    }
    return sent;
  }

  /// Вихід з акаунта: його черга зникає разом із ним.
  Future<void> dropOwner(String owner) async {
    for (final job in [...jobs.where((j) => j.owner == owner)]) {
      await remove(job);
    }
  }

  @visibleForTesting
  void reset() {
    jobs.clear();
    _api = null;
    _prefs = null;
  }
}

/// Пігулка під шапкою: немає мережі — «показуємо збережене», у черзі N; результати черги — тостом.
class OfflinePill extends StatefulWidget {
  const OfflinePill({super.key});

  @override
  State<OfflinePill> createState() => _OfflinePillState();
}

class _OfflinePillState extends SafeState<OfflinePill> {
  @override
  void initState() {
    super.initState();
    Outbox.instance.results.addListener(_onResult);
  }

  @override
  void dispose() {
    Outbox.instance.results.removeListener(_onResult);
    super.dispose();
  }

  void _onResult() {
    final message = Outbox.instance.results.value;
    if (message == null || !mounted) return;
    Outbox.instance.results.value = null;
    toast(context, message);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([Api.online, Outbox.instance]),
      builder: (context, _) {
        final offline = !Api.online.value;
        final queued = Outbox.instance.jobs.length;
        if (!offline && queued == 0) return const SizedBox.shrink();
        final label = offline && Api.updating
            ? (queued > 0 ? tr('Сайт оновлюється · у черзі {n}', {'n': queued}) : tr('Сайт оновлюється · кілька секунд'))
            : offline
            ? (queued > 0 ? tr('Без мережі · у черзі {n}', {'n': queued}) : tr('Без мережі · показуємо збережене'))
            : tr('Надсилаємо з черги: {n}', {'n': queued});
        return Semantics(
          liveRegion: true,
          child: GestureDetector(
            onTap: () => unawaited(Outbox.instance.flush()),
            child: GlassSurface(
              floating: true,
              radius: 24,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(offline && Api.updating ? Icons.autorenew_rounded : offline ? Icons.cloud_off_rounded : Icons.cloud_upload_outlined, size: 15, color: fg),
                const SizedBox(width: 6),
                Text(label, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: fg)),
              ]),
            ),
          ),
        );
      },
    );
  }
}

/// Повідомлення бесіди, що чекають мережі: видно в самій розмові, можна надіслати зараз або скасувати.
class QueuedMessages extends StatelessWidget {
  const QueuedMessages({required this.path, super.key});
  final String path;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Outbox.instance,
      builder: (context, _) {
        final jobs = Outbox.instance.of('message', path).toList();
        if (jobs.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.fromLTRB(10, 6, 10, 2),
          child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (final job in jobs)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Semantics(
                  label: tr('Очікує мережі: {text}', {'text': job.label}),
                  child: GlassSurface(
                    radius: 14,
                    padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.schedule_rounded, size: 15, color: muted),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                          Text(job.label, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(13.5)),
                          Text(job.files.isEmpty ? tr('Очікує мережі') : tr('Очікує мережі · вкладень: {n}', {'n': job.files.length}), style: body(11, color: muted)),
                        ]),
                      ),
                      IconButton(
                        tooltip: tr('Надіслати зараз'),
                        visualDensity: VisualDensity.compact,
                        onPressed: () => unawaited(Outbox.instance.flush()),
                        icon: Icon(Icons.refresh_rounded, size: 18, color: primary),
                      ),
                      IconButton(
                        tooltip: tr('Скасувати'),
                        visualDensity: VisualDensity.compact,
                        onPressed: () => unawaited(Outbox.instance.remove(job)),
                        icon: Icon(Icons.close_rounded, size: 18, color: muted),
                      ),
                    ]),
                  ),
                ),
              ),
          ]),
        );
      },
    );
  }
}

/// «О 4:00 сайт оновиться»: з'являється за 15 хвилин до оновлення, зникає за хвилину до нього.
class UpdateNoticePill extends StatefulWidget {
  const UpdateNoticePill({super.key});

  static const _show = Duration(minutes: 15), _hide = Duration(minutes: 1);

  /// Чи показувати зараз і коли перевірити знову (null — більше не треба).
  static ({bool on, Duration? next}) at(int? seconds, DateTime now) {
    if (seconds == null) return (on: false, next: null);
    final left = DateTime.fromMillisecondsSinceEpoch(seconds * 1000).difference(now);
    if (left <= _hide) return (on: false, next: null);
    return left <= _show ? (on: true, next: left - _hide) : (on: false, next: left - _show);
  }

  @override
  State<UpdateNoticePill> createState() => _UpdateNoticePillState();
}

class _UpdateNoticePillState extends SafeState<UpdateNoticePill> {
  Timer? _timer;
  bool _on = false;

  @override
  void initState() {
    super.initState();
    Api.updateAt.addListener(_check);
    _check();
  }

  @override
  void dispose() {
    Api.updateAt.removeListener(_check);
    _timer?.cancel();
    super.dispose();
  }

  void _check() {
    _timer?.cancel();
    final (:on, :next) = UpdateNoticePill.at(Api.updateAt.value, DateTime.now());
    if (next != null) _timer = Timer(next + const Duration(milliseconds: 200), _check);
    if (on != _on) setState(() => _on = on);
  }

  @override
  Widget build(BuildContext context) {
    final at = Api.updateAt.value;
    if (!_on || at == null) return const SizedBox.shrink();
    final time = DateTime.fromMillisecondsSinceEpoch(at * 1000);
    return Semantics(
      liveRegion: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
        child: GlassSurface(
          floating: true,
          radius: 18,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.autorenew_rounded, size: 17, color: fg),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                tr('О {time} сайт оновиться: перерва кілька секунд. Збережіть, що пишете.', {'time': '${time.hour}:${'${time.minute}'.padLeft(2, '0')}'}),
                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: fg),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
