import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'connect.dart';
import 'core/widgets/notched_card.dart';
import 'downloads.dart';
import 'full_player.dart';
import 'i18n.dart';
import 'music.dart';
import 'music_ui.dart';
import 'offline_music.dart';
import 'player_view.dart' show TrackCover;
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';

// Розділ «Музика» як на сайті (music-layout + pages/music/*):
// глобальна шапка й острів застосунку; розділи — пігулками зверху в контенті (`MusicNav`).

class MusicHub extends StatelessWidget {
  const MusicHub({this.tab = 'home', super.key});
  final String tab;

  /// Старі вкладки сайту (?tab=…) і шляхи `/music/new` тощо → вкладка розділу.
  static String tabFor(String? value) => switch (value) {
        'new' || 'discover' => 'new',
        'radio' => 'radio',
        'library' || 'mine' || 'playlists' || 'spotify' => 'library',
        _ => 'home',
      };

  @override
  Widget build(BuildContext context) {
    final page = switch (tab) {
      'new' => const _NewTab(),
      'radio' => const _RadioTab(),
      'library' => const _LibraryTab(),
      _ => const _HomeTab(),
    };
    // Без інтернету розділ показує завантажене на телефон (плеєр грає з файлів).
    return ValueListenableBuilder<bool>(
      valueListenable: Api.online,
      builder: (context, online, child) => online || Downloads.instance == null ? child! : const DownloadsScreen(offline: true),
      child: page,
    );
  }
}

/// Завантаження сторінки розділу з мосту сайту.
Widget _remote(BuildContext context, String path, Widget Function(Map<String, dynamic> data, Future<void> Function() reload) builder) {
  return Remote(id: skeletonPath(path), like: SkeletonLike.shelves, load: () => AppScope.read(context).session.api.get(Api.site(path)), builder: builder);
}

// ───────────────────────── Головна ─────────────────────────

/// «Доброго ранку, Тоні» — за місцевим часом людини (ті самі ключі, що на сайті).
String musicGreeting(Map<String, dynamic> me, [DateTime? now]) {
  final name = text(me['first_name']) ?? text(me['name']) ?? text(me['username']) ?? '';
  final hour = (now ?? DateTime.now()).hour;
  if (hour >= 5 && hour < 12) return tr('Доброго ранку, {name}', {'name': name});
  if (hour >= 12 && hour < 18) return tr('Добрий день, {name}', {'name': name});
  if (hour >= 18 && hour < 23) return tr('Добрий вечір, {name}', {'name': name});
  return tr('Доброї ночі, {name}', {'name': name});
}

class _HomeTab extends StatelessWidget {
  const _HomeTab();

