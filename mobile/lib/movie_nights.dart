import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'api.dart';
import 'cinema_ui.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

String _when(String? iso) {
  final d = DateTime.tryParse(iso ?? '')?.toLocal();
  if (d == null) return '';
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}.${two(d.month)} ${two(d.hour)}:${two(d.minute)}';
}

/// Кіновечір: друзі голосують за фільм, у призначений час переможець відкривається спільним переглядом.
class MovieNightsScreen extends StatefulWidget {
  const MovieNightsScreen({super.key});

  @override
  State<MovieNightsScreen> createState() => _MovieNightsScreenState();
}

class _MovieNightsScreenState extends State<MovieNightsScreen> {
  int _version = 0;

  Api get api => AppScope.read(context).session.api;

  Future<void> _act(Future<Map<String, dynamic>> Function() call) async {
    try {
      final r = await call();
      if (!mounted) return;
      toast(context, tr(text(r['message']) ?? 'Готово'));
      setState(() => _version++);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Remote(
      watch: _version,
      load: () => api.get(Api.site('/cinema/nights')),
      builder: (data, reload) {
        final nights = maps(data['nights']);
        final friends = maps(data['friends']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            const CinemaNav(active: 'nights'),
            const SizedBox(height: 14),
            PrimaryButton(
              label: tr('Новий кіновечір'),
              icon: LucideIcons.popcorn,
              onPressed: () async {
                final created = await showGcSheet<bool>(
                  context,
                  title: tr('Новий кіновечір'),
                  subtitle: tr('Запропонуйте фільми й покличте друзів — у призначений час переможець відкриється спільним переглядом.'),
                  builder: (_) => _CreateNight(friends: friends),
                );
                if (created == true && mounted) setState(() => _version++);
              },
            ),
            const SizedBox(height: 14),
            if (nights.isEmpty)
              EmptyState(icon: LucideIcons.popcorn, title: tr('Кіновечорів поки немає'), text: tr('Створіть перший і покличте друзів.'))
            else
              for (final n in nights) _NightCard(night: n, onAct: _act),
          ],
        );
      },
    );
  }
}

class _NightCard extends StatelessWidget {
  const _NightCard({required this.night, required this.onAct});
  final Map<String, dynamic> night;
  final Future<void> Function(Future<Map<String, dynamic>> Function()) onAct;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    final id = intOf(night['id']);
    final voting = night['status'] == 'voting';
    final party = text(night['party_url']);
    final guests = maps(night['guests']);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: palette.card, borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(night['title']) ?? '', style: display(17)),
              const SizedBox(height: 2),
              Text(
                '${_when(text(night['starts_at']))} · ${tr('Проголосували {n} з {all}', {'n': intOf(night['voted']), 'all': guests.length})}',
                style: body(12, color: soft),
              ),
            ]),
          ),
          if (night['is_host'] == true && voting)
            IconButton(
              tooltip: tr('Скасувати кіновечір'),
              icon: Icon(LucideIcons.x, color: soft),
              onPressed: () => onAct(() => api.delete(Api.site('/cinema/nights/$id'))),
            ),
        ]),
        const SizedBox(height: 10),
        for (final o in maps(night['options']))
          Builder(builder: (context) {
            final movie = mapOf(o['movie']);
            final picked = o['mine'] == true || mapOf(night['winner'])['id'] == movie['id'];
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: voting ? () => onAct(() => api.post(Api.site('/cinema/nights/$id/vote'), {'movie_id': movie['id']})) : null,
                child: Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: picked ? cinemaAccent.withValues(alpha: 0.14) : Colors.transparent,
                    border: Border.all(color: picked ? cinemaAccent.withValues(alpha: 0.5) : soft.withValues(alpha: 0.2)),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(children: [
                    NetImage(text(movie['poster']), width: 36, height: 52, radius: 8),
                    const SizedBox(width: 10),
                    Expanded(child: Text(text(movie['title']) ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600))),
                    Text(tr('Голосів: {n}', {'n': intOf(o['votes'])}), style: body(12, color: soft)),
                    if (o['mine'] == true) Padding(padding: const EdgeInsets.only(left: 6), child: Icon(LucideIcons.check, size: 16, color: cinemaAccent)),
                  ]),
                ),
              ),
            );
          }),
        const SizedBox(height: 4),
        Text([for (final g in guests) '${text(g['name']) ?? text(g['username']) ?? ''}${g['voted'] == true ? ' ✓' : ''}'].join(', '), style: body(12, color: soft)),
        if (party != null) ...[
          const SizedBox(height: 10),
          PrimaryButton(label: tr('До перегляду'), icon: LucideIcons.play, onPressed: () => context.push(party)),
        ] else if (night['is_host'] == true && voting) ...[
          const SizedBox(height: 10),
          PrimaryButton(label: tr('Почати зараз'), icon: LucideIcons.play, onPressed: () => onAct(() => api.post(Api.site('/cinema/nights/$id/start')))),
        ],
      ]),
    );
  }
}

