import 'ui/flat_glass.dart';
import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Посилання пульта зі студії ПК: http://<адреса в локальній мережі>:<порт>/?t=<ключ 32 hex>.
/// Інше (інтернет-адреси, https, чужі ключі) не приймаємо — пульт працює лише вдома в одній мережі з ПК.
Uri? studioRemoteUri(String? raw) {
  final uri = Uri.tryParse((raw ?? '').trim());
  if (uri == null || uri.scheme != 'http' || !uri.hasPort) return null;
  if (uri.port < 1 || uri.port > 65535 || uri.userInfo.isNotEmpty || uri.hasFragment) return null;
  if (uri.path.isNotEmpty && uri.path != '/') return null;
  if (uri.queryParametersAll['t']?.length != 1) return null;
  final t = uri.queryParameters['t'] ?? '';
  if (!RegExp(r'^[0-9a-f]{32}$').hasMatch(t)) return null;
  final ip = uri.host.split('.').map(int.tryParse).toList();
  if (ip.length != 4 || ip.any((n) => n == null || n < 0 || n > 255)) return null;
  if (ip.join('.') != uri.host) return null;
  final a = ip[0]!, b = ip[1]!;
  final private = a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31);
  if (!private) return null;
  return Uri(scheme: 'http', host: uri.host, port: uri.port, queryParameters: {'t': t});
}

const _prefKey = 'studio_remote_link';

/// LiveCast → «Пульт студії»: керування студією LiveCast на ПК з телефона в тій самій мережі —
/// сцени, перехід, мікрофон, звук системи, запис, повтор і спільний чат рестріму.
class StudioRemoteScreen extends StatefulWidget {
  const StudioRemoteScreen({super.key, this.createClient});
  final http.Client Function()? createClient;

  @override
  State<StudioRemoteScreen> createState() => _StudioRemoteScreenState();
}

class _StudioRemoteScreenState extends State<StudioRemoteScreen> {
  Uri? link;
  Map<String, dynamic>? studio;
  List<Map<String, dynamic>> chat = const [];
  String? problem;
  bool loaded = false;
  Timer? timer;
  http.Client? client;
  bool polling = false;
  bool sending = false;

  @override
  void initState() {
    super.initState();
    unawaited(_restore());
  }

  @override
  void dispose() {
    _disconnect();
    super.dispose();
  }

