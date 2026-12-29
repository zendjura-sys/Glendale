import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb, visibleForTesting;
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'call_stage.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'voice_room.dart';

/// Відеодзвінок у віконці поверх інших застосунків (Android). Система відкриває його сама, коли людина
/// йде з GameCon, — ми лише кажемо, чи є що показувати. Кнопки віконця: мікрофон і завершення.
class CallPip extends ChangeNotifier {
  CallPip._();
  static final instance = CallPip._();
  static const _channel = MethodChannel('gamecon/pip');

  /// Застосунок зараз стиснуто у віконце.
  bool inside = false;
  bool _attached = false;
  String? _sent;

  void attach({@visibleForTesting bool force = false}) {
    if (_attached || !force && (kIsWeb || !Platform.isAndroid)) return;
    _attached = true;
    _channel.setMethodCallHandler((event) async {
      final call = VoiceCall.instance;
      switch (event.method) {
        case 'mode':
          inside = event.arguments == true;
          notifyListeners();
        case 'action':
          if (event.arguments == 'mic') call.toggleMic();
          if (event.arguments == 'end') await call.leave();
      }
    });
    VoiceCall.instance.addListener(_sync);
    _sync();
  }

  /// Що показати: чужий екран, чуже відео, своє. Свій екран — ні: віконце показувало б саме себе.
  CallVideoTile? get tile {
    final call = VoiceCall.instance;
    if (!call.hasVideo) return null;
    final tiles = call.videos.where((t) => !(t.local && t.screen)).toList();
    int rank(CallVideoTile t) => t.screen ? 0 : (t.local ? 2 : 1);
    tiles.sort((a, b) => rank(a).compareTo(rank(b)));
    return tiles.firstOrNull;
  }

  void _sync() {
    final call = VoiceCall.instance;
    final shown = tile;
    final state = '${shown != null}|${call.micOn}|${shown?.screen}';
    if (state != _sent) {
      _sent = state;
      unawaited(_channel.invokeMethod<void>('update', {
        'active': shown != null,
        'mic': call.micOn,
        'wide': shown?.screen ?? false,
        'labels': {'mic': call.micOn ? tr('Вимкнути мікрофон') : tr('Увімкнути мікрофон'), 'end': tr('Покласти слухавку')},
      }).catchError((_) {}));
    }
    if (inside) notifyListeners();
  }
}

/// У віконці — лише відео. Застосунок під ним лишається в розмірі екрана: інакше кожна сторінка
/// перемалювалась би під сірникову коробку й забула б, де її гортали.
class CallPipFrame extends StatefulWidget {
  const CallPipFrame({required this.child, super.key});
  final Widget child;

  @override
  State<CallPipFrame> createState() => _CallPipFrameState();
}

class _CallPipFrameState extends SafeState<CallPipFrame> {
  MediaQueryData? _full;

  @override
  void initState() {
    super.initState();
    CallPip.instance.attach();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: CallPip.instance,
    child: widget.child,
    builder: (context, child) {
      final pip = CallPip.instance;
      final now = MediaQuery.of(context);
      if (!pip.inside) _full = now;
      final full = _full ?? now;
      return Stack(fit: StackFit.expand, children: [
        ExcludeSemantics(
          excluding: pip.inside,
          child: OverflowBox(
            alignment: Alignment.topLeft,
            minWidth: full.size.width,
            maxWidth: full.size.width,
            minHeight: full.size.height,
            maxHeight: full.size.height,
            child: MediaQuery(data: full, child: child!),
          ),
        ),
        if (pip.inside) PipVideo(tile: pip.tile),
      ]);
    },
  );
}