class _CreateNight extends StatefulWidget {
  const _CreateNight({required this.friends});
  final List<Map<String, dynamic>> friends;

  @override
  State<_CreateNight> createState() => _CreateNightState();
}

class _CreateNightState extends State<_CreateNight> {
  final title = TextEditingController(text: tr('Кіновечір'));
  final query = TextEditingController();
  DateTime? at;
  List<Map<String, dynamic>> found = const [];
  final movies = <Map<String, dynamic>>[];
  final guests = <int>{};
  bool busy = false;

  Api get api => AppScope.read(context).session.api;

  @override
  void dispose() {
    title.dispose();
    query.dispose();
    super.dispose();
  }

  Future<void> _search(String q) async {
    if (q.trim().length < 2) return setState(() => found = const []);
    try {
      final r = await api.get(Api.site('/cinema/search?q=${Uri.encodeQueryComponent(q.trim())}'));
      if (mounted && query.text == q) setState(() => found = maps(r['movies']).take(6).toList());
    } catch (_) {}
  }

  Future<void> _pickTime() async {
    final now = DateTime.now();
    final day = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 60)), initialDate: at ?? now);
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(at ?? now.add(const Duration(hours: 2))));
    if (time == null) return;
    setState(() => at = DateTime(day.year, day.month, day.day, time.hour, time.minute));
  }

  Future<void> _submit() async {
    final when = at;
    if (when == null) return;
    setState(() => busy = true);
    try {
      final r = await api.post(Api.site('/cinema/nights'), {
        'title': title.text.trim(),
        'starts_at': when.toUtc().toIso8601String(),
        'movies': [for (final m in movies) m['id']],
        'guests': guests.toList(),
      });
      if (!mounted) return;
      toast(context, tr(text(r['message']) ?? 'Готово'));
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final when = at;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GcField(controller: title, label: tr('Назва')),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          icon: const Icon(LucideIcons.calendarClock, size: 18),
          label: Text(when == null ? tr('Коли дивимося') : _when(when.toIso8601String())),
          onPressed: _pickTime,
        ),
        const SizedBox(height: 12),
        Text(tr('Фільми на вибір (до 5)'), style: body(13, color: soft)),
        const SizedBox(height: 6),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final m in movies)
            InputChip(label: Text(text(m['title']) ?? ''), onDeleted: () => setState(() => movies.remove(m))),
        ]),
        if (movies.length < 5) ...[
          const SizedBox(height: 6),
          GcField(controller: query, label: tr('Знайти фільм'), icon: LucideIcons.search, onChanged: _search),
          for (final f in found.where((f) => !movies.any((m) => m['id'] == f['id'])))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(text(f['title']) ?? '', style: body(14)),
              subtitle: f['year'] == null ? null : Text('${f['year']}', style: body(12, color: soft)),
              onTap: () => setState(() {
                movies.add(f);
                query.clear();
                found = const [];
              }),
            ),
        ],
        const SizedBox(height: 12),
        Text(tr('Кого кличемо'), style: body(13, color: soft)),
        const SizedBox(height: 6),
        if (widget.friends.isEmpty)
          Text(tr('Спершу додайте друзів.'), style: body(13, color: soft))
        else
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final f in widget.friends)
              FilterChip(
                label: Text(text(f['name']) ?? text(f['username']) ?? ''),
                selected: guests.contains(intOf(f['id'])),
                onSelected: (on) => setState(() => on ? guests.add(intOf(f['id'])) : guests.remove(intOf(f['id']))),
              ),
          ]),
        const SizedBox(height: 16),
        PrimaryButton(
          label: tr('Покликати друзів'),
          icon: LucideIcons.send,
          busy: busy,
          onPressed: busy || when == null || movies.isEmpty || guests.isEmpty ? null : _submit,
        ),
      ]),
    );
  }
}
