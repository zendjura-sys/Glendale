import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'i18n.dart';
import 'platform.dart' show isAndroid;
import 'settings.dart' show SettingsGroupLabel;
import 'theme.dart';
import 'wear.dart';
import 'widgets.dart';

/// Значки на вибір — ті самі ключі, що в AppIcon.kt і scripts/app-icons.mjs.
const appIcons = [
  ('neon', 'Неон'),
  ('white', 'Білий'),
  ('glass_light', 'Світле скло'),
  ('glass_dark', 'Темне скло'),
  ('mono', 'Чорний'),
  ('festive', 'Святковий'),
];

/// «Значок застосунку»: який GameCon бачити на головному екрані телефона. Лише Android-телефон.
class AppIconPicker extends StatefulWidget {
  const AppIconPicker({super.key});

  static const channel = MethodChannel('gamecon/app');

  @override
  State<AppIconPicker> createState() => _AppIconPickerState();
}

class _AppIconPickerState extends SafeState<AppIconPicker> {
  String? current;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    if (isAndroid) {
      AppIconPicker.channel.invokeMethod<String>('appIcon').then((value) {
        if (mounted) setState(() => current = value);
      }, onError: (_) {});
    }
  }

  Future<void> _pick(String key) async {
    if (busy || key == current) return;
    setState(() => busy = true);
    try {
      final done = await AppIconPicker.channel.invokeMethod<bool>('setAppIcon', key) ?? false;
      if (!mounted) return;
      if (done) setState(() => current = key);
      toast(context, done ? tr('Значок змінено. На головному екрані він оновиться за кілька секунд.') : tr('Не вдалося змінити значок.'), kind: done ? ToastKind.success : ToastKind.error);
    } catch (_) {
      if (mounted) toast(context, tr('Не вдалося змінити значок.'), kind: ToastKind.error);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Стара чи не телефонна збірка не відповіла — вибирати нічого.
    if (current == null || isWearFormFactor(context)) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SettingsGroupLabel(tr('Значок застосунку')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          LayoutBuilder(builder: (context, box) {
            const gap = 8.0;
            final width = ((box.maxWidth - gap * 2) / 3).floorToDouble();
            return Wrap(spacing: gap, runSpacing: gap, children: [
              for (final (key, name) in appIcons)
                Semantics(
                  button: true,
                  selected: key == current,
                  label: tr(name),
                  excludeSemantics: true,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: () => _pick(key),
                    child: SizedBox(
                      width: width,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Column(children: [
                          Stack(clipBehavior: Clip.none, children: [
                            Image.asset('assets/icons/$key.webp', width: 58, height: 58, filterQuality: FilterQuality.medium),
                            if (key == current)
                              Positioned(
                                right: -6,
                                bottom: -6,
                                child: DecoratedBox(
                                  decoration: BoxDecoration(shape: BoxShape.circle, color: ink),
                                  child: Padding(padding: const EdgeInsets.all(4), child: Icon(LucideIcons.check, size: 14, color: badgeForeground(ink))),
                                ),
                              ),
                          ]),
                          const SizedBox(height: 8),
                          Text(tr(name), textAlign: TextAlign.center, style: body(12.5, weight: key == current ? FontWeight.w700 : FontWeight.w400)),
                        ]),
                      ),
                    ),
                  ),
                ),
            ]);
          }),
          const SizedBox(height: 6),
          Text(tr('Після зміни ярлик на головному екрані може переміститися.'), style: body(12.5, color: muted)),
        ]),
      ),
    ]);
  }
}
