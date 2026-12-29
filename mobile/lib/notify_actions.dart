import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'live_cards.dart';
import 'media_pick.dart';
import 'shade_groups.dart';
import 'state.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';

/// Канали звуків за категоріями: звук кожного людина може змінити й у системних налаштуваннях Android.
final notifyChannels = {
  'game': AndroidNotificationChannel('notify_game', tr('Друг у грі й паті'), description: tr('Друг почав грати, паті, ігровий вечір'), importance: Importance.high),
  'family': AndroidNotificationChannel('notify_family', tr('Сім’я'), description: tr('Події, зміни й звіти сім’ї'), importance: Importance.high),
  'call': AndroidNotificationChannel('notify_call', tr('Пропущені дзвінки'), description: tr('Пропущені й нагадування про дзвінки'), importance: Importance.high),
};

/// Назви звуків сповіщень — однакові в налаштуваннях і в меню чату.
Map<String, String> get soundNames => {'off': tr('Без звуку'), 'soft': tr('Дзвіночок'), 'pixel': tr('8-біт'), 'arcade': tr('Монетка'), 'drop': tr('Крапля')};

/// Канал «Свого звуку для чату»: один на звук, а не на чат. З’являється, лише коли звук комусь призначили.
AndroidNotificationChannel? chatSoundChannel(Object? sound) {
  final key = text(sound);
  final name = key == 'off' ? null : soundNames[key];
  if (name == null) return null;
  return AndroidNotificationChannel(
    'chat_$key',
    tr('Чати: {name}', {'name': name}),
    description: tr('Чати, яким ви призначили цей звук'),
    importance: Importance.high,
    sound: RawResourceAndroidNotificationSound('chat_$key'),
  );
}

/// Свій звук чату на всіх пристроях. Повертає вибране («default» — як для всіх) або null.
Future<String?> pickChatSound(BuildContext context, int conversation, {String? current}) async {
  final session = AppScope.read(context).session;
  var chosen = current ?? 'default';
  String? saved;
  await showGcSheet<void>(
    context,
    title: tr('Звук чату'),
    subtitle: tr('Діє на всіх ваших пристроях. Натисніть, щоб почути.'),
    builder: (sheet) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
      child: StatefulBuilder(
        builder: (context, set) => SheetActions(children: [
          for (final e in {'default': tr('Як для всіх'), ...soundNames}.entries)
            SheetAction(
              icon: e.key == chosen ? LucideIcons.circleCheckBig : (e.key == 'off' ? LucideIcons.volumeX : LucideIcons.volume2),
              label: e.value,
              onTap: () async {
                final before = chosen;
                set(() => chosen = e.key);
                unawaited(NotifySounds.play({'notify_sound': e.key == 'default' ? mapOf(session.me?['prefs'])['notify_sound'] : e.key}, null, force: true));
                if (await attempt(sheet, () => session.api.put(Api.site('/messages/$conversation/sound'), {'sound': e.key}))) {
                  saved = e.key;
                } else if (context.mounted) {
                  set(() => chosen = before);
                }
              },
            ),
        ]),
      ),
    ),
  );
  return saved;
}

/// Сповіщення з кнопками дій: «Відповісти» (з полем вводу), «Піду», «Підмінити».
/// Android сам переносить такі кнопки й поле відповіді на годинник Wear OS.
class ActionNotifications {
  ActionNotifications(this.local);
  final FlutterLocalNotificationsPlugin local;

  static int idFor(Map<String, dynamic> data) => 'act-${data['tag'] ?? data['id'] ?? data['url']}'.hashCode & 0x7fffffff;

  static List<Map<String, dynamic>> actionsOf(Map<String, dynamic> data) {
    try {
      final raw = data['actions'];
      return maps(raw is String ? jsonDecode(raw) : raw);
    } catch (_) {
      return const [];
    }
  }

