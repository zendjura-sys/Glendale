import 'dart:async';

import 'core/safe_state.dart';
import 'skeletons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Офлайн-зустріч спільноти (група 15), як на сайті: адреса, безкоштовна реєстрація з QR-квитком;
/// організатор сканує квитки камерою на вході, бачить гостей і створює фотоальбом після.
class CommunityMeetupScreen extends StatefulWidget {
  const CommunityMeetupScreen({required this.slug, required this.eventId, super.key});
  final String slug;
  final int eventId;

  @override
  State<CommunityMeetupScreen> createState() => _CommunityMeetupScreenState();
}

class _CommunityMeetupScreenState extends SafeState<CommunityMeetupScreen> {
  Map<String, dynamic>? data;
  Object? error;
  bool busy = false;
  final code = TextEditingController();

  Api get api => AppScope.read(context).session.api;
  String get _base => Api.site('/c/${widget.slug}/events/${widget.eventId}/meetup');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    code.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await api.get(_base);
      if (mounted) {
        setState(() {
          data = r;
          error = null;
        });
      }
    } catch (e) {
      if (mounted && data == null) setState(() => error = e);
    }
  }

  Future<bool> _act(Future<Map<String, dynamic>> Function() call) async {
    setState(() => busy = true);
    try {
      final r = await call();
      final message = text(r['message']);
      if (mounted && message != null) toast(context, message, kind: ToastKind.success);
      await _load();
      return true;
    } catch (e) {
      if (mounted) toast(context, e, kind: ToastKind.error);
      return false;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _scan() async {
    final scanned = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const _TicketScanner()));
    if (scanned == null || !mounted) return;
    await _act(() => api.post('$_base/check-in', {'code': scanned}));
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error != null
          ? ScreenScroll(onRefresh: _load, children: [EmptyState(icon: LucideIcons.lock, title: tr('Зустріч доступна учасникам спільноти'), text: '$error')])
          : const ScreenSkeleton(id: 'community_meetup', like: SkeletonLike.server);
    }
    final event = mapOf(d['event']);
    final ticket = d['ticket'] is Map ? mapOf(d['ticket']) : null;
    final guests = maps(d['guests']);
    final album = d['album'] is Map ? mapOf(d['album']) : null;
    final manage = d['can_manage'] == true;
    final past = event['past'] == true;
    final address = text(event['address']);
    final capacity = event['capacity'];
    return ScreenScroll(onRefresh: _load, children: [
      PageTitle(text(event['title']) ?? tr('Зустріч'), subtitle: _when(event['starts_at'])),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (address != null)
            InkWell(
              onTap: () => launchUrl(Uri.parse('https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(address)}'), mode: LaunchMode.externalApplication),
              child: Row(children: [
                Icon(LucideIcons.mapPin, size: 16, color: accent),
                const SizedBox(width: 6),
                Expanded(child: Text(address, style: body(14.5))),
              ]),
            ),
          const SizedBox(height: 8),
          Text(
            capacity != null ? tr('Зареєстровано {n} з {cap}', {'n': event['going'], 'cap': capacity}) : tr('Зареєстровано: {n}', {'n': event['going']}),
            style: body(13, color: muted),
          ),
          if (text(event['description']) case final ds?) Padding(padding: const EdgeInsets.only(top: 8), child: Text(ds, style: body(13.5, color: soft))),
        ]),
      ),
      const SizedBox(height: 12),
      if (ticket != null)
        Glass(
          child: Column(children: [
            Text(ticket['checked_in'] == true ? tr('Ви вже на місці ✓') : tr('Ваш квиток'), style: body(15, weight: FontWeight.w700)),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
              child: QrImageView(data: text(ticket['qr']) ?? '', size: 200, backgroundColor: Colors.white, semanticsLabel: tr('QR-квиток на зустріч')),
            ),
            const SizedBox(height: 10),
            SelectableText(text(ticket['code']) ?? '', style: body(20, weight: FontWeight.w700).copyWith(letterSpacing: 4, fontFamily: 'monospace')),
            const SizedBox(height: 4),
            Text(tr('Покажіть QR або код організатору на вході.'), style: body(12.5, color: muted), textAlign: TextAlign.center),
            if (ticket['checked_in'] != true && !past && (intOf(ticket['paid']) == 0 || event['refundable'] == true))
              TextButton(
                onPressed: busy
                    ? null
                    : () async {
                        final paid = intOf(ticket['paid']) > 0;
                        if (paid && !await confirm(context, tr('Повернути квиток?'), text: tr('GC повернуться на баланс, а місце звільниться.'), action: tr('Повернути'))) return;
                        await _act(() => api.delete('$_base/register'));
                      },
                child: Text(intOf(ticket['paid']) > 0 ? tr('Повернути квиток') : tr('Скасувати реєстрацію'), style: body(13, color: muted)),
              ),
          ]),
        )
      // Платні квитки в застосунку не продаються (правила Google Play): лише нейтральне пояснення.
      else if (!past && intOf(event['ticket_price']) > 0)
        QuietEmpty(icon: LucideIcons.ticket, text: tr('Вхід на цю зустріч за квитком. У застосунку квитки не продаються.'))
      else if (!past)
        PrimaryButton(
          label: event['full'] == true ? tr('Місць немає') : tr('Зареєструватися безкоштовно'),
          icon: LucideIcons.ticket,
          busy: busy,
          onPressed: event['full'] == true ? null : () => _act(() => api.post('$_base/register')),
        ),
      if (manage) ...[
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CardTitle(tr('Вхід'), icon: LucideIcons.scanLine, trailing: tr('прийшли: {n}', {'n': event['checked_in']})),
            const SizedBox(height: 10),
            PrimaryButton(label: tr('Сканувати квиток'), icon: LucideIcons.scanLine, busy: busy, onPressed: _scan),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: GcField(controller: code, label: tr('Або код квитка'), dense: true)),
              const SizedBox(width: 8),
              GhostButton(
                label: tr('Відмітити'),
                compact: true,
                expand: false,
                onPressed: busy
                    ? null
                    : () async {
                        if (code.text.trim().isEmpty) return;
                        if (await _act(() => api.post('$_base/check-in', {'code': code.text.trim()}))) code.clear();
                      },
              ),
            ]),
          ]),
        ),
      ],
      if (guests.isNotEmpty) ...[
        const SizedBox(height: 12),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CardTitle(tr('Гості'), icon: LucideIcons.usersRound),
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final g in guests)
                Tooltip(
                  message: text(mapOf(g['user'])['name']) ?? '',
                  child: Stack(clipBehavior: Clip.none, children: [
                    Opacity(
                      opacity: manage && g['checked_in'] != true ? 0.55 : 1,
                      child: Avatar(name: text(mapOf(g['user'])['name']) ?? '?', url: text(mapOf(g['user'])['avatar']), size: 40),
                    ),
                    if (g['checked_in'] == true)
                      Positioned(
                        right: -2,
                        bottom: -2,
                        child: Semantics(label: tr('на місці'), child: Icon(LucideIcons.circleCheck, size: 16, color: green)),
                      ),
                  ]),
                ),
            ]),
          ]),
        ),
      ],
      const SizedBox(height: 12),
      if (album != null)
        GhostButton(label: tr('Фотоальбом зустрічі ({n})', {'n': album['photos']}), icon: LucideIcons.images, onPressed: () => context.push('/albums/${album['id']}'))
      else if (manage)
        GhostButton(label: tr('Створити фотоальбом зустрічі'), icon: LucideIcons.images, onPressed: busy ? null : () => _act(() => api.post('$_base/album'))),
    ]);
  }

  static String? _when(Object? iso) {
    final at = DateTime.tryParse('${iso ?? ''}')?.toLocal();
    if (at == null) return null;
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(at.day)}.${two(at.month)}.${at.year} ${two(at.hour)}:${two(at.minute)}';
  }
}

/// Сканер квитків на вході: повертає вміст першого QR «gamecon-ticket:…».
class _TicketScanner extends StatefulWidget {
  const _TicketScanner();

  @override
  State<_TicketScanner> createState() => _TicketScannerState();
}

class _TicketScannerState extends SafeState<_TicketScanner> {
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
      final raw = code.rawValue ?? '';
      if (!raw.toLowerCase().startsWith('gamecon-ticket:')) continue;
      done = true;
      unawaited(controller.stop());
      Navigator.of(context).pop(raw);
      return;
    }
    setState(() => hint = tr('Це не квиток GameCon.'));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white, title: Text(tr('Сканувати квиток'))),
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
        if (hint != null)
          Positioned(left: 24, right: 24, bottom: 48, child: Text(hint!, textAlign: TextAlign.center, style: body(14, color: Colors.white))),
      ]),
    );
  }
}
