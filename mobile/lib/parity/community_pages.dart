import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../community_admin.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../ui/glass_controls.dart';
import 'dates.dart';

// ───────────────────────── Спільнота: вікі, календар, канали ─────────────────────────

class CommunityWikiScreen extends StatelessWidget {
  const CommunityWikiScreen({required this.slug, this.page, super.key});
  final String slug;
  final String? page;

  Future<void> _edit(BuildContext context, Api api, Map<String, dynamic>? current, Future<void> Function() reload) async {
    final title = TextEditingController(text: text(current?['title']) ?? '');
    final bodyText = TextEditingController(text: text(current?['body']) ?? '');
    final saved = await showGcSheet<bool>(
      context,
      form: true,
      title: current == null ? tr('Нова сторінка') : tr('Редагувати сторінку'),
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          GcField(controller: title, label: tr('Назва')),
          const SizedBox(height: 10),
          GcField(controller: bodyText, label: tr('Текст'), maxLines: 10),
          const SizedBox(height: 12),
          PrimaryButton(
            label: tr('Зберегти'),
            icon: LucideIcons.check,
            onPressed: () async {
              final ok = await attempt(sheet, () => api.post(Api.site('/c/$slug/wiki'), {'slug': ?text(current?['slug']), 'title': title.text.trim(), 'body': bodyText.text}), success: tr('Збережено.'));
              if (ok && sheet.mounted) Navigator.pop(sheet, true);
            },
          ),
        ]),
    );
    title.dispose();
    bodyText.dispose();
    if (saved == true) await reload();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'community_wiki.${page == null ? 'list' : 'page'}', like: page == null ? SkeletonLike.listing : SkeletonLike.article,
      load: () => api.get(Api.site(page == null ? '/c/$slug/wiki' : '/c/$slug/wiki/$page')),
      builder: (d, reload) {
        final pages = maps(d['pages']);
        final current = d['page'] is Map ? mapOf(d['page']) : null;
        final canEdit = d['can_edit'] == true;
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(current == null ? tr('Вікі «{name}»', {'name': text(mapOf(d['community'])['name']) ?? ''}) : text(current['title']) ?? '', subtitle: current == null ? tr('Правила, гайди й корисне від спільноти.') : tr('Оновлено {d}', {'d': siteDate(current['updated_at'])})),
            if (canEdit)
              Align(
                alignment: Alignment.centerLeft,
                child: GhostButton(label: current == null ? tr('Нова сторінка') : tr('Редагувати'), icon: current == null ? LucideIcons.plus : LucideIcons.pencil, expand: false, compact: true, onPressed: () => _edit(context, api, current, reload)),
              ),
            const SizedBox(height: 12),
            if (current != null) ...[Glass(child: SelectableText(text(current['body']) ?? '', style: body(15, color: ink.withValues(alpha: 0.92)).copyWith(height: 1.55))), const SizedBox(height: 12)],
            if (current != null) ...[WikiHistory(slug: slug, page: current, canEdit: canEdit, onChanged: reload), const SizedBox(height: 12)],
            if (current == null && pages.isEmpty) EmptyState(icon: LucideIcons.bookOpen, title: tr('Вікі поки порожня'), text: tr('Адміністратори можуть додати першу сторінку.')),
            if (current == null)
              for (final p in pages)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Glass(
                    onTap: () => context.push('/communities/$slug/wiki/${p['slug']}'),
                    child: Row(children: [
                      Icon(LucideIcons.fileText, color: accent, size: 20),
                      const SizedBox(width: 12),
                      Expanded(child: Text(text(p['title']) ?? '', style: body(15, weight: FontWeight.w600))),
                      Icon(LucideIcons.chevronRight, color: faint, size: 18),
                    ]),
                  ),
                ),
          ],
        );
      },
    );
  }
}

class CommunityCalendarScreen extends StatelessWidget {
  const CommunityCalendarScreen({required this.slug, super.key});
  final String slug;