  Future<void> _restore() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = studioRemoteUri(prefs.getString(_prefKey));
    if (!mounted) return;
    setState(() => loaded = true);
    if (saved != null) _connect(saved, save: false);
  }

  void _disconnect() {
    timer?.cancel();
    client?.close();
    client = null;
    polling = sending = false;
    studio = null;
    chat = const [];
  }

  void _connect(Uri uri, {bool save = true}) {
    _disconnect();
    client = widget.createClient?.call() ?? http.Client();
    setState(() {
      link = uri;
      studio = null;
      problem = null;
    });
    if (save) unawaited(SharedPreferences.getInstance().then((p) => p.setString(_prefKey, uri.toString())));
    unawaited(_poll());
    timer = Timer.periodic(const Duration(seconds: 1), (_) => unawaited(_poll()));
  }

  Future<void> _forget() async {
    setState(() {
      _disconnect();
      link = null;
      problem = null;
    });
    await (await SharedPreferences.getInstance()).remove(_prefKey);
  }

  // Запити залишаються на адресі ПК з QR, навіть якщо сервер відповість перенаправленням.
  Future<http.Response> _request(http.Client connection, {String? action}) {
    final req = http.Request(action == null ? 'GET' : 'POST', link!.replace(path: action == null ? '/state' : '/action'))
      ..followRedirects = false;
    if (action != null) req.body = action;
    return connection.send(req).then(http.Response.fromStream).timeout(const Duration(seconds: 3));
  }

  void _expired() {
    setState(() {
      _disconnect();
      problem = tr('Ключ пульта застарів — у студії вимкнули й знову ввімкнули пульт. Відскануйте новий QR.');
    });
  }

  Future<void> _poll() async {
    final connection = client;
    if (connection == null || polling) return;
    polling = true;
    try {
      final res = await _request(connection);
      if (!mounted || connection != client) return;
      if (res.statusCode == 403) return _expired();
      if (res.statusCode != 200) throw const FormatException();
      final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      setState(() {
        problem = null;
        studio = data['state'] is Map ? Map<String, dynamic>.from(data['state'] as Map) : null;
        chat = [for (final m in (data['chat'] as List? ?? const [])) if (m is Map) Map<String, dynamic>.from(m)].reversed.toList();
      });
    } catch (_) {
      if (!mounted || connection != client) return;
      setState(() {
        studio = null;
        chat = const [];
        problem = tr('Немає зв’язку зі студією. Телефон і ПК мають бути в одній мережі Wi-Fi, а пульт у студії — увімкнений.');
      });
    } finally {
      if (connection == client) polling = false;
    }
  }

  Future<void> _act(String action) async {
    final connection = client;
    if (connection == null || sending) return;
    sending = true;
    try {
      final res = await _request(connection, action: action);
      if (!mounted || connection != client) return;
      if (res.statusCode == 403) return _expired();
      if (res.statusCode >= 300) toast(context, tr('Студія не прийняла команду.'));
      await Future<void>.delayed(const Duration(milliseconds: 150));
      if (mounted && connection == client) unawaited(_poll());
    } catch (_) {
      if (mounted && connection == client) toast(context, tr('Немає зв’язку зі студією.'));
    } finally {
      if (connection == client) sending = false;
    }
  }

  Future<void> _scan() async {
    final raw = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const _RemoteScanScreen(), fullscreenDialog: true));
    final uri = studioRemoteUri(raw);
    if (uri != null && mounted) _connect(uri);
  }

  Future<void> _paste() async {
    final field = TextEditingController();
    final raw = await showGcSheet<String>(
      context,
      title: tr('Посилання пульта стріму'),
      subtitle: tr('Скопіюйте його в студії ПК під QR-кодом.'),
      builder: (sheet) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        GlassTextField(child: TextField(controller: field, autofocus: true, keyboardType: TextInputType.url, decoration: const InputDecoration(hintText: 'http://192.168.…:47800/?t=…'))),
        const SizedBox(height: 12),
        PrimaryButton(label: tr('Підключити'), icon: LucideIcons.link, onPressed: () => Navigator.pop(sheet, field.text)),
      ]),
    );
    field.dispose();
    final uri = studioRemoteUri(raw);
    if (raw != null && uri == null && mounted) toast(context, tr('Це не посилання пульта стріму GameCon.'));
    if (uri != null && mounted) _connect(uri);
  }

  @override
  Widget build(BuildContext context) {
    if (!loaded) return const Scaffold(body: SizedBox());
    final s = studio;
    return Scaffold(
      body: ScreenScroll(
        onRefresh: _poll,
        children: [
          PageTitle(
            tr('Пульт стріму'),
            subtitle: link == null ? tr('Студія LiveCast на ПК') : problem != null ? tr('Без підключення') : (s == null ? tr('Підключаємось…') : tr('Підключено · {ip}', {'ip': link!.host})),
            back: true,
            fallback: '/livecast',
            trailing: link == null ? null : RoundIcon(icon: LucideIcons.unlink, tooltip: tr('Відключити'), onTap: _forget),
          ),
          if (link == null) ..._intro() else ...[
            if (problem != null) ...[
              Glass(
                border: danger.withValues(alpha: 0.5),
                child: Row(children: [
                  Icon(LucideIcons.wifiOff, size: 18, color: danger),
                  const SizedBox(width: 10),
                  Expanded(child: Text(problem!, style: body(13))),
                ]),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(onPressed: _scan, icon: const Icon(LucideIcons.scanLine, size: 18), label: Text(tr('Сканувати знову'))),
              TextButton(onPressed: _paste, child: Text(tr('Вставити посилання'))),
              const SizedBox(height: 14),
            ],
            if (s != null) ..._controls(s),
          ],
        ],
      ),
    );
  }

  List<Widget> _intro() => [
        Glass(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(LucideIcons.monitorSmartphone, size: 28, color: accent),
            const SizedBox(height: 10),
            Text(tr('Керуйте студією з телефона'), style: display(17)),
            const SizedBox(height: 6),
            Text(
              tr('У програмі GameCon на ПК відкрийте студію LiveCast, увімкніть «Пульт стріму» і відскануйте QR-код. Телефон і ПК — в одній мережі Wi-Fi.'),
              style: body(13.5, color: muted),
            ),
          ]),
        ),
        const SizedBox(height: 12),
        PrimaryButton(label: tr('Сканувати QR'), icon: LucideIcons.scanLine, onPressed: _scan),
        const SizedBox(height: 8),
        Center(child: TextButton(onPressed: _paste, child: Text(tr('Вставити посилання'), style: body(13.5, color: accent)))),
      ];

  List<Widget> _controls(Map<String, dynamic> s) {
    final scenes = [for (final x in (s['scenes'] as List? ?? const [])) if (x is Map) x];
    final mic = (s['mic'] as Map?) ?? const {};
    final desk = (s['desktop'] as Map?) ?? const {};
    final recording = s['recording'] == true;
    return [
      Wrap(spacing: 6, runSpacing: 6, children: [
        if (s['live'] == true) _badge('LiveCast', danger),
        if (s['rtmp'] == true) _badge(tr('Рестрім'), danger),
        if (recording) _badge(tr('Запис'), danger),
        if (s['replay'] == true) _badge(tr('Буфер повтору'), muted),
      ]),
      const SizedBox(height: 14),
      _section(tr('Сцени')),
      _grid([
        for (var i = 0; i < scenes.length && i < 9; i++)
          _Tile(label: '${scenes[i]['name'] ?? ''}', icon: LucideIcons.layers, on: scenes[i]['active'] == true, onTap: () => _act('scene:${i + 1}')),
        if (s['studioMode'] == true) _Tile(label: tr('Перехід'), icon: LucideIcons.arrowRightLeft, on: true, onTap: () => _act('transition')),
      ]),
      const SizedBox(height: 14),
      _section(tr('Звук і запис')),
      _grid([
        if (mic['enabled'] == true)
          _Tile(label: mic['muted'] == true ? tr('Мікрофон вимкнено') : tr('Мікрофон'), icon: mic['muted'] == true ? LucideIcons.micOff : LucideIcons.mic, on: mic['muted'] != true, off: mic['muted'] == true, onTap: () => _act('mic')),
        if (desk['enabled'] == true)
          _Tile(label: desk['muted'] == true ? tr('Звук системи вимкнено') : tr('Звук системи'), icon: desk['muted'] == true ? LucideIcons.volumeX : LucideIcons.volume2, on: desk['muted'] != true, off: desk['muted'] == true, onTap: () => _act('desktop')),
        _Tile(label: recording ? tr('Зупинити запис') : tr('Почати запис'), icon: LucideIcons.circleDot, off: recording, onTap: () => _act('record')),
        if (s['replay'] == true) _Tile(label: tr('Зберегти повтор'), icon: LucideIcons.history, onTap: () => _act('replay')),
      ]),
      const SizedBox(height: 14),
      _section(tr('Чат')),
      if (chat.isEmpty)
        Text(tr('Повідомлень ще немає.'), style: body(13, color: muted))
      else
        for (final m in chat.take(30))
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Glass(
              radius: 14,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              child: Text.rich(TextSpan(children: [
                TextSpan(text: '${m['author'] ?? ''}  ', style: body(13.5, color: accent, weight: FontWeight.w700)),
                TextSpan(text: '${m['text'] ?? ''}', style: body(13.5)),
              ])),
            ),
          ),
    ];
  }

  Widget _badge(String label, Color color) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: color == muted ? raised : color, borderRadius: BorderRadius.circular(99)),
        child: Text(label, style: body(12, weight: FontWeight.w700, color: color == muted ? soft : Colors.white)),
      );

  Widget _section(String label) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Text(label.toUpperCase(), style: body(11.5, color: muted, weight: FontWeight.w700)),
      );

  Widget _grid(List<Widget> tiles) => LayoutBuilder(
        builder: (_, c) {
          final w = (c.maxWidth - 8) / 2;
          return Wrap(spacing: 8, runSpacing: 8, children: [for (final t in tiles) SizedBox(width: w, child: t)]);
        },
      );
}