  @override
  Widget build(BuildContext context) {
    return _remote(context, '/music/home', (data, reload) {
      final home = mapOf(data['home']);
      final picks = maps(home['top_picks']);
      final recent = maps(home['recently_played']);
      final mixes = maps(home['made_for_you']);
      final replay = mapOf(home['replay']);
      final replayTracks = maps(replay['tracks']);
      final friends = maps(home['friends']);
      final stations = maps(home['stations']);
      final wide = MediaQuery.sizeOf(context).width;
      return MusicList(onRefresh: reload, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 0),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('Музика'), style: display(24)),
              Text(musicGreeting(AppScope.of(context).session.me ?? const {}), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: soft)),
            ])),
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: ink),
              onPressed: () => context.go('/music/library'),
              icon: const Icon(LucideIcons.library, size: 17),
              label: Text(tr('Медіатека')),
            ),
          ]),
        ),
        MusicNowPlaying(player: AppScope.read(context).player),
        if (recent.isNotEmpty)
          _RecentSongs(tracks: recent)
        else
          Padding(
            padding: const EdgeInsets.fromLTRB(gutter, 24, gutter, 0),
            child: Glass(
              padding: const EdgeInsets.all(18),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('Почни слухати'), style: body(16, weight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text(tr('Тут з’являться нещодавно прослухані треки, а мікси й станції підлаштуються під ваш смак.'), style: body(13.5, color: muted)),
              ]),
            ),
          ),
        if (picks.isNotEmpty) ...[
          SectionHeader(tr('Найкраще для вас')),
          Shelf(children: [for (final item in picks) _TopPick(item: item, width: (wide * 0.43).clamp(148.0, 232.0))]),
        ],
        if (mixes.isNotEmpty) ...[
          SectionHeader(tr('Створено для вас'), subtitle: tr('Оновлюється щопонеділка')),
          Shelf(children: [for (final mix in mixes) MixTile(mix: mix)]),
        ],
        if (replayTracks.isNotEmpty) ...[
          SectionHeader(tr('Replay {year}', {'year': replay['year']}), subtitle: tr('Ваші найчастіші пісні року'), onMore: () => context.push('/music/replay')),
          SongColumns(tracks: replayTracks, ranked: true),
        ],
        if (friends.isNotEmpty) ...[
          SectionHeader(tr('Друзі слухають')),
          Shelf(children: [
            for (final f in friends)
              Builder(builder: (context) {
                final user = mapOf(f['user']);
                final track = mapOf(f['track']);
                final name = text(user['first_name']) ?? text(user['name']) ?? '';
                return TrackTile(
                  tracks: [track],
                  index: 0,
                  // «Слухати разом» — з того місця, де зараз друг.
                  startAt: (f['position'] as num?)?.toInt(),
                  from: PlayFrom(tr('Разом з {name}', {'name': name}), '/${text(user['username']) ?? ''}'),
                  subtitle: '$name · ${text(track['artist']) ?? ''}',
                  badge: Container(
                    decoration: BoxDecoration(shape: BoxShape.circle),
                    child: Avatar(url: text(user['avatar_url']), name: name.isEmpty ? '?' : name, size: 30),
                  ),
                );
              }),
          ]),
        ],
        if (stations.isNotEmpty) ...[
          SectionHeader(tr('Станції для вас'), onMore: () => context.go('/music/radio')),
          Shelf(children: [for (final s in stations) StationTile(station: s)]),
        ],
      ]);
    });
  }
}

/// Велика картка «Найкраще для вас»: підпис над нею й обкладинка 4:5.
class _TopPick extends StatelessWidget {
  const _TopPick({required this.item, required this.width});
  final Map<String, dynamic> item;
  final double width;

  @override
  Widget build(BuildContext context) {
    final station = text(item['kind']) == 'station';
    final (title, subtitle) = station ? stationTitle(item) : mixTitle(text(item['key']));
    final colors = [for (final c in (item['colors'] as List? ?? const [])) hexColor(c, primary)];
    return SizedBox(
      width: width,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(station ? tr('Ваша станція') : tr('Створено для вас'), style: body(12.5, color: muted, weight: FontWeight.w500)),
        const SizedBox(height: 6),
        GestureDetector(
          onTap: () => station ? startStation(context, text(item['key']) ?? 'me', label: title) : openMusic(context, text(item['href'])),
          child: MixArt(colors: colors.isEmpty ? [primary] : colors, covers: station ? stationCovers(context, item) : coversOf(item['covers']), label: title, footnote: subtitle, aspect: 1, icon: station ? LucideIcons.radio : null),
        ),
      ]),
    );
  }
}

// ───────────────────────── Нове ─────────────────────────

class _NewTab extends StatelessWidget {
  const _NewTab();

