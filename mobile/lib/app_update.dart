import 'dart:async';

import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import 'account.dart' show whatsNewVersion;
import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'platform.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Чи новіша версія [offered] за [installed] («1.2612.11.10» новіша за «1.2612.11.9»).
bool newerVersion(String offered, String installed) {
  List<int> parts(String v) => [for (final p in v.split('.')) int.tryParse(p) ?? 0];
  final a = parts(offered), b = parts(installed);
  for (var i = 0; i < a.length || i < b.length; i++) {
    final x = i < a.length ? a[i] : 0, y = i < b.length ? b[i] : 0;
    if (x != y) return x > y;
  }
  return false;
}

/// Нова версія застосунку. Збірка з сайту питає сайт і завантажує файл; збірка з Google Play питає лише
/// Google Play і там же оновлюється — свого файлу вона не пропонує ніколи.
class AppUpdate {
  const AppUpdate({required this.version, this.url, this.size = 0, this.changes = const []});

  /// Номер на сайті («1.2612.11.10») або код версії Google Play.
  final String version;

  /// Файл із сайту; null — оновлює Google Play.
  final String? url;
  final int size;
  final List<String> changes;

  static final found = ValueNotifier<AppUpdate?>(null);
  static const _channel = MethodChannel('gamecon/app');
  static const laterKey = 'app_update.later';
  static DateTime? _checked;

  /// Не частіше ніж раз на шість годин; без мережі — тихо.
  static Future<void> check(Api api, SharedPreferences prefs, {bool direct = directApk, String installed = whatsNewVersion, bool force = false}) async {
    if (!force && (!isAndroid || (_checked != null && DateTime.now().difference(_checked!).inHours < 6))) return;
    _checked = DateTime.now();
    try {
      final update = direct ? await _site(api, installed) : await _play();
      found.value = update != null && prefs.getString(laterKey) == update.version ? null : update;
    } catch (_) {
      _checked = null;
    }
  }

  static Future<AppUpdate?> _site(Api api, String installed) async {
    final data = await api.get('/api/v1/app/update');
    final version = text(data['version']), url = text(data['url']);
    if (data['available'] != true || version == null || url == null || !newerVersion(version, installed)) return null;
    return AppUpdate(version: version, url: url, size: intOf(data['size']), changes: [for (final c in data['changes'] as List? ?? const []) '$c']);
  }

  static Future<AppUpdate?> _play() async {
    final code = await _channel.invokeMethod<int>('playUpdate');
    return code == null ? null : AppUpdate(version: '$code');
  }

  Future<bool> start() async => url == null
      ? await _channel.invokeMethod<bool>('playUpdateStart') ?? false
      : await launchUrl(Uri.parse(url!), mode: LaunchMode.externalApplication);
}

/// Картка «Є нова версія» на головній. «Пізніше» ховає її до наступної версії.
class AppUpdateCard extends StatefulWidget {
  const AppUpdateCard({super.key});

  @override
  State<AppUpdateCard> createState() => _AppUpdateCardState();
}

class _AppUpdateCardState extends SafeState<AppUpdateCard> {
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final session = AppScope.read(context).session;
      unawaited(AppUpdate.check(session.api, session.prefs));
    });
  }

  Future<void> _start(AppUpdate update) async {
    setState(() => busy = true);
    final ok = await update.start().catchError((_) => false);
    if (!mounted) return;
    setState(() => busy = false);
    if (!ok) {
      toast(context, tr('Не вдалося відкрити оновлення. Спробуйте ще раз.'));
    } else if (update.url != null) {
      toast(context, tr('Файл завантажується в браузері. Відкрийте його, щоб оновити застосунок.'));
    }
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<AppUpdate?>(
    valueListenable: AppUpdate.found,
    builder: (context, update, _) {
      if (update == null) return const SizedBox.shrink();
      final mb = (update.size / 1048576).round();
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Icon(LucideIcons.sparkles, size: 20, color: soft),
              const SizedBox(width: 10),
              Expanded(
                // Крупний шрифт: номер переходить під заголовок, а не стискає його.
                child: Wrap(spacing: 10, alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Semantics(header: true, child: Text(tr('Є нова версія'), style: display(17))),
                  if (update.url != null) Text(mb > 0 ? '${update.version} · ${tr('{n} МБ', {'n': mb})}' : update.version, style: body(12.5, color: muted)),
                ]),
              ),
            ]),
            const SizedBox(height: 8),
            if (update.changes.isEmpty)
              Text(tr('Оновлення встановить Google Play — кілька секунд, і можна продовжувати.'), style: body(13.5, color: soft))
            else
              for (final change in update.changes.take(4))
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Padding(padding: const EdgeInsets.only(top: 3), child: Icon(LucideIcons.check, size: 14, color: muted)),
                    const SizedBox(width: 8),
                    Expanded(child: Text(change, maxLines: 2, overflow: TextOverflow.ellipsis, style: body(13.5))),
                  ]),
                ),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: PrimaryButton(label: tr('Оновити'), icon: LucideIcons.download, busy: busy, onPressed: () => _start(update))),
              const SizedBox(width: 10),
              GhostButton(
                label: tr('Пізніше'),
                expand: false,
                onPressed: () {
                  unawaited(AppScope.read(context).session.prefs.setString(AppUpdate.laterKey, update.version));
                  AppUpdate.found.value = null;
                },
              ),
            ]),
          ]),
        ),
      );
    },
  );
}
