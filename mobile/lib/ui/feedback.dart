import '../core/safe_state.dart';
import 'morph_menu.dart';
import 'flat_glass.dart';
import 'dart:math' as math;
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../state.dart';
import '../subscription.dart';
import '../theme.dart';
import '../i18n.dart';
import 'fields.dart';
import 'shell_space.dart';
import 'format.dart';

// ───────────────────────── Шторки, тости, діалоги ─────────────────────────

enum ToastKind { success, error, warning, info }

/// Статусне повідомлення «Лобі v2», як на сайті (.gc-toast): капсула вгорі по центру з
/// піктограмою стану. Нові — зверху; змахнути вгору чи довго втримати — закрити. Помилки (винятки, «Не вдалося…»)
/// отримують знак оклику, решта — галочку, якщо тип не вказано.
void toast(BuildContext context, Object message, {ToastKind? kind, (String, VoidCallback)? action}) {
  if (!context.mounted) return;
  final text = '$message'.replaceFirst(RegExp(r'^Exception: '), '');
  // Ліміт GameCon+ від сервера («З GameCon+ — до 25») — лише пояснення, що це, без жодної оплати.
  final plus = isPlusLimit(message);
  final lower = text.toLowerCase();
  final type = kind ??
      (plus
          ? ToastKind.info
          : message is! String || lower.startsWith('не ') || lower.contains('не вдалося') || lower.contains('помилк')
              ? ToastKind.error
              : ToastKind.success);
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  _Toasts.instance.show(
    overlay,
    _ToastData(text, type, action: action ?? (plus ? (tr('Що таке GameCon+?'), () => showProFeatures(context)) : null)),
  );
}

/// «Повернути» замість «Ви впевнені?» (T22): дію вже зроблено, 5 секунд її можна скасувати.
/// Закрити застосунок можна будь-коли — дія не губиться, бо сервер її вже виконав.
void toastUndo(BuildContext context, String message, Future<void> Function() back) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  toast(context, message, action: (tr('Повернути'), () async {
    try {
      await back();
    } catch (e) {
      if (overlay != null && overlay.mounted) _Toasts.instance.show(overlay, _ToastData('$e'.replaceFirst(RegExp(r'^Exception: '), ''), ToastKind.error));
    }
  }));
}

/// Повернути видалене: сервер дозволяє це хвилину тому, хто видалив.
Future<void> restoreDeleted(Api api, dynamic undo) => api.post(Api.site('/undo'), {'kind': mapOf(undo)['kind'], 'id': mapOf(undo)['id']});

class _ToastData {
  _ToastData(this.text, this.kind, {this.action});
  final String text;
  final ToastKind kind;
  final (String, VoidCallback)? action;
  final key = UniqueKey();
}

/// Стопка тостів поверх усього застосунку (один шар у кореневому Overlay).
class _Toasts {
  _Toasts._();
  static final instance = _Toasts._();
  static const duration = Duration(milliseconds: 4500);
  static const visible = 3;

  final items = ValueNotifier<List<_ToastData>>([]);
  OverlayEntry? _entry;
  OverlayState? _overlay;

  void show(OverlayState overlay, _ToastData data) {
    // Інший кореневий Overlay (новий застосунок або тест) — старий шар уже не видно.
    if (_overlay != overlay || !overlay.mounted) {
      if (_entry?.mounted ?? false) _entry!.remove();
      _entry = null;
      items.value = [];
      _overlay = overlay;
    }
    final list = [data, ...items.value];
    items.value = list.length > visible ? list.sublist(0, visible) : list;
    // Один шар на всі тости (mounted ще false до першого кадру, тож перевіряємо саму наявність).
    if (_entry == null) {
      _entry = OverlayEntry(builder: (_) => _ToastStack(items: items, onDismiss: dismiss));
      overlay.insert(_entry!);
    }
  }

  void dismiss(_ToastData data) {
    items.value = [for (final item in items.value) if (item != data) item];
    if (items.value.isEmpty) {
      _entry?.remove();
      _entry = null;
    }
  }
}

