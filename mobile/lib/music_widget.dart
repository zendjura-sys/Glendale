import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_cache_manager/flutter_cache_manager.dart';
import 'package:home_widget/home_widget.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'i18n.dart';
import 'platform.dart';
import 'widgets.dart';
import 'state.dart';

/// Віджети «Музика» на головному екрані телефона (MusicWidgetProvider.kt) і пам’ять плеєра для них.
///
/// Перемальовуються лише тоді, коли змінився трек, пауза чи зірочка. Останню чергу тримаємо на телефоні, тож
/// «Продовжити» працює й із закритим застосунком: Android піднімає плеєр і передає сюди команду.
class MusicWidget {
  MusicWidget._(this.player, this.session);

  static const _channel = MethodChannel('gamecon/music-widget');
  static const _providers = ['MusicWidgetProvider', 'MusicWideWidgetProvider'];
  static const lastKey = 'music.last';

  final TrackPlayer player;
  final Session session;
  String? _drawn;
  String? _kept;

  static MusicWidget? instance;

  static void attach(TrackPlayer player, Session session) {
    if (!isAndroid) return;
    final widget = instance = MusicWidget._(player, session);
    session.logoutHooks.add(clear);
    player.addListener(widget._changed);
    player.engine.playingStream.listen((_) => widget._changed());
    _channel.setMethodCallHandler((call) => widget._run(call.method));
  }

  /// Команда з віджета. Відповідь — щойно музика справді пішла: доти систему тримає MusicWidgetService.
  Future<void> _run(String action) async {
    if (action == 'like') return _like();
    final cold = player.current == null;
    if (cold && !restore(player, session.prefs)) return;
    if (action == 'prev' && !cold) {
      unawaited(player.prev());
    } else if (action == 'next') {
      unawaited(player.next());
    } else {
      unawaited(player.toggle(forcePlay: cold));
    }
    if (cold) await player.engine.playingStream.firstWhere((on) => on).timeout(const Duration(seconds: 15), onTimeout: () => false);
  }

  Future<void> _like() async {
    final track = player.current ?? (restore(player, session.prefs) ? player.current : null);
    final id = track?.id;
    if (track == null || id == null) return;
    try {
      final on = await _star(session.api, id, track.favorite);
      player.markTrack(id, favorite: on);
    } catch (_) {
      // Без мережі зірочка лишається, як була.
    }
  }

  static Future<bool> _star(Api api, int id, bool on) async {
    final path = Api.site('/music/tracks/$id/favorite');
    return (on ? await api.delete(path) : await api.post(path))['favorite'] == true;
  }

  /// Зірочка з віджета, коли застосунок закрито (фоновий обробник familyWidgetBackground).
  static Future<void> likeInBackground(Api? api, SharedPreferences prefs) async {
    final last = _last(prefs);
    if (api == null || last == null) return;
    final track = last.queue[last.index];
    final id = track['id'];
    if (id is! int) return;
    track['favorite'] = await _star(api, id, track['favorite'] == true);
    await prefs.setString(lastKey, jsonEncode({'queue': last.queue, 'index': last.index, 'at': last.at}));
    await _save({'mw_like': track['favorite'] == true ? '1' : '0'});
  }

  void _changed() {
    final track = player.current;
    if (track == null || session.token == null) return;
    final playing = player.engine.playing;
    // Місце в черзі пам’ятаємо на початку треку й на паузі, а не щосекунди.
    final keep = '${track.key}|$playing|${player.queue.length}|${track.favorite}';
    if (keep != _kept) {
      _kept = keep;
      _remember();
    }
    final mark = '${track.key}|${track.title}|${track.artist}|${track.cover}|$playing|${track.favorite}';
    if (mark == _drawn) return;
    _drawn = mark;
    unawaited(_draw(track, playing, mark));
  }

  Future<void> _draw(QueueTrack track, bool playing, String mark) async {
    String? cover;
    if (track.cover case final url?) {
      try {
        cover = (await DefaultCacheManager().getSingleFile(url)).path;
      } catch (_) {}
    }
    // Поки обкладинка вантажилася, трек могли перемкнути.
    if (mark != _drawn) return;
    await _save({
      'mw_title': track.title,
      'mw_artist': track.live ? tr('Радіо') : track.artist,
      'mw_playing': playing ? '1' : '0',
      'mw_like': track.id == null || track.live ? '' : (track.favorite ? '1' : '0'),
      'mw_resume': tr('Продовжити'),
      'mw_cover': cover ?? '',
    }).catchError((_) {});
  }

  static Future<void> _save(Map<String, String> values) async {
    for (final entry in values.entries) {
      await HomeWidget.saveWidgetData<String>(entry.key, entry.value);
    }
    for (final name in _providers) {
      await HomeWidget.updateWidget(qualifiedAndroidName: 'online.gamecon.gamecon.$name');
    }
  }

  void _remember() {
    // Вистачить п’ятдесяти треків навколо поточного.
    final from = (player.index - 5).clamp(0, player.queue.length);
    final part = player.queue.skip(from).take(50).toList();
    unawaited(session.prefs.setString(lastKey, jsonEncode({
      'queue': [for (final t in part) t.toCard()],
      'index': player.index - from,
      'at': player.current!.live ? 0 : player.position.inMilliseconds,
    })));
  }

  static ({List<Map<String, dynamic>> queue, int index, int at})? _last(SharedPreferences prefs) {
    try {
      final saved = Map<String, dynamic>.from(jsonDecode(prefs.getString(lastKey) ?? '') as Map);
      final queue = maps(saved['queue']);
      final index = intOf(saved['index']);
      return index < 0 || index >= queue.length ? null : (queue: queue, index: index, at: intOf(saved['at']));
    } catch (_) {
      return null;
    }
  }

  /// Остання черга з телефона — на паузі, з того самого місця. Нічого не слухали — false.
  static bool restore(TrackPlayer player, SharedPreferences prefs) {
    if (player.current != null) return true;
    final last = _last(prefs);
    if (last == null) return false;
    player.restore(last.queue, last.index, Duration(milliseconds: last.at));
    return player.current != null;
  }

  /// Вихід з акаунта: чужої музики на головному екрані не лишаємо.
  static Future<void> clear() async {
    instance?._drawn = null;
    instance?._kept = null;
    await instance?.session.prefs.remove(lastKey);
    await _save({'mw_title': '', 'mw_artist': '', 'mw_playing': '0', 'mw_like': '', 'mw_cover': ''});
  }
}