  Future<void> incoming(Map<String, dynamic> data, {bool silent = false}) async {
    final actions = actionsOf(data);
    final channel = notifyChannels[text(data['sound'])];
    final group = ShadeGroups.of(data);
    await local.show(
      id: idFor(data),
      title: text(data['title']) ?? 'GameCon',
      body: text(data['body']),
      payload: jsonEncode({'url': text(data['url']), 'id': text(data['id']), 'tag': text(data['tag']), 'shade': text(data['shade']), 'actions': actions}),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel?.id ?? 'activity',
          channel?.name ?? tr('Сповіщення'),
          channelDescription: channel?.description,
          importance: Importance.high,
          priority: Priority.high,
          icon: 'ic_notification',
          color: primary,
          silent: silent,
          tag: text(data['tag']),
          groupKey: group,
          groupAlertBehavior: GroupAlertBehavior.children,
          visibility: NotificationVisibility.private,
          styleInformation: BigTextStyleInformation(text(data['body']) ?? ''),
          actions: [
            for (final a in actions)
              AndroidNotificationAction(
                'gc:${text(a['key'])}',
                tr(text(a['label']) ?? ''),
                showsUserInterface: a['method'] == 'OPEN',
                inputs: a['input'] != null ? [AndroidNotificationActionInput(label: tr('Ваша відповідь…'))] : const [],
              ),
          ],
        ),
      ),
    );
    await ShadeGroups.sum(local, group, shown: text(data['tag']) ?? '${idFor(data)}');
  }

  /// Натиснули кнопку в шторці чи на годиннику. Повертає true, якщо це була наша дія.
  Future<bool> act(NotificationResponse response) async {
    final id = response.actionId;
    if (id == null || !id.startsWith('gc:')) return false;
    final Map<String, dynamic> payload;
    try {
      payload = Map<String, dynamic>.from(jsonDecode(response.payload ?? '{}') as Map);
    } catch (_) {
      return true;
    }
    final action = maps(payload['actions']).where((a) => 'gc:${a['key']}' == id).firstOrNull;
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final token = prefs.getString('token');
    // «Увійти»: не запит, а перехід — далі адресу відкриє звичайний дотик до сповіщення.
    if (action != null && text(action['method']) == 'OPEN') return false;
    if (action == null || token == null) return true;
    final input = text(action['input']);
    final reply = response.input?.trim() ?? '';
    if (input != null && reply.isEmpty) return true;
    final body = {...mapOf(action['body']), ?input: reply};
    var done = tr(text(action['done']) ?? 'Готово.');
    try {
      final api = Api(() => token);
      final path = Api.site(text(action['path']) ?? '/');
      await switch (text(action['method'])) {
        'PATCH' => api.patch(path, body),
        'PUT' => api.put(path, body),
        'DELETE' => api.delete(path, body),
        _ => api.post(path, body),
      };
      final notice = text(payload['id']);
      if (notice != null) unawaited(api.post('/api/v1/notifications/$notice/read').catchError((_) => <String, dynamic>{}));
    } catch (e) {
      done = tr('Не вдалося: {error}', {'error': '$e'});
    }
    // Жива картка зміни після «Закінчив» більше не потрібна.
    if (payload['id'] == 'live-shift') await local.cancel(id: LiveCards.shiftId);
    // Підтвердження на місці сповіщення — тихо, щоб видно було й на годиннику.
    await local.show(
      id: idFor(payload),
      title: 'GameCon',
      body: done,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails('activity', 'GameCon', tag: text(payload['tag']), importance: Importance.low, priority: Priority.low, icon: 'ic_notification', timeoutAfter: 6000, silent: true),
      ),
    );
    await ShadeGroups.sum(local, ShadeGroups.of(payload), gone: text(payload['tag']) ?? '${idFor(payload)}');
    return true;
  }
}

