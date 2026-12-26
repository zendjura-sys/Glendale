import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../core/safe_state.dart';
import '../core/widgets/arctic_glass/arctic_pressable.dart';
import '../game_overlay.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../theme.dart';
import '../ui/flat_glass.dart';
import '../widgets.dart';
import 'overlay_controller.dart';
import 'overlay_layout.dart';

const _icons = <String, IconData>{
  'ready': LucideIcons.gamepad2,
  'home': LucideIcons.house,
  'friends': LucideIcons.usersRound,
  'playing': LucideIcons.joystick,
  'chats': LucideIcons.messageCircle,
  'family': LucideIcons.crown,
  'report': LucideIcons.clipboardCheck,
  'voice': LucideIcons.headphones,
  'clans': LucideIcons.swords,
  'notifications': LucideIcons.bell,
  'quests': LucideIcons.target,
};

/// Те, що видно у вікні оверлею. Панель зі своїм застосунком лишається зібраною й під краплею:
/// чат, чернетка й місце в списку чекають там, де їх залишили.
class OverlayRoot extends StatelessWidget {
  const OverlayRoot(this.c, {super.key});
  final OverlayController c;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: c,
    builder: (context, _) {
      final mq = MediaQuery.of(context);
      c.textScale = mq.textScaler.scale(1);
      final still = mq.disableAnimations;
      final open = c.phase == OverlayPhase.panel;
      final spot = OverlayLayout.panelRect(c.screen, left: c.left);
      final size = Size(spot.width > 0 ? spot.width : c.screen.width, c.screen.height);
      return IgnorePointer(
        ignoring: c.settling,
        child: AnimatedOpacity(
          opacity: c.settling || c.phase == OverlayPhase.hidden || c.phase == OverlayPhase.picking ? 0 : 1,
          duration: Duration(milliseconds: c.settling || still ? 0 : 140),
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (open || c.app != null)
                Offstage(
                  offstage: !open,
                  child: TickerMode(
                    enabled: open,
                    // Під краплею вікно крихітне — панель тримає свій розмір, щоб не перекладатися щоразу.
                    child: open
                        ? OverlayPanel(c, side: spot.width > 0)
                        : OverflowBox(
                            alignment: Alignment.topLeft,
                            minWidth: size.width,
                            maxWidth: size.width,
                            minHeight: size.height,
                            maxHeight: size.height,
                            child: OverlayPanel(c, side: spot.width > 0),
                          ),
                  ),
                ),
              if (c.phase == OverlayPhase.bubble) Center(child: OverlayBubble(c)),
              if (c.phase == OverlayPhase.ring && c.incoming.isNotEmpty) Padding(padding: const EdgeInsets.all(4), child: OverlayCallCard(c, c.incoming.first)),
            ],
          ),
        ),
      );
    },
  );
}

// ───────────────────────── Крапля ─────────────────────────

/// Крапля поверх гри. Щоб не заважати, за кілька секунд спокою блідне; з новинами — знову яскрава.
class OverlayBubble extends StatefulWidget {
  const OverlayBubble(this.c, {super.key});
  final OverlayController c;

  @override
  State<OverlayBubble> createState() => _OverlayBubbleState();
}

class _OverlayBubbleState extends SafeState<OverlayBubble> {
  Timer? _rest;
  bool resting = false;
  late int seen = widget.c.unread;

  @override
  void initState() {
    super.initState();
    _wake();
  }

  @override
  void didUpdateWidget(OverlayBubble old) {
    super.didUpdateWidget(old);
    if (widget.c.unread > seen) _wake();
    seen = widget.c.unread;
  }

  void _wake() {
    resting = false;
    _rest?.cancel();
    _rest = Timer(const Duration(seconds: 4), () => setState(() => resting = true));
  }

