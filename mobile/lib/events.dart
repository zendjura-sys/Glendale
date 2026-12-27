import 'core/safe_state.dart';
import 'core/widgets/notched_card.dart';
import 'package:material_ui/material_ui.dart';

import 'core/widgets/arctic_glass/arctic_fit_text.dart';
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

final _kindIcons = {'family': LucideIcons.crown, 'clan': LucideIcons.swords, 'community': LucideIcons.users, 'server': LucideIcons.server, 'game': LucideIcons.gamepad2, 'party': LucideIcons.headset, 'cinema': LucideIcons.clapperboard};

final _months = [tr('січня'), tr('лютого'), tr('березня'), tr('квітня'), tr('травня'), tr('червня'), tr('липня'), tr('серпня'), tr('вересня'), tr('жовтня'), tr('листопада'), tr('грудня')];
final _weekdays = [tr('понеділок'), tr('вівторок'), tr('середа'), tr('четвер'), tr('пʼятниця'), tr('субота'), tr('неділя')];

/// Один календар: події сімей, кланів, спільнот, серверів, ігор, паті й кіновечорів; «піду / не піду» — через ті самі дії сайту.
class EventsScreen extends StatefulWidget {
  const EventsScreen({super.key});

  @override
  State<EventsScreen> createState() => _EventsScreenState();
}

class _EventsScreenState extends SafeState<EventsScreen> with FirstLoad {
  Map<String, dynamic>? data;
  String kind = '';
  DateTime? day;

  Api get api => AppScope.read(context).session.api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final result = await api.get(Api.site('/events${kind.isEmpty ? '' : '?kind=$kind'}'));
      if (mounted) setState(() => data = result);
    } catch (e) {
      if (mounted) loadFailed(e, first: data == null);
    }
  }

  Future<void> _rsvp(Map<String, dynamic> e, bool going) async {
    final url = text(e['rsvp_url']);
    if (url == null) return;
    final body = e['kind'] == 'clan' ? <String, dynamic>{} : {'going': going};
    if (await attempt(context, () => api.post(Api.site(url), body))) await _load();
  }

  Future<void> _lead(int minutes) async {
    if (await attempt(context, () => api.put(Api.site('/events/reminder'), {'lead': minutes}))) await _load();
  }

  static String _leadLabel(int minutes) => minutes >= 1440 ? tr('За добу') : (minutes >= 60 ? tr('За годину') : tr('За {minutes} хв', {'minutes': minutes}));

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) return firstLoad(const ScreenSkeleton(id: 'events', like: SkeletonLike.listing), _load);
    final events = maps(d['events']);
    final kinds = mapOf(d['kinds']);
    final days = <String, List<Map<String, dynamic>>>{};
    final counts = <DateTime, int>{};
    for (final e in events) {
      final at = DateTime.tryParse(text(e['starts_at']) ?? '')?.toLocal();
      if (at == null) continue;
      final date = DateTime(at.year, at.month, at.day);
      counts[date] = (counts[date] ?? 0) + 1;
      if (day != null && date != day) continue;
      final label = '${_weekdays[at.weekday - 1]}, ${at.day} ${_months[at.month - 1]}';
      (days[label] ??= []).add(e);
    }

    return ScreenScroll(
      onRefresh: _load,
      children: [
        PageTitle(tr('Календар подій'), trailing: RoundIcon(icon: LucideIcons.calendarClock, tooltip: tr('Релізи і сезони'), onTap: () => context.push('/events/releases')), subtitle: tr('Усе заплановане в одному місці. Час — за годинником вашого телефона.')),
        ChipRow(
          options: [('', tr('Усі')), for (final e in kinds.entries) (e.key, '${e.value}')],
          selected: kind,
          onSelect: (v) {
            setState(() {
              kind = v;
              day = null;
            });
            _load();
          },
        ),
        const SizedBox(height: 10),
        _DayStrip(counts: counts, day: day, onPick: (v) => setState(() => day = v)),
        const SizedBox(height: 12),
        if (days.isEmpty)
          EmptyState(
            icon: LucideIcons.calendarDays,
            title: day == null ? tr('Найближчих подій немає') : tr('Цього дня подій немає'),
            text: kind == 'game' ? tr('Шоукейси, трансляції й виходи ігор з’являються тут автоматично.') : tr('Події з’являються, коли їх створюють у сім’ї, клані, спільноті або на сторінці сервера.'),
          ),
        for (final day in days.entries) ...[
          Padding(
            padding: const EdgeInsets.only(top: 6, bottom: 8),
            child: Text(day.key[0].toUpperCase() + day.key.substring(1), style: body(14, color: soft, weight: FontWeight.w700)),
          ),
          for (final e in day.value) Padding(padding: const EdgeInsets.only(bottom: 8), child: EventTile(event: e, onRsvp: (going) => _rsvp(e, going))),
        ],
        if (d['reminder_leads'] is List) ...[
          const SizedBox(height: 10),
          Row(children: [
            Icon(LucideIcons.bell, size: 18, color: primary),
            const SizedBox(width: 10),
            Expanded(child: Text(tr('Нагадати перед початком'), style: body(14, weight: FontWeight.w600))),
            GcSelect<int>(
              value: intOf(d['reminder_lead']),
              items: [for (final m in d['reminder_leads'] as List) (intOf(m), _leadLabel(intOf(m)))],
              onChanged: (v) => v == null ? null : _lead(v),
            ),
          ]),
        ],
      ],
    );
  }
}