  @override
  Widget build(BuildContext context) {
    return _remote(context, '/music/new', (raw, reload) {
      final data = mapOf(raw['data']);
      final featured = maps(data['featured']);
      final latest = maps(data['latest_songs']);
      final albums = maps(data['new_albums']);
      final charts = maps(data['chart_cards']);
      final moods = maps(data['moods']);
      final genres = maps(data['genres']);
      final empty = featured.isEmpty && latest.isEmpty && albums.isEmpty && charts.isEmpty;
      return MusicList(onRefresh: reload, children: [
        LargeTitle(tr('Нове')),
        if (empty) MusicEmpty(icon: LucideIcons.sparkles, title: tr('Тут поки тихо'), text: tr('Щойно на GameCon з’являться треки, тут будуть новинки й чарти.')),
        if (featured.isNotEmpty) Shelf(children: [for (final p in featured) PlaylistTile(playlist: p, width: tileWidth(context) * 1.5)]),
        if (latest.isNotEmpty) ...[
          SectionHeader(tr('Нові пісні')),
          SongColumns(tracks: latest),
        ],
        if (albums.isNotEmpty) ...[
          SectionHeader(tr('Нові альбоми')),
          Shelf(children: [for (final a in albums) AlbumTile(album: a)]),
        ],
        if (charts.isNotEmpty) ...[
          SectionHeader(tr('Чарти'), subtitle: tr('Найбільше слухачів за тиждень'), onMore: () => context.push('/music/charts')),
          SongColumns(tracks: charts, ranked: true),
        ],
        for (final mood in moods) ...[
          SectionHeader(text(mood['category']) ?? ''),
          Shelf(children: [for (final p in maps(mood['playlists'])) PlaylistTile(playlist: p)]),
        ],
        if (genres.isNotEmpty) ...[
          SectionHeader(tr('Жанри')),
          TileGrid(children: [for (var i = 0; i < genres.length; i++) GenreTile(genre: genres[i], index: i)]),
        ],
      ]);
    });
  }
}

// ───────────────────────── Радіо ─────────────────────────

class _RadioTab extends StatelessWidget {
  const _RadioTab();

  @override
  Widget build(BuildContext context) {
    return _remote(context, '/music/radio', (raw, reload) {
      final data = mapOf(raw['data']);
      final mine = mapOf(data['my_station']);
      final live = maps(data['live']);
      final byGenre = maps(data['by_genre']);
      final genres = maps(data['genre_stations']);
      final groups = maps(data['group_stations']);
      final friends = mapOf(data['friends_station']);
      final width = MediaQuery.sizeOf(context).width - gutter * 2;
      return MusicList(onRefresh: reload, children: [
        LargeTitle(tr('Радіо')),
        // «Слухати разом»: радіо й треки GameCon синхронно з групою чи друзями.
        LinkRow(icon: LucideIcons.headphones, label: tr('Кімнати «Слухати разом»'), onTap: () => context.push('/music/rooms')),
        if (mine.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 0),
            child: GestureDetector(
              onTap: () => startStation(context, 'me'),
              child: Builder(builder: (context) {
                final (title, subtitle) = stationTitle(mine);
                final colors = [for (final c in (mine['colors'] as List? ?? const [])) hexColor(c, primary)];
                return MixArt(colors: colors.isEmpty ? [primary] : colors, covers: stationCovers(context, mine), label: title, footnote: subtitle, icon: LucideIcons.radio, aspect: width > 500 ? 3 : 16 / 9);
              }),
            ),
          ),
        if (live.isNotEmpty) ...[
          SectionHeader(tr('Прямий ефір'), subtitle: tr('Інтернет-радіостанції')),
          Shelf(children: [for (var i = 0; i < live.length; i++) TrackTile(tracks: live, index: i)]),
        ],
        for (final group in byGenre)
          if (maps(group['stations']).length > 1) ...[
            SectionHeader(text(group['genre']) ?? ''),
            Builder(builder: (context) {
              final stations = maps(group['stations']);
              return Shelf(children: [for (var i = 0; i < stations.length; i++) TrackTile(tracks: stations, index: i)]);
            }),
          ],
        if (friends.isNotEmpty) ...[
          SectionHeader(
            tr('Радіо друзів'),
            subtitle: intOf(friends['listening']) > 0 ? tr('Зараз слухають друзів: {n}', {'n': intOf(friends['listening'])}) : tr('Що друзі слухали нещодавно'),
          ),
          Shelf(children: [StationTile(station: friends)]),
        ],
        if (groups.isNotEmpty) ...[
          SectionHeader(tr('Станції ваших груп'), subtitle: tr('Що слухають у ваших сім’ях, кланах і спільнотах')),
          Shelf(children: [for (final s in groups) StationTile(station: s)]),
        ],
        if (genres.isNotEmpty) ...[
          SectionHeader(tr('Станції за жанрами'), subtitle: tr('Нескінченний потік треків GameCon')),
          Shelf(children: [for (final s in genres) StationTile(station: s)]),
        ],
        if (live.isEmpty && genres.isEmpty) MusicEmpty(icon: LucideIcons.radio, title: tr('Станцій поки немає'), text: tr('Увімкніть свою станцію — вона підбирає музику за тим, що ви слухаєте.')),
      ]);
    });
  }
}

