import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'skeletons.dart';
import 'state.dart';
import 'theme.dart';
import 'voice_note.dart';
import 'widgets.dart';

/// Група 10 «Профіль і соціальне»: рядок статусу, голосовий статус, анонімні питання, хронологія,
/// картки гравців, аватар у стилі гри, значок для Discord/Steam, вітрина й спільні добірки.
/// Усе через міст `/api/v1/site/...` — ті самі шляхи, що й на сайті.

final _socialCache = <String, Future<Map<String, dynamic>>>{};

Future<Map<String, dynamic>> loadProfileSocial(Api api, String username, {bool fresh = false}) {
  if (fresh) _socialCache.remove(username);
  return _socialCache.putIfAbsent(username, () async {
    try {
      return mapOf(await api.get(Api.site('/u/$username/social')));
    } catch (e) {
      _socialCache.remove(username);
      rethrow;
    }
  });
}

const _kindIcon = {'live': LucideIcons.radio, 'playing': LucideIcons.gamepad2, 'watching': LucideIcons.film, 'listening': LucideIcons.headphones};

/// Єдиний рядок статусу + «засновник» + голосовий статус. «Граю» профіль показує сам.
class ProfileSocialStrip extends StatelessWidget {
  const ProfileSocialStrip({required this.username, super.key});
  final String username;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return FutureBuilder<Map<String, dynamic>>(
      future: loadProfileSocial(api, username),
      builder: (context, snap) {
        final data = snap.data;
        if (data == null) return const SizedBox.shrink();
        final items = [
          for (final i in maps(mapOf(data['status'])['items']))
            if (i['kind'] != 'playing') i,
        ];
        final voice = data['voice'] is Map ? mapOf(data['voice']) : null;
        if (items.isEmpty && data['founder'] != true && voice == null) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Wrap(
            spacing: 6,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              for (final item in items) StatusChip(item: item),
              if (data['founder'] == true) Pill(label: tr('Засновник'), icon: LucideIcons.crown, color: const Color(0xFFFFD27A)),
              if (voice != null) VoiceStatusChip(url: text(voice['url']) ?? '', seconds: intOf(voice['seconds'])),
            ],
          ),
        );
      },
    );
  }
}

class StatusChip extends StatelessWidget {
  const StatusChip({required this.item, super.key});
  final Map<String, dynamic> item;

  @override
  Widget build(BuildContext context) {
    final action = item['action'] is Map ? mapOf(item['action']) : null;
    final live = item['kind'] == 'live';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: live ? const Color(0x33F43F5E) : raised,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: live ? const Color(0x55F43F5E) : line),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(_kindIcon[item['kind']] ?? LucideIcons.circle, size: 14, color: muted),
          const SizedBox(width: 6),
          Text(tr(text(item['sub']) ?? ''), style: body(12, color: faint)),
          const SizedBox(width: 5),
          Flexible(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 180),
              child: Text(
                text(item['label']) ?? '',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: body(12, color: ink),
              ),
            ),
          ),
          if (action != null) ...[
            const SizedBox(width: 6),
            GestureDetector(
              onTap: () => _open(context, text(action['href']) ?? ''),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(6)),
                child: Text(
                  tr(text(action['label']) ?? ''),
                  style: body(11.5, color: Colors.white, weight: FontWeight.w600),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Посилання сайту → екран застосунку (go_router), зовнішні — у браузері.
void _open(BuildContext context, String href) {
  if (href.isEmpty) return;
  final uri = Uri.tryParse(href);
  if (uri == null) return;
  final root = Uri.tryParse(Api.root);
  if (uri.hasScheme && uri.host != root?.host) {
    unawaited(launchUrl(uri, mode: LaunchMode.externalApplication));
    return;
  }
  context.push(uri.path + (uri.hasQuery ? '?${uri.query}' : ''));
}

class VoiceStatusChip extends StatefulWidget {
  const VoiceStatusChip({required this.url, required this.seconds, super.key});
  final String url;
  final int seconds;

  @override
  State<VoiceStatusChip> createState() => _VoiceStatusChipState();
}

class _VoiceStatusChipState extends State<VoiceStatusChip> {
  final _player = AudioPlayer();
  bool playing = false;

  @override
  void initState() {
    super.initState();
    _player.playerStateStream.listen((s) {
      if (s.processingState == ProcessingState.completed && mounted) setState(() => playing = false);
    });
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    if (playing) {
      await _player.pause();
      setState(() => playing = false);
      return;
    }
    setState(() => playing = true);
    try {
      await _player.setUrl(widget.url);
      await _player.seek(Duration.zero);
      unawaited(_player.play());
    } catch (_) {
      if (mounted) setState(() => playing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: tr('Голосовий статус'),
      child: GestureDetector(
        onTap: _toggle,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: accent.withValues(alpha: 0.18),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: accent.withValues(alpha: 0.4)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(playing ? LucideIcons.pause : LucideIcons.play, size: 14, color: ink),
              const SizedBox(width: 5),
              Icon(LucideIcons.mic, size: 14, color: muted),
              const SizedBox(width: 5),
              Text('${tr('Голосовий статус')} · ${widget.seconds}${tr('с')}', style: body(12, color: ink)),
            ],
          ),
        ),
      ),
    );
  }
}

