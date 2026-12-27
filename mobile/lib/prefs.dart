import 'dart:async';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'core/safe_state.dart';
import 'skeletons.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'connection_check.dart';
import 'chat_bubble.dart';
import 'engagement.dart';
import 'i18n.dart';
import 'notify_actions.dart';
import 'reset_defaults.dart';
import 'settings.dart' show DigestSwitch;
import 'site_parity.dart' show NewsEmailSwitch, askParentPin;
import 'sound_check.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'ui/glass_controls.dart';

// «Сповіщення, тихі години й стрічка» — ті самі налаштування, що на сайті (settings/appearance і
// перемикачі settings/*): які сповіщення надсилати, тихі години, звук, близькі друзі, заглушені
// слова, спойлери, святкові прикраси, режим стрімера, економія трафіку, приховування мату.

class NotifyPrefsScreen extends StatefulWidget {
  const NotifyPrefsScreen({super.key});

  @override
  State<NotifyPrefsScreen> createState() => _NotifyPrefsScreenState();
}

class _NotifyPrefsScreenState extends SafeState<NotifyPrefsScreen> with FirstLoad {
  Map<String, dynamic>? base;
  Map<String, bool> notify = {};
  bool quiet = false;
  String quietFrom = '23:00', quietTo = '08:00';
  Set<int> close = {};
  List<String> words = [];
  /// Хештеги, за якими людина стежить; null — функцію вимкнено.
  List<String>? topics;
  final topic = TextEditingController();
  bool hideSpoilers = false, seasonal = true, showVisitors = false;
  Timer? _timer;
  late final Session _session = AppScope.read(context).session;
  final word = TextEditingController();

