import 'dart:async';
import 'dart:io';

import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'shell.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'ui/big_text.dart';

const _channel = MethodChannel('gamecon/app');

/// «Грає в…»: сервер GTA або гра, з іконкою; дотик — на сторінку сервера чи гри.
class PlayingBadge extends StatelessWidget {
  const PlayingBadge(this.playing, {super.key});
  final Map<String, dynamic> playing;

  @override
  Widget build(BuildContext context) {
    final icon = text(playing['icon']);
    final note = text(playing['note']);
    final url = text(playing['url']);
    return GestureDetector(
      onTap: url == null ? null : () => context.push(appPathFor(url)),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(20)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null)
            NetImage(icon, width: 16, height: 16, radius: 4)
          else
            Icon(playing['kind'] == 'server' ? LucideIcons.server : LucideIcons.gamepad2, size: 14, color: green),
          const SizedBox(width: 6),
          Flexible(
            child: FitText(tr('Грає в {v}{v2}', {'v': playing['label'], 'v2': note != null ? ' · $note' : ''}), style: body(12.5, color: const Color(0xFFA7F3D0), weight: FontWeight.w600)),
          ),
        ]),
      ),
    );
  }
}

/// «Приєднатися до гри»: steam:// / fivem:// … відкриває гру на сервері чи в лобі друга;
/// якщо програми гри тут немає (телефон) або це проста адреса — копіюємо її.
class JoinGameButton extends StatelessWidget {
  const JoinGameButton(this.playing, {super.key});
  final Map<String, dynamic> playing;

  @override
  Widget build(BuildContext context) {
    final join = text(playing['join']);
    if (join == null) return const SizedBox.shrink();
    return Semantics(
      button: true,
      label: tr('Приєднатися до гри'),
      child: GestureDetector(
        onTap: () async {
          final uri = RegExp(r'^[a-z][a-z0-9+.-]*://', caseSensitive: false).hasMatch(join) ? Uri.tryParse(join) : null;
          var opened = false;
          if (uri != null) opened = await launchUrl(uri, mode: LaunchMode.externalApplication).catchError((_) => false);
          if (opened) return;
          await Clipboard.setData(ClipboardData(text: join));
          if (context.mounted) toast(context, tr('Адресу скопійовано — підключіться з комп’ютера'));
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(color: green, borderRadius: BorderRadius.circular(20)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            const Icon(LucideIcons.logIn, size: 14, color: Color(0xFF052E1B)),
            const SizedBox(width: 5),
            Text(tr('Приєднатися'), style: body(12.5, color: const Color(0xFF052E1B), weight: FontWeight.w700)),
          ]),
        ),
      ),
    );
  }
}

/// Налаштування «Граю в…»: автоматично (Discord, Steam, телефон) або вручну.
/// Картка в «Налаштування → Профіль»: поточний статус і вхід до налаштувань «Граю в…».
/// У профілі статус видно лише поки людина грає, тож керування — тут.
class PlayingSettingsCard extends StatefulWidget {
  const PlayingSettingsCard({super.key});

  @override
  State<PlayingSettingsCard> createState() => _PlayingSettingsCardState();
}

class _PlayingSettingsCardState extends SafeState<PlayingSettingsCard> {
  Map<String, dynamic>? data;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final result = await AppScope.read(context).session.api.get(Api.site('/me/playing'));
      if (mounted) setState(() => data = mapOf(result));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final playing = data?['playing'];
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Граю в…'), icon: LucideIcons.gamepad2),
        Text(
          data?['auto'] == true
              ? tr('Статус ставиться автоматично з Discord, Steam чи застосунку й показується у профілі, лише поки ви граєте.')
              : tr('Статус показується у профілі, лише поки ви граєте.'),
          style: body(12.5, color: muted),
        ),
        if (playing is Map) ...[const SizedBox(height: 10), Align(alignment: Alignment.centerLeft, child: PlayingBadge(mapOf(playing)))],
        const SizedBox(height: 12),
        GhostButton(
          label: tr('Налаштувати'),
          icon: LucideIcons.gamepad2,
          onPressed: () async {
            await context.push('/playing');
            _load();
          },
        ),
      ]),
    );
  }
}

