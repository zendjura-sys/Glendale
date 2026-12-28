import 'dart:io';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'media_pick.dart';

const _types = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp'};
const _native = MethodChannel('gamecon/app');

/// Картинки, GIF і стікери з клавіатури (Gboard тощо): файл без перетворень, тому GIF лишається рухомим.
ContentInsertionConfiguration imageInsertion(ValueChanged<XFile> onImage) => ContentInsertionConfiguration(
  allowedMimeTypes: _types.keys.toList(),
  onContentInserted: (content) async {
    final data = content.data;
    if (data != null) onImage(await _store(data, _types[content.mimeType] ?? 'png'));
  },
);

Future<XFile> _store(Uint8List data, String ext) async {
  final name = 'keyboard-${DateTime.now().millisecondsSinceEpoch}.$ext';
  final file = File('${(await getTemporaryDirectory()).path}/$name');
  await file.writeAsBytes(data);
  return XFile(file.path, name: name);
}

/// Чи скопійовано картинку (сам вміст буфера не читаємо).
Future<bool> clipboardHasImage() async {
  try {
    return await _native.invokeMethod<bool>('clipboardHasImage') ?? false;
  } catch (_) {
    return false;
  }
}

Future<XFile?> clipboardImage() async {
  try {
    final path = await _native.invokeMethod<String>('clipboardImage');
    return path == null ? null : XFile(path, name: path.split('/').last);
  } catch (_) {
    return null;
  }
}
