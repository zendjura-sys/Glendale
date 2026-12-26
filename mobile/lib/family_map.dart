import 'dart:math' as math;

import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'families.dart';
import 'family_rally.dart';
import 'family_tabs.dart';
import 'i18n.dart';
import 'media_pick.dart';
import 'theme.dart';
import 'ui/menu.dart';
import 'widgets.dart';

/// Знак і колір виду мітки — ті самі, що на сайті (map-stage.tsx).
(IconData, Color) markLook(String? kind) => switch (kind) {
      'asset' => (LucideIcons.keyRound, const Color(0xffb45309)),
      'territory' => (LucideIcons.shield, const Color(0xff7e22ce)),
      'work' => (LucideIcons.briefcaseBusiness, const Color(0xff047857)),
      'danger' => (LucideIcons.triangleAlert, const Color(0xffdc2626)),
      _ => (LucideIcons.users, const Color(0xff2563eb)),
    };

double _share(Object? value) => (value is num ? value.toDouble() : double.tryParse('$value') ?? 0).clamp(0, 1).toDouble();

class MarkDot extends StatelessWidget {
  const MarkDot({required this.kind, this.size = 32, this.selected = false, super.key});
  final String? kind;
  final double size;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final (icon, color) = markLook(kind);
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      // Світле кільце — вибрана мітка чи та, яку зараз ставлять.
      decoration: ShapeDecoration(color: selected ? Colors.white : color, shape: const CircleBorder()),
      child: selected
          ? MarkDot(kind: kind, size: size - 6)
          : Icon(icon, size: size * .5, color: Colors.white),
    );
  }
}

/// Полотно мапи: двома пальцями — збільшити, збільшену — посунути одним.
/// Мітки лежать поверх і не ростуть разом із картинкою.
class FamilyMapCanvas extends StatefulWidget {
  const FamilyMapCanvas({required this.image, required this.ratio, required this.marks, required this.onSelect, required this.onPlace, this.selected, this.placing, this.placingKind, super.key});
  final Widget image;
  final double ratio;
  final List<Map<String, dynamic>> marks;
  final int? selected;
  final ValueChanged<int> onSelect;

  /// Куди ставлять мітку (частки 0…1); `null` — звичайний перегляд.
  final Offset? placing;
  final String? placingKind;
  final ValueChanged<Offset> onPlace;

  @override
  State<FamilyMapCanvas> createState() => _FamilyMapCanvasState();
}

