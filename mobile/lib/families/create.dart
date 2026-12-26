import '../core/safe_state.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../posts.dart';
import '../shell.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../i18n.dart';
import '../media_pick.dart';

// ───────────────────────── Створення ─────────────────────────

class CreateFamilyScreen extends StatefulWidget {
  const CreateFamilyScreen({this.server, super.key});
  final String? server;

  @override
  State<CreateFamilyScreen> createState() => _CreateFamilyScreenState();
}

class _CreateFamilyScreenState extends SafeState<CreateFamilyScreen> {
  List<Map<String, dynamic>> servers = [];
  int? serverId;
  final name = TextEditingController();
  final tag = TextEditingController();
  final description = TextEditingController();
  final nickname = TextEditingController();
  final staticId = TextEditingController();
  XFile? logo;
  bool busy = false;
  // Крок 2 — шаблон рангів і правил: вбудовані + сім’ї обраного сервера.
  List<Map<String, dynamic>> builtinTemplates = [];
  Map<String, dynamic> serverTemplates = {};
  String template = '';
  // Крок 3 — після створення: посилання-запрошення й текст оголошення (на цьому ж екрані).
  ({String slug, String invite, String announcement})? welcome;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final data = await AppScope.read(context).session.api.get(Api.site('/families/create${widget.server != null ? '?server=${widget.server}' : ''}'));
        if (!mounted) return;
        setState(() {
          servers = maps(data['servers']);
          final templates = data['templates'];
          if (templates is Map) {
            builtinTemplates = maps(templates['builtin']);
            serverTemplates = templates['servers'] is Map ? Map<String, dynamic>.from(templates['servers'] as Map) : {};
          }
          final preset = servers.where((s) => s['slug'] == data['server']).firstOrNull;
          serverId = preset == null ? null : intOf(preset['id']);
        });
      } catch (e) {
        if (mounted) toast(context, e);
      }
    });
  }

  @override
  void dispose() {
    for (final c in [name, tag, description, nickname, staticId]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    try {
      final files = [if (logo != null) await http.MultipartFile.fromPath('logo', logo!.path, filename: logo!.name)];
      final result = await session.api.upload(Api.site('/families'), {
        'server_id': '$serverId',
        'name': name.text.trim(),
        'tag': tag.text.trim().toUpperCase(),
        'description': description.text.trim(),
        'rp_nickname': nickname.text.trim(),
        'static_id': staticId.text.trim(),
        if (template.isNotEmpty) 'template': template,
      }, files);
      if (!mounted) return;
      toast(context, text(result['message']) ?? tr('Сім’ю створено!'));
      final redirect = text(result['redirect']);
      final segments = Uri.tryParse(redirect ?? '')?.pathSegments ?? const <String>[];
      final slug = segments.length >= 2 && segments.first == 'f' ? segments[1] : null;
      if (slug == null) {
        context.go(appPathFor(redirect));
        return;
      }
      try {
        final link = await session.api.post(Api.site('/f/$slug/invite-link'));
        if (!mounted) return;
        setState(() => welcome = (slug: slug, invite: text(link['url']) ?? '', announcement: text(link['announcement']) ?? ''));
      } catch (_) {
        if (mounted) context.go('/families/$slug');
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  List<Map<String, dynamic>> get _templates => [...builtinTemplates, ...maps(serverTemplates['$serverId'])];

  void _copy(String value, String done) {
    Clipboard.setData(ClipboardData(text: value));
    toast(context, done);
  }

  Widget _welcome(({String slug, String invite, String announcement}) w) {
    return ScreenScroll(
      belowHeader: true,
      children: [
        Text(tr('Запросіть склад'), style: display(19)),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Посилання-запрошення'), icon: LucideIcons.link2),
            const SizedBox(height: 6),
            Text(tr('Сім’я готова. Надішліть посилання гравцям — вони вступлять за ніком і static ID, без анкет.'), style: body(12.5, color: muted)),
            const SizedBox(height: 10),
            SelectableText(w.invite, style: body(13.5)),
            const SizedBox(height: 10),
            PrimaryButton(label: tr('Копіювати'), icon: LucideIcons.copy, onPressed: () => _copy(w.invite, tr('Посилання скопійовано'))),
          ]),
        ),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Текст оголошення'), icon: LucideIcons.megaphone),
            const SizedBox(height: 10),
            SelectableText(w.announcement, style: body(13.5)),
            const SizedBox(height: 10),
            GhostButton(label: tr('Копіювати оголошення'), icon: LucideIcons.copy, onPressed: () => _copy(w.announcement, tr('Оголошення скопійовано'))),
          ]),
        ),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('До сім’ї'), icon: LucideIcons.arrowRight, onPressed: () => context.go('/families/${w.slug}')),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final w = welcome;
    if (w != null) return _welcome(w);
    final ready = serverId != null && name.text.trim().length >= 2 && tag.text.trim().length >= 2 && nickname.text.trim().isNotEmpty && staticId.text.trim().isNotEmpty;
    return ScreenScroll(
      belowHeader: true,
      children: [
        Row(children: [
          RoundIcon(icon: LucideIcons.arrowLeft, onTap: () => context.canPop() ? context.pop() : context.go('/families')),
          const SizedBox(width: 8),
          Text(tr('Нова сім’я'), style: display(19)),
        ]),
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Сервер і назва'), icon: LucideIcons.server),
            const SizedBox(height: 12),
            LabeledField(
              label: tr('Сервер'),
              child: GcSelect<int>(value: serverId, hint: tr('Оберіть сервер'), expand: true, items: [for (final s in servers) (intOf(s['id']), '${s['name']}')], onChanged: (v) => setState(() => serverId = v)),
            ),
            const SizedBox(height: 10),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              TapLabel(tr('Обрати логотип'), child: GestureDetector(
                onTap: () async {
                  final picked = await MediaPick.image(maxWidth: 1000, imageQuality: 90);
                  if (picked != null) setState(() => logo = picked);
                },
                child: SizedBox(
                  width: 76,
                  height: 76,
                  child: logo == null
                      ? Container(
                          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(18)),
                          child: Icon(LucideIcons.imagePlus, color: muted),
                        )
                      : ClipRRect(borderRadius: BorderRadius.circular(18), child: Image(image: XFileImage(logo!), fit: BoxFit.cover)),
                ),
              )),
              SizedBox(width: 12),
              Expanded(
                child: Column(children: [
                  GcField(controller: name, label: tr('Назва, напр. BlackRock'), dense: true, onChanged: (_) => setState(() {})),
                  SizedBox(height: 8),
                  GcField(controller: tag, label: tr('Тег, напр. BLACK'), dense: true, onChanged: (_) => setState(() {})),
                ]),
              ),
            ]),
            SizedBox(height: 10),
            LabeledField(label: tr('Опис'), child: GcField(controller: description, label: tr('Чим живе ваша сім’я'), maxLines: 5, minLines: 3)),
          ]),
        ),
        SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Ваш персонаж'), icon: LucideIcons.idCard),
            SizedBox(height: 6),
            Text(tr('Так вас бачитимуть у сім’ї, звітах і чаті.'), style: body(12.5, color: muted)),
            SizedBox(height: 12),
            GcField(controller: nickname, label: tr('Нік: Ім’я_Прізвище'), dense: true, onChanged: (_) => setState(() {})),
            SizedBox(height: 8),
            GcField(controller: staticId, label: 'Static ID', dense: true, keyboard: TextInputType.number, onChanged: (_) => setState(() {})),
          ]),
        ),
        SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Шаблон рангів і правил'), icon: LucideIcons.layoutTemplate),
            SizedBox(height: 10),
            GcSelect<String>(
              value: template,
              expand: true,
              items: [('', tr('Без шаблону')), for (final t in _templates) (text(t['key']) ?? '', text(t['name']) ?? '')],
              onChanged: (v) => setState(() => template = v ?? ''),
            ),
            if (_templates.where((t) => t['key'] == template).firstOrNull case final t?) ...[
              SizedBox(height: 6),
              Text('${text(t['note']) ?? ''}\n${(t['ranks'] is List ? (t['ranks'] as List).take(4).join(' · ') : '')}', style: body(12.5, color: muted)),
            ],
          ]),
        ),
        SizedBox(height: 14),
        Text(tr('Одразу після створення отримаєте посилання-запрошення для складу.'), style: body(12.5, color: muted)),
        SizedBox(height: 10),
        PrimaryButton(label: tr('Створити сім’ю'), icon: LucideIcons.check, busy: busy, onPressed: ready ? _submit : null),
      ],
    );
  }
}
