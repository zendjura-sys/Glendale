import 'dart:ui' show ImageFilter;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

String _clock(num s) => '${s ~/ 60}:${(s.toInt() % 60).toString().padLeft(2, '0')}';

/// Живі коментарі в плеєрі: реакції інших глядачів спливають на своїй секунді (як на сайті).
/// Для фільму season = episode = 0. Спойлер розмитий до дотику; вимикається в шторці реакцій.
class LiveCommentsController extends ChangeNotifier {
  LiveCommentsController({required this.api, required this.slug});
  final Api api;
  final String slug;
  static const _key = 'gc.cinema.live';
  static const showFor = 8;

  List<Map<String, dynamic>> items = const [];
  bool enabled = true;
  int season = 0;
  int episode = 0;
  final revealed = <int>{};

  String get _path => Api.site('/cinema/$slug/episodes/$season/$episode/live');

  Future<void> load(int season, int episode) async {
    this.season = season;
    this.episode = episode;
    items = const [];
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    enabled = prefs.getBool(_key) ?? true;
    if (!enabled) return notifyListeners();
    try {
      final r = await api.get(_path);
      if (this.season != season || this.episode != episode) return;
      items = maps(r['items']);
    } catch (_) {}
    notifyListeners();
  }

  Future<void> toggle(bool value) async {
    enabled = value;
    (await SharedPreferences.getInstance()).setBool(_key, value);
    value ? await load(season, episode) : notifyListeners();
  }

  Future<String?> send(int at, String body, bool spoiler) async {
    final r = await api.post(_path, {'at': at, 'body': body, 'spoiler': spoiler});
    items = maps(r['items']);
    notifyListeners();
    return text(r['message']);
  }

  List<Map<String, dynamic>> at(double time) {
    if (!enabled) return const [];
    final now = [for (final i in items) if (intOf(i['at']) <= time && intOf(i['at']) > time - showFor) i];
    return now.length > 3 ? now.sublist(now.length - 3) : now;
  }

  void reveal(int id) {
    revealed.add(id);
    notifyListeners();
  }
}

/// Шар реакцій поверх відео (ліворуч унизу), не заважає дотикам до плеєра.
class LiveCommentsLayer extends StatelessWidget {
  const LiveCommentsLayer({required this.controller, required this.position, super.key});
  final LiveCommentsController controller;
  final ValueListenable<double> position;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.bottomLeft,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: ListenableBuilder(
            listenable: Listenable.merge([controller, position]),
            builder: (context, _) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              for (final i in controller.at(position.value))
                _Bubble(
                  key: ValueKey(i['id']),
                  item: i,
                  hidden: i['spoiler'] == true && !controller.revealed.contains(intOf(i['id'])),
                  onReveal: () => controller.reveal(intOf(i['id'])),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.item, required this.hidden, required this.onReveal, super.key});
  final Map<String, dynamic> item;
  final bool hidden;
  final VoidCallback onReveal;

  @override
  Widget build(BuildContext context) {
    final user = mapOf(item['user']);
    final line = Text.rich(
      TextSpan(children: [
        TextSpan(text: '${text(user['name']) ?? text(user['username']) ?? ''}  ', style: body(13, color: Colors.white, weight: FontWeight.w700)),
        TextSpan(text: text(item['body']) ?? '', style: body(13, color: Colors.white.withValues(alpha: 0.85))),
      ]),
      maxLines: 3,
      overflow: TextOverflow.ellipsis,
    );
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 220),
      builder: (context, t, child) => Opacity(opacity: t, child: Transform.translate(offset: Offset(0, 8 * (1 - t)), child: child)),
      child: GestureDetector(
        onTap: hidden ? onReveal : null,
        child: Container(
          margin: const EdgeInsets.only(top: 6),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.55), borderRadius: BorderRadius.circular(12)),
          child: hidden
              ? Semantics(
                  label: tr('Спойлер — натисніть, щоб показати'),
                  child: ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 5, sigmaY: 5), child: line),
                )
              : line,
        ),
      ),
    );
  }
}

/// Шторка «Реакція на цей момент» з перемикачем живих коментарів.
Future<void> showLiveCommentSheet(BuildContext context, LiveCommentsController controller, int at) {
  return showGcSheet<void>(
    context,
    title: tr('Реакція на {t}', {'t': _clock(at)}),
    subtitle: tr('Інші глядачі побачать її саме на цьому моменті.'),
    builder: (sheet) => _LiveForm(controller: controller, at: at),
  );
}

class _LiveForm extends StatefulWidget {
  const _LiveForm({required this.controller, required this.at});
  final LiveCommentsController controller;
  final int at;

  @override
  State<_LiveForm> createState() => _LiveFormState();
}

class _LiveFormState extends State<_LiveForm> {
  final field = TextEditingController();
  bool spoiler = false;
  bool busy = false;

  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final value = field.text.trim();
    if (value.isEmpty) return;
    setState(() => busy = true);
    try {
      final message = await widget.controller.send(widget.at, value, spoiler);
      if (!mounted) return;
      toast(context, tr(message ?? 'Готово'));
      Navigator.pop(context);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
      child: ListenableBuilder(
        listenable: c,
        builder: (context, _) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: c.enabled,
            onChanged: c.toggle,
            title: Text(tr('Живі коментарі'), style: body(15, weight: FontWeight.w600)),
            subtitle: Text(tr('Реакції інших глядачів спливають у плеєрі.'), style: body(12, color: soft)),
          ),
          if (c.enabled) ...[
            GcField(controller: field, label: tr('Ваша реакція'), autofocus: true, onSubmit: _send),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: spoiler,
              onChanged: (v) => setState(() => spoiler = v ?? false),
              title: Text(tr('Спойлер — розмити для інших'), style: body(14)),
            ),
            PrimaryButton(label: tr('Надіслати'), icon: LucideIcons.send, busy: busy, onPressed: busy ? null : _send),
          ],
        ]),
      ),
    );
  }
}
