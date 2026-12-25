import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/safe_state.dart';

/// Яскравість фону в трьох смугах екрана (верх, середина, низ), 0–1: найтемніше й найсвітліше без випадкових крапок.
class WallpaperTone {
  const WallpaperTone(this.low, this.high);
  final List<double> low, high;

  static const _key = 'wallpaper.tone';
  static const _keep = 8;

  /// Стільки, скільки було для всіх фонів до вимірювання.
  static const _dark = [.28, .28, .32], _light = [.50, .51, .54];

  /// Приглушений текст темної теми має контраст 4,5:1 на тлі, не світлішому за .39; межа [_darkMax] нижча, бо картка
  /// додає поверх свого білого. Світлої — на тлі, не темнішому за [_lightMin].
  static const _darkMax = .28, _lightMin = .73, _darkGain = .6;

  /// Сила пелени кожної смуги. Чорне фото не затемнюємо даремно, біле не лишаємо сліпучим.
  static List<double> veil(WallpaperTone? tone, {required bool light}) {
    if (tone == null) return light ? _light : _dark;
    return [
      for (var i = 0; i < 3; i++)
        light
            ? ((_lightMin - tone.low[i]) / (1 - tone.low[i]).clamp(.01, 1)).clamp(.22, .73)
            : (1 - _darkMax / (tone.high[i] * _darkGain).clamp(.01, 1)).clamp(.14, .55),
    ];
  }

  /// Пікселі RGBA → яскравість смуг: 10-й і 97-й відсоток: сонце на обрії враховуємо, а одну зірку — ні, щоб вона не вирішувала за весь фон.
  static WallpaperTone measure(List<int> rgba, int width, int height) {
    final low = <double>[], high = <double>[];
    for (var zone = 0; zone < 3; zone++) {
      final values = <double>[
        for (var y = height * zone ~/ 3; y < height * (zone + 1) ~/ 3; y++)
          for (var x = 0; x < width; x++)
            if ((y * width + x) * 4 case final p) (.2126 * rgba[p] + .7152 * rgba[p + 1] + .0722 * rgba[p + 2]) / 255,
      ]..sort();
      low.add(values.isEmpty ? 0 : values[values.length ~/ 10]);
      high.add(values.isEmpty ? 1 : values[values.length * 97 ~/ 100]);
    }
    return WallpaperTone(low, high);
  }

  static Map<String, dynamic> _all(SharedPreferences prefs) {
    try {
      return jsonDecode(prefs.getString(_key) ?? '{}') as Map<String, dynamic>;
    } catch (_) {
      return {};
    }
  }

  static WallpaperTone? read(SharedPreferences prefs, String id) {
    final saved = _all(prefs)[id];
    if (saved is! List || saved.length != 6) return null;
    final values = [for (final v in saved) (v as num).toDouble()];
    return WallpaperTone(values.sublist(0, 3), values.sublist(3));
  }

  static Future<void> _save(SharedPreferences prefs, String id, WallpaperTone tone) {
    final all = _all(prefs)..remove(id);
    while (all.length >= _keep) {
      all.remove(all.keys.first);
    }
    all[id] = [for (final v in [...tone.low, ...tone.high]) double.parse(v.toStringAsFixed(3))];
    return prefs.setString(_key, jsonEncode(all));
  }

  /// Один раз на фон: крихітна копія зображення (24 px завширшки), далі — збережені числа.
  static Future<WallpaperTone?> of(SharedPreferences prefs, String id, ImageProvider provider) async {
    final done = Completer<ui.Image?>();
    final stream = ResizeImage(provider, width: 24, policy: ResizeImagePolicy.fit).resolve(ImageConfiguration.empty);
    final listener = ImageStreamListener(
      (info, _) => done.isCompleted ? info.dispose() : done.complete(info.image),
      onError: (_, _) => done.isCompleted ? null : done.complete(null),
    );
    stream.addListener(listener);
    try {
      final image = await done.future;
      final bytes = await image?.toByteData();
      if (image == null || bytes == null) return null;
      final tone = measure(bytes.buffer.asUint8List(), image.width, image.height);
      image.dispose();
      await _save(prefs, id, tone);
      return tone;
    } finally {
      stream.removeListener(listener);
    }
  }
}

/// Пелена між фоном і вмістом: сила кожної смуги — за виміряною яскравістю фону. Без кольору й без роботи під час прокручування.
class WallpaperVeil extends StatefulWidget {
  const WallpaperVeil({required this.prefs, required this.light, this.id, this.provider, super.key});
  final SharedPreferences prefs;
  final bool light;

  /// Сталий ключ фону (адреса, файл, назва сцени); null — фон не вимірюємо (відео, сцени з градієнтів).
  final String? id;
  final ImageProvider? provider;

  @override
  State<WallpaperVeil> createState() => _WallpaperVeilState();
}

class _WallpaperVeilState extends SafeState<WallpaperVeil> {
  WallpaperTone? tone;

  @override
  void initState() {
    super.initState();
    _measure();
  }

  @override
  void didUpdateWidget(WallpaperVeil old) {
    super.didUpdateWidget(old);
    if (old.id != widget.id) _measure();
  }

  void _measure() {
    final id = widget.id, provider = widget.provider;
    tone = id == null ? null : WallpaperTone.read(widget.prefs, id);
    if (id == null || provider == null || tone != null) return;
    unawaited(WallpaperTone.of(widget.prefs, id, provider).then((value) {
      if (mounted && value != null && widget.id == id) setState(() => tone = value);
    }));
  }

  @override
  Widget build(BuildContext context) {
    final power = WallpaperTone.veil(tone, light: widget.light);
    final base = widget.light ? Colors.white : Colors.black;
    return AnimatedContainer(
      duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 300),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          stops: const [0, .17, .5, .83, 1],
          colors: [for (final p in [power[0], power[0], power[1], power[2], power[2]]) base.withValues(alpha: p)],
        ),
      ),
    );
  }
}