class _FamilyMapCanvasState extends SafeState<FamilyMapCanvas> {
  final view = TransformationController();
  Size size = Size.zero;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _reveal());
  }

  @override
  void didUpdateWidget(FamilyMapCanvas old) {
    super.didUpdateWidget(old);
    if (old.selected != widget.selected) WidgetsBinding.instance.addPostFrameCallback((_) => _reveal());
  }

  @override
  void dispose() {
    view.dispose();
    super.dispose();
  }

  double get zoom => view.value.getMaxScaleOnAxis();

  void _set(double scale, Offset scene) {
    final z = scale.clamp(1.0, 6.0);
    final x = (size.width / 2 - scene.dx * z).clamp(size.width * (1 - z), 0.0);
    final y = (size.height / 2 - scene.dy * z).clamp(size.height * (1 - z), 0.0);
    view.value = Matrix4.identity()
      ..translateByDouble(x, y, 0, 1)
      ..scaleByDouble(z, z, 1, 1);
  }

  void _zoom(double factor) => _set(zoom * factor, view.toScene(size.center(Offset.zero)));

  /// Вибрали мітку зі списку, події чи чату — вона має бути у вікні.
  void _reveal() {
    if (!mounted || size.isEmpty) return;
    final mark = widget.marks.where((m) => intOf(m['id']) == widget.selected).firstOrNull;
    if (mark == null) return;
    final scene = Offset(_share(mark['x']) * size.width, _share(mark['y']) * size.height);
    if (!(Offset.zero & size).contains(MatrixUtils.transformPoint(view.value, scene))) _set(zoom, scene);
  }

  Widget _pin(Offset at, Widget child, {double box = 48}) {
    final p = MatrixUtils.transformPoint(view.value, Offset(at.dx * size.width, at.dy * size.height));
    return Positioned(left: p.dx - box / 2, top: p.dy - box / 2, width: box, height: box, child: child);
  }

  /// Мапа буває і світла, і темна — знак лежить на власній темній підкладці.
  Widget _zoomButton(IconData icon, String label, VoidCallback? onTap) => DecoratedBox(
        decoration: const ShapeDecoration(color: Color(0xcc111827), shape: CircleBorder()),
        child: RoundIcon(icon: icon, size: 44, color: onTap == null ? const Color(0x80ffffff) : Colors.white, tooltip: label, onTap: onTap),
      );

  @override
  Widget build(BuildContext context) {
    final placing = widget.placing;
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: AspectRatio(
        aspectRatio: widget.ratio,
        child: LayoutBuilder(builder: (context, box) {
          size = box.biggest;
          return AnimatedBuilder(
            animation: view,
            builder: (context, _) => Stack(children: [
              Positioned.fill(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTapUp: placing == null
                      ? null
                      : (tap) {
                          final scene = view.toScene(tap.localPosition);
                          widget.onPlace(Offset(_share(scene.dx / size.width), _share(scene.dy / size.height)));
                        },
                  child: InteractiveViewer(
                    transformationController: view,
                    maxScale: 6,
                    minScale: 1,
                    // Поки мапа вміщується цілком, палець гортає сторінку.
                    panEnabled: zoom > 1.01,
                    child: SizedBox.fromSize(size: size, child: widget.image),
                  ),
                ),
              ),
              for (final mark in widget.marks)
                _pin(
                  Offset(_share(mark['x']), _share(mark['y'])),
                  IgnorePointer(
                    ignoring: placing != null,
                    child: Semantics(
                      button: true,
                      selected: intOf(mark['id']) == widget.selected,
                      label: text(mark['title']),
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => widget.onSelect(intOf(mark['id'])),
                        child: Center(
                          child: Opacity(
                            opacity: placing == null ? 1 : .5,
                            child: MarkDot(kind: text(mark['kind']), size: intOf(mark['id']) == widget.selected ? 42 : 30, selected: intOf(mark['id']) == widget.selected),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              if (placing != null) _pin(placing, IgnorePointer(child: Center(child: MarkDot(kind: widget.placingKind, size: 42, selected: true)))),
              Positioned(
                right: 6,
                bottom: 6,
                child: Column(children: [
                  _zoomButton(LucideIcons.plus, tr('Збільшити'), zoom >= 5.99 ? null : () => _zoom(1.6)),
                  const SizedBox(height: 6),
                  _zoomButton(LucideIcons.minus, tr('Зменшити'), zoom <= 1.01 ? null : () => _zoom(1 / 1.6)),
                ]),
              ),
            ]),
          );
        }),
      ),
    );
  }
}

/// «Мапа»: своя картинка мапи сервера й мітки сім’ї — збір, майно, територія, робота, небезпека.
class MapTab extends StatefulWidget {
  const MapTab({required this.ctx, this.focus, super.key});
  final FamilyContext ctx;

  /// Мітка з події чи чату.
  final int? focus;

  @override
  State<MapTab> createState() => _MapTabState();
}

class _MapTabState extends SafeState<MapTab> {
  late int? selected = widget.focus;
  late int? mapId = maps(widget.ctx.data['maps']).where((m) => maps(m['marks']).any((x) => intOf(x['id']) == selected)).map((m) => intOf(m['id'])).firstOrNull;
  Offset? placing;

  /// Мітка, яку пересувають; `null` — ставлять нову.
  Map<String, dynamic>? moving;
  final hidden = <String>{};

  FamilyContext get ctx => widget.ctx;
  Map<String, dynamic> get kinds => mapOf(ctx.data['kinds']);
  String _mark(Map<String, dynamic> mark, [String action = '']) => ctx.path('map/marks/${intOf(mark['id'])}${action.isEmpty ? '' : '/$action'}');

  Future<void> _editMap(Map<String, dynamic>? map) async {
    final name = TextEditingController(text: text(map?['name']) ?? '');
    String? picked;
    final remove = await showGcSheet<bool>(
      context,
      form: true,
      title: map == null ? tr('Нова мапа') : tr('Змінити мапу'),
      subtitle: tr('Завантажте картинку, яку можна використовувати вашій сім’ї. Бачать її лише учасники.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          GcField(controller: name, label: tr('Назва')),
          const SizedBox(height: 10),
          GhostButton(
            label: picked != null ? tr('Картинку обрано') : (map == null ? tr('Обрати картинку') : tr('Нова картинка (мітки лишаться)')),
            icon: picked != null ? LucideIcons.check : LucideIcons.image,
            onPressed: () async {
              final file = await MediaPick.image(maxWidth: 3000, maxHeight: 3000);
              if (file != null && sheet.mounted) set(() => picked = file.path);
            },
          ),
          const SizedBox(height: 12),
          SendButton(
            label: tr('Зберегти'),
            send: map == null && picked == null
                ? null
                : () async {
                    if (!filled(context, {tr('Назва'): name})) return false;
                    return ctx.act(context, () async => ctx.api.upload(ctx.path(map == null ? 'map' : 'map/${intOf(map['id'])}'), {'name': name.text.trim()}, [if (picked != null) await http.MultipartFile.fromPath('image', picked!)]));
                  },
          ),
          if (map != null) TextButton(onPressed: () => Navigator.pop(sheet, false), child: Text(tr('Видалити мапу'), style: body(13, color: danger))),
        ]),
      ),
    );
    if (remove != false || map == null || !mounted) return;
    if (!await confirm(context, tr('Видалити мапу «{name}» з усіма мітками?', {'name': text(map['name']) ?? ''}), action: tr('Видалити'), danger: true) || !mounted) return;
    await ctx.act(context, () => ctx.api.delete(ctx.path('map/${intOf(map['id'])}'), {}));
  }

  Future<void> _form(Map<String, dynamic> map, {Map<String, dynamic>? mark, Offset? at}) async {
    final title = TextEditingController(text: text(mark?['title']) ?? '');
    final note = TextEditingController(text: text(mark?['note']) ?? '');
    var kind = text(mark?['kind']) ?? 'meet';
    final sent = await showGcSheet<bool>(
      context,
      form: true,
      title: mark == null ? tr('Нова мітка') : tr('Змінити мітку'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final k in kinds.entries) SelectPill(label: tr('${k.value}'), icon: markLook(k.key).$1, selected: kind == k.key, onTap: () => set(() => kind = k.key)),
          ]),
          const SizedBox(height: 12),
          GcField(controller: title, label: tr('Назва')),
          const SizedBox(height: 10),
          GcField(controller: note, label: tr('Нотатка (необов’язково)'), maxLines: 3),
          const SizedBox(height: 12),
          SendButton(
            label: mark == null ? tr('Поставити мітку') : tr('Зберегти'),
            send: () async {
              if (!filled(context, {tr('Назва'): title})) return false;
              final data = {'kind': kind, 'title': title.text.trim(), 'note': note.text.trim(), 'x': at?.dx ?? mark!['x'], 'y': at?.dy ?? mark!['y']};
              return ctx.act(context, () => mark == null ? ctx.api.post(ctx.path('map/${intOf(map['id'])}/marks'), data) : ctx.api.patch(_mark(mark), data));
            },
          ),
        ]),
      ),
    );
    if (sent == true && mounted) setState(() => placing = null);
  }

  Future<void> _placed(Map<String, dynamic> map) async {
    final mark = moving;
    if (mark == null) return _form(map, at: placing);
    final data = {'kind': mark['kind'], 'title': mark['title'], 'note': mark['note'], 'x': placing!.dx, 'y': placing!.dy};
    if (await ctx.act(context, () => ctx.api.patch(_mark(mark), data)) && mounted) {
      setState(() {
        placing = null;
        moving = null;
      });
    }
  }

  Future<void> _pin(Map<String, dynamic> mark) => showGcSheet<void>(
        context,
        title: tr('Місце події'),
        subtitle: tr('Учасники побачать «{title}» у картці події.', {'title': text(mark['title']) ?? ''}),
        builder: (sheet) => SheetActions(children: [
          for (final e in maps(ctx.data['events']))
            SheetAction(
              icon: intOf(e['mark_id']) == intOf(mark['id']) ? LucideIcons.check : LucideIcons.calendarPlus,
              label: '${text(e['title']) ?? ''} · ${shortStamp(e['starts_at'])} ${clock(e['starts_at'])}',
              onTap: () {
                Navigator.pop(sheet);
                ctx.act(context, () => ctx.api.post(_mark(mark, 'event'), {'event': intOf(e['id']), 'on': intOf(e['mark_id']) != intOf(mark['id'])}));
              },
            ),
        ]),
      );

  Widget _row(Map<String, dynamic> mark, {Widget? trailing, VoidCallback? onTap}) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            MarkDot(kind: text(mark['kind'])),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(mark['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w700)),
                Text(
                  maps(mark['events']).firstOrNull == null ? (text(mark['note']) ?? text(mark['author']) ?? '') : text(maps(mark['events']).first['title']) ?? '',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: body(12, color: muted),
                ),
              ]),
            ),
            ?trailing,
          ]),
        ),
      );

  Widget _card(Map<String, dynamic> mark) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          MarkDot(kind: text(mark['kind'])),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(mark['title']) ?? '', style: body(15, weight: FontWeight.w700)),
              Text([tr('${kinds[mark['kind']] ?? ''}'), ?text(mark['author'])].join(' · '), style: body(12, color: muted)),
            ]),
          ),
          RoundIcon(icon: LucideIcons.x, tooltip: tr('Усі мітки'), onTap: () => setState(() => selected = null)),
        ]),
        if (text(mark['note']) != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(text(mark['note'])!, style: body(13.5, color: soft))),
        for (final e in maps(mark['events']))
          Padding(padding: const EdgeInsets.only(top: 6), child: Text('${text(e['title']) ?? ''} · ${fullDate(e['starts_at'])}, ${clock(e['starts_at'])}', style: body(13, color: soft))),
        const SizedBox(height: 10),
        if (mapOf(ctx.family['sections'])['rally'] == true && ctx.allowed('rally.call')) ...[
          PrimaryButton(label: tr('Покликати сюди'), icon: LucideIcons.megaphone, onPressed: () => askRally(context, ctx.slug, mark: mark)),
          const SizedBox(height: 8),
        ],
        _pairs([
          if (ctx.family['conversation_id'] != null) GhostButton(label: tr('У чат сім’ї'), icon: LucideIcons.messageSquare, onPressed: () => ctx.act(context, () => ctx.api.post(_mark(mark, 'chat'), {}))),
          if (maps(ctx.data['events']).isNotEmpty) GhostButton(label: tr('До події'), icon: LucideIcons.calendarPlus, onPressed: () => _pin(mark)),
          if (mark['can_edit'] == true) ...[
            GhostButton(label: tr('Змінити'), icon: LucideIcons.pencil, onPressed: () => _form(const {}, mark: mark)),
            GhostButton(
              label: tr('Пересунути'),
              icon: LucideIcons.move,
              onPressed: () => setState(() {
                moving = mark;
                placing = Offset(_share(mark['x']), _share(mark['y']));
              }),
            ),
            GhostButton(label: tr('Прибрати'), icon: LucideIcons.trash2, onPressed: () => ctx.act(context, () => ctx.api.delete(_mark(mark), {}))),
          ],
        ]),
        _fold(tr('Історія мітки'), [
          for (final h in maps(mark['history']))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text([tr('${h['label']}'), ?text(h['who']), '${shortStamp(h['at'])} ${clock(h['at'])}', ?text(h['note'])].join(' · '), style: body(12, color: muted)),
            ),
        ]),
      ]);

  /// Дії по дві в ряд — на телефоні все видно без гортання.
  Widget _pairs(List<Widget> actions) => LayoutBuilder(
        builder: (_, box) => Wrap(spacing: 6, runSpacing: 6, children: [for (final a in actions) SizedBox(width: (box.maxWidth - 6) / 2, child: a)]),
      );

  Widget _fold(String title, List<Widget> children) => Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: EdgeInsets.zero,
          childrenPadding: EdgeInsets.zero,
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          title: Text(title, style: body(13, color: soft, weight: FontWeight.w600)),
          children: children,
        ),
      );

  @override
  Widget build(BuildContext context) {
    final all = maps(ctx.data['maps']);
    final map = all.where((m) => intOf(m['id']) == mapId).firstOrNull ?? all.firstOrNull;
    final manage = ctx.allowed('map.manage');
    final add = manage && all.length < intOf(ctx.data['max_maps']);
    if (map == null) {
      return Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          QuietEmpty(
            icon: LucideIcons.map,
            text: manage ? tr('Додайте картинку мапи свого сервера — і сім’я ставитиме на ній мітки: збір, майно, небезпека.') : tr('Мапи ще немає. Її додає керівництво сім’ї.'),
          ),
          if (add) ...[const SizedBox(height: 10), PrimaryButton(label: tr('Додати мапу'), icon: LucideIcons.plus, onPressed: () => _editMap(null))],
        ]),
      );
    }
    final marks = maps(map['marks']);
    final shown = [for (final m in marks) if (!hidden.contains(text(m['kind'])) && intOf(m['id']) != intOf(moving?['id'], -1)) m];
    final mark = marks.where((m) => intOf(m['id']) == selected).firstOrNull;
    final removed = maps(map['removed']);
    final ratio = math.max(1, intOf(map['width'])) / math.max(1, intOf(map['height']));
    final image = sitePathOf(text(map['image']) ?? '');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: CardTitle(text(map['name']) ?? tr('Мапа сім’ї'), icon: LucideIcons.map)),
            if (manage) RoundIcon(icon: LucideIcons.pencil, tooltip: tr('Змінити мапу'), onTap: () => _editMap(map)),
            if (add) RoundIcon(icon: LucideIcons.plus, tooltip: tr('Додати мапу'), onTap: () => _editMap(null)),
          ]),
          if (all.length > 1) ...[
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final m in all)
                SelectPill(
                  label: text(m['name']) ?? '',
                  selected: intOf(m['id']) == intOf(map['id']),
                  onTap: () => setState(() {
                    mapId = intOf(m['id']);
                    selected = placing = moving = null;
                  }),
                ),
            ]),
          ],
          const SizedBox(height: 10),
          FamilyMapCanvas(
            key: ValueKey('map-${map['id']}'),
            image: AuthImage(key: ValueKey(image), path: image, fit: BoxFit.fill, radius: 0),
            ratio: ratio.toDouble(),
            marks: shown,
            selected: selected,
            onSelect: (id) => setState(() => selected = id),
            placing: placing,
            placingKind: text(moving?['kind']) ?? 'meet',
            onPlace: (at) => setState(() => placing = at),
          ),
          const SizedBox(height: 10),
          if (placing != null) ...[
            Text(tr('Торкніться місця на мапі. Двома пальцями — збільшити.'), style: body(13, color: soft)),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GhostButton(label: tr('Скасувати'), onPressed: () => setState(() => placing = moving = null))),
              const SizedBox(width: 8),
              Expanded(child: PrimaryButton(label: moving == null ? tr('Далі') : tr('Поставити тут'), onPressed: () => _placed(map))),
            ]),
          ] else ...[
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final k in kinds.entries)
                SelectPill(
                  compact: true,
                  label: '${tr('${k.value}')} ${marks.where((m) => m['kind'] == k.key).length}',
                  icon: markLook(k.key).$1,
                  selected: !hidden.contains(k.key),
                  onTap: () => setState(() => hidden.contains(k.key) ? hidden.remove(k.key) : hidden.add(k.key)),
                ),
            ]),
            if (ctx.allowed('map.marks')) ...[
              const SizedBox(height: 10),
              PrimaryButton(
                label: tr('Поставити мітку'),
                icon: LucideIcons.mapPin,
                onPressed: () => setState(() {
                  selected = null;
                  placing = const Offset(.5, .5);
                }),
              ),
            ],
          ],
        ]),
      ),
      if (placing == null) ...[
        const SizedBox(height: 10),
        Glass(
          child: mark != null
              ? _card(mark)
              : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (shown.isEmpty) Text(tr('Міток поки немає.'), style: body(13, color: muted)),
                  for (final m in shown) _row(m, onTap: () => setState(() => selected = intOf(m['id']))),
                  if (removed.isNotEmpty)
                    _fold(tr('Прибрані мітки ({n})', {'n': removed.length}), [
                      for (final m in removed)
                        _row(m, trailing: TextButton(onPressed: () => ctx.act(context, () => ctx.api.post(_mark(m, 'restore'), {})), child: Text(tr('Повернути')))),
                    ]),
                ]),
        ),
      ],
    ]);
  }
}