/// Два тижні стрічкою: крапка — того дня щось є; дотик лишає в списку тільки цей день.
class _DayStrip extends StatelessWidget {
  const _DayStrip({required this.counts, required this.day, required this.onPick});
  final Map<DateTime, int> counts;
  final DateTime? day;
  final ValueChanged<DateTime?> onPick;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(children: [
        for (var i = 0; i < 14; i++) _cell(context, DateTime(now.year, now.month, now.day + i), Theme.of(context).colorScheme.onPrimary),
      ]),
    );
  }

  Widget _cell(BuildContext context, DateTime date, Color onAccent) {
    final on = date == day;
    final count = counts[date] ?? 0;
    final color = on ? onAccent : (count > 0 ? ink : muted);

    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: Semantics(
        button: true,
        selected: on,
        label: '${_weekdays[date.weekday - 1]}, ${date.day} ${_months[date.month - 1]} · ${tr('Подій: {n}', {'n': count})}',
        excludeSemantics: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => onPick(on ? null : date),
          child: Container(
            width: 48,
            height: grow(context, 64, 36),
            decoration: BoxDecoration(color: on ? primary : raised, borderRadius: BorderRadius.circular(14)),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Text(_weekdays[date.weekday - 1].substring(0, 2), style: body(12, color: color)),
              Text('${date.day}', style: body(16, color: color, weight: FontWeight.w700)),
              const SizedBox(height: 3),
              Container(width: 6, height: 6, decoration: BoxDecoration(shape: BoxShape.circle, color: count == 0 ? Colors.transparent : (on ? onAccent : primary))),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Подія з календаря: час (або «весь день»), де, хто йде, посилання (Discord, трансляція), «піду / не піду».
class EventTile extends StatelessWidget {
  const EventTile({required this.event, required this.onRsvp, super.key});
  final Map<String, dynamic> event;
  final void Function(bool going) onRsvp;

  @override
  Widget build(BuildContext context) {
    final at = DateTime.tryParse(text(event['starts_at']) ?? '')?.toLocal();
    final where = mapOf(event['where']);
    final status = text(event['status']);
    // Клани й спільноти — перемикач «Піду» (повторне натискання знімає відмітку).
    final isToggle = event['can_decline'] != true;
    final isGame = event['kind'] == 'game';
    final link = text(event['url']);
    // Подія — цільна картка: тип події в мітці, час і назва — на її рівні.
    return NotchedCard(
      padding: const EdgeInsets.all(12),
      radius: 18,
      badge: NotchBadge(text(event['type_label']) ?? tr('Подія'), dot: status == 'going' ? const Color(0xFF3EE0A8) : primary),
      title: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 56,
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
            child: Column(children: [
              event['all_day'] == true
                  ? Text(tr('Весь\nдень'), textAlign: TextAlign.center, style: body(11.5, weight: FontWeight.w700))
                  : Text(at == null ? '—' : '${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}', style: body(15, weight: FontWeight.w700)),
              const SizedBox(height: 4),
              Icon(_kindIcons[event['kind']] ?? LucideIcons.calendarDays, size: 15, color: primary),
            ]),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                GestureDetector(
                  onTap: () => context.push(appPathFor(text(where['url']))),
                  child: Text(text(where['name']) ?? '', style: body(12, color: muted)),
                ),
                if (text(event['host']) != null) Text('· ${event['host']}', style: body(12, color: faint)),
              ]),
              const SizedBox(height: 4),
              Text(text(event['title']) ?? '', style: body(15, weight: FontWeight.w600)),
              if (text(event['description']) != null) FitText(text(event['description'])!, style: body(13, color: muted), maxLines: 2),
              const SizedBox(height: 4),
              Wrap(spacing: 12, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if (event['rsvp_url'] != null || intOf(event['going_count']) > 0) Text('${isGame ? tr('Цікаво') : tr('Іде')}: ${event['going_count'] ?? 0}', style: body(12, color: faint)),
                if (link != null)
                  GestureDetector(
                    onTap: () => launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(LucideIcons.externalLink, size: 13, color: primary),
                      const SizedBox(width: 4),
                      Text(
                        link.contains('discord.com') ? tr('Відкрити в Discord') : (RegExp(r'twitch\.tv|youtube\.com|youtu\.be').hasMatch(link) ? tr('Дивитися трансляцію') : tr('Докладніше')),
                        style: body(12, color: primary, weight: FontWeight.w600),
                      ),
                    ]),
                  ),
              ]),
            ]),
          ),
        ]),
      child: event['rsvp_url'] == null
          // Паті, рейд, зміна…: участь — на сторінці самого заходу.
          ? GhostButton(label: tr('Відкрити'), icon: LucideIcons.arrowRight, compact: true, onPressed: () => context.push(appPathFor(text(where['url']))))
          : event['ticket_url'] != null
          ? Text(status == 'going' ? tr('Ваш квиток — на сторінці зустрічі') : tr('Вхід за квитком'), style: body(13, color: soft))
          : Row(children: [
          Expanded(
            child: status == 'going'
                ? PrimaryButton(label: isGame ? tr('Цікаво') : tr('Піду'), icon: LucideIcons.check, compact: true, onPressed: isToggle ? () => onRsvp(false) : null)
                : GhostButton(label: isGame ? tr('Цікаво') : tr('Піду'), icon: LucideIcons.check, compact: true, onPressed: () => onRsvp(true)),
          ),
          if (event['can_decline'] == true) ...[
            const SizedBox(width: 8),
            Expanded(
              child: GhostButton(
                label: isGame ? tr('Не цікаво') : tr('Не піду'),
                icon: LucideIcons.x,
                compact: true,
                color: status == 'declined' ? dangerSoft : ink,
                onPressed: status == 'declined' ? null : () => onRsvp(false),
              ),
            ),
          ],
        ]),
    );
  }
}