// ───────────────────────── Медіатека ─────────────────────────

/// Розділи медіатеки: ключ → назва й іконка (як на сайті).
(String, IconData) librarySection(String key) => switch (key) {
      'playlists' => (tr('Плейлисти'), LucideIcons.listMusic),
      'artists' => (tr('Виконавці'), LucideIcons.micVocal),
      'albums' => (tr('Альбоми'), LucideIcons.disc3),
      'songs' => (tr('Пісні'), LucideIcons.music),
      'favorites' => (tr('Улюблене'), LucideIcons.star),
      'genres' => (tr('Жанри'), LucideIcons.guitar),
      _ => ('Spotify', LucideIcons.audioLines),
    };

class _LibraryTab extends StatelessWidget {
  const _LibraryTab();

  @override
  Widget build(BuildContext context) {
    return _remote(context, '/music/library', (raw, reload) {
      final data = mapOf(raw['data']);
      final counts = mapOf(data['counts']);
      final recent = maps(data['recently_added']);
      final sections = [for (final s in (raw['sections'] as List? ?? const ['playlists', 'artists', 'albums', 'songs', 'favorites', 'genres', 'spotify'])) '$s'];
      return MusicList(onRefresh: reload, children: [
        LargeTitle(tr('Медіатека'), actions: [
          RoundIcon(icon: LucideIcons.listPlus, tooltip: tr('Новий плейлист'), onTap: () async {
            final id = await editPlaylist(context);
            if (id != null && id > 0 && context.mounted) {
              await context.push('/music/playlists/$id');
              await reload();
            }
          }),
          const SizedBox(width: 8),
          RoundIcon(icon: LucideIcons.upload, tooltip: tr('Завантажити трек'), onTap: () async {
            if (await uploadTrack(context)) await reload();
          }),
          const SizedBox(width: 8),
          RoundIcon(icon: LucideIcons.slidersHorizontal, tooltip: tr('Змінити'), onTap: () async {
            if (await _editSections(context, sections)) await reload();
          }),
        ]),
        const SizedBox(height: 8),
        if (Downloads.instance != null)
          ListenableBuilder(
            listenable: Downloads.instance!,
            builder: (context, _) => LinkRow(
              icon: LucideIcons.arrowDownToLine,
              label: tr('Завантажене'),
              count: Downloads.instance!.tracks.isEmpty ? null : Downloads.instance!.tracks.length,
              onTap: () => context.push('/music/downloads'),
            ),
          ),
        for (final key in sections)
          Builder(builder: (context) {
            final (label, icon) = librarySection(key);
            return LinkRow(icon: icon, label: label, count: counts[key] == null ? null : intOf(counts[key]), onTap: () async {
              await context.push('/music/library/$key');
              await reload();
            });
          }),
        if (recent.isNotEmpty) ...[
          SectionHeader(tr('Нещодавно додане')),
          TileGrid(children: [for (final item in recent) _RecentTile(item: item)]),
        ] else
          MusicEmpty(icon: LucideIcons.library, title: tr('Медіатека порожня'), text: tr('Додавайте пісні через меню «⋯» або завантажте свої треки.')),
      ]);
    });
  }