const rarityColors = {
  'common': [Color(0xFF64748B), Color(0xFF1E293B)],
  'rare': [Color(0xFF0EA5E9), Color(0xFF312E81)],
  'epic': [Color(0xFFD946EF), Color(0xFF4C1D95)],
  'legend': [Color(0xFFF59E0B), Color(0xFF7C2D12)],
};

const rarityLabels = {'common': 'Звичайна', 'rare': 'Рідкісна', 'epic': 'Епічна', 'legend': 'Легендарна'};

class PlayerCardTile extends StatelessWidget {
  const PlayerCardTile({required this.card, this.onTap, super.key});
  final Map<String, dynamic> card;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final player = mapOf(card['player']);
    final colors = rarityColors[card['rarity']] ?? rarityColors['common']!;
    final avatar = text(player['avatar_url']);
    return GestureDetector(
      onTap: onTap,
      child: AspectRatio(
        aspectRatio: 3 / 4,
        child: Container(
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: colors),
            border: Border.all(color: colors.first.withValues(alpha: 0.6)),
          ),
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (avatar != null)
                Opacity(
                  opacity: 0.7,
                  child: Image.network(avatar, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink()),
                ),
              Positioned(left: 6, top: 6, child: _tag('${intOf(card['level'])}')),
              if (intOf(card['count']) > 1) Positioned(right: 6, top: 6, child: _tag('×${intOf(card['count'])}')),
              Positioned(
                left: 6,
                right: 6,
                bottom: 6,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
                  decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.55), borderRadius: BorderRadius.circular(6)),
                  child: Text(
                    text(player['name']) ?? '',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: body(11, color: Colors.white, weight: FontWeight.w600),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tag(String label) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
    decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.5), borderRadius: BorderRadius.circular(4)),
    child: Text(
      label,
      style: body(10, color: Colors.white, weight: FontWeight.w700),
    ),
  );
}

/// Блоки вітрини на сторінці людини: картки, анонімні питання, хронологія.
class ProfileSocialBlocks extends StatefulWidget {
  const ProfileSocialBlocks({required this.username, required this.isSelf, super.key});
  final String username;
  final bool isSelf;

  @override
  State<ProfileSocialBlocks> createState() => _ProfileSocialBlocksState();
}

class _ProfileSocialBlocksState extends State<ProfileSocialBlocks> {
  final ask = TextEditingController();
  bool sending = false;
  int years = 1;

  @override
  void dispose() {
    ask.dispose();
    super.dispose();
  }

