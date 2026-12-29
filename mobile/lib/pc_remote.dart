import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Мої комп’ютери, де дозволено запуск із телефона. [slug] — лише для однієї гри каталогу.
Future<List<Map<String, dynamic>>> pcDevices(Api api, {String? slug}) async =>
    maps((await api.get(Api.site('/pc/remote${slug == null ? '' : '?slug=${Uri.encodeQueryComponent(slug)}'}')))['devices']);

/// Що відповів комп’ютер — словами. Незнайома відповідь новішого сервера теж не лишає людину без пояснення.
String pcAnswer(String status, String device) => switch (status) {
      'started' => tr('Гра запускається на «{pc}»', {'pc': device}),
      'missing' => tr('На «{pc}» цієї гри вже немає', {'pc': device}),
      'client' => tr('На «{pc}» немає лаунчера для цієї гри', {'pc': device}),
      'silent' => tr('«{pc}» не відповів. Перевірте, чи відкрито там GameCon', {'pc': device}),
      _ => tr('Гра не запустилася. Спробуйте на самому комп’ютері'),
    };

/// Кнопка «Запустити на ПК»: просить комп’ютер і чекає його відповіді.
class PcLaunch extends StatefulWidget {
  const PcLaunch({super.key, required this.devices, this.icon = false, this.pause = const Duration(milliseconds: 1500)});

  /// Комп’ютери, де ця гра є: `{id, name, online, games: [{id}]}` — у кожного рівно ця гра.
  final List<Map<String, dynamic>> devices;

  /// Маленька кругла кнопка для рядка списку.
  final bool icon;
  final Duration pause;

  @override
  State<PcLaunch> createState() => _PcLaunchState();
}

class _PcLaunchState extends SafeState<PcLaunch> {
  bool _busy = false;

  List<Map<String, dynamic>> get _online => [for (final d in widget.devices) if (d['online'] == true) d];

  Future<void> _start() async {
    final online = _online;
    if (_busy || online.isEmpty) return;
    var device = online.first;
    if (online.length > 1) {
      final picked = await showGcSheet<Map<String, dynamic>>(
        context,
        title: tr('На якому комп’ютері?'),
        builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
          for (final d in online)
            ListTile(
              leading: const Icon(LucideIcons.monitor),
              title: Text(text(d['name']) ?? tr('Комп’ютер'), style: body(15, weight: FontWeight.w600)),
              onTap: () => Navigator.pop(sheet, d),
            ),
        ]),
      );
      if (picked == null || !mounted) return;
      device = picked;
    }
    final name = text(device['name']) ?? tr('Комп’ютер');
    final api = AppScope.read(context).session.api;
    setState(() => _busy = true);
    try {
      final sent = await api.post(Api.site('/pc/remote/launch'), {'device': device['id'], 'game': maps(device['games']).first['id']});
      var status = text(sent['status']) ?? 'waiting';
      // Сервер сам скаже «мовчить» через 20 секунд; межа тут — на випадок поганої мережі.
      for (var i = 0; i < 20 && (status == 'waiting' || status == 'taken') && mounted; i++) {
        await Future<void>.delayed(widget.pause);
        status = text((await api.get(Api.site('/pc/remote/commands/${sent['id']}')))['status']) ?? 'silent';
      }
      if (status == 'waiting' || status == 'taken') status = 'silent';
      if (mounted) toast(context, pcAnswer(status, name), kind: status == 'started' ? ToastKind.success : ToastKind.warning);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final online = _online.isNotEmpty;
    if (widget.icon) {
      if (!online) return const SizedBox.shrink();
      return _busy
          ? const SizedBox.square(dimension: 48, child: Center(child: SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))))
          : IconButton(tooltip: tr('Запустити на ПК'), icon: const Icon(LucideIcons.play, size: 20), onPressed: _start);
    }
    return PrimaryButton(
      label: _busy ? tr('Чекаємо на комп’ютер…') : (online ? tr('Запустити на ПК') : tr('Комп’ютер не в мережі')),
      icon: online ? LucideIcons.monitorPlay : LucideIcons.monitorOff,
      compact: true,
      onPressed: online && !_busy ? _start : null,
    );
  }
}

/// На сторінці гри: кнопка з’являється, лише коли гра є на моєму комп’ютері й запуск там дозволено.
class PcLaunchForGame extends StatefulWidget {
  const PcLaunchForGame({super.key, required this.slug});
  final String slug;

  @override
  State<PcLaunchForGame> createState() => _PcLaunchForGameState();
}

class _PcLaunchForGameState extends SafeState<PcLaunchForGame> {
  List<Map<String, dynamic>> _devices = const [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    if (!mounted) return;
    try {
      final all = await pcDevices(AppScope.read(context).session.api, slug: widget.slug);
      if (mounted) setState(() => _devices = [for (final d in all) if (maps(d['games']).isNotEmpty) d]);
    } catch (_) {
      // Додаткова кнопка: без мережі сторінка гри працює й без неї.
    }
  }

  @override
  Widget build(BuildContext context) =>
      _devices.isEmpty ? const SizedBox.shrink() : Padding(padding: const EdgeInsets.only(top: 14), child: PcLaunch(devices: _devices));
}