class _ToastStack extends StatelessWidget {
  const _ToastStack({required this.items, required this.onDismiss});
  final ValueNotifier<List<_ToastData>> items;
  final ValueChanged<_ToastData> onDismiss;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    return Positioned(
      top: media.viewPadding.top + siteBarHeight + 8,
      left: 12,
      right: 12,
      child: SafeArea(
        top: false,
        bottom: false,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 440),
          child: ValueListenableBuilder(
            valueListenable: items,
            builder: (context, list, _) => Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                for (final item in list)
                  Padding(
                    key: item.key,
                    padding: EdgeInsets.only(bottom: 10),
                    child: _ToastCard(data: item, onDismiss: () => onDismiss(item)),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ToastCard extends StatefulWidget {
  const _ToastCard({required this.data, required this.onDismiss});
  final _ToastData data;
  final VoidCallback onDismiss;

  @override
  State<_ToastCard> createState() => _ToastCardState();
}

class _ToastCardState extends SafeState<_ToastCard> with TickerProviderStateMixin {
  late final appear = AnimationController(vsync: this, duration: Duration(milliseconds: 320));
  late final timer = AnimationController(vsync: this, duration: widget.data.action == null ? _Toasts.duration : const Duration(seconds: 5));
  bool leaving = false;

  @override
  void initState() {
    super.initState();
    appear.forward();
    timer.addStatusListener((status) {
      if (status == AnimationStatus.completed) _close();
    });
    timer.forward();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) appear.value = 1;
  }

  @override
  void dispose() {
    appear.dispose();
    timer.dispose();
    super.dispose();
  }

  Future<void> _close() async {
    if (leaving || !mounted) return;
    leaving = true;
    timer.stop();
    await appear.reverse();
    widget.onDismiss();
  }

  @override
  Widget build(BuildContext context) {
    final symbol = switch (widget.data.kind) {
      ToastKind.success => Icons.check_circle_outline_rounded,
      ToastKind.error => Icons.error_outline_rounded,
      ToastKind.warning => Icons.warning_amber_rounded,
      ToastKind.info => Icons.info_outline_rounded,
    };
    final action = widget.data.action;
    final curve = CurvedAnimation(parent: appear, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
    return FadeTransition(
      opacity: curve,
      child: SlideTransition(
        position: Tween(begin: Offset(0, -0.4), end: Offset.zero).animate(curve),
        child: Dismissible(
          key: widget.data.key,
          direction: DismissDirection.up,
          onDismissed: (_) => widget.onDismiss(),
          child: Semantics(
            liveRegion: true,
            child: Material(
              color: Colors.transparent,
              child: GestureDetector(
                // Утримання — пауза таймера, як наведення курсора на сайті; дотик — закрити.
                onTapDown: (_) => timer.stop(),
                onTapUp: (_) => timer.forward(),
                onTapCancel: () => timer.forward(),
                onLongPress: _close,
                child: GlassToast(child: Container(
                  constraints: const BoxConstraints(minHeight: 40),
                  padding: EdgeInsets.fromLTRB(14, 9, action != null ? 6 : 16, 9),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(symbol, size: 18, color: ink),
                    const SizedBox(width: 9),
                    Flexible(child: Text(widget.data.text, style: body(13.5, weight: FontWeight.w500).copyWith(height: 1.35))),
                    if (action != null)
                      TextButton(
                        style: TextButton.styleFrom(visualDensity: VisualDensity.compact, shape: StadiumBorder()),
                        onPressed: () {
                          _close();
                          action.$2();
                        },
                        child: Text(action.$1, style: body(12.5, color: accent, weight: FontWeight.w600)),
                      ),
                  ]),
                )),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Шторка знизу зі скляним фоном, ручкою й заголовком.
///
/// [form] — шторка з полями: вміст гортається над клавіатурою й має звичайні відступи.
/// Якщо в будь-якій шторці щось набрали, випадковий дотик повз неї спершу перепитає.
/// [from] — контекст кнопки: з увімкненим «Живим склом» вікно виростає з неї, а не виїжджає знизу.
Future<T?> showGcSheet<T>(BuildContext context, {String? title, String? subtitle, required Widget Function(BuildContext sheet) builder, bool form = false, double? height, BuildContext? from}) {
  if (!context.mounted) return Future.value();
  if (canMorph(context, from)) {
    return showMorph<T>(
      context,
      from: from!,
      height: height,
      width: height == null ? null : double.infinity,
      label: title,
      builder: (menu) => KeepTyped(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (title != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: display(19)),
                if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(subtitle, style: body(13, color: muted).copyWith(height: 1.4))),
              ]),
            )
          else
            const SizedBox(height: 12),
          Flexible(child: form ? SingleChildScrollView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), child: Builder(builder: builder)) : Builder(builder: builder)),
        ]),
      ),
    );
  }
  final scope = context.getInheritedWidgetOfExactType<AppScope>();
  return showModalBottomSheet<T>(
    context: context,
    // Над таб-баром і міні-плеєром оболонки, а не під ними.
    useRootNavigator: true,
    isScrollControlled: true,
    useSafeArea: true,
    // Прозора шторка: поверхню малює ArcticGlassSheetSurface (GlassSurface Medium).
    backgroundColor: Colors.transparent,
    elevation: 0,
    // Аркуш живе в кореневому навігаторі, вище за AppScope оболонки. Тому вміст будуємо під
    // перенесеним AppScope, і `sheet` у builder — контекст усередині нього: AppScope.read(sheet) працює.
    builder: (route) {
      Widget build(BuildContext sheet) {
      final content = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title != null)
            Padding(
              padding: EdgeInsets.fromLTRB(20, 8, 8, 6),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: display(19)),
                        if (subtitle != null) Padding(padding: EdgeInsets.only(top: 6), child: Text(subtitle, style: body(13, color: muted).copyWith(height: 1.4))),
                      ],
                    ),
                  ),
                  Padding(padding: EdgeInsets.only(top: 2, right: 6), child: RoundIcon(icon: LucideIcons.x, size: 36, tooltip: tr('Закрити'), onTap: () => Navigator.maybePop(sheet))),
                ],
              ),
            ),
          Flexible(
            child: form
                ? SingleChildScrollView(
                    padding: EdgeInsets.fromLTRB(16, 4, 16, 12),
                    child: SizedBox(width: double.infinity, child: builder(sheet)),
                  )
                : builder(sheet),
          ),
        ],
      );
      final keyboard = MediaQuery.viewInsetsOf(sheet).bottom;
      return Padding(
        padding: EdgeInsets.only(bottom: keyboard),
        child: ArcticGlassSheetSurface(
          child: Padding(
            // Під клавіатурою відступ уже є; інакше — системна смуга жестів (+12, щоб нижня кнопка
            // не прилипала до неї). Смугу беремо з самого екрана: усередині шторки MediaQuery її обнуляє.
            padding: EdgeInsets.only(bottom: keyboard > 0 ? 0 : math.max(MediaQuery.viewPaddingOf(sheet).bottom, MediaQueryData.fromView(View.of(sheet)).viewPadding.bottom) + 12),
            child: height == null ? content : SizedBox(height: height, child: content),
          ),
        ),
      );
      }

      final inner = KeepTyped(child: Builder(builder: build));
      return scope == null ? inner : AppScope(session: scope.session, player: scope.player, child: inner);
    },
  );
}

