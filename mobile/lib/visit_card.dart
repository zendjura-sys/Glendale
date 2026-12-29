import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';
import 'app_login.dart';
import 'backgrounds.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'platform.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Адреса профілю в QR: лише нік, без жодних інших даних.
String visitCardUrl(String username) => 'https://gamecon.online/u/$username';

/// Нік з QR візитки (або Game Card); чужі адреси не приймаємо.
String? visitCardUsername(String raw) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null || uri.scheme != 'https' || !const {'gamecon.online', 'www.gamecon.online'}.contains(uri.host)) return null;
  final parts = uri.pathSegments;
  if (parts.length < 2 || parts.first != 'u') return null;
  return RegExp(r'^[\w.-]{2,40}$').hasMatch(parts[1]) ? parts[1] : null;
}

/// «Моя візитка»: свій фон, скляна картка, QR на профіль. Статус і «в мережі» не показуємо — невидимка лишається невидимкою.
class VisitCardScreen extends StatefulWidget {
  const VisitCardScreen({super.key});

  @override
  State<VisitCardScreen> createState() => _VisitCardScreenState();
}

class _VisitCardScreenState extends SafeState<VisitCardScreen> with WidgetsBindingObserver {
  static const _channel = MethodChannel('gamecon/app');
  final _card = GlobalKey();
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _bright(true);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _bright(true);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _bright(false);
    super.dispose();
  }

  /// Повна яскравість, поки візитка на екрані: код читається й на сонці.
  void _bright(bool on) {
    if (isAndroid) unawaited(_channel.invokeMethod<void>('fullBrightness', on).catchError((Object _) {}));
  }

  Future<void> _scan() async {
    _bright(false);
    final name = await Navigator.of(context).push<String>(MaterialPageRoute(
      builder: (_) => QrScanScreen(
        title: tr('Сканувати візитку'),
        hint: tr('Наведіть камеру на QR-код друга.'),
        wrong: tr('Це не візитка GameCon.'),
        read: visitCardUsername,
      ),
    ));
    if (!mounted) return;
    _bright(true);
    if (name != null) context.push('/u/$name');
  }

  Future<void> _share(String username) async {
    setState(() => busy = true);
    try {
      final boundary = _card.currentContext?.findRenderObject() as RenderRepaintBoundary?;
      final image = await boundary?.toImage(pixelRatio: 3);
      final bytes = await image?.toByteData(format: ui.ImageByteFormat.png);
      image?.dispose();
      if (bytes == null) throw StateError('png');
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(bytes.buffer.asUint8List(), mimeType: 'image/png', name: 'gamecon-$username.png')],
        text: visitCardUrl(username),
      ));
    } catch (_) {
      if (mounted) toast(context, tr('Не вдалося зберегти картку.'), kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final me = mapOf(session.me);
    final username = text(me['username']) ?? '';
    final name = text(me['name']) ?? username;
    return ScreenScroll(children: [
      PageTitle(tr('Моя візитка')),
      const SizedBox(height: 12),
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: RepaintBoundary(
            key: _card,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(28),
              child: ColoredBox(
                color: palette.voidColor,
                child: Stack(children: [
                  Positioned.fill(child: UserBackdrop(session: session)),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 44),
                    child: Glass(
                      padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
                      child: Column(children: [
                        Avatar(name: name, url: text(me['avatar_url']), size: 84),
                        const SizedBox(height: 12),
                        Text(name, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: display(21)),
                        const SizedBox(height: 3),
                        Text('@$username', textAlign: TextAlign.center, style: body(15, color: soft)),
                        const SizedBox(height: 18),
                        Semantics(
                          image: true,
                          label: tr('QR-код мого профілю'),
                          child: Container(
                            constraints: const BoxConstraints(maxWidth: 232),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18)),
                            child: AspectRatio(
                              aspectRatio: 1,
                              child: QrImageView(
                                data: visitCardUrl(username),
                                padding: EdgeInsets.zero,
                                backgroundColor: Colors.white,
                                errorCorrectionLevel: QrErrorCorrectLevel.M,
                                eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Color(0xFF15181E)),
                                dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Color(0xFF15181E)),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text('gamecon.online', style: body(13, color: soft, weight: FontWeight.w600)),
                      ]),
                    ),
                  ),
                ]),
              ),
            ),
          ),
        ),
      ),
      const SizedBox(height: 14),
      PrimaryButton(label: tr('Сканувати візитку'), icon: LucideIcons.scanLine, onPressed: _scan),
      const SizedBox(height: 8),
      GhostButton(label: tr('Поділитися картинкою'), icon: LucideIcons.share2, onPressed: busy ? null : () => _share(username)),
    ]);
  }
}