class PlayingSettingsScreen extends StatefulWidget {
  const PlayingSettingsScreen({super.key});

  @override
  State<PlayingSettingsScreen> createState() => _PlayingSettingsScreenState();
}

class _PlayingSettingsScreenState extends SafeState<PlayingSettingsScreen> with WidgetsBindingObserver, FirstLoad {
  Map<String, dynamic>? data;
  final search = TextEditingController();
  final note = TextEditingController();
  final steam = TextEditingController();
  Timer? _debounce;
  List<Map<String, dynamic>> options = [];
  Map<String, dynamic>? picked;
  int hours = 3;
  bool mobile = false;
  bool usageAccess = false;
  bool _awaitingAccess = false;

  Session get session => AppScope.read(context).session;
  Api get api => session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      mobile = session.prefs.getBool('playing_mobile') ?? false;
      _load();
      _search();
      _checkAccess();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _debounce?.cancel();
    for (final c in [search, note, steam]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Повернулися з системних налаштувань «Доступ до використання» — перевіряємо й вмикаємо.
    if (state == AppLifecycleState.resumed && _awaitingAccess) {
      _awaitingAccess = false;
      _checkAccess().then((_) {
        if (usageAccess) _setMobile(true);
      });
    }
  }

  Future<void> _load() async {
    try {
      final result = await api.get(Api.site('/me/playing'));
      if (mounted) setState(() => data = result);
    } catch (e) {
      if (mounted) loadFailed(e, first: data == null);
    }
  }

  Future<void> _checkAccess() async {
    if (!Platform.isAndroid) return;
    try {
      final ok = await _channel.invokeMethod<bool>('usageAccess') ?? false;
      if (mounted) setState(() => usageAccess = ok);
    } catch (_) {}
  }

  Future<void> _search() async {
    final q = search.text.trim();
    try {
      final result = await api.get(Api.site('/me/playing/search?q=${Uri.encodeQueryComponent(q)}'));
      if (mounted && q == search.text.trim()) setState(() => options = [...maps(result['servers']), ...maps(result['games'])]);
    } catch (_) {}
  }

  Future<void> _act(Future<dynamic> Function() action) async {
    if (await attempt(context, action)) await _load();
  }