/// Своя шторка без заголовка й відступів [showGcSheet] — теж над нижнім меню й плеєром, а не під ними.
/// Прямий showModalBottomSheet лишає меню зверху: воно закриває кнопки (test/sheets_above_menu_test.dart).
Future<T?> showRootSheet<T>({required BuildContext context, required WidgetBuilder builder, bool isScrollControlled = false, bool useSafeArea = false}) {
  final scope = context.getInheritedWidgetOfExactType<AppScope>();
  return showModalBottomSheet<T>(
    context: context,
    useRootNavigator: true,
    isScrollControlled: isScrollControlled,
    useSafeArea: useSafeArea,
    backgroundColor: Colors.transparent,
    elevation: 0,
    builder: (_) {
      final inner = Builder(builder: builder);
      return scope == null ? inner : AppScope(session: scope.session, player: scope.player, child: inner);
    },
  );
}

class GlassAlert extends StatelessWidget {
  const GlassAlert({super.key, required this.title, required this.content, required this.actions});
  final Widget title;
  final Widget? content;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Dialog(
    backgroundColor: Colors.transparent,
    elevation: 0,
    child: GlassDialog(child: SingleChildScrollView(child: Column(
      mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DefaultTextStyle(style: display(18), child: title),
        if (content != null) ...[const SizedBox(height: 14), content!],
        const SizedBox(height: 12),
        Wrap(alignment: WrapAlignment.end, spacing: 8, runSpacing: 8, children: actions),
      ],
    ))),
  );
}

Future<bool> confirm(BuildContext context, String title, {String? text, String action = 'Так', bool danger = false}) async {
  if (!context.mounted) return false;
  final ok = await showDialog<bool>(
    context: context,
    builder: (dialog) => GlassAlert(
      title: Text(title),
      content: text == null ? null : Text(text),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(tr('Скасувати'), style: body(14, color: muted))),
        TextButton(onPressed: () => Navigator.pop(dialog, true), child: Text(tr(action), style: body(14, color: danger ? dangerSoft : primary, weight: FontWeight.w700))),
      ],
    ),
  );
  return ok == true;
}

/// Діалог з одним полем (причина відмови, назва тощо).
Future<String?> askText(BuildContext context, String title, {String hint = '', String initial = '', String action = 'Зберегти', int maxLines = 1}) async =>
    !context.mounted ? null : showDialog<String>(
      context: context,
      builder: (_) => _AskText(title: title, hint: hint, initial: initial, action: action, maxLines: maxLines),
    );

/// Поле живе разом із вікном: під час закриття (анімація) воно ще малюється.
class _AskText extends StatefulWidget {
  const _AskText({required this.title, required this.hint, required this.initial, required this.action, required this.maxLines});
  final String title, hint, initial, action;
  final int maxLines;

  @override
  State<_AskText> createState() => _AskTextState();
}

class _AskTextState extends SafeState<_AskText> {
  late final controller = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => GlassAlert(
    title: Text(widget.title),
    content: GcField(controller: controller, label: widget.hint, maxLines: widget.maxLines, autofocus: true),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Скасувати'), style: body(14, color: muted))),
      TextButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: Text(tr(widget.action), style: body(14, color: primary, weight: FontWeight.w700))),
    ],
  );
}

/// Виконує дію з тостом про помилку; повертає true, якщо вдалося.
Future<bool> attempt(BuildContext context, Future<dynamic> Function() action, {String? success}) async {
  try {
    final result = await action();
    if (!context.mounted) return true;
    final message = success ?? (result is Map ? text(result['message']) : null);
    if (message != null) toast(context, message);
    return true;
  } catch (e) {
    if (context.mounted) toast(context, e);
    return false;
  }
}
