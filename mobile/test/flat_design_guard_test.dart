import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Скло застосунку — пласке: рамка, тінь чи системний щільний список у новому коді мають зупинити збірку.
void main() {
  test('interface has no borders, shadows or opaque system controls', () {
    final banned = {
      'рамка': RegExp(r'Border\.all\(|OutlineInputBorder\(|side: (const )?BorderSide\((?!\s*\))'),
      'тінь': RegExp(r'\bBoxShadow\('),
      'щільний список': RegExp(r'\bDropdownButton(FormField)?<'),
      'календар без розмиття': RegExp(r'\bshow(Date|Time)Picker\('),
    };
    final found = <String>[];
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>()) {
      final path = file.path.replaceAll(r'\', '/');
      // Годинник має власний непрозорий вигляд: на Wear OS розмиття немає.
      if (!path.endsWith('.dart') || path.contains('/wear') || path.endsWith('ui/glass_controls.dart')) continue;
      final lines = file.readAsLinesSync();
      for (final (i, line) in lines.indexed) {
        if (line.trimLeft().startsWith('//')) continue;
        banned.forEach((name, rule) {
          if (rule.hasMatch(line)) found.add('$path:${i + 1} — $name');
        });
      }
    }
    expect(found, isEmpty);
  });
}