  /// Ігри з телефона: потрібен «Доступ до використання»; перевірка — у фоні раз на 15 хвилин.
  Future<void> _setMobile(bool on) async {
    if (on && !usageAccess) {
      final go = await confirm(
        context,
        tr('Доступ до використання'),
        text: tr('Щоб GameCon бачив, у яку гру ви граєте на телефоні, дозвольте «Доступ до використання» для GameCon у налаштуваннях, що відкриються. На сервер надсилається лише гра, що на екрані (застосунки категорії «Ігри» або з каталогу GameCon), — нічого іншого.'),
        action: tr('Відкрити налаштування'),
      );
      if (!go) return;
      _awaitingAccess = true;
      await _channel.invokeMethod('openUsageAccess');
      return;
    }
    try {
      if (on) {
        final packages = await api.get('/api/v1/me/playing/packages');
        final list = (packages['packages'] is List ? packages['packages'] as List : const []).map((p) => '$p').join(',');
        await session.prefs.setString('game_packages', list);
      } else {
        await api.post('/api/v1/me/playing/mobile', {'package': null});
      }
      await session.prefs.setBool('playing_mobile', on);
      await _channel.invokeMethod('playingSchedule', {'enabled': on});
      if (on) await _channel.invokeMethod('playingCheck');
      if (!mounted) return;
      setState(() => mobile = on);
      toast(context, on ? tr('Готово: гра з телефона з’являтиметься в статусі.') : tr('Ігри з телефона більше не показуються.'));
      await _load();
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return firstLoad(const ScreenSkeleton(id: 'playing', like: SkeletonLike.settings), _load);
    final playing = d['playing'] is Map ? mapOf(d['playing']) : null;
    final discord = mapOf(d['discord']);
    final steamInfo = mapOf(d['steam']);
    final hoursList = (d['hours'] is List ? d['hours'] as List : const [1, 3, 6, 12, 24]).map((h) => intOf(h)).toList();

    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(tr('Граю в…'), subtitle: tr('Статус біля аватарки: де ви зараз граєте. Ставиться сам або вручну.')),
        if (playing != null)
          Glass(
            child: Row(children: [
              Expanded(child: Align(alignment: Alignment.centerLeft, child: PlayingBadge(playing))),
              Text(playing['auto'] == true ? tr('автоматично') : tr('вручну'), style: body(11.5, color: faint)),
              IconButton(
                tooltip: tr('Прибрати'),
                onPressed: () => _act(() => api.delete(Api.site('/me/playing'))),
                icon: NeonIcon(LucideIcons.x, size: 18, color: muted),
              ),
            ]),
          ),
        if (playing != null && playing['id'] != null) ...[const SizedBox(height: 12), PlayingTogether(key: ValueKey('${playing['label']}'))],
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(tr('Автоматично'), style: body(15, weight: FontWeight.w700))),
              GcSwitch(value: d['auto'] == true, onChanged: (v) => _act(() => api.put(Api.site('/me/playing/auto'), {'auto': v}))),
            ]),
            const SizedBox(height: 6),
            Text(tr('Статус ставиться сам, щойно ви запускаєте гру.'), style: body(12.5, color: muted)),
            const SizedBox(height: 12),
            if (Platform.isAndroid) ...[
              Row(children: [
                Icon(LucideIcons.smartphone, size: 18, color: primary),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(tr('Ігри на цьому телефоні'), style: body(14, weight: FontWeight.w600)),
                    Text(usageAccess ? tr('Доступ до використання надано') : tr('Потрібен «Доступ до використання»'), style: body(12, color: usageAccess ? green : faint)),
                  ]),
                ),
                GcSwitch(value: mobile && usageAccess, onChanged: _setMobile),
              ]),
              Divider(height: 24, color: line),
            ],
            ActionRow(
              leading: [
                Icon(LucideIcons.messageCircle, size: 18, color: primary),
                const SizedBox(width: 10),
              ],
              action: [
                if (discord['linked'] != true)
                  TextButton(
                    onPressed: () => launchUrl(Uri.parse('${Api.root}/auth/discord'), mode: LaunchMode.externalApplication),
                    child: Text(tr('Підключити'), style: body(13, color: primary, weight: FontWeight.w700)),
                  ),
              ],
              label: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Discord', style: body(14, weight: FontWeight.w600)),
                  Text(
                    discord['linked'] == true
                        ? tr('Підключено. Будьте на Discord-сервері GameCon і ввімкніть показ активності.')
                        : tr('Підключіть Discord — гра й сервер GTA підтягнуться з вашого статусу в Discord.'),
                    style: body(12, color: faint),
                  ),
              ]),
            ),
            if (steamInfo['available'] == true) ...[
              Divider(height: 24, color: line),
              Row(children: [
                Icon(LucideIcons.monitor, size: 18, color: primary),
                const SizedBox(width: 10),
                Expanded(child: Text(tr('Steam (ігри на ПК)'), style: body(14, weight: FontWeight.w600))),
                if (steamInfo['linked'] == true)
                  TextButton(
                    onPressed: () => _act(() => api.delete(Api.site('/me/playing/steam'))),
                    child: Text(tr('Відключити'), style: body(13, color: dangerSoft)),
                  ),
              ]),
              if (steamInfo['linked'] != true) ...[
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: GcField(controller: steam, label: tr('Посилання на профіль Steam'), keyboard: TextInputType.url, dense: true)),
                  const SizedBox(width: 8),
                  PrimaryButton(
                    label: tr('Підключити'),
                    expand: false,
                    compact: true,
                    onPressed: () => _act(() => api.post(Api.site('/me/playing/steam'), {'profile': steam.text.trim()})),
                  ),
                ]),
              ] else
                Text(tr('Підключено'), style: body(12, color: green)),
            ],
          ]),
        ),
        SectionLabel(tr('Вручну')),
        GcField(
          controller: search,
          label: tr('Сервер GTA або гра'),
          icon: LucideIcons.search,
          dense: true,
          onChanged: (_) {
            _debounce?.cancel();
            _debounce = Timer(const Duration(milliseconds: 300), _search);
          },
        ),
        const SizedBox(height: 6),
        for (final o in options)
          ListTile(
            contentPadding: EdgeInsets.zero,
            selected: picked?['kind'] == o['kind'] && picked?['id'] == o['id'],
            selectedTileColor: activeGlass,
            leading: text(o['icon']) != null
                ? NetImage(text(o['icon']), width: 36, height: 36, radius: 9)
                : Icon(o['kind'] == 'server' ? LucideIcons.server : LucideIcons.gamepad2, color: muted),
            title: FitText(text(o['label']) ?? '', style: body(14)),
            subtitle: Text(text(o['hint']) ?? '', style: body(11.5, color: faint)),
            onTap: () => setState(() => picked = o),
          ),
        if (picked != null) ...[
          const SizedBox(height: 8),
          GcField(controller: note, label: tr('Підпис: сім’я, персонаж… (необов’язково)')),
          const SizedBox(height: 8),
          ChipRow(options: [for (final h in hoursList) ('$h', tr('на {h} год', {'h': h}))], selected: '$hours', onSelect: (v) => setState(() => hours = int.parse(v))),
          const SizedBox(height: 10),
          PrimaryButton(
            label: tr('Поставити «Граю в {v}»', {'v': picked!['label']}),
            icon: LucideIcons.gamepad2,
            onPressed: () => _act(() => api.put(Api.site('/me/playing'), {'kind': picked!['kind'], 'id': picked!['id'], 'note': note.text.trim(), 'hours': hours})),
          ),
        ],
      ],
    );
  }
}