  @override
  void dispose() {
    _rest?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final talking = c.call.active;
    final state = !talking
        ? tr('Відкрити оверлей GameCon')
        : c.call.micOn
        ? tr('Розмова триває, мікрофон увімкнено')
        : tr('Розмова триває, мікрофон вимкнено');
    return Semantics(
      button: true,
      label: c.unread > 0 ? '$state, ${tr('непрочитаних: {n}', {'n': c.unread})}' : state,
      excludeSemantics: true,
      child: Listener(
        onPointerDown: (_) => setState(_wake),
        child: ArcticPressable(
          scale: .92,
          onTap: () => unawaited(c.openPanel()),
          // У розмові тримати краплю — вимкнути чи ввімкнути мікрофон, не відкриваючи панелі.
          onLongPress: talking ? () => c.say(c.call.toggleMic()) : null,
          child: AnimatedOpacity(
            opacity: resting && !talking && c.unread == 0 ? .55 : 1,
            duration: const Duration(milliseconds: 300),
            child: SizedBox.square(
              dimension: OverlayLayout.bubble,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  // Під краплею — кадр гри, розмити його Android не дає: поверхня майже суцільна.
                  Container(
                    width: 54,
                    height: 54,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: talking && c.call.micOn ? green : popover.withValues(alpha: .94)),
                    child: Center(
                      child: talking
                          ? Icon(c.call.micOn ? LucideIcons.mic : LucideIcons.micOff, size: 24, color: c.call.micOn ? badgeForeground(green) : danger)
                          : Image.asset('assets/brand/logo-mark.png', width: 30, height: 30, filterQuality: FilterQuality.medium),
                    ),
                  ),
                  if (c.unread > 0)
                    Positioned(right: 0, top: 0, child: MediaQuery.withNoTextScaling(child: UnreadBadge(c.unread)))
                  else if (c.offline)
                    Positioned(
                      right: 3,
                      bottom: 3,
                      child: Container(
                        padding: const EdgeInsets.all(3),
                        decoration: BoxDecoration(shape: BoxShape.circle, color: popover),
                        child: Icon(LucideIcons.wifiOff, size: 13, color: soft),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ───────────────────────── Дзвінок ─────────────────────────

class _CallButton extends StatelessWidget {
  const _CallButton({required this.icon, required this.label, required this.color, required this.onTap});
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: label,
    child: ArcticPressable(
      onTap: onTap,
      child: Container(
        width: 46,
        height: 46,
        decoration: BoxDecoration(shape: BoxShape.circle, color: color),
        child: Icon(icon, size: 20, color: badgeForeground(color)),
      ),
    ),
  );
}

/// Вхідний дзвінок поверх гри: хто дзвонить і дві кнопки. Гру видно, відповідати не обов'язково.
class OverlayCallCard extends StatelessWidget {
  const OverlayCallCard(this.c, this.data, {this.inside = false, super.key});
  final OverlayController c;
  final Map<String, dynamic> data;

  /// Усередині відкритої панелі, а не окремим вікном.
  final bool inside;

  @override
  Widget build(BuildContext context) {
    final title = c.callTitle(data);
    final caller = (data['caller'] as Map?) ?? const {};
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
      decoration: BoxDecoration(color: inside ? raised : popover.withValues(alpha: .97), borderRadius: BorderRadius.circular(24)),
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.6,
        child: Row(
          children: [
            if (c.streamer) Icon(LucideIcons.phoneIncoming, size: 26, color: ink) else Avatar(name: title, url: caller['avatar'] as String?, size: 44),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: body(15, weight: FontWeight.w700),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    tr('Дзвонить вам'),
                    style: body(12.5, color: soft),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            _CallButton(icon: LucideIcons.phoneOff, label: tr('Відхилити'), color: danger, onTap: () => unawaited(c.decline(data))),
            const SizedBox(width: 10),
            _CallButton(icon: LucideIcons.phone, label: tr('Відповісти'), color: green, onTap: () => unawaited(c.answer(data))),
          ],
        ),
      ),
    );
  }
}

/// Розмова йде: назва, мікрофон, звук і «Завершити» — керування не виходячи з гри.
class _CallBar extends StatelessWidget {
  const _CallBar(this.c);
  final OverlayController c;

  @override
  Widget build(BuildContext context) {
    final call = c.call;
    return Container(
      margin: const EdgeInsets.fromLTRB(10, 4, 10, 8),
      padding: const EdgeInsets.fromLTRB(14, 6, 6, 6),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(24)),
      child: Row(
        children: [
          Icon(call.kind == 'call' ? LucideIcons.phone : LucideIcons.volume2, color: green, size: 18),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  c.streamer ? tr('Розмова') : call.roomName,
                  style: body(14, weight: FontWeight.w700),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  call.status == 'connecting' ? tr('Підключаємося…') : call.label,
                  style: body(12, color: soft),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          RoundIcon(
            icon: call.micOn ? LucideIcons.mic : LucideIcons.micOff,
            size: 44,
            tooltip: call.micOn ? tr('Вимкнути мікрофон') : tr('Увімкнути мікрофон'),
            onTap: () => c.say(call.toggleMic()),
          ),
          RoundIcon(
            icon: call.deafened ? LucideIcons.headphoneOff : LucideIcons.headphones,
            size: 44,
            tooltip: call.deafened ? tr('Увімкнути звук') : tr('Вимкнути звук'),
            onTap: () => call.toggleDeafen(),
          ),
          const SizedBox(width: 4),
          _CallButton(icon: LucideIcons.phoneOff, label: tr('Завершити'), color: danger, onTap: () => call.leave()),
        ],
      ),
    );
  }
}

// ───────────────────────── Панель ─────────────────────────

class OverlayPanel extends StatefulWidget {
  const OverlayPanel(this.c, {this.side = false, super.key});
  final OverlayController c;

  /// Колонка збоку від гри (широкий екран), а не весь екран.
  final bool side;

  @override
  State<OverlayPanel> createState() => _OverlayPanelState();
}

class _OverlayPanelState extends SafeState<OverlayPanel> {
  OverlayController get c => widget.c;

  /// Швидкі кнопки: «Головна», обрані розділи; після «Сім'ї» — одразу «Звіт».
  List<String> get _shortcuts => [
    'home',
    for (final t in c.tabs) ...[if (t != 'playing' || !c.tabs.contains('friends')) t, if (t == 'family') 'report'],
  ];

  int _badge(String t) => switch (t) {
    'chats' => c.count('messages'),
    'notifications' => c.count('notifications'),
    'friends' => c.count('friends_online'),
    _ => 0,
  };

  @override
  Widget build(BuildContext context) {
    final labels = {...GameOverlay.labels(), 'home': tr('Головна'), 'report': tr('Звіт'), 'ready': c.ready ? tr('Готовий ✓') : tr('Готовий грати')};
    final corners = widget.side
        ? BorderRadius.horizontal(left: Radius.circular(c.left ? 0 : 28), right: Radius.circular(c.left ? 28 : 0))
        : const BorderRadius.vertical(top: Radius.circular(28));
    return ClipRRect(
      borderRadius: corners,
      child: AmbientBackdrop(
        child: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(0, 6, 4, 2),
                child: Row(
                  children: [
                    Expanded(
                      child: MediaQuery.withClampedTextScaling(
                        maxScaleFactor: 1.3,
                        child: EdgeFade(
                          child: SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            padding: const EdgeInsets.only(left: 10, right: 6),
                            child: Row(
                              children: [
                                for (final t in _shortcuts)
                                  Padding(
                                    padding: const EdgeInsets.only(right: 6),
                                    child: OverlayShortcut(
                                      icon: _icons[t] ?? LucideIcons.circle,
                                      label: labels[t] ?? t,
                                      selected: t == 'ready' ? c.ready : (c.shortcut ?? 'home') == t,
                                      badge: _badge(t),
                                      onTap: () => unawaited(c.tap(t)),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                    PopupMenuButton<String>(
                      tooltip: tr('Меню'),
                      color: Colors.transparent,
                      menuPadding: EdgeInsets.zero,
                      elevation: 0,
                      icon: Icon(LucideIcons.ellipsis, color: ink, size: 22),
                      onSelected: (v) => unawaited(switch (v) {
                        'app' => c.openInApp(),
                        'off' => c.close(forever: true),
                        _ => c.close(),
                      }),
                      itemBuilder: (_) => glassMenu<String>([
                        PopupMenuItem(
                          value: 'app',
                          child: Text(tr('Відкрити в GameCon'), style: body(14.5)),
                        ),
                        PopupMenuItem(
                          value: 'now',
                          child: Text(tr('Закрити до наступного разу'), style: body(14.5)),
                        ),
                        PopupMenuItem(
                          value: 'off',
                          child: Text(tr('Вимкнути оверлей зовсім'), style: body(14.5)),
                        ),
                      ]),
                    ),
                    RoundIcon(icon: LucideIcons.minimize2, size: 44, tooltip: tr('Згорнути'), onTap: () => unawaited(c.collapse())),
                  ],
                ),
              ),
              for (final call in c.incoming) Padding(padding: const EdgeInsets.fromLTRB(10, 4, 10, 4), child: OverlayCallCard(c, call, inside: true)),
              if (c.notice != null)
                Semantics(
                  liveRegion: true,
                  child: InkWell(
                    onTap: () => c.say(null),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 6, 16, 6),
                      child: Text(
                        c.notice!,
                        style: body(13, color: danger, weight: FontWeight.w600),
                      ),
                    ),
                  ),
                ),
              Expanded(child: _content()),
              if (c.call.active) _CallBar(c),
            ],
          ),
        ),
      ),
    );
  }

  Widget _message(IconData icon, String text, {String? action, VoidCallback? onTap}) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 30, color: soft),
          const SizedBox(height: 12),
          Text(
            text,
            textAlign: TextAlign.center,
            style: body(14, color: soft),
          ),
          if (action != null) ...[const SizedBox(height: 16), PrimaryButton(label: action, expand: false, onPressed: onTap)],
        ],
      ),
    ),
  );