  /// «Змінити»: які розділи видно в медіатеці (зберігається в акаунті, як на сайті).
  Future<bool> _editSections(BuildContext context, List<String> visible) async {
    final picked = {...visible};
    final ok = await showGcSheet<bool>(
      context,
      title: tr('Розділи медіатеки'),
      builder: (sheet) => StatefulBuilder(
        builder: (context, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            for (final key in const ['playlists', 'artists', 'albums', 'songs', 'favorites', 'genres', 'spotify'])
              CheckboxListTile(
                value: picked.contains(key),
                activeColor: primary,
                title: Text(librarySection(key).$1, style: body(15)),
                secondary: Icon(librarySection(key).$2, color: accent),
                onChanged: (on) => setSheet(() => on == true ? picked.add(key) : picked.remove(key)),
              ),
            const SizedBox(height: 8),
            PrimaryButton(label: tr('Готово'), onPressed: () => Navigator.pop(sheet, true)),
          ]),
        ),
      ),
    );
    if (ok != true || !context.mounted) return false;
    return attempt(context, () => AppScope.read(context).session.api.post(Api.site('/music/library/sections'), {'sections': picked.toList()}));
  }
}

/// «Нещодавно додане»: альбом, пісня без альбому чи плейлист.
class _RecentTile extends StatelessWidget {
  const _RecentTile({required this.item});
  final Map<String, dynamic> item;

  @override
  Widget build(BuildContext context) {
    final kind = text(item['kind']);
    if (kind == 'playlist') return PlaylistTile(playlist: mapOf(item['playlist']));
    if (kind == 'track') return TrackTile(tracks: [mapOf(item['track'])], index: 0);
    return Tile(
      onTap: () => openMusic(context, text(item['href'])),
      art: Artwork(url: text(item['cover_url']), seed: '${item['subtitle']}|${item['title']}', icon: LucideIcons.disc3),
      title: text(item['title']) ?? '',
      subtitle: text(item['subtitle']),
    );
  }
}

class _RecentSongs extends StatefulWidget {
  const _RecentSongs({required this.tracks});
  final List<Map<String, dynamic>> tracks;

  @override
  State<_RecentSongs> createState() => _RecentSongsState();
}

class _RecentSongsState extends SafeState<_RecentSongs> {
  bool expanded = false;

  @override
  Widget build(BuildContext context) {
    final tracks = widget.tracks;
    final count = expanded || tracks.length <= 4 ? tracks.length : 4;
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(gutter, 14, gutter, 4),
        child: Row(children: [
          Expanded(child: Text(tr('Нещодавно прослухане'), style: display(18))),
          if (tracks.length > 4)
            TextButton.icon(
              key: const ValueKey('music-history-toggle'),
              style: TextButton.styleFrom(foregroundColor: soft),
              onPressed: () => setState(() => expanded = !expanded),
              icon: Icon(expanded ? LucideIcons.chevronUp : LucideIcons.chevronDown, size: 16),
              label: Text(expanded ? tr('Згорнути') : tr('Ще')),
            ),
        ]),
      ),
      for (var i = 0; i < count; i++)
        SongRow(tracks: tracks, index: i, showDuration: true),
    ]);
  }
}

/// Керування спільною чергою, включно з відтворенням у фоні.
/// «Продовжити слухати»: де людина зупинилася минулого разу на будь-якому пристрої.
class ContinueListening extends StatelessWidget {
  const ContinueListening({required this.connect, super.key});
  final GameConnect? connect;

  @override
  Widget build(BuildContext context) {
    final connect = this.connect;
    if (connect == null) return const SizedBox.shrink();
    return ListenableBuilder(
      listenable: connect,
      builder: (context, _) {
        final queue = maps(connect.saved?['queue']);
        final at = intOf(connect.saved?['index']);
        if (at < 0 || at >= queue.length) return const SizedBox.shrink();
        final track = queue[at];
        return Padding(
          padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 0),
          child: Glass(
            padding: const EdgeInsets.fromLTRB(12, 10, 6, 10),
            child: Row(children: [
              TrackCover(url: absolute(track['cover_url']), seed: text(track['title']) ?? '', size: 52, radius: 12),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('Продовжити слухати'), style: body(12.5, color: soft)),
                Text(text(track['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w700)),
                Text(text(track['artist']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: soft)),
              ])),
              IconButton.filled(tooltip: tr('Відтворити'), onPressed: connect.playSaved, icon: const Icon(LucideIcons.play, size: 20)),
              IconButton(tooltip: tr('Прибрати'), onPressed: connect.forgetSaved, icon: Icon(LucideIcons.x, size: 18, color: soft)),
            ]),
          ),
        );
      },
    );
  }
}