/// «Граємо зараз»: друзі в тій самій грі й кнопка «Голосова з друзями» (паті з голосовою кімнатою + запрошення).
class PlayingTogether extends StatefulWidget {
  const PlayingTogether({super.key});

  @override
  State<PlayingTogether> createState() => _PlayingTogetherState();
}

class _PlayingTogetherState extends SafeState<PlayingTogether> {
  List<Map<String, dynamic>>? friends;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final d = await AppScope.read(context).session.api.get(Api.site('/me/playing/friends'));
        if (mounted) setState(() => friends = maps(d['friends']));
      } catch (_) {
        if (mounted) setState(() => friends = []);
      }
    });
  }

  Future<void> _voice() async {
    setState(() => busy = true);
    try {
      final d = await AppScope.read(context).session.api.post(Api.site('/me/playing/voice'));
      if (!mounted) return;
      final invited = intOf(d['invited']);
      toast(context, invited > 0 ? tr('Голосову створено, запрошено друзів: {n}.', {'n': invited}) : tr('Голосову створено. Друзів у цій грі зараз немає — поділіться посиланням.'));
      context.push('/party/${d['party_id']}');
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = friends;
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(LucideIcons.users, size: 18, color: primary),
          const SizedBox(width: 8),
          Expanded(child: Text(tr('Граємо зараз'), style: body(15, weight: FontWeight.w700))),
          if (list != null && list.isNotEmpty) Text(tr('{n} друзів у грі', {'n': list.length}), style: body(12, color: muted)),
        ]),
        const SizedBox(height: 8),
        if (list == null)
          const LoadingSkeleton(id: 'playing_together', like: SkeletonLike.avatars)
        else if (list.isEmpty)
          Text(tr('Друзів у цій грі зараз немає. Голосову все одно можна створити й поділитися посиланням.'), style: body(12.5, color: muted))
        else
          SizedBox(
            height: 36,
            child: Stack(children: [
              for (var i = 0; i < list.length && i < 8; i++)
                Positioned(
                  left: i * 24.0,
                  child: GestureDetector(
                    onTap: () => context.push('/u/${list[i]['username']}'),
                    child: Avatar(url: text(list[i]['avatar_url']), name: text(list[i]['name']) ?? '?', size: 34),
                  ),
                ),
            ]),
          ),
        const SizedBox(height: 10),
        PrimaryButton(
          label: list != null && list.isNotEmpty ? tr('Голосова з друзями') : tr('Створити голосову'),
          icon: LucideIcons.mic,
          busy: busy,
          onPressed: busy ? null : _voice,
        ),
      ]),
    );
  }
}
