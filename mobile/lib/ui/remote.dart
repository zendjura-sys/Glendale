import '../core/safe_state.dart';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../state.dart';
import '../theme.dart';
import '../i18n.dart';
import '../skeletons.dart';
import 'surfaces.dart';
import 'buttons.dart';
import 'bits.dart';
import 'feedback.dart';

// ───────────────────────── Завантаження даних ─────────────────────────

class Remote extends StatefulWidget {
  const Remote({required this.load, required this.builder, this.loading, this.watch, this.id, this.like = SkeletonLike.listing, super.key});

  /// Під якою назвою пам’ятати будову екрана для скелетона і що показати першого разу.
  final String? id;
  final SkeletonLike like;
  final Future<Map<String, dynamic>> Function() load;
  final Widget Function(Map<String, dynamic> data, Future<void> Function() reload) builder;
  final Object? watch;

  /// Замість скелетона, коли частина екрана вже відома (обкладинка з картки).
  final WidgetBuilder? loading;

  @override
  State<Remote> createState() => _RemoteState();
}

class _RemoteState extends SafeState<Remote> {
  late Future<Map<String, dynamic>> _future;
  Map<String, dynamic>? _last;
  int _turn = 0;

  @override
  void initState() {
    super.initState();
    _future = _fetch();
  }

  Future<Map<String, dynamic>> _fetch() async {
    final turn = ++_turn;
    final data = await widget.load();
    // Фільтр уже змінили — пізня відповідь на старий не підміняє нову.
    if (turn == _turn) _last = data;
    return data;
  }

  @override
  void didUpdateWidget(Remote oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.watch != widget.watch) _future = _fetch();
  }

  Future<void> _reload() async {
    final shown = _last;
    final next = _fetch();
    // Блок, а не стрілка: setState не має отримувати Future (assert у debug-збірці).
    setState(() {
      _future = next;
    });
    try {
      await next;
    } catch (e) {
      // Оновити не вийшло, але вміст уже є — лишаємо його й кажемо чому, а не ховаємо все за помилкою.
      if (shown == null || !mounted || !identical(_future, next)) return;
      setState(() {
        _future = Future.value(shown);
      });
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          // Під час перезавантаження показуємо попередні дані, щоб екран не блимав.
          if (_last != null) return widget.builder(_last!, _reload);
          return widget.loading?.call(context) ?? ScreenSkeleton(id: widget.id, like: widget.like);
        }
        if (snapshot.hasError) {
          return LoadFailed(snapshot.error, onRetry: _reload);
        }
        return widget.builder(snapshot.data ?? {}, _reload);
      },
    );
  }
}

/// Дані не завантажилися: чому саме й кнопка повтору. Схований режимом розділ — пропозиція його додати.
class LoadFailed extends StatelessWidget {
  const LoadFailed(this.error, {required this.onRetry, super.key});
  final Object? error;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    final error = this.error;
    if (error is ApiException && error.hiddenSection != null) {
      return Center(child: Padding(padding: const EdgeInsets.all(24), child: HiddenSection(section: error.hiddenSection!, onAdded: onRetry)));
    }
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: EmptyState(
          icon: LucideIcons.wifiOff,
          title: tr('Не вдалося завантажити'),
          text: '$error',
          action: tr('Спробувати ще раз'),
          onAction: onRetry,
        ),
      ),
    );
  }
}

/// Екрани, що тримають дані самі: перше завантаження не вдалося — пояснення з кнопкою замість вічного скелетона.
mixin FirstLoad<T extends StatefulWidget> on SafeState<T> {
  Object? _loadError;

  /// [first] — показати ще нічого; інакше вміст лишається, а про збій каже підказка.
  void loadFailed(Object error, {required bool first}) {
    if (!mounted) return;
    first ? setState(() => _loadError = error) : toast(context, error);
  }

  Widget firstLoad(Widget skeleton, Future<void> Function() retry) => _loadError == null
      ? skeleton
      : LoadFailed(_loadError, onRetry: () {
          setState(() => _loadError = null);
          return retry();
        });
}

/// Замість блоку, який не зміг намалюватися (звіт уже в черзі). Без теми й перекладів із контексту:
/// збій може статися вище за них.
class BrokenBlock extends StatelessWidget {
  const BrokenBlock({super.key});

  @override
  Widget build(BuildContext context) => Directionality(
        textDirection: TextDirection.ltr,
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Text(tr('Цей блок не відкрився. Ми вже знаємо про помилку.'), textAlign: TextAlign.center, style: body(13, color: muted)),
          ),
        ),
      );
}

/// Розділ схований режимом людини (відкрили за посиланням чи зі сповіщення): що це й «Додати» —
/// розділ стає поверх режиму, екран одразу завантажується.
class HiddenSection extends StatefulWidget {
  const HiddenSection({required this.section, required this.onAdded, super.key});
  final Map<String, dynamic> section;
  final Future<void> Function() onAdded;

  @override
  State<HiddenSection> createState() => _HiddenSectionState();
}

class _HiddenSectionState extends SafeState<HiddenSection> {
  bool busy = false;

  Future<void> _add() async {
    final session = AppScope.read(context).session;
    setState(() => busy = true);
    final ok = await attempt(context, () => session.api.post(Api.site('/settings/sections/add'), {'key': widget.section['key']}));
    if (ok) {
      await session.refreshMe();
      await widget.onAdded();
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final name = tr(text(widget.section['name']) ?? '');
    final about = text(widget.section['description']);
    return Glass(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Icon(LucideIcons.eyeOff, color: primary, size: 28),
        const SizedBox(height: 10),
        Text(tr('Розділ «{name}» схований вашим режимом', {'name': name}), textAlign: TextAlign.center, style: body(17, weight: FontWeight.w700)),
        if (about != null && about.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(tr(about), textAlign: TextAlign.center, style: body(13, color: muted)),
        ],
        const SizedBox(height: 8),
        Text(tr('Додайте його — він з’явиться в меню поверх вашого режиму. Прибрати можна будь-коли в налаштуваннях.'), textAlign: TextAlign.center, style: body(12.5, color: faint)),
        const SizedBox(height: 14),
        PrimaryButton(label: tr('Додати «{name}»', {'name': name}), icon: LucideIcons.plus, busy: busy, onPressed: busy ? null : _add),
      ]),
    );
  }
}