  Api get api => _session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    word.dispose();
    // Пішли одразу після зміни — вона все одно зберігається.
    if (_timer?.isActive ?? false) {
      _timer!.cancel();
      unawaited(_send().then<void>((_) => _session.refreshMe(), onError: (_) {}));
    }
    topic.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await api.get(Api.site('/settings/appearance'));
      if (!mounted) return;
      final q = mapOf(d['quiet']);
      setState(() {
        base = d;
        notify = {for (final e in mapOf(d['notify']).entries) e.key: e.value == true};
        quiet = q['enabled'] == true;
        quietFrom = text(q['from']) ?? '23:00';
        quietTo = text(q['to']) ?? '08:00';
        close = {for (final id in (d['closeFriends'] as List? ?? const [])) intOf(id)};
        words = [for (final w in (d['muteWords'] as List? ?? const [])) '$w'];
        topics = d['topics'] is List ? [for (final t in d['topics'] as List) '$t'] : null;
        hideSpoilers = d['hideSpoilers'] == true;
        seasonal = d['seasonal'] != false;
        showVisitors = d['show_visitors'] == true;
      });
    } catch (e) {
      if (mounted) loadFailed(e, first: base == null);
    }
  }

  Future<void> _toggleTopic(String tag) async {
    try {
      final r = await api.post(Api.site('/t/${Uri.encodeComponent(tag)}/follow'));
      if (!mounted) return;
      setState(() => topics = [for (final t in (r['topics'] as List? ?? const [])) '$t']);
      topic.clear();
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  /// Зміна зберігається сама, щойно людина спинилася.
  void _set(VoidCallback change) {
    setState(change);
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 700), () => unawaited(_save()));
  }

  Future<void> _save() async {
    if (await attempt(context, _send, success: tr('Збережено.'))) await _session.refreshMe();
  }

  Future<dynamic> _send() {
    final d = base!;
    return api.put(Api.site('/settings/appearance'), {
      // Обов’язкові поля форми сайту — як є, міняємо лише своє.
      'palette': text(d['palette']) ?? 'default',
      'languages': d['languages'] ?? const [],
      'looking_for_group': d['looking_for_group'] == true,
      'quiet_enabled': quiet,
      'quiet_from': quietFrom,
      'quiet_to': quietTo,
      'notify': notify,
      'close_friends': close.toList(),
      'mute_words': words,
      'hide_spoilers': hideSpoilers,
      'seasonal': seasonal,
      'show_visitors': showVisitors,
    });
  }

  /// Віджети головної (спільні з сайтом): які показувати над стрічкою.
  List<String> _widgets() {
    final saved = AppScope.read(context).session.me?['home_widgets'];
    return saved is List ? [for (final w in saved) '$w'] : const ['streak', 'ready', 'online', 'suggestions', 'birthdays'];
  }

  Future<void> _setWidget(String key, bool on) async {
    final next = [for (final w in _widgets()) if (w != key) w, if (on) key];
    final session = AppScope.read(context).session;
    if (await attempt(context, () => api.put(Api.site('/settings/home-widgets'), {'widgets': next}))) {
      await session.refreshMe();
      if (mounted) setState(() {});
    }
  }

  Future<void> _instant(String path, Map<String, dynamic> body) async {
    final session = AppScope.read(context).session;
    final put = path.endsWith('profanity') || path.endsWith('teen-mode');
    if (await attempt(context, () => put ? api.put(Api.site(path), body) : api.patch(Api.site(path), body))) await session.refreshMe();
  }

  Future<void> _pickTime(bool from) async {
    final parts = (from ? quietFrom : quietTo).split(':');
    final picked = await pickGlassTime(context: context, initialTime: TimeOfDay(hour: int.parse(parts[0]), minute: int.parse(parts[1])));
    if (picked == null) return;
    final value = '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
    _set(() => from ? quietFrom = value : quietTo = value);
  }

  @override
  Widget build(BuildContext context) {
    final d = base;
    if (d == null) return firstLoad(const ScreenSkeleton(id: 'notify_prefs', like: SkeletonLike.settings), _load);
    final session = AppScope.of(context).session;
    final prefs = mapOf(session.me?['prefs']);
    final labels = {
      'likes': tr('Вподобання'),
      'comments': tr('Коментарі'),
      'mentions': tr('Згадки'),
      'events': tr('Події й турніри'),
      'playing': tr('Друзі почали грати'),
      'push': tr('Push на телефон'),
      'email': tr('Листи на пошту'),
    };
    final sounds = {'off': tr('Без звуку'), 'soft': tr('М’який'), 'pixel': tr('Піксель'), 'arcade': tr('Аркада'), 'drop': tr('Крапля')};
    final friends = maps(d['friends']);
    Widget toggle(String title, bool value, ValueChanged<bool> onChanged, {String? subtitle}) => SwitchListTile(
      contentPadding: EdgeInsets.zero,
      value: value,
      title: Text(title, style: body(14.5, weight: FontWeight.w600)),
      subtitle: subtitle == null ? null : Text(subtitle, style: body(12.5, color: muted)),
      onChanged: onChanged,
    );
    return ScreenScroll(children: [
      PageTitle(tr('Сповіщення й стрічка'), back: true, fallback: '/settings', subtitle: tr('Що надсилати, коли мовчати й що ховати в стрічці.')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Сповіщення'), icon: LucideIcons.bell),
          for (final key in labels.keys.where(notify.containsKey)) toggle(labels[key]!, notify[key]!, (v) => _set(() => notify[key] = v)),
          const SizedBox(height: 6),
          Text(tr('Звук сповіщень'), style: body(13, color: muted)),
          const SizedBox(height: 6),
          Segmented(
            scroll: true,
            options: [for (final e in sounds.entries) SegmentOption(e.key, e.value)],
            selected: text(prefs['notify_sound']) ?? 'soft',
            onSelect: (v) => _instant('/settings/notify-sound', {'notify_sound': v}),
          ),
          const CategorySoundsCard(),
        ]),
      ),
      const ChatBubblesCard(),
      const SizedBox(height: 12),
      Glass(
        child: ListTile(
          contentPadding: EdgeInsets.zero,
          leading: Icon(LucideIcons.mic, color: muted),
          title: Text(tr('Перевірити звук'), style: body(14.5, weight: FontWeight.w600)),
          subtitle: Text(tr('Чи чути вас у дзвінках і голосових кімнатах.'), style: body(12.5, color: muted)),
          trailing: Icon(LucideIcons.chevronRight, color: faint),
          onTap: () => unawaited(showSoundCheck(context)),
        ),
      ),
      const SizedBox(height: 12),
      Glass(
        child: ListTile(
          contentPadding: EdgeInsets.zero,
          leading: Icon(LucideIcons.activity, color: muted),
          title: Text(tr('Перевірити зв’язок'), style: body(14.5, weight: FontWeight.w600)),
          subtitle: Text(tr('Де гальмує: у вас, у нас чи в дзвінках.'), style: body(12.5, color: muted)),
          trailing: Icon(LucideIcons.chevronRight, color: faint),
          onTap: () => unawaited(showConnectionCheck(context)),
        ),
      ),
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Тихі години'), icon: LucideIcons.moon),
          toggle(tr('Не турбувати вночі'), quiet, (v) => _set(() => quiet = v), subtitle: tr('Сповіщення приходять беззвучно.')),
          if (quiet)
            Row(children: [
              Expanded(child: GhostButton(label: tr('з {t}', {'t': quietFrom}), compact: true, onPressed: () => _pickTime(true))),
              const SizedBox(width: 8),
              Expanded(child: GhostButton(label: tr('до {t}', {'t': quietTo}), compact: true, onPressed: () => _pickTime(false))),
            ]),
        ]),
      ),
      const SizedBox(height: 12),
      Glass(child: Column(children: const [DigestSwitch(), NewsEmailSwitch()])),
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Стрічка'), icon: LucideIcons.newspaper),
          toggle(tr('Ховати спойлери'), hideSpoilers, (v) => _set(() => hideSpoilers = v)),
          toggle(tr('Святкові прикраси'), seasonal, (v) => _set(() => seasonal = v), subtitle: tr('Сніг, кажани, вогники — до свят.')),
          const EventFrameToggle(),
          toggle(tr('Приховувати мат зірочками'), prefs['hide_profanity'] == true, (v) => _instant('/settings/account/profanity', {'hide': v})),
          if (AppScope.read(context).session.pluginOn('home_widgets'))
            for (final (key, label) in [('streak', tr('Серія днів і «Цього дня»')), ('online', tr('Зараз онлайн')), ('suggestions', tr('Можливо, ви знайомі'))])
              toggle(label, _widgets().contains(key), (v) => _setWidget(key, v)),
          const SizedBox(height: 6),
          Text(tr('Заглушені слова — записи з ними не показуються'), style: body(13, color: muted)),
          const SizedBox(height: 6),
          Row(children: [
            Expanded(child: GcField(controller: word, label: tr('Слово чи фраза'), dense: true)),
            IconButton(
              tooltip: tr('Додати'),
              icon: Icon(LucideIcons.plus, color: accent),
              onPressed: () {
                final w = word.text.trim();
                if (w.isEmpty || words.contains(w) || words.length >= 20) return;
                _set(() => words.add(w));
                word.clear();
              },
            ),
          ]),
          Wrap(spacing: 6, runSpacing: 6, children: [for (final w in words) InputChip(label: Text(w, style: body(13)), onDeleted: () => _set(() => words.remove(w)))]),
          if (topics != null) ...[
            const SizedBox(height: 14),
            Text(tr('Хештеги, за якими ви стежите'), style: body(13, color: muted)),
            const SizedBox(height: 6),
            Row(children: [
              Expanded(child: GcField(controller: topic, label: tr('Хештег'), dense: true)),
              IconButton(
                tooltip: tr('Стежити'),
                icon: Icon(LucideIcons.plus, color: accent),
                onPressed: () {
                  final tag = topic.text.trim().replaceFirst('#', '').toLowerCase();
                  if (tag.length >= 2 && !topics!.contains(tag)) unawaited(_toggleTopic(tag));
                },
              ),
            ]),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final t in topics!)
                InputChip(label: Text('#$t', style: body(13)), onPressed: () => context.push('/t/${Uri.encodeComponent(t)}'), deleteButtonTooltipMessage: tr('Не стежити за #{tag}', {'tag': t}), onDeleted: () => unawaited(_toggleTopic(t))),
            ]),
          ],
        ]),
      ),
      const SizedBox(height: 12),
      // Підлітковий режим: до 18 років за датою народження — увімкнений завжди.
      Builder(builder: (context) {
        final teen = mapOf(session.me?['teen_mode']);
        final locked = teen['locked'] == true;
        return Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Підлітковий режим'), icon: LucideIcons.shieldCheck),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: teen['on'] == true,
              title: Text(tr('Підлітковий режим'), style: body(14.5, weight: FontWeight.w600)),
              subtitle: Text(
                locked
                    ? tr('Увімкнено за датою народження й діє до 18 років.')
                    : tr('Писати в особисті зможуть лише друзі, незнайомі дорослі не бачитимуть вас у пошуку, образливі слова й паті 18+ буде приховано.'),
                style: body(12.5, color: muted),
              ),
              onChanged: locked
                  ? null
                  : (v) async {
                      // Якщо батьки задали PIN, без нього режим не вимкнути.
                      String? pin;
                      if (!v) {
                        pin = await askParentPin(context, title: tr('Батьківський PIN (якщо батьки його задали)'));
                        if (pin == null) return;
                      }
                      await _instant('/settings/account/teen-mode', {'on': v, if (pin != null && pin.isNotEmpty) 'parent_pin': pin});
                    },
            ),
          ]),
        );
      }),
      if (friends.isNotEmpty) ...[
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Близькі друзі'), icon: LucideIcons.heart),
            Text(tr('Історії «для близьких» бачитимуть лише вони.'), style: body(12.5, color: muted)),
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final f in friends)
                SelectPill(
                  label: text(f['name']) ?? '',
                  selected: close.contains(intOf(f['id'])),
                  onTap: () => _set(() => close.contains(intOf(f['id'])) ? close.remove(intOf(f['id'])) : close.add(intOf(f['id']))),
                ),
            ]),
          ]),
        ),
      ],
      const SizedBox(height: 12),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          CardTitle(tr('Режими'), icon: LucideIcons.sparkles),
          toggle(tr('Режим стрімера'), prefs['streamer_mode'] == true, (v) => _instant('/settings/streamer-mode', {'streamer_mode': v}), subtitle: tr('Ховає пошту, номер і особисте під час трансляції.')),
          toggle(tr('Вмикати під час мого ефіру'), prefs['streamer_mode_auto'] != false, (v) => _instant('/settings/streamer-mode', {'streamer_mode_auto': v}), subtitle: tr('Поки йде ваш LiveCast чи GameCast, режим стримера вмикається сам.')),
          toggle(tr('Економія трафіку'), prefs['data_saver'] == true, (v) => _instant('/settings/data-saver', {'data_saver': v}), subtitle: tr('Без автовідтворення, голосові — у нижчій якості.')),
          toggle(tr('Нічна стрічка'), prefs['night_feed'] != false, (v) => _instant('/settings/night-feed', {'night_feed': v}), subtitle: tr('З 23:00 до 06:00 — лише друзі й сім’я, відео не грають самі, екран темніший.')),
          toggle(tr('Сама в мобільній мережі'), prefs['data_saver_auto'] != false, (v) => _instant('/settings/data-saver', {'data_saver_auto': v}), subtitle: tr('Економія вмикається, коли телефон на мобільному інтернеті.')),
          Padding(
            padding: const EdgeInsets.only(top: 10, bottom: 4),
            child: Text(tr('Режим для дальтоників'), style: body(14, weight: FontWeight.w600)),
          ),
          Text(tr('Статуси й позначки — не лише кольором, а й значком'), style: body(12.5, color: muted)),
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (id, label) in [('none', tr('Звичайні кольори')), ('protanopia', tr('Протанопія')), ('deuteranopia', tr('Дейтеранопія')), ('tritanopia', tr('Тританопія'))])
              SelectPill(label: label, selected: (text(prefs['color_vision']) ?? 'none') == id, onTap: () => _instant('/settings/color-vision', {'color_vision': id})),
          ]),
          const SizedBox(height: 6),
          if (d.containsKey('show_visitors')) toggle(tr('Показувати гостей профілю'), showVisitors, (v) => _set(() => showVisitors = v)),
        ]),
      ),
      ResetDefaults(sections: const ['notifications', 'feed'], onDone: _load),
    ]);
  }
}