  Future<void> _ask() async {
    if (ask.text.trim().length < 3 || sending) return;
    setState(() => sending = true);
    try {
      await AppScope.read(context).session.api.post(Api.site('/u/${widget.username}/questions'), {'body': ask.text.trim()});
      ask.clear();
      if (mounted) toast(context, tr('Питання надіслано анонімно.'));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).session.api;
    return FutureBuilder<Map<String, dynamic>>(
      future: loadProfileSocial(api, widget.username),
      builder: (context, snap) {
        final data = snap.data;
        if (data == null) return const SizedBox.shrink();
        final cards = data['cards'] is List ? maps(data['cards']) : null;
        final questions = data['questions'] is Map ? mapOf(data['questions']) : null;
        final answered = questions == null ? const <Map<String, dynamic>>[] : maps(questions['answered']);
        final timeline = data['timeline'] is List ? maps(data['timeline']) : const <Map<String, dynamic>>[];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (cards != null && (cards.isNotEmpty || widget.isSelf)) ...[
              const SizedBox(height: 12),
              Glass(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(child: CardTitle(tr('Картки гравців'), icon: LucideIcons.layers)),
                        if (widget.isSelf)
                          TextButton(
                            onPressed: () => showPlayerCardsAlbum(context),
                            child: Text(
                              tr('Альбом'),
                              style: body(13, color: accent, weight: FontWeight.w600),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    if (cards.isEmpty)
                      Text(tr('Картки друзів і топ-гравців випадають за активність: записи й коментарі.'), style: body(12.5, color: muted))
                    else
                      GridView.count(
                        crossAxisCount: 3,
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        mainAxisSpacing: 8,
                        crossAxisSpacing: 8,
                        childAspectRatio: 3 / 4,
                        children: [for (final c in cards) PlayerCardTile(card: c)],
                      ),
                  ],
                ),
              ),
            ],
            if (questions != null && (questions['open'] == true || answered.isNotEmpty || widget.isSelf)) ...[
              const SizedBox(height: 12),
              Glass(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(child: CardTitle(tr('Анонімні питання'), icon: LucideIcons.messageCircleQuestion)),
                        if (widget.isSelf)
                          TextButton(
                            onPressed: () => showQuestionsInbox(context),
                            child: Text(
                              tr('Відповісти'),
                              style: body(13, color: accent, weight: FontWeight.w600),
                            ),
                          ),
                      ],
                    ),
                    if (!widget.isSelf && questions['open'] == true) ...[
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: GcField(controller: ask, label: tr('Спитай анонімно…')),
                          ),
                          const SizedBox(width: 8),
                          PrimaryButton(label: tr('Спитати'), expand: false, compact: true, busy: sending, onPressed: _ask),
                        ],
                      ),
                    ],
                    const SizedBox(height: 8),
                    if (answered.isEmpty)
                      Text(widget.isSelf && questions['open'] != true ? tr('Увімкни питання в налаштуваннях «Статус і вітрина».') : tr('Ще немає відповідей.'), style: body(12.5, color: muted))
                    else
                      for (final q in answered.take(4))
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(text(q['body']) ?? '', style: body(13, color: muted)),
                              const SizedBox(height: 2),
                              Text(text(q['answer']) ?? '', style: body(14, color: ink)),
                            ],
                          ),
                        ),
                  ],
                ),
              ),
            ],
            if (timeline.isNotEmpty) ...[
              const SizedBox(height: 12),
              Glass(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    CardTitle(tr('Хронологія'), icon: LucideIcons.history),
                    const SizedBox(height: 8),
                    for (final year in timeline.take(years)) ...[
                      Text('${intOf(year['year'])}', style: display(18)),
                      const SizedBox(height: 4),
                      for (final e in maps(year['events']).take(8))
                        Padding(
                          padding: const EdgeInsets.only(left: 10, bottom: 5),
                          child: Text('${text(e['label']) ?? ''}${intOf(e['hours']) > 0 ? ' · ${intOf(e['hours'])} ${tr('год')}' : ''}', style: body(13, color: soft)),
                        ),
                      const SizedBox(height: 6),
                    ],
                    if (timeline.length > years)
                      Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton(
                          onPressed: () => setState(() => years += 2),
                          child: Text(tr('Раніше'), style: body(13, color: accent)),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ],
        );
      },
    );
  }
}

/// Альбом карток: нова картка за активність, сезони, пропозиції обміну.
Future<void> showPlayerCardsAlbum(BuildContext context) {
  return showGcSheet(context, title: tr('Альбом карток гравців'), subtitle: tr('Нова картка — за кожні 2 записи чи коментарі, до 3 на день. Купити не можна.'), builder: (_) => const _Album());
}

class _Album extends StatefulWidget {
  const _Album();

  @override
  State<_Album> createState() => _AlbumState();
}