class MusicNowPlaying extends StatelessWidget {
  const MusicNowPlaying({required this.player, super.key});
  final TrackPlayer player;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: player,
    builder: (context, _) {
      final track = player.current;
      if (track == null) return ContinueListening(connect: GameConnect.instance);
      final total = player.duration.inSeconds > 0 ? player.duration.inSeconds : track.seconds;
      return Padding(
        padding: const EdgeInsets.fromLTRB(gutter, 12, gutter, 0),
        child: NotchedCard(
          gap: 8,
          headerGap: 4,
          badge: NotchBadge(
            track.live ? 'LIVE' : '${player.index + 1} / ${player.queue.length}',
            icon: track.live ? LucideIcons.radio : LucideIcons.listMusic,
          ),
          title: InkWell(
            onTap: () => showFullPlayer(context, player),
            child: LayoutBuilder(builder: (context, box) => Row(children: [
              if (box.maxWidth >= 150) ...[
                ClipRRect(
                  borderRadius: BorderRadius.circular(14),
                  child: SizedBox.square(dimension: 72, child: track.cover == null
                    ? Image.asset('assets/brand/lobby.webp', fit: BoxFit.cover, alignment: Alignment.centerRight)
                    : NetImage(track.cover)),
                ),
                const SizedBox(width: 10),
              ],
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(track.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(16, weight: FontWeight.w800)),
                Text(track.artist, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(13, color: soft)),
              ])),
            ])),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (!track.live && total > 0)
              _SongProgress(key: ValueKey(track.key), player: player, total: total),
            Wrap(alignment: WrapAlignment.spaceEvenly, crossAxisAlignment: WrapCrossAlignment.center, children: [
              if (!track.live)
                IconButton(
                  tooltip: tr('Перемішати'),
                  isSelected: player.shuffle,
                  color: player.shuffle ? accent : soft,
                  onPressed: player.toggleShuffle,
                  icon: const Icon(LucideIcons.shuffle, size: 18),
                ),
              IconButton(tooltip: tr('Попередній'), onPressed: player.prev, icon: const Icon(LucideIcons.skipBack, size: 19)),
              IconButton.filled(
                tooltip: player.playing ? tr('Пауза') : tr('Відтворити'),
                onPressed: () => player.toggle(),
                icon: Icon(player.playing ? LucideIcons.pause : LucideIcons.play, size: 20),
              ),
              IconButton(tooltip: tr('Наступний'), onPressed: () => player.next(), icon: const Icon(LucideIcons.skipForward, size: 19)),
              if (!track.live)
                IconButton(
                  tooltip: tr('Повтор'),
                  isSelected: player.repeatMode != 'off',
                  color: player.repeatMode == 'off' ? soft : accent,
                  onPressed: player.toggleRepeat,
                  icon: Icon(player.repeat ? LucideIcons.repeat1 : LucideIcons.repeat, size: 18),
                ),
            ]),
          ]),
        ),
      );
    },
  );
}

class _SongProgress extends StatefulWidget {
  const _SongProgress({required this.player, required this.total, super.key});
  final TrackPlayer player;
  final int total;

  @override
  State<_SongProgress> createState() => _SongProgressState();
}

class _SongProgressState extends SafeState<_SongProgress> {
  double? drag;

  @override
  Widget build(BuildContext context) {
    final max = widget.total.toDouble();
    final value = (drag ?? widget.player.position.inMilliseconds / 1000).clamp(0.0, max);
    return Row(children: [
      Text(duration(value.toInt()), style: body(11, color: soft)),
      Expanded(child: ControlLabel(tr('Позиція відтворення'), child: Slider(
        value: value,
        max: max,
        activeColor: accent,
        inactiveColor: line,
        semanticFormatterCallback: (v) => duration(v.toInt()),
        onChanged: (v) => setState(() => drag = v),
        onChangeEnd: (v) {
          setState(() => drag = null);
          widget.player.seek(Duration(milliseconds: (v * 1000).round()));
        },
      ))),
      Text(duration(widget.total), style: body(11, color: soft)),
    ]);
  }
}
