import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:gc_overlay_picker/gc_overlay_picker.dart';
import 'package:image_picker/image_picker.dart';

export 'package:file_picker/file_picker.dart' show FileType;
export 'package:image_picker/image_picker.dart' show CameraDevice, ImageSource, XFile;

/// Вибраний файл: шлях до копії в кеші застосунку й назва, яку бачить людина.
typedef PickedFile = ({String path, String name});

/// Вибір фото, відео й файлів для всього застосунку. У звичайному вікні — image_picker і
/// file_picker; в ігровому оверлеї (окремий рушій без Activity) — системний вибір через
/// [GcOverlayPicker], а панель оверлею на цей час ховається, щоб вибір було видно поверх гри.
class MediaPick {
  /// Застосунок працює в оверлеї (ставить overlayMain).
  static bool overlay = false;

  /// Триває вибір із самого GameCon: він у фоні лише через системне вікно.
  static bool picking = false;

  static Future<T> _busy<T>(Future<T> Function() run) async {
    picking = true;
    try {
      return await run();
    } finally {
      picking = false;
    }
  }

  /// Вивести наперед сам GameCon (з оверлею), напр. для оплати Google Play.
  static void Function()? openApp;

  /// Оверлей ховає панель перед вибором і повертає після.
  static Future<void> Function()? beforeOverlayPick;
  static Future<void> Function()? afterOverlayPick;

  static Future<List<XFile>> _overlay(String kind, {bool multiple = false, int limit = 10}) async {
    await beforeOverlayPick?.call();
    try {
      final files = await GcOverlayPicker.pick(kind: kind, multiple: multiple, limit: limit);
      return [for (final f in files) XFile(f.path, name: f.name, mimeType: f.mime, length: f.size)];
    } catch (_) {
      return const [];
    } finally {
      await afterOverlayPick?.call();
    }
  }

  /// Одне фото. Камера в оверлеї недоступна — тоді вибір з галереї.
  static Future<XFile?> image({ImageSource source = ImageSource.gallery, double? maxWidth, double? maxHeight, int? imageQuality}) async {
    if (overlay) return (await _overlay('image')).firstOrNull;
    return _busy(() => ImagePicker().pickImage(source: source, maxWidth: maxWidth, maxHeight: maxHeight, imageQuality: imageQuality));
  }

  /// Кілька фото.
  static Future<List<XFile>> images({double? maxWidth, int? imageQuality, int? limit}) {
    if (overlay) return _overlay('image', multiple: true, limit: limit ?? 10);
    return _busy(() => ImagePicker().pickMultiImage(maxWidth: maxWidth, imageQuality: imageQuality, limit: limit));
  }

  /// Фото й відео разом.
  static Future<List<XFile>> media({int? imageQuality, int? limit}) {
    if (overlay) return _overlay('media', multiple: true, limit: limit ?? 10);
    return _busy(() => ImagePicker().pickMultipleMedia(imageQuality: imageQuality, limit: limit));
  }

  /// Одне відео.
  static Future<XFile?> video({ImageSource source = ImageSource.gallery, CameraDevice preferredCameraDevice = CameraDevice.rear, Duration? maxDuration}) async {
    if (overlay) return (await _overlay('video')).firstOrNull;
    return _busy(() => ImagePicker().pickVideo(source: source, preferredCameraDevice: preferredCameraDevice, maxDuration: maxDuration));
  }

  /// Файли (документи, аудіо, архіви). Фільтр розширень в оверлеї перевіряємо самі.
  static Future<List<PickedFile>> files({FileType type = FileType.any, List<String>? allowedExtensions, bool allowMultiple = false}) async {
    if (!overlay) {
      final picked = await _busy(
        () async => allowMultiple
            ? await FilePicker.pickFiles(type: type, allowedExtensions: allowedExtensions)
            : [?await FilePicker.pickFile(type: type, allowedExtensions: allowedExtensions)],
      );
      return [
        for (final f in picked)
          if (f.path case final path?) (path: path, name: f.name),
      ];
    }
    final kind = switch (type) {
      FileType.image => 'image',
      FileType.video => 'video',
      FileType.media => 'media',
      _ => 'file',
    };
    final picked = await _overlay(kind, multiple: allowMultiple);
    final allowed = allowedExtensions?.map((e) => e.toLowerCase()).toSet();
    return [
      for (final f in picked)
        if (allowed == null || allowed.contains(f.name.split('.').last.toLowerCase())) (path: f.path, name: f.name),
    ];
  }

  /// Зберегти файл: у застосунку — системний діалог, в оверлеї — одразу в «Завантаження/GameCon».
  static Future<String?> saveFile({required String fileName, required Uint8List bytes}) async {
    if (overlay) return GcOverlayPicker.save(fileName, bytes);
    return (await _busy(() => FilePicker.saveFile(fileName: fileName, bytes: bytes)))?.toString();
  }
}