/// Звуки сповіщень у застосунку: ті самі мелодії, що й на сайті (синтез у WAV), і свій файл людини.
class NotifySounds {
  static final _player = AudioPlayer();
  static final _cache = <String, String>{};
  static DateTime _last = DateTime(2000);

  static const _patterns = <String, List<(double, double?, double, double, String, double)>>{
    // (частота, до частоти, початок, довжина, хвиля, гучність) — як `resources/js/lib/sounds.ts`.
    'soft': [(880, null, 0, 0.16, 'sine', 0.18), (1318.5, null, 0.11, 0.28, 'sine', 0.15)],
    'pixel': [(1046.5, null, 0, 0.07, 'square', 0.06), (1318.5, null, 0.07, 0.07, 'square', 0.06), (1568, null, 0.14, 0.12, 'square', 0.06)],
    'arcade': [(987.8, null, 0, 0.08, 'square', 0.06), (1318.5, null, 0.08, 0.32, 'square', 0.06)],
    'drop': [(1200, 380, 0, 0.22, 'sine', 0.2)],
  };

  /// Яким звуком грати категорію (null — мовчати, 'custom' — свій файл).
  static String? choose(Map<String, dynamic> prefs, String? category) {
    final chosen = category == null ? null : text(mapOf(prefs['notify_sounds'])[category]);
    final sound = chosen == null || chosen == 'default' ? (text(prefs['notify_sound']) ?? 'soft') : chosen;
    return sound == 'off' ? null : sound;
  }

  static Future<void> play(Map<String, dynamic> prefs, String? category, {bool force = false}) async {
    final sound = choose(prefs, category);
    if (sound == null) return;
    final now = DateTime.now();
    if (!force && now.difference(_last).inMilliseconds < 1500) return;
    _last = now;
    try {
      if (sound == 'custom') {
        final url = text(prefs['notify_sound_file']);
        if (url == null) return;
        await _player.setUrl(url);
      } else {
        await _player.setFilePath(await _file(sound));
      }
      await _player.seek(Duration.zero);
      unawaited(_player.play());
    } catch (_) {
      // Без звуку — не біда.
    }
  }

  static Future<String> _file(String sound) async {
    final cached = _cache[sound];
    if (cached != null && File(cached).existsSync()) return cached;
    final dir = await getTemporaryDirectory();
    final file = File('${dir.path}/notify_$sound.wav');
    await file.writeAsBytes(wav(_patterns[sound] ?? _patterns['soft']!));
    return _cache[sound] = file.path;
  }

  /// Мелодія з нот у 16-бітний моно WAV (22 050 Гц).
  static Uint8List wav(List<(double, double?, double, double, String, double)> notes) {
    const rate = 22050;
    final length = notes.map((n) => n.$3 + n.$4).reduce(math.max) + 0.05;
    final samples = Float64List((length * rate).ceil());
    for (final (f, to, at, len, wave, vol) in notes) {
      final start = (at * rate).round();
      final count = (len * rate).round();
      var phase = 0.0;
      for (var i = 0; i < count && start + i < samples.length; i++) {
        final t = i / count;
        final freq = to == null ? f : f * math.pow(to / f, t);
        phase += 2 * math.pi * freq / rate;
        final env = math.min(1.0, i / (0.015 * rate)) * math.pow(0.0001 / vol, t).toDouble();
        final s = wave == 'square' ? (math.sin(phase) >= 0 ? 1.0 : -1.0) : math.sin(phase);
        samples[start + i] += s * vol * env * 2.5;
      }
    }
    final data = ByteData(44 + samples.length * 2);
    void str(int o, String s) => s.codeUnits.asMap().forEach((i, c) => data.setUint8(o + i, c));
    str(0, 'RIFF');
    data.setUint32(4, 36 + samples.length * 2, Endian.little);
    str(8, 'WAVEfmt ');
    data.setUint32(16, 16, Endian.little);
    data.setUint16(20, 1, Endian.little);
    data.setUint16(22, 1, Endian.little);
    data.setUint32(24, rate, Endian.little);
    data.setUint32(28, rate * 2, Endian.little);
    data.setUint16(32, 2, Endian.little);
    data.setUint16(34, 16, Endian.little);
    str(36, 'data');
    data.setUint32(40, samples.length * 2, Endian.little);
    for (var i = 0; i < samples.length; i++) {
      data.setInt16(44 + i * 2, (samples[i].clamp(-1.0, 1.0) * 32767).round(), Endian.little);
    }
    return data.buffer.asUint8List();
  }
}