  Future<void> _create(BuildContext context, Api api, Future<void> Function() reload) async {
    final title = TextEditingController();
    final place = TextEditingController();
    final details = TextEditingController();
    final address = TextEditingController();
    final capacity = TextEditingController();
    final meetups = AppScope.read(context).session.pluginOn('community_meetups');
    var meetup = false;
    DateTime? at;
    final saved = await showGcSheet<bool>(
      context,
      form: true,
      title: tr('Нова подія'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            GcField(controller: title, label: tr('Назва події')),
            const SizedBox(height: 10),
            // Офлайн-зустріч (група 15): адреса й місткість, реєстрація з QR-квитком.
            if (meetups) ...[
              SegmentedButton<bool>(
                segments: [
                  ButtonSegment(value: false, label: Text(tr('Онлайн'))),
                  ButtonSegment(value: true, label: Text(tr('Офлайн-зустріч / LAN'))),
                ],
                selected: {meetup},
                onSelectionChanged: (v) => setSheet(() => meetup = v.first),
              ),
              const SizedBox(height: 10),
            ],
            if (meetup) ...[
              GcField(controller: address, label: tr('Адреса: місто, вулиця, будинок')),
              const SizedBox(height: 10),
              GcField(controller: capacity, label: tr('Місць (порожньо — без обмежень)'), keyboard: TextInputType.number),
              const SizedBox(height: 10),
            ],
            GcField(controller: place, label: tr('Де: Discord, сервер, місто')),
            const SizedBox(height: 10),
            GcField(controller: details, label: tr('Опис (необов’язково)'), maxLines: 3),
            const SizedBox(height: 10),
            GhostButton(
              label: at == null ? tr('Коли') : siteDate(at!.toIso8601String()),
              icon: LucideIcons.calendarClock,
              compact: true,
              onPressed: () async {
                final now = DateTime.now();
                final day = await pickGlassDate(context: sheet, firstDate: now, lastDate: now.add(const Duration(days: 365)), initialDate: now);
                if (day == null || !sheet.mounted) return;
                final time = await pickGlassTime(context: sheet, initialTime: const TimeOfDay(hour: 20, minute: 0));
                if (time == null) return;
                setSheet(() => at = DateTime(day.year, day.month, day.day, time.hour, time.minute));
              },
            ),
            const SizedBox(height: 12),
            PrimaryButton(
              label: tr('Створити'),
              icon: LucideIcons.check,
              onPressed: () async {
                final ok = await attempt(sheet, () => api.post(Api.site('/c/$slug/events'), {
                      'title': title.text.trim(),
                      'place': place.text.trim(),
                      'description': details.text.trim(),
                      'starts_at': at?.toUtc().toIso8601String(),
                      if (meetup) ...{'kind': 'meetup', 'address': address.text.trim(), 'capacity': ?int.tryParse(capacity.text.trim())},
                    }), success: tr('Подію додано.'));
                if (ok && sheet.mounted) Navigator.pop(sheet, true);
              },
            ),
          ]),
      ),
    );
    title.dispose();
    place.dispose();
    details.dispose();
    address.dispose();
    capacity.dispose();
    if (saved == true) await reload();
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'community_calendar', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/c/$slug/calendar')),
      builder: (d, reload) {
        final upcoming = maps(d['upcoming']);
        final can = mapOf(d['can']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Календар'), subtitle: text(mapOf(d['community'])['name'])),
            if (can['manage'] == true) Align(alignment: Alignment.centerLeft, child: PrimaryButton(label: tr('Нова подія'), icon: LucideIcons.plus, compact: true, expand: false, onPressed: () => _create(context, api, reload))),
            const SizedBox(height: 12),
            if (upcoming.isEmpty) EmptyState(icon: LucideIcons.calendarDays, title: tr('Подій не заплановано'), text: tr('Тут з’являться турніри, зустрічі й стріми спільноти.')),
            for (final e in upcoming)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Glass(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(text(e['title']) ?? '', style: body(15.5, weight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    Text([siteDate(e['starts_at']), text(e['place'])].whereType<String>().where((s) => s.isNotEmpty).join(' · '), style: body(13, color: accent)),
                    if (e['kind'] == 'meetup' && text(e['address']) != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Row(children: [
                          Icon(LucideIcons.mapPin, size: 14, color: muted),
                          const SizedBox(width: 4),
                          Expanded(child: Text(text(e['address'])!, style: body(13, color: soft))),
                        ]),
                      ),
                    if (text(e['description']) case final ds?) Padding(padding: const EdgeInsets.only(top: 6), child: Text(ds, style: body(13.5, color: soft))),
                    const SizedBox(height: 10),
                    Row(children: [
                      if (can['manage'] == true)
                        TextButton(onPressed: () => showAttendees(context, api, slug, e), child: Text(tr('Підуть: {n}', {'n': '${e['going'] ?? 0}'})))
                      else
                        Text(tr('Підуть: {n}', {'n': '${e['going'] ?? 0}'}), style: body(12.5, color: muted)),
                      const Spacer(),
                      if (e['kind'] == 'meetup' && intOf(e['ticket_price']) > 0 && e['my'] != 'going')
                        Text(tr('Вхід за квитком'), style: body(13, color: soft))
                      else if (e['kind'] == 'meetup' && AppScope.read(context).session.pluginOn('community_meetups'))
                        PrimaryButton(
                          label: e['my'] == 'going' ? tr('Мій квиток') : tr('Реєстрація'),
                          icon: LucideIcons.ticket,
                          expand: false,
                          compact: true,
                          onPressed: () async {
                            await context.push('/communities/$slug/events/${e['id']}/meetup');
                            await reload();
                          },
                        )
                      else if (can['member'] == true)
                        e['my'] == 'going'
                            ? GhostButton(label: tr('Я піду'), icon: LucideIcons.check, expand: false, compact: true, onPressed: () async {
                                await attempt(context, () => api.post(Api.site('/c/$slug/events/${e['id']}/rsvp'), {'status': 'none'}));
                                await reload();
                              })
                            : PrimaryButton(label: tr('Піду'), expand: false, compact: true, onPressed: () async {
                                await attempt(context, () => api.post(Api.site('/c/$slug/events/${e['id']}/rsvp'), {'status': 'going'}));
                                await reload();
                              }),
                    ]),
                  ]),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// Дерево каналів спільноти: без активного каналу сервер відповідає переходом на перший — ідемо за ним.
Future<Map<String, dynamic>> loadCommunityChannels(Api api, String slug) async {
  final first = await api.get(Api.site('/c/$slug/channels'));
  final redirect = text(first['redirect']);
  return redirect == null ? first : api.get(Api.site(redirect));
}
