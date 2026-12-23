import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'i18n.dart';
import 'media_pick.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Плитки не зберігають імена людей, назви подій або токени.
Map<String, String> wearTileLines({
  required Set<String> modules,
  required DateTime now,
  Map<String, dynamic>? ready,
  Map<String, dynamic>? shift,
  Map<String, dynamic>? event,
}) {
  String two(int n) => n.toString().padLeft(2, '0');
  String? when(Map<String, dynamic>? item) {
    final start = DateTime.tryParse('${item?['starts_at']}')?.toLocal();
    if (start == null) return null;
    final end = DateTime.tryParse('${item?['ends_at']}') ?? start;
    if (end.isBefore(now)) return null;
    return '${two(start.day)}.${two(start.month)}  ${two(start.hour)}:${two(start.minute)}';
  }

  return {
    if (modules.contains('party') && ready != null) 'party': ready['mine'] is Map ? tr('Готовий грати') : tr('Вибрати статус'),
    if (modules.contains('families')) 'shift': when(shift) ?? tr('Немає змін'),
    if (modules.contains('events')) 'event': when(event) ?? tr('Немає подій'),
  };
}

Future<void> updateWearTiles(Map<String, String> data) async {
  if (!const bool.fromEnvironment('GC_WEAR')) return;
  try {
    await const MethodChannel('gamecon/app').invokeMethod<void>('wearTiles', data);
  } on PlatformException {
    // Недоступність системних плиток не блокує застосунок.
  } on MissingPluginException {
    return;
  }
}

Future<void> wearCameraPost(BuildContext context, Session session) async {
  final owner = session.myId;
  bool canPost() => session.myId == owner && owner != null && session.modules?.contains('feed') == true;
  if (!canPost()) return;
  XFile? file;
  try {
    file = await MediaPick.image(source: ImageSource.camera, maxWidth: 1600, imageQuality: 88);
  } catch (_) {
    if (context.mounted) toast(context, tr('Камера недоступна. Відкрийте «Камера в пост» на телефоні.'));
    return;
  }
  final photo = file;
  if (photo == null || !context.mounted || !canPost()) return;
  await Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => WearPhotoReview(
        path: photo.path,
        publish: (visibility) async {
          final part = await http.MultipartFile.fromPath('images[]', photo.path, filename: photo.name);
          if (!canPost()) throw StateError(tr('Акаунт змінився. Зробіть фото ще раз.'));
          await session.api.upload('/api/v1/posts', {'body': '', 'visibility': visibility}, [part]);
        },
      ),
    ),
  );
}

class WearPhotoReview extends StatefulWidget {
  const WearPhotoReview({required this.path, required this.publish, super.key});
  final String path;
  final Future<void> Function(String visibility) publish;

  @override
  State<WearPhotoReview> createState() => _WearPhotoReviewState();
}

class _WearPhotoReviewState extends State<WearPhotoReview> {
  bool busy = false;
  int audience = 0;

  Future<void> _publish() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await widget.publish(['private', 'friends', 'public'][audience]);
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (!mounted) return;
      setState(() => busy = false);
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final labels = [tr('Тільки мені'), tr('Друзям'), tr('Усім')];
    return PopScope(
      canPop: !busy,
      child: Scaffold(
        backgroundColor: deep,
        body: ListView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
          children: [
            Image.file(File(widget.path), height: 72, cacheWidth: 320, fit: BoxFit.contain),
            TextButton(
              onPressed: busy ? null : () => setState(() => audience = (audience + 1) % labels.length),
              child: Text(labels[audience], style: body(13, color: soft)),
            ),
            PrimaryButton(label: tr('Опублікувати'), busy: busy, compact: true, onPressed: busy ? null : _publish),
            TextButton(onPressed: busy ? null : () => Navigator.pop(context), child: Text(tr('Скасувати'))),
          ],
        ),
      ),
    );
  }
}

class WearCameraButton extends StatelessWidget {
  const WearCameraButton({required this.session, super.key});
  final Session session;

  @override
  Widget build(BuildContext context) =>
      GhostButton(label: tr('Фото в пост'), icon: LucideIcons.camera, compact: true, onPressed: () => wearCameraPost(context, session));
}