/// Налаштування: свій звук для «Друг у грі», «Сім’я», «Дзвінки» і свій файл.
class CategorySoundsCard extends StatefulWidget {
  const CategorySoundsCard({super.key});

  @override
  State<CategorySoundsCard> createState() => _CategorySoundsCardState();
}

class _CategorySoundsCardState extends SafeState<CategorySoundsCard> {
  bool busy = false;

  Future<void> _save(Future<Map<String, dynamic>> Function() call) async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    if (await attempt(context, call)) await session.refreshMe();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final api = session.api;
    final prefs = mapOf(session.me?['prefs']);
    final current = mapOf(prefs['notify_sounds']);
    final file = text(prefs['notify_sound_file']);
    final labels = {'default': tr('Як усі'), 'off': tr('Без звуку'), 'soft': tr('М’який'), 'pixel': tr('Піксель'), 'arcade': tr('Аркада'), 'drop': tr('Крапля'), if (file != null) 'custom': tr('Свій файл')};
    final rows = [('game', LucideIcons.gamepad2, tr('Друг у грі, паті, ігровий вечір')), ('family', LucideIcons.users, tr('Сім’я: події, зміни, звіти')), ('call', LucideIcons.phone, tr('Дзвінки й пропущені'))];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 10),
      Text(tr('Звук за категоріями'), style: body(13, color: muted)),
      for (final (key, icon, label) in rows)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Row(children: [
            Icon(icon, size: 16, color: muted),
            const SizedBox(width: 8),
            Expanded(child: Text(label, style: body(13.5))),
            GlassDropdown<String>(
              value: labels.containsKey(text(current[key])) ? text(current[key]) : 'default', expand: false,
            items: [for (final e in labels.entries) DropdownMenuItem(value: e.key, child: Text(e.value, style: body(13)))],
              onChanged: busy
                  ? null
                  : (v) async {
                      if (v == null) return;
                      await _save(() => api.patch(Api.site('/settings/notify-sounds'), {key: v}));
                      unawaited(NotifySounds.play(mapOf(session.me?['prefs']), key, force: true));
                    },
            ),
          ]),
        ),
      const SizedBox(height: 6),
      Wrap(spacing: 8, children: [
        TextButton.icon(
          onPressed: busy
              ? null
              : () async {
                  final picked = await MediaPick.files(type: FileType.custom, allowedExtensions: ['mp3', 'ogg', 'wav', 'm4a']);
                  final path = picked.firstOrNull?.path;
                  if (path == null) return;
                  if (await File(path).length() > 300 * 1024) {
                    if (context.mounted) toast(context, tr('Файл завеликий: до 300 КБ.'));
                    return;
                  }
                  await _save(() async => api.upload(Api.site('/settings/notify-sound-file'), {}, [await http.MultipartFile.fromPath('file', path)]));
                },
          icon: const Icon(LucideIcons.upload, size: 16),
          label: Text(file == null ? tr('Завантажити свій звук') : tr('Замінити свій звук')),
        ),
        if (file != null)
          TextButton.icon(
            onPressed: busy ? null : () => _save(() => api.delete(Api.site('/settings/notify-sound-file'))),
            icon: const Icon(LucideIcons.trash2, size: 16),
            label: Text(tr('Прибрати')),
          ),
      ]),
    ]);
  }
}
