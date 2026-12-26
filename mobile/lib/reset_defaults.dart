import 'dart:async';
import 'dart:io';
import 'package:flutter/services.dart' show HapticFeedback;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'core/safe_state.dart';
import 'core/theme/glass_theme.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'theme_controller.dart';
import 'widgets.dart';

typedef _Change = ({String label, String from, String to});

/// «Повернути типові» внизу розділу налаштувань — як на сайті: видно, лише коли є що повертати,
/// спершу показує список змін, а після ще можна передумати. Типові значення знає сервер.
class ResetDefaults extends StatefulWidget {
  const ResetDefaults({super.key, required this.sections, this.onDone});

  /// Розділи сервера: 'appearance', 'navigation', 'notifications', 'feed'.
  final List<String> sections;

  /// Екран зі своєю формою перечитує її після скидання чи «Повернути».
  final Future<void> Function()? onDone;

  @override
  State<ResetDefaults> createState() => _ResetDefaultsState();
}

class _ResetDefaultsState extends SafeState<ResetDefaults> {
  late final Session _session = AppScope.read(context).session;
  final _theme = ThemeController.instance;
  List<_Change> _changes = [];
  Timer? _timer;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _session.addListener(_later);
      _theme.revision.addListener(_later);
      _later();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _session.removeListener(_later);
    _theme.revision.removeListener(_later);
    super.dispose();
  }

  /// Людина щось змінила на екрані — список оновлюється, коли вона спинилася.
  void _later() {
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 600), () => unawaited(_load().then<void>((_) {}, onError: (_) {})));
  }

  Future<List<_Change>> _load() async {
    final out = <_Change>[];
    for (final section in widget.sections) {
      final data = await _session.api.get(Api.site('/settings/defaults/$section'));
      for (final c in maps(data['changes'])) {
        out.add((label: tr('${c['label']}'), from: _value(c['from']), to: _value(c['to'])));
      }
    }
    out.addAll(_local());
    if (mounted) setState(() => _changes = out);
    return out;
  }

  String _value(dynamic text) => '$text'.split(', ').map((part) => tr(part)).join(', ');

  /// Те, що зберігає телефон, а не акаунт.
  List<_Change> _local() => [
        if (widget.sections.contains('appearance')) ...[
          if (GlassStyle.current != const GlassStyle()) (label: tr('Скло'), from: tr('Своє'), to: tr('Типове')),
          if (easyReading) (label: tr('Легке читання'), from: tr('Увімкнено'), to: tr('Вимкнено')),
          if (_session.localWallpaper != null) (label: tr('Своє фото на фоні'), from: tr('Є'), to: tr('Немає')),
        ],
        if (widget.sections.contains('navigation') && _session.homeLayout != null) (label: tr('Розташування розділів'), from: tr('Своє'), to: tr('Типове')),
      ];

  Future<Future<void> Function()> _resetLocal() async {
    final undo = <Future<void> Function()>[];
    if (widget.sections.contains('appearance')) {
      final glass = GlassStyle.current;
      final reading = easyReading;
      final photo = _session.localWallpaper;
      final account = _session.myId;
      _theme.setGlass(const GlassStyle());
      _theme.setEasyReading(false);
      undo.add(() async {
        _theme.setGlass(glass);
        _theme.setEasyReading(reading);
      });
      if (photo != null && account != null) {
        await _session.setLocalWallpaper(account, null);
        // Файл чекає, доки «Повернути» ще на екрані.
        final session = _session;
        final drop = Timer(const Duration(seconds: 30), () => unawaited(File(photo).delete().then<void>((_) {}, onError: (_) {})));
        undo.add(() async {
          drop.cancel();
          if (session.myId == account) await session.setLocalWallpaper(account, photo);
        });
      }
    }
    if (widget.sections.contains('navigation')) {
      final layout = _session.homeLayout;
      final session = _session;
      await session.setHomeLayout(null);
      undo.add(() => session.setHomeLayout(layout));
    }
    return () async {
      for (final back in undo) {
        await back();
      }
    };
  }

  Future<void> _refresh() async {
    await _session.refreshMe();
    if (mounted) await widget.onDone?.call();
  }

  Future<void> _ask() async {
    setState(() => _busy = true);
    try {
      final changes = await _load();
      if (!mounted || changes.isEmpty) return;
      final ok = await showDialog<bool>(context: context, builder: (dialog) => _ResetDialog(changes: changes));
      if (ok != true || !mounted) return;
      unawaited(HapticFeedback.selectionClick());
      final api = _session.api;
      for (final section in widget.sections) {
        await api.post(Api.site('/settings/defaults/$section'));
      }
      final back = await _resetLocal();
      await _refresh();
      if (!mounted) return;
      toastUndo(context, tr('Типові налаштування повернуто.'), () async {
        for (final section in widget.sections) {
          await api.post(Api.site('/settings/defaults/$section/undo'));
        }
        await back();
        await _refresh();
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_changes.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Щось пішло не так? Поверніть цей розділ до початкового вигляду. Решта налаштувань не зміниться.'), style: body(13, color: muted)),
          const SizedBox(height: 10),
          GhostButton(label: tr('Повернути типові'), icon: LucideIcons.rotateCcw, onPressed: _busy ? null : _ask),
        ]),
      ),
    );
  }
}

class _ResetDialog extends StatelessWidget {
  const _ResetDialog({required this.changes});
  final List<_Change> changes;

  @override
  Widget build(BuildContext context) => GlassAlert(
        title: Text(tr('Повернути типові?')),
        content: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text(tr('Ось що зміниться. Одразу після цього все можна повернути.'), style: body(13.5, color: soft)),
          for (final c in changes)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(c.label, style: body(14, weight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text.rich(
                  TextSpan(children: [
                    TextSpan(text: '${c.from} → ', style: body(13, color: muted)),
                    TextSpan(text: c.to, style: body(13)),
                  ]),
                  semanticsLabel: tr('було {from}, стане {to}', {'from': c.from, 'to': c.to}),
                ),
              ]),
            ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Скасувати'), style: body(14, color: muted))),
          TextButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Повернути типові'), style: body(14, color: primary, weight: FontWeight.w700))),
        ],
      );
}