  Widget _content() {
    if (c.token == null) return _message(LucideIcons.logIn, tr('Увійдіть у застосунок GameCon, щоб бачити друзів і чати.'));
    if (c.streamer && !c.revealed) {
      return _message(
        LucideIcons.eyeOff,
        tr('Увімкнено режим стримера. Глядачі побачать усе, що відкрито тут: чати, імена, сповіщення.'),
        action: tr('Показати все одно'),
        onTap: () => setState(() => c.revealed = true),
      );
    }
    final app = c.app;
    if (c.view == 'voice') return _OverlayVoice(c);
    if (app == null && c.buildFailed) {
      return _message(
        LucideIcons.wifiOff,
        tr('Не вдалося відкрити GameCon. Перевірте інтернет.'),
        action: tr('Спробувати ще раз'),
        onTap: () => unawaited(c.ensureApp()),
      );
    }
    if (app == null) return const LoadingSkeleton(id: 'overlay', like: SkeletonLike.rows);
    return ClipRect(
      child: KeyedSubtree(key: ObjectKey(app.session), child: app.app),
    );
  }
}

/// Швидка кнопка: вибрана — з підписом, решта — лише значок, щоб у вузькій панелі вмістилися всі.
class OverlayShortcut extends StatelessWidget {
  const OverlayShortcut({required this.icon, required this.label, required this.selected, required this.onTap, this.badge = 0, super.key});
  final IconData icon;
  final String label;
  final bool selected;
  final int badge;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    label: badge > 0 ? '$label, $badge' : label,
    excludeSemantics: true,
    child: Tooltip(
      message: label,
      excludeFromSemantics: true,
      child: ArcticPressable(
        onTap: onTap,
        child: GlassSurface(
          radius: 999,
          active: selected,
          secondary: true,
          blur: false,
          child: Container(
            constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: AnimatedSize(
              duration: Duration(milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 180),
              curve: Curves.easeOutCubic,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(icon, size: 19, color: selected ? ink : soft),
                  if (selected) ...[const SizedBox(width: 7), Text(label, style: body(13.5, weight: FontWeight.w600))],
                  if (badge > 0) ...[
                    const SizedBox(width: 6),
                    Text(
                      badge > 99 ? '99+' : '$badge',
                      style: body(13, color: selected ? ink : soft, weight: FontWeight.w700),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// Голосові кімнати сім'ї й кланів.
class _OverlayVoice extends StatelessWidget {
  const _OverlayVoice(this.c);
  final OverlayController c;

  @override
  Widget build(BuildContext context) {
    final groups = c.voiceGroups;
    if (groups == null) return const LoadingSkeleton(id: 'overlay-voice', like: SkeletonLike.rows);
    if (groups.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            tr('Голосових кімнат поки немає: вступіть у сім’ю чи клан.'),
            textAlign: TextAlign.center,
            style: body(14, color: soft),
          ),
        ),
      );
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 14),
      children: [
        for (final g in groups) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 10, 4, 2),
            child: Text(
              '${(g['owner'] as Map)['name']}',
              style: body(13, color: soft, weight: FontWeight.w600),
            ),
          ),
          if (g['enabled'] == false)
            Padding(
              padding: const EdgeInsets.all(4),
              child: Text(tr('Голосові кімнати поки вимкнені.'), style: body(13, color: soft)),
            ),
          for (final r in (g['rooms'] as List? ?? const []))
            if (r is Map) _room(Map<String, dynamic>.from(r), g['owner'] as Map),
        ],
      ],
    );
  }

  Widget _room(Map<String, dynamic> r, Map owner) {
    final people = (r['participants'] as List? ?? const []).whereType<Map>().toList();
    final here = c.call.kind == 'room' && c.call.roomId == (r['id'] as num?)?.toInt() && c.call.active;
    final who = people.isEmpty ? tr('Порожньо') : people.take(4).map((p) => p['name']).join(', ') + (people.length > 4 ? ' +${people.length - 4}' : '');
    return Container(
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.fromLTRB(14, 8, 8, 8),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(20)),
      child: Row(
        children: [
          Icon(LucideIcons.volume2, size: 18, color: here ? green : soft),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${r['name']}',
                  style: body(14.5, weight: FontWeight.w600),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  who,
                  style: body(12.5, color: soft),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          if (r['locked'] == true)
            Padding(
              padding: const EdgeInsets.all(10),
              child: Icon(LucideIcons.lock, size: 17, color: soft, semanticLabel: tr('Кімната закрита')),
            )
          else
            GhostButton(
              label: here ? tr('Вийти') : tr('Приєднатися'),
              compact: true,
              expand: false,
              onPressed: here ? () => c.call.leave() : () => unawaited(c.joinRoom(r, owner)),
            ),
        ],
      ),
    );
  }
}
