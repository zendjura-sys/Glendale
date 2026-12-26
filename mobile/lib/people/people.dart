import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../feed.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../skeletons.dart';
import 'person_rows.dart';

// ───────────────────────── Пошук людей ─────────────────────────

class PeopleScreen extends StatefulWidget {
  const PeopleScreen({this.initial = '', super.key});
  final String initial;

  @override
  State<PeopleScreen> createState() => _PeopleScreenState();
}

class _PeopleScreenState extends SafeState<PeopleScreen> {
  late final query = TextEditingController(text: widget.initial);
  final city = TextEditingController();
  final country = TextEditingController();
  final language = TextEditingController();
  final game = TextEditingController();
  Map<String, dynamic>? saved;
  bool filters = false;
  String gender = '';
  bool online = false;
  final users = <Map<String, dynamic>>[];
  int total = 0;
  int page = 0;
  bool more = false;
  bool loading = true;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load(reset: true));
  }

  @override
  void dispose() {
    for (final c in [query, city, country, language, game]) {
      c.dispose();
    }
    debounce?.cancel();
    super.dispose();
  }

  void _later() {
    debounce?.cancel();
    debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
  }

  Map<String, dynamic> _form() => {
        'q': query.text.trim(),
        'city': city.text.trim(),
        'country': country.text.trim(),
        'language': language.text.trim().toLowerCase(),
        'game': game.text.trim(),
        'gender': gender,
        'online': online,
      };

  Future<void> _saveSearch() async {
    if (await attempt(context, () => AppScope.read(context).session.api.post(Api.site('/people/saved'), _form()), success: tr('Запит збережено.')) && mounted) {
      setState(() => saved = _form());
    }
  }

  void _applySaved() {
    final s = saved!;
    query.text = text(s['q']) ?? '';
    city.text = text(s['city']) ?? '';
    country.text = text(s['country']) ?? '';
    language.text = text(s['language']) ?? '';
    game.text = text(s['game']) ?? '';
    setState(() {
      gender = text(s['gender']) ?? '';
      online = s['online'] == true;
      filters = filters || country.text.isNotEmpty || language.text.isNotEmpty || game.text.isNotEmpty;
    });
    _load(reset: true);
  }

  Future<void> _load({bool reset = false}) async {
    final api = AppScope.read(context).session.api;
    if (reset) {
      setState(() => loading = true);
      page = 0;
    }
    final params = Uri(queryParameters: {
      for (final e in _form().entries)
        if ('${e.value}'.isNotEmpty && e.value != false) e.key: e.value == true ? '1' : '${e.value}',
      'page': '${page + 1}',
    }).query;
    try {
      final data = await api.get(Api.site('/people?$params'));
      final listing = Listing.parse(data['users']);
      if (!mounted) return;
      setState(() {
        if (reset) users.clear();
        users.addAll(listing.items);
        saved = data['saved'] is Map ? mapOf(data['saved']) : null;
        total = listing.total;
        page = listing.current;
        more = listing.more;
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ScreenScroll(
      onRefresh: () => _load(reset: true),
      children: [
        HeroCard(
          title: tr('Знайдіть'),
          accent: tr('своїх'),
          after: tr('людей'),
          text: loading && users.isEmpty ? tr('Шукаємо…') : tr('{total} {v} за вашим запитом', {'total': total, 'v': plural(total, 'людина', 'людини', 'людей')}),
          children: [
            GcField(controller: query, label: tr('Ім’я, прізвище або нік'), icon: LucideIcons.search, dense: true, onChanged: (_) => _later()),
            SizedBox(height: 10),
            GcField(controller: city, label: tr('Місто'), icon: LucideIcons.mapPin, dense: true, onChanged: (_) => _later()),
            SizedBox(height: 10),
            Segmented(
              options: [SegmentOption('', tr('Усі')), SegmentOption('male', tr('Чоловіки')), SegmentOption('female', tr('Жінки'))],
              selected: gender,
              onSelect: (value) {
                setState(() => gender = value);
                _load(reset: true);
              },
            ),
            const SizedBox(height: 10),
            Material(
              color: fg.withValues(alpha: 0.04),
              borderRadius: BorderRadius.circular(14),
              child: SwitchListTile(
                value: online,
                dense: true,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                secondary: Icon(LucideIcons.radio, color: muted, size: 20),
                title: Text(tr('Зараз онлайн'), style: body(14, color: soft)),
                onChanged: (value) {
                  setState(() => online = value);
                  _load(reset: true);
                },
              ),
            ),
            if (AppScope.read(context).session.pluginOn('people_filters')) ...[
              const SizedBox(height: 10),
              if (!filters)
                GhostButton(label: tr('Більше фільтрів'), icon: LucideIcons.slidersHorizontal, compact: true, onPressed: () => setState(() => filters = true))
              else ...[
                GcField(controller: game, label: tr('Гра'), icon: LucideIcons.gamepad2, dense: true, onChanged: (_) => _later()),
                const SizedBox(height: 10),
                GcField(controller: country, label: tr('Країна'), icon: LucideIcons.globe, dense: true, onChanged: (_) => _later()),
                const SizedBox(height: 10),
                GcField(controller: language, label: tr('Мова, напр. uk'), icon: LucideIcons.languages, dense: true, onChanged: (_) => _later()),
              ],
            ],
            if (AppScope.read(context).session.pluginOn('saved_search')) ...[
              const SizedBox(height: 10),
              Row(children: [
                Expanded(child: GhostButton(label: tr('Зберегти запит'), icon: LucideIcons.bookmark, compact: true, onPressed: _saveSearch)),
                if (saved != null) ...[
                  const SizedBox(width: 8),
                  Expanded(child: GhostButton(label: tr('Мій запит'), icon: LucideIcons.history, compact: true, onPressed: _applySaved)),
                ],
              ]),
            ],
          ],
        ),
        const SizedBox(height: 12),
        if (loading && users.isEmpty)
          const ListSkeleton(id: 'people', like: SkeletonLike.persons)
        else if (users.isEmpty)
          EmptyState(icon: LucideIcons.userRoundSearch, title: tr('Нікого не знайдено'), text: tr('Спробуйте змінити запит або фільтри.'))
        else ...[
          TwoColumns(
            children: [for (final user in users) PersonCard(key: ValueKey('person-${user['id']}'), user: user)],
          ),
          LoadMore(more: more && !loading, onMore: _load, like: SkeletonLike.persons),
        ],
      ],
    );
  }
}