class _AlbumState extends State<_Album> {
  Map<String, dynamic>? album;
  bool busy = false;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final data = mapOf(await api.get(Api.site('/player-cards')));
      if (mounted) setState(() => album = data);
    } catch (_) {}
  }

  Future<void> _pull() async {
    setState(() => busy = true);
    try {
      final r = mapOf(await api.post(Api.site('/player-cards/pull'), {}));
      final card = mapOf(r['card']);
      if (mounted) toast(context, '${tr(rarityLabels[card['rarity']] ?? '')}: ${text(mapOf(card['player'])['name']) ?? ''}');
      await _load();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _settle(int id, bool accept) async {
    final data = mapOf(await api.post(Api.site('/player-cards/trades/$id'), {'accept': accept}));
    if (mounted) setState(() => album = data);
  }

  @override
  Widget build(BuildContext context) {
    final a = album;
    if (a == null) {
      return const Padding(
        padding: EdgeInsets.all(24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    final quota = mapOf(a['quota']);
    final available = intOf(quota['available']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        PrimaryButton(
          label: available > 0
              ? '${tr('Відкрити картку')} ($available)'
              : intOf(quota['next_in']) > 0
              ? '${tr('Ще дій до картки')}: ${intOf(quota['next_in'])}'
              : tr('На сьогодні все — до завтра'),
          icon: LucideIcons.sparkles,
          busy: busy,
          onPressed: available > 0 ? _pull : null,
        ),
        for (final t in maps(a['trades'])) ...[
          const SizedBox(height: 12),
          Glass(
            child: Row(
              children: [
                SizedBox(width: 56, child: PlayerCardTile(card: mapOf(t['give']))),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Icon(LucideIcons.arrowLeftRight, size: 16, color: muted),
                ),
                SizedBox(width: 56, child: PlayerCardTile(card: mapOf(t['want']))),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(text(mapOf(t['from'])['name']) ?? '', style: body(13, color: soft)),
                ),
                IconButton(
                  tooltip: tr('Обміняти'),
                  onPressed: () => _settle(intOf(t['id']), true),
                  icon: Icon(LucideIcons.check, color: accent),
                ),
                IconButton(
                  tooltip: tr('Ні'),
                  onPressed: () => _settle(intOf(t['id']), false),
                  icon: Icon(LucideIcons.x, color: muted),
                ),
              ],
            ),
          ),
        ],
        for (final s in maps(a['seasons'])) ...[
          const SizedBox(height: 14),
          Text('${tr('Сезон')} ${text(s['season']) ?? ''}', style: body(14, weight: FontWeight.w700)),
          const SizedBox(height: 8),
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 3 / 4,
            children: [for (final c in maps(s['cards'])) PlayerCardTile(card: c)],
          ),
        ],
        if (intOf(a['total']) == 0) ...[const SizedBox(height: 14), Text(tr('Альбом поки порожній.'), style: body(13, color: muted))],
      ],
    );
  }
}

/// Вхідні анонімні питання: відповідь іде карткою в стрічку.
Future<void> showQuestionsInbox(BuildContext context) {
  return showGcSheet(context, title: tr('Анонімні питання'), subtitle: tr('Хто питав, не бачить ніхто. Відповідь з’явиться карткою у твоїй стрічці.'), builder: (_) => const _Inbox());
}

class _Inbox extends StatefulWidget {
  const _Inbox();

  @override
  State<_Inbox> createState() => _InboxState();
}

