import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'livecast_extras.dart';
import 'recordings.dart';
import 'voice_room.dart';
import 'widgets.dart';
import 'skeletons.dart';
import 'pack_plus.dart';

/// LiveCast — нативні відеостріми (окремо від GameCast).
/// Вихід в ефір — лише в застосунку; веб — перегляд / чат / подарунки / донати.
class LiveCastScreen extends StatefulWidget {
  const LiveCastScreen({super.key});

  @override
  State<LiveCastScreen> createState() => _LiveCastScreenState();
}

class _LiveCastScreenState extends SafeState<LiveCastScreen> with FirstLoad {
  Map<String, dynamic>? page;
  String tab = 'live';

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final data = await api.get(Api.site('/livecast'));
      if (mounted) setState(() => page = data);
    } catch (e) {
      if (mounted) loadFailed(e, first: page == null);
    }
  }

  Future<void> _start() async {
    final title = TextEditingController();
    final category = TextEditingController();
    final donatik = TextEditingController();
    final donatello = TextEditingController();
    final presets = maps(page?['donation_presets']);
    final record = ValueNotifier(false);
    final canRecord = recordingsOn(context);
    final id = await showGcSheet<int>(
      context,
      form: true,
      title: 'LiveCast',
      subtitle: tr('Стрім камерою або екраном. Донати — Donatik і Donatello.'),
      builder: (sheet) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          GlassTextField(child: TextField(controller: title, autofocus: true, maxLength: 80, decoration: InputDecoration(hintText: tr('Назва стріму'), counterText: ''))),
          const SizedBox(height: 10),
          GlassTextField(child: TextField(controller: category, maxLength: 60, decoration: InputDecoration(hintText: tr('Категорія (необов’язково)'), counterText: ''))),
          const SizedBox(height: 14),
          Text(tr('Донат-лінки (необов’язково)'), style: body(12, color: muted, weight: FontWeight.w600)),
          const SizedBox(height: 8),
          GlassTextField(child: TextField(
            controller: donatik,
            keyboardType: TextInputType.url,
            decoration: InputDecoration(
              hintText: presets.isNotEmpty
                  ? text(presets.firstWhere((p) => text(p['key']) == 'donatik', orElse: () => const {})['placeholder']) ?? 'https://donatik.ua/…'
                  : 'https://donatik.ua/…',
              labelText: 'Donatik',
            ),
          )),
          const SizedBox(height: 8),
          GlassTextField(child: TextField(
            controller: donatello,
            keyboardType: TextInputType.url,
            decoration: InputDecoration(
              hintText: 'https://donatello.to/…',
              labelText: 'Donatello',
            ),
          )),
          if (canRecord)
            ValueListenableBuilder(
              valueListenable: record,
              builder: (_, value, _) => SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                value: value,
                onChanged: (v) => record.value = v,
                title: Text(tr('Записувати ефір'), style: body(14, weight: FontWeight.w600)),
                subtitle: Text(tr('Запис з’явиться у вкладці «Записи» після завершення.'), style: body(12, color: muted)),
              ),
            ),
          const SizedBox(height: 14),
          PrimaryButton(
            label: tr('Почати стрім'),
            icon: LucideIcons.radio,
            onPressed: () async {
              final name = title.text.trim();
              if (name.length < 3) {
                toast(sheet, tr('Назва має бути щонайменше 3 символи.'));
                return;
              }
              final donations = <Map<String, String>>[];
              if (donatik.text.trim().isNotEmpty) {
                donations.add({'provider': 'donatik', 'url': donatik.text.trim()});
              }
              if (donatello.text.trim().isNotEmpty) {
                donations.add({'provider': 'donatello', 'url': donatello.text.trim()});
              }
              try {
                final created = await api.post(Api.site('/livecast'), {
                  'title': name,
                  if (category.text.trim().isNotEmpty) 'category': category.text.trim(),
                  if (donations.isNotEmpty) 'donations': donations,
                  if (record.value) 'record': true,
                });
                if (sheet.mounted) Navigator.pop(sheet, intOf(mapOf(created['broadcast'])['id']));
              } catch (e) {
                if (sheet.mounted) toast(sheet, e);
              }
            },
          ),
        ],
      ),
    );
    title.dispose();
    category.dispose();
    donatik.dispose();
    donatello.dispose();
    record.dispose();
    await _load();
    if (id != null && mounted) context.push('/livecast/$id');
  }

  @override
  Widget build(BuildContext context) {
    final data = page;
    if (data == null) return firstLoad(const ScreenSkeleton(id: 'livecast', like: SkeletonLike.listing), _load);
    final live = maps(data['live']);
    final pulse = mapOf(data['pulse']);

    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(
          'LiveCast',
          subtitle: tr('{n} в ефірі · {v} дивляться', {'n': '${intOf(pulse['live'])}', 'v': '${intOf(pulse['viewers'])}'}),
          trailing: Row(mainAxisSize: MainAxisSize.min, children: [
            RoundIcon(icon: LucideIcons.monitorSmartphone, tooltip: tr('Пульт стріму'), onTap: () => context.push('/livecast/remote')),
            const SizedBox(width: 8),
            RoundIcon(icon: LucideIcons.plus, tooltip: tr('Почати стрім'), onTap: _start),
          ]),
        ),
        LiveRecordingsTabs(value: tab, onChange: (v) => setState(() => tab = v), recordings: recordingsOn(context), plus: tr('Студія+')),
        if (tab == 'plus')
          PackPlusPanel(title: tr('Студія+'), icon: LucideIcons.clapperboard)
        else if (tab == 'recordings')
          const RecordingsList(kind: 'livecast')
        else ...[
          if (AppScope.read(context).session.pluginOn('livecast_schedule')) ...[
            LiveScheduleBox(api: api, upcoming: maps(data['upcoming'])),
            const SizedBox(height: 12),
          ],
          if (live.isEmpty)
          EmptyState(icon: LucideIcons.video, title: tr('Поки ніхто не стрімить'), text: tr('Почніть свій ефір — камера або екран.'))
        else
          for (final b in live)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Glass(
                radius: 18,
                padding: const EdgeInsets.all(12),
                onTap: () => context.push('/livecast/${intOf(b['id'])}'),
                child: Row(
                  children: [
                    Avatar(url: text(mapOf(b['host'])['avatar_url']), name: text(mapOf(b['host'])['name']) ?? '?', size: 48),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(color: danger, borderRadius: BorderRadius.circular(6)),
                              child: Text('LIVE', style: body(10, weight: FontWeight.w800, color: Colors.white)),
                            ),
                            const SizedBox(width: 8),
                            Icon(LucideIcons.users, size: 14, color: muted),
                            const SizedBox(width: 4),
                            Text('${intOf(b['viewers'])}', style: body(12, color: muted)),
                            if (b['recording'] == true) ...[
                              const SizedBox(width: 8),
                              Text('REC', style: body(10, weight: FontWeight.w800, color: danger)),
                            ],
                          ]),
                          const SizedBox(height: 4),
                          Text(text(b['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(15, weight: FontWeight.w700)),
                          Text(
                            [text(mapOf(b['host'])['name']), text(b['category'])].whereType<String>().where((s) => s.isNotEmpty).join(' · '),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: body(12, color: muted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ],
    );
  }
}

class LiveCastShowScreen extends StatefulWidget {
  const LiveCastShowScreen({required this.id, super.key});
  final int id;

  @override
  State<LiveCastShowScreen> createState() => _LiveCastShowScreenState();
}

class _LiveCastShowScreenState extends SafeState<LiveCastShowScreen> with FirstLoad {
  Map<String, dynamic>? state;
  Timer? _poll;
  final chat = TextEditingController();
  String? giftBusy;

  Api get api => AppScope.read(context).session.api;
  VoiceCall get voice => VoiceCall.instance;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    _poll = Timer.periodic(const Duration(seconds: 3), (_) => _load(silent: true));
  }

  @override
  void dispose() {
    _poll?.cancel();
    chat.dispose();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    try {
      final data = await api.get(Api.site('/livecast/${widget.id}/state'));
      if (mounted) setState(() => state = data);
    } catch (e) {
      if (!silent && mounted) loadFailed(e, first: state == null);
    }
  }

  Future<void> _join({required bool host}) async {
    final stream = mapOf(state?['broadcast']);
    final title = text(stream['title']) ?? 'LiveCast';
    await voice.broadcast(api, widget.id, title, onError: (e) {
      if (mounted) toast(context, e);
    });
    if (host && mounted) {
      // Режим стримера вмикається сам на час ефіру — підтягуємо прапорець із сервера.
      unawaited(AppScope.read(context).session.refreshMe().catchError((_) {}));
      final hint = await voice.toggleCamera();
      if (hint != null && mounted) toast(context, hint);
    }
  }

  Future<void> _send() async {
    final body = chat.text.trim();
    if (body.isEmpty) return;
    chat.clear();
    try {
      final data = await api.post(Api.site('/livecast/${widget.id}/messages'), {'body': body});
      if (mounted) setState(() => state = data);
    } catch (e) {
      if (mounted) {
        chat.text = body;
        toast(context, e);
      }
    }
  }

  Future<void> _like() async {
    try {
      final data = await api.post(Api.site('/livecast/${widget.id}/like'), {});
      if (!mounted) return;
      setState(() {
        final next = Map<String, dynamic>.from(state ?? {});
        next['broadcast'] = {...mapOf(next['broadcast']), 'likes': data['likes']};
        next['me'] = {...mapOf(next['me']), 'liked': data['liked']};
        state = next;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _gift(String key) async {
    setState(() => giftBusy = key);
    try {
      final data = await api.post(Api.site('/livecast/${widget.id}/gifts'), {'gift': key});
      if (mounted) setState(() => state = data);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => giftBusy = null);
    }
  }

  Future<void> _end() async {
    try {
      final data = await api.post(Api.site('/livecast/${widget.id}/end'));
      await voice.leave();
      if (mounted) {
        unawaited(AppScope.read(context).session.refreshMe().catchError((_) {}));
        setState(() => state = data);
      }
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  void _apply(Map<String, dynamic> next) {
    if (mounted) setState(() => state = next);
  }

  // Гостя покликали — перепідключаємось із правом на мікрофон.
  bool _guestOnAir = false;
  void _syncGuest(Map<String, dynamic> data) {
    final onAir = text(mapOf(data['guests'])['mine']) == 'on_air';
    if (onAir == _guestOnAir) return;
    _guestOnAir = onAir;
    final inStream = voice.kind == 'broadcast' && voice.roomId == widget.id && voice.active;
    if (!inStream) return;
    () async {
      await voice.leave();
      await _join(host: false);
      if (onAir && !voice.micOn) voice.toggleMic();
    }();
  }

  // Спільний ефір: прийняв запрошення — перепідключаємось уже як стример; вийшов — як глядач.
  Future<void> _rejoin({required bool publish}) async {
    if (voice.kind == 'broadcast' && voice.roomId == widget.id && voice.active) await voice.leave();
    await _load(silent: true);
    if (!mounted) return;
    await _join(host: publish);
  }

  Future<void> _leaveCostream() async {
    try {
      await api.delete(Api.site('/livecast/${widget.id}/costream'));
    } catch (_) {}
    await voice.leave();
    if (mounted) await _load(silent: true);
  }

  List<Widget> _extras(Map<String, dynamic> data, {required bool live, required bool host}) {
    final features = mapOf(data['features']);
    final costream = mapOf(data['costream']);
    final poll = mapOf(data['poll']);
    final guests = mapOf(data['guests']);
    final raid = mapOf(data['raid']);
    WidgetsBinding.instance.addPostFrameCallback((_) => _syncGuest(data));
    Widget gap(Widget w) => Padding(padding: const EdgeInsets.only(top: 10), child: w);
    return [
      if (maps(data['goals']).isNotEmpty) gap(LiveGoalBars(goals: maps(data['goals']))),
      if (live && features['poll'] == true && poll.isNotEmpty) gap(LivePollBox(api: api, id: widget.id, poll: poll, isHost: host, onState: _apply)),
      if (live && features['guests'] == true && guests.isNotEmpty) gap(LiveGuestsBox(api: api, id: widget.id, guests: guests, isHost: host, onState: _apply)),
      if (live && host)
        gap(Wrap(spacing: 8, runSpacing: 8, children: [
          GhostButton(label: tr('Цілі ефіру'), icon: LucideIcons.target, compact: true, expand: false, onPressed: () => editLiveGoals(context, api, widget.id, data, _apply)),
          if (features['poll'] == true && poll['open'] != true)
            GhostButton(label: tr('«Ставка ефіру»'), icon: LucideIcons.vote, compact: true, expand: false, onPressed: () => openLivePoll(context, api, widget.id, _apply)),
          if (features['raid'] == true) GhostButton(label: tr('Рейд'), icon: LucideIcons.rocket, compact: true, expand: false, onPressed: () => startLiveRaid(context, api, widget.id)),
          // Ефір зі студії ПК — сцени, мікрофон і запис керуються з телефона (пульт у локальній мережі).
          GhostButton(label: tr('Пульт стріму'), icon: LucideIcons.monitorSmartphone, compact: true, expand: false, onPressed: () => context.push('/livecast/remote')),
        ])),
      if (live && features['costream'] == true && costream.isNotEmpty && (host || text(costream['mine']) != null || intOf(costream['live']) > 1))
        gap(LiveCoStreamBox(
          api: api,
          id: widget.id,
          costream: costream,
          isHost: host,
          onState: _apply,
          onJoined: () => _rejoin(publish: true),
          onLeft: () => voice.leave(),
        )),
      if (raid.isNotEmpty) gap(LiveRaidBanner(raid: raid)),
      if (!live && host) gap(LiveSummaryBox(api: api, id: widget.id)),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final data = state;
    if (data == null) return firstLoad(const ScreenSkeleton(id: 'livecast_show', like: SkeletonLike.stage), _load);
    final stream = mapOf(data['broadcast']);
    final me = mapOf(data['me']);
    final messages = maps(data['messages']);
    final gifts = maps(data['gifts']);
    final donations = maps(stream['donations']);
    final live = text(stream['status']) == 'live';
    final host = me['is_host'] == true;
    final cohost = me['is_cohost'] == true;
    // Ведучий і співведучі спільного ефіру транслюють однаково (камера, екран, мікрофон).
    final canPublish = me['can_publish'] == true && (host || cohost);
    final streamers = [text(mapOf(stream['host'])['name']), ...maps(stream['cohosts']).map((c) => text(c['name']))].whereType<String>().toList();
    final restream = maps(stream['restream']);
    final inStream = voice.kind == 'broadcast' && voice.roomId == widget.id && voice.active;

    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(
          text(stream['title']) ?? 'LiveCast',
          subtitle: [
            if (streamers.length > 1) streamers.join(' × '),
            live ? tr('{n} дивляться', {'n': '${intOf(stream['viewers'])}'}) : tr('Стрім завершено'),
          ].join(' · '),
        ),
        if (live && restream.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: LiveRestreamBadges(items: restream)),
        if (!inStream && live)
          PrimaryButton(
            label: canPublish ? tr('Вийти в ефір') : tr('Дивитись'),
            icon: LucideIcons.radio,
            onPressed: () => _join(host: canPublish),
          ),
        if (inStream && canPublish) ...[
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              GhostButton(label: voice.micOn ? tr('Мікрофон') : tr('Мікрофон вимк.'), icon: voice.micOn ? LucideIcons.mic : LucideIcons.micOff, compact: true, onPressed: () => voice.toggleMic()),
              GhostButton(
                label: voice.cameraOn ? tr('Камера') : tr('Камера вимк.'),
                icon: voice.cameraOn ? LucideIcons.video : LucideIcons.videoOff,
                compact: true,
                onPressed: () async {
                  final hint = await voice.toggleCamera();
                  if (hint != null && context.mounted) toast(context, hint);
                },
              ),
              GhostButton(
                label: tr('Екран'),
                icon: LucideIcons.monitorUp,
                compact: true,
                onPressed: () async {
                  final hint = await voice.toggleScreenShare();
                  if (hint != null && context.mounted) toast(context, hint);
                },
              ),
              if (host)
                GhostButton(label: tr('Завершити'), icon: LucideIcons.logOut, compact: true, onPressed: _end)
              else
                GhostButton(label: tr('Вийти зі спільного ефіру'), icon: LucideIcons.logOut, compact: true, onPressed: _leaveCostream),
            ],
          ),
        ],
        if (inStream && !canPublish)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                GhostButton(label: voice.saver ? tr('Економна якість') : tr('Найкраща якість'), icon: LucideIcons.gauge, onPressed: () => voice.setSaver(!voice.saver)),
                GhostButton(label: tr('Вийти'), icon: LucideIcons.logOut, onPressed: () => voice.leave()),
              ],
            ),
          ),
        // Лайк стріму — як на сайті (повторно — зняти).
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: GhostButton(
            label: me['liked'] == true ? tr('Подобається · {n}', {'n': '${intOf(stream['likes'])}'}) : '${intOf(stream['likes'])}',
            icon: LucideIcons.heart,
            compact: true,
            onPressed: _like,
          ),
        ),
        ..._extras(data, live: live, host: host || data['can_manage'] == true),
        if (donations.isNotEmpty) ...[
          const SizedBox(height: 14),
          SectionLabel(tr('Підтримати стрім')),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final d in donations)
                GhostButton(
                  label: text(d['name']) ?? text(d['provider']) ?? 'Donate',
                  icon: LucideIcons.heartHandshake,
                  compact: true,
                  onPressed: () {
                    final url = text(d['url']);
                    if (url != null) launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
                  },
                ),
            ],
          ),
        ],
        const SizedBox(height: 16),
        SectionLabel(tr('Чат стріму')),
        for (final m in messages)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Container(
              padding: (text(m['kind']) == 'gift' || text(m['kind']) == 'donation' || text(m['kind']) == 'event')
                  ? const EdgeInsets.symmetric(horizontal: 8, vertical: 6)
                  : EdgeInsets.zero,
              decoration: text(m['kind']) == 'event'
                  ? BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12))
                  : text(m['kind']) == 'gift'
                  ? BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12))
                  : text(m['kind']) == 'donation'
                      ? BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12))
                      : null,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Avatar(url: text(mapOf(m['user'])['avatar_url']), name: text(mapOf(m['user'])['name']) ?? '?', size: 28),
                  const SizedBox(width: 8),
                  Expanded(
                    child: text(m['kind']) == 'event'
                        ? Text(text(m['body']) ?? '', style: body(13, weight: FontWeight.w700))
                        : text(m['kind']) == 'donation'
                        ? Text(text(m['body']) ?? '', style: body(13, color: const Color(0xFF34D399), weight: FontWeight.w700))
                        : Text.rich(
                            TextSpan(children: [
                              TextSpan(text: '${text(mapOf(m['user'])['name']) ?? '…'} ', style: body(13, weight: FontWeight.w700)),
                              if (text(m['kind']) == 'gift' && mapOf(m['gift']).isNotEmpty)
                                TextSpan(
                                  text: '${text(mapOf(m['gift'])['emoji']) ?? ''} ${text(mapOf(m['gift'])['label']) ?? ''}',
                                  style: body(13, color: danger, weight: FontWeight.w700),
                                )
                              else
                                TextSpan(text: text(m['body']) ?? '', style: body(13, color: ink.withValues(alpha: 0.85))),
                            ]),
                          ),
                  ),
                ],
              ),
            ),
          ),
        if (live) ...[
          if (gifts.isNotEmpty) ...[
            const SizedBox(height: 4),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final g in gifts)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ArcticPressable(
                        onTap: giftBusy == text(g['key']) ? null : () => _gift(text(g['key']) ?? ''),
                        child: Container(
                          width: 40,
                          height: 40,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(12)),
                          child: giftBusy == text(g['key'])
                              ? SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: muted))
                              : Text(text(g['emoji']) ?? '🎁', style: const TextStyle(fontSize: 18)),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: GlassTextField(child: TextField(
                  controller: chat,
                  decoration: InputDecoration(hintText: tr('Повідомлення…')),
                  onSubmitted: (_) => _send(),
                )),
              ),
              const SizedBox(width: 8),
              RoundIcon(icon: LucideIcons.send, onTap: _send),
            ],
          ),
        ],
      ],
    );
  }
}