class _Tile extends StatelessWidget {
  const _Tile({required this.label, required this.icon, required this.onTap, this.on = false, this.off = false});
  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final bool on;
  final bool off;

  @override
  Widget build(BuildContext context) {
    final tint = off ? danger : (on ? accent : null);
    return Semantics(
      button: true,
      selected: on,
      child: Material(
        color: tint == null ? raised : tint.withValues(alpha: 0.18),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: tint ?? lineStrong, width: tint == null ? 1 : 1.5)),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              child: Row(children: [
                Icon(icon, size: 18, color: tint ?? muted),
                const SizedBox(width: 10),
                Expanded(child: Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Сканер QR пульта: повертає сирий текст першого QR, схожого на посилання пульта.
class _RemoteScanScreen extends StatefulWidget {
  const _RemoteScanScreen();

  @override
  State<_RemoteScanScreen> createState() => _RemoteScanScreenState();
}

class _RemoteScanScreenState extends State<_RemoteScanScreen> {
  final controller = MobileScannerController(formats: const [BarcodeFormat.qrCode], detectionSpeed: DetectionSpeed.noDuplicates);
  bool done = false;
  String? hint;

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  void _detect(BarcodeCapture capture) {
    if (done) return;
    for (final code in capture.barcodes) {
      if (studioRemoteUri(code.rawValue) == null) continue;
      done = true;
      unawaited(controller.stop());
      Navigator.of(context).pop(code.rawValue);
      return;
    }
    setState(() => hint = tr('Це не QR-код пульта стріму GameCon.'));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(fit: StackFit.expand, children: [
        MobileScanner(
          controller: controller,
          onDetect: _detect,
          errorBuilder: (_, e) => Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                e.errorCode == MobileScannerErrorCode.permissionDenied ? tr('Дозвольте доступ до камери в налаштуваннях телефону.') : tr('Камера недоступна.'),
                textAlign: TextAlign.center,
                style: body(14.5, color: Colors.white),
              ),
            ),
          ),
        ),
        Center(
          child: IgnorePointer(
            child: Container(
              width: 240,
              height: 240,
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), color: Colors.white.withValues(alpha: .10)),
            ),
          ),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(children: [
              Align(
                alignment: Alignment.centerLeft,
                child: IconButton(tooltip: tr('Закрити'), onPressed: () => Navigator.of(context).pop(), icon: NeonIcon(LucideIcons.x, color: Colors.white)),
              ),
              const Spacer(),
              MatteGlass(
                padding: const EdgeInsets.all(16),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(tr('QR-код пульта стріму'), textAlign: TextAlign.center, style: display(17)),
                  const SizedBox(height: 6),
                  Text(hint ?? tr('Студія LiveCast на ПК → «Пульт стріму».'), textAlign: TextAlign.center, style: body(13, color: muted)),
                ]),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}