class _InboxState extends State<_Inbox> {
  List<Map<String, dynamic>>? list;
  final answers = <int, TextEditingController>{};

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = mapOf(await api.get(Api.site('/profile/questions')));
        if (mounted) setState(() => list = maps(data['questions']));
      } catch (_) {
        if (mounted) setState(() => list = []);
      }
    });
  }

  @override
  void dispose() {
    for (final c in answers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _answer(int id) async {
    try {
      await api.post(Api.site('/profile/questions/$id/answer'), {'answer': answers[id]?.text.trim() ?? ''});
      if (!mounted) return;
      setState(() => list!.removeWhere((q) => intOf(q['id']) == id));
      toast(context, tr('Відповідь у стрічці'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _reject(int id) async {
    await api.post(Api.site('/profile/questions/$id/reject'), {});
    if (mounted) setState(() => list!.removeWhere((q) => intOf(q['id']) == id));
  }

  @override
  Widget build(BuildContext context) {
    final l = list;
    if (l == null) {
      return const Padding(
        padding: EdgeInsets.all(24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (l.isEmpty) return Text(tr('Нових питань немає.'), style: body(13, color: muted));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final q in l) ...[
          Glass(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(text(q['body']) ?? '', style: body(14.5, weight: FontWeight.w600)),
                const SizedBox(height: 8),
                GcField(controller: answers.putIfAbsent(intOf(q['id']), TextEditingController.new), label: tr('Відповідь…'), maxLines: 3, minLines: 1),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    GhostButton(label: tr('Відхилити'), expand: false, compact: true, onPressed: () => _reject(intOf(q['id']))),
                    const SizedBox(width: 8),
                    PrimaryButton(label: tr('Відповісти'), expand: false, compact: true, onPressed: () => _answer(intOf(q['id']))),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }
}

const _blockLabels = {
  'status': 'Рядок статусу',
  'voice': 'Голосовий статус',
  'cards': 'Картки гравців',
  'timeline': 'Хронологія',
  'questions': 'Анонімні питання',
  'setup': 'Мій сетап',
  'ids': 'Ігрові ID',
  'collections': 'Спільні добірки',
};

const _privacyLabels = {'everyone': 'Усі', 'friends': 'Друзі', 'close': 'Близькі'};

const _styleLabels = {'pixel': 'Піксель-арт', 'neon': 'Неон', 'noir': 'Нуар', 'fantasy': 'Фентезі', 'anime': 'Аніме'};

/// Налаштування → «Статус і вітрина»: те саме, що на сайті, згруповано картками.
class SocialSettingsScreen extends StatefulWidget {
  const SocialSettingsScreen({super.key});

  @override
  State<SocialSettingsScreen> createState() => _SocialSettingsScreenState();
}

class _SocialSettingsScreenState extends State<SocialSettingsScreen> {
  Map<String, dynamic>? data;
  List<String> blocks = [];
  Map<String, String> privacy = {};
  String style = 'pixel';
  final description = TextEditingController();
  Map<String, dynamic>? avatar;
  bool busy = false;
  final _recorder = VoiceRecorder();
  Timer? _stop;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _stop?.cancel();
    _recorder.dispose();
    description.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = mapOf(await api.get(Api.site('/settings/social')));
      final showcase = mapOf(d['showcase']);
      if (!mounted) return;
      setState(() {
        data = d;
        blocks = [for (final b in (showcase['blocks'] as List? ?? const [])) '$b'];
        privacy = {for (final e in mapOf(showcase['privacy']).entries) e.key: '${e.value}'};
        final offer = d['avatarOffer'] is Map ? mapOf(d['avatarOffer']) : null;
        if (offer != null) avatar = {'path': offer['path'], 'url': '${Api.root}/storage/${offer['path']}'};
      });
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _pref(String key, bool value) async {
    setState(
      () =>
          data![key == 'questions_open'
                  ? 'questionsOpen'
                  : key == 'show_watching'
                  ? 'showWatching'
                  : 'showListening'] =
              value,
    );
    try {
      await api.patch(Api.site('/settings/social'), {key: value});
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _record() async {
    if (_recorder.active) return _finish();
    if (!await _recorder.start()) {
      if (mounted) toast(context, tr('Немає доступу до мікрофона'));
      return;
    }
    final max = intOf(data?['maxVoice']) > 0 ? intOf(data?['maxVoice']) : 10;
    _stop = Timer(Duration(seconds: max), _finish);
    setState(() {});
  }

  Future<void> _finish() async {
    _stop?.cancel();
    final note = await _recorder.finish();
    if (note == null || !mounted) return;
    try {
      final r = await api.upload(Api.site('/profile/voice-status'), {'seconds': '${note.seconds.clamp(1, 10)}'}, [await http.MultipartFile.fromPath('audio', note.path)]);
      if (mounted) setState(() => data!['voice'] = r);
      if (mounted) toast(context, tr('Голосовий статус збережено'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _deleteVoice() async {
    await api.delete(Api.site('/profile/voice-status'));
    if (mounted) setState(() => data!['voice'] = null);
  }

  Future<void> _saveShowcase() async {
    try {
      await api.put(Api.site('/profile/showcase'), {'blocks': blocks, 'privacy': privacy});
      if (mounted) toast(context, tr('Вітрину збережено'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _makeAvatar({bool photo = false}) async {
    final file = photo ? await MediaPick.image(maxWidth: 1024, imageQuality: 90) : null;
    if (photo && file == null) return;
    if (!photo && description.text.trim().isEmpty) return;
    setState(() => busy = true);
    try {
      final r = await api.upload(
        Api.site('/profile/game-avatar'),
        {'style': style, if (description.text.trim().isNotEmpty) 'description': description.text.trim()},
        [if (file != null) await http.MultipartFile.fromPath('photo', file.path)],
      );
      if (mounted) setState(() => avatar = r);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _applyAvatar() async {
    final a = avatar;
    if (a == null) return;
    try {
      await api.post(Api.site('/profile/game-avatar/apply'), {'path': a['path']});
      if (mounted) toast(context, tr('Аватар оновлено'));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final d = data;
    if (d == null) return const ScreenSkeleton();
    final showcase = mapOf(d['showcase']);
    final available = [for (final b in (showcase['available'] as List? ?? const [])) '$b'];
    final max = intOf(showcase['max']) > 0 ? intOf(showcase['max']) : 6;
    final min = intOf(showcase['min']) > 0 ? intOf(showcase['min']) : 3;
    final voice = d['voice'] is Map ? mapOf(d['voice']) : null;
    final badge = d['badge'] is Map ? mapOf(d['badge']) : null;
    final styles = [for (final s in (d['styles'] as List? ?? const [])) '$s'];

    return ScreenScroll(
      children: [
        PageTitle(tr('Статус і вітрина'), subtitle: tr('Що бачать інші на вашій сторінці')),
        const SizedBox(height: 12),
        _label(tr('Статус'), first: true),
        Glass(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (session.pluginOn('voice_status')) ...[
                Row(
                  children: [
                    Icon(LucideIcons.mic, color: accent, size: 20),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(tr('Голосовий статус'), style: body(14.5, weight: FontWeight.w600)),
                          Text(voice == null ? tr('До 10 секунд голосом замість тексту.') : '${intOf(voice['seconds'])} ${tr('с')} · ${tr('замість тексту у профілі')}', style: body(12, color: faint)),
                        ],
                      ),
                    ),
                    if (voice != null && !_recorder.active)
                      IconButton(
                        tooltip: tr('Видалити'),
                        onPressed: _deleteVoice,
                        icon: Icon(LucideIcons.trash2, color: muted, size: 18),
                      ),
                    ListenableBuilder(
                      listenable: _recorder,
                      builder: (_, _) => PrimaryButton(
                        label: _recorder.active ? '${(10 - _recorder.elapsed.inSeconds).clamp(0, 10)}${tr('с')}' : (voice == null ? tr('Записати') : tr('Перезаписати')),
                        icon: _recorder.active ? LucideIcons.square : LucideIcons.mic,
                        expand: false,
                        compact: true,
                        onPressed: _record,
                      ),
                    ),
                  ],
                ),
                if (voice != null && !_recorder.active)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: VoiceStatusChip(url: text(voice['url']) ?? '', seconds: intOf(voice['seconds'])),
                    ),
                  ),
              ],
              if (session.pluginOn('watching_status') && (session.modules?.contains('cinema') ?? true))
                _switch(
                  LucideIcons.film,
                  tr('Показувати «дивлюся»'),
                  tr('Фільм чи серія, яку ви ввімкнули; у друзів — кнопка «Дивитися разом».'),
                  d['showWatching'] != false,
                  (v) => _pref('show_watching', v),
                ),
              if (session.modules?.contains('music') ?? true)
                _switch(LucideIcons.headphones, tr('Показувати «слухаю»'), tr('Треки GameCon і Spotify у статусі.'), d['showListening'] != false, (v) => _pref('show_listening', v)),
            ],
          ),
        ),
        if (session.pluginOn('profile_showcase')) ...[
          _label(tr('Вітрина профілю')),
          Glass(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(tr('Оберіть від 3 до 6 блоків і для кожного — хто бачить: усі, друзі чи близькі.'), style: body(12.5, color: muted)),
                const SizedBox(height: 8),
                for (final key in available)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        Checkbox(
                          value: blocks.contains(key),
                          onChanged: !blocks.contains(key) && blocks.length >= max ? null : (v) => setState(() => v == true ? blocks.add(key) : blocks.remove(key)),
                        ),
                        Expanded(child: Text(tr(_blockLabels[key] ?? key), style: body(14))),
                        if (blocks.contains(key))
                          Segmented(
                            options: [for (final who in _privacyLabels.keys) SegmentOption(who, tr(_privacyLabels[who]!))],
                            selected: privacy[key] ?? 'everyone',
                            onSelect: (who) => setState(() => privacy[key] = who),
                          ),
                      ],
                    ),
                  ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: Text('${tr('Обрано')}: ${blocks.length} / $max', style: body(12, color: faint)),
                    ),
                    PrimaryButton(label: tr('Зберегти'), expand: false, compact: true, onPressed: blocks.length >= min && blocks.length <= max ? _saveShowcase : null),
                  ],
                ),
              ],
            ),
          ),
        ],
        if (session.pluginOn('profile_questions')) ...[
          _label(tr('Анонімні питання')),
          Glass(
            child: Column(
              children: [
                _switch(
                  LucideIcons.messageCircleQuestion,
                  tr('Приймати анонімні питання'),
                  tr('Кожне питання спершу перевіряє ШІ. Відповідь з’являється карткою у стрічці.'),
                  d['questionsOpen'] == true,
                  (v) => _pref('questions_open', v),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(LucideIcons.inbox, color: accent),
                  title: Text(tr('Вхідні питання'), style: body(14.5, weight: FontWeight.w600)),
                  trailing: Icon(LucideIcons.chevronRight, color: faint),
                  onTap: () => showQuestionsInbox(context),
                ),
              ],
            ),
          ),
        ],
        if (session.pluginOn('player_cards')) ...[
          _label(tr('Картки гравців')),
          Glass(
            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
            child: ListTile(
              leading: Icon(LucideIcons.layers, color: accent),
              title: Text(tr('Альбом карток гравців'), style: body(14.5, weight: FontWeight.w600)),
              subtitle: Text(tr('Нова картка — за активність, обмін з друзями'), style: body(12, color: faint)),
              trailing: Icon(LucideIcons.chevronRight, color: faint),
              onTap: () => showPlayerCardsAlbum(context),
            ),
          ),
        ],
        if (session.pluginOn('game_avatar')) ...[
          _label(tr('Аватар у стилі гри')),
          Glass(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (d['avatarOffer'] is Map)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text('${tr('Набір клану')} «${text(mapOf(d['avatarOffer'])['clan']) ?? ''}» ${tr('вже чекає — поставте, якщо подобається.')}', style: body(12.5, color: muted)),
                  ),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(16),
                      child: Container(
                        width: 96,
                        height: 96,
                        color: raised,
                        child: avatar == null
                            ? Icon(LucideIcons.wand, color: faint)
                            : Image.network(
                                text(avatar!['url']) ?? '',
                                fit: BoxFit.cover,
                                errorBuilder: (_, _, _) => Icon(LucideIcons.imageOff, color: faint),
                              ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [for (final s in styles) ChoiceChip(label: Text(tr(_styleLabels[s] ?? s)), selected: style == s, onSelected: (_) => setState(() => style = s))],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                GcField(controller: description, label: tr('Опис: кібер-ніндзя з синім візором…')),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    GhostButton(label: tr('З фото'), icon: LucideIcons.image, expand: false, compact: true, onPressed: busy ? null : () => _makeAvatar(photo: true)),
                    PrimaryButton(label: busy ? tr('Створюємо…') : tr('Створити'), icon: LucideIcons.wand, expand: false, compact: true, onPressed: busy ? null : _makeAvatar),
                    if (avatar != null) GhostButton(label: tr('Поставити'), icon: LucideIcons.check, expand: false, compact: true, onPressed: _applyAvatar),
                  ],
                ),
              ],
            ),
          ),
        ],
        if (badge != null) ...[
          _label(tr('Значок для Discord і Steam')),
          Glass(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(tr('Рівень, сезон і бейджі GameCon картинкою. Вставте посилання у «Про себе» Discord чи у вітрину Steam — значок оновлюється сам.'), style: body(12.5, color: muted)),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    Pill(label: '${tr('Рівень')} ${intOf(badge['level'])}', icon: LucideIcons.star),
                    if (badge['season'] != null) Pill(label: '${tr('Сезон')} ${intOf(badge['season'])}', icon: LucideIcons.trophy),
                    if (badge['founder'] == true) Pill(label: tr('Засновник'), icon: LucideIcons.crown, color: const Color(0xFFFFD27A)),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    GhostButton(label: tr('Посилання на значок'), icon: LucideIcons.copy, expand: false, compact: true, onPressed: () => _copy(text(badge['image']) ?? '')),
                    GhostButton(
                      label: tr('Для Steam (BBCode/Markdown)'),
                      icon: LucideIcons.copy,
                      expand: false,
                      compact: true,
                      onPressed: () => _copy('[![GameCon](${text(badge['image'])})](${text(badge['url'])})'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 24),
      ],
    );
  }

  void _copy(String value) {
    Clipboard.setData(ClipboardData(text: value));
    toast(context, tr('Скопійовано'));
  }

  Widget _label(String label, {bool first = false}) => Padding(
    padding: EdgeInsets.only(top: first ? 0 : 18, bottom: 8, left: 4),
    child: Text(
      label.toUpperCase(),
      style: body(11.5, color: faint, weight: FontWeight.w700).copyWith(letterSpacing: 0.6),
    ),
  );

  Widget _switch(IconData icon, String title, String hint, bool value, ValueChanged<bool> onChanged) => Padding(
    padding: const EdgeInsets.only(top: 10),
    child: Row(
      children: [
        Icon(icon, color: accent, size: 20),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: body(14.5, weight: FontWeight.w600)),
              Text(hint, style: body(12, color: faint)),
            ],
          ),
        ),
        GcSwitch(value: value, onChanged: onChanged),
      ],
    ),
  );
}

/// Спільні добірки паті, клану чи сім’ї — дошка закладок за темами (лише учасникам).
class SharedCollectionsCard extends StatefulWidget {
  const SharedCollectionsCard({required this.scope, required this.id, super.key});
  final String scope;
  final int id;

  @override
  State<SharedCollectionsCard> createState() => _SharedCollectionsCardState();
}

class _SharedCollectionsCardState extends State<SharedCollectionsCard> {
  List<Map<String, dynamic>>? list;
  int? active;
  String? topic;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    if (!AppScope.read(context).session.pluginOn('shared_collections')) return;
    try {
      final d = mapOf(await api.get(Api.site('/shared-collections/${widget.scope}/${widget.id}')));
      if (!mounted) return;
      setState(() {
        list = maps(d['collections']);
        active ??= list!.isEmpty ? null : intOf(list!.first['id']);
      });
    } catch (_) {}
  }

  Future<void> _create() async {
    final field = TextEditingController();
    final ok = await showGcSheet<bool>(
      context,
      title: tr('Нова дошка'),
      builder: (sheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          GcField(controller: field, label: tr('Назва добірки'), autofocus: true),
          const SizedBox(height: 12),
          PrimaryButton(label: tr('Створити'), onPressed: () => Navigator.of(sheet).pop(true)),
        ],
      ),
    );
    final title = field.text;
    field.dispose();
    if (ok != true || title.trim().length < 2 || !mounted) return;
    final r = mapOf(await api.post(Api.site('/shared-collections'), {'scope': widget.scope, 'scope_id': widget.id, 'title': title.trim()}));
    if (!mounted) return;
    setState(() {
      list = [mapOf(r['collection']), ...?list];
      active = intOf(mapOf(r['collection'])['id']);
    });
  }

  Future<void> _add() async {
    final id = active;
    if (id == null) return;
    final title = TextEditingController();
    final url = TextEditingController();
    final topicField = TextEditingController();
    var kind = 'link';
    final ok = await showGcSheet<bool>(
      context,
      title: tr('Додати в добірку'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, set) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Segmented(options: [SegmentOption('guide', tr('Гайд')), SegmentOption('video', tr('Відео')), SegmentOption('link', tr('Посилання'))], selected: kind, onSelect: (v) => set(() => kind = v)),
            const SizedBox(height: 10),
            GcField(controller: title, label: tr('Назва')),
            const SizedBox(height: 8),
            GcField(controller: url, label: 'https://', keyboard: TextInputType.url),
            const SizedBox(height: 8),
            GcField(controller: topicField, label: tr('Тема')),
            const SizedBox(height: 12),
            PrimaryButton(label: tr('Додати'), onPressed: () => Navigator.of(sheet).pop(true)),
          ],
        ),
      ),
    );
    if (ok == true && mounted) {
      try {
        final r = mapOf(
          await api.post(Api.site('/shared-collections/$id/items'), {
            'kind': kind,
            'title': title.text.trim(),
            'url': url.text.trim(),
            'topic': topicField.text.trim().isEmpty ? null : topicField.text.trim(),
          }),
        );
        final c = mapOf(r['collection']);
        if (mounted) setState(() => list = [for (final x in list!) intOf(x['id']) == intOf(c['id']) ? c : x]);
      } catch (e) {
        if (mounted) toast(context, e);
      }
    }
    title.dispose();
    url.dispose();
    topicField.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = list;
    if (l == null) return const SizedBox.shrink();
    final current = l.where((c) => intOf(c['id']) == active).firstOrNull;
    final items = current == null
        ? const <Map<String, dynamic>>[]
        : [
            for (final i in maps(current['items']))
              if (topic == null || i['topic'] == topic) i,
          ];
    final topics = current == null ? const <String>[] : [for (final t in (current['topics'] as List? ?? const [])) '$t'];
    return Glass(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: CardTitle(tr('Спільні добірки'), icon: LucideIcons.bookMarked)),
              IconButton(
                tooltip: tr('Створити добірку'),
                onPressed: _create,
                icon: Icon(LucideIcons.plus, color: accent),
              ),
            ],
          ),
          if (l.isEmpty)
            Text(tr('Збирайте разом гайди, відео, посилання й пости — за темами.'), style: body(12.5, color: muted))
          else ...[
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final c in l)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(text(c['title']) ?? ''),
                        selected: intOf(c['id']) == active,
                        onSelected: (_) => setState(() {
                          active = intOf(c['id']);
                          topic = null;
                        }),
                      ),
                    ),
                ],
              ),
            ),
            if (topics.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Wrap(
                  spacing: 6,
                  children: [
                    for (final t in [null, ...topics]) ChoiceChip(label: Text(t ?? tr('Усі теми')), selected: topic == t, onSelected: (_) => setState(() => topic = t)),
                  ],
                ),
              ),
            const SizedBox(height: 6),
            for (final i in items)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: Icon(
                  switch (i['kind']) {
                    'guide' => LucideIcons.bookOpen,
                    'video' => LucideIcons.video,
                    'post' => LucideIcons.newspaper,
                    _ => LucideIcons.link2,
                  },
                  color: muted,
                  size: 18,
                ),
                title: Text(text(i['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14)),
                subtitle: i['topic'] == null ? null : Text(text(i['topic']) ?? '', style: body(11.5, color: faint)),
                onTap: () => _open(context, i['kind'] == 'post' && i['post_id'] != null ? '/posts/${i['post_id']}' : text(i['url']) ?? ''),
              ),
            if (current != null)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: _add,
                  icon: Icon(LucideIcons.plus, size: 16, color: accent),
                  label: Text(tr('Додати'), style: body(13, color: accent)),
                ),
              ),
          ],
        ],
      ),
    );
  }
}
