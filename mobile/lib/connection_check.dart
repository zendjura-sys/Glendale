import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:record/record.dart';

import 'account.dart' show whatsNewVersion;
import 'api.dart';
import 'core/safe_state.dart';
import 'i18n.dart';
import 'sound_check.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// «Перевірка зв’язку»: п’ять кроків і висновок одним реченням. Правила ті самі, що на сайті (`connection-check.ts`).
enum StepKey { internet, site, socket, voice, mic }

/// ours — не працює в нас; ask — мікрофон ще не дозволено; skip — перевіряти нічого.
enum StepState { ok, slow, fail, ours, ask, skip }

enum Verdict { offline, siteDown, known, serverSlow, voiceOurs, socketOurs, networkSlow, voiceBlocked, socketBlocked, ok }

typedef CheckStep = ({StepState state, int? ms});
typedef CheckSample = ({int network, int server});

const _slowNetwork = 400;
const _slowServer = 1500;

int _middle(Iterable<int> values) => (values.toList()..sort())[values.length ~/ 2];

/// З кількох коротких запитів: дорога до сайту й робота сервера окремо. Загублена відповідь — теж ознака.
({CheckStep internet, CheckStep site}) weigh(List<CheckSample?> samples) {
  final good = samples.nonNulls.toList();
  if (good.isEmpty) return (internet: (state: StepState.fail, ms: null), site: (state: StepState.fail, ms: null));
  final network = _middle(good.map((s) => s.network));
  final server = _middle(good.map((s) => s.server));
  return (
    internet: (state: network > _slowNetwork || good.length < samples.length ? StepState.slow : StepState.ok, ms: network),
    site: (state: server > _slowServer ? StepState.slow : StepState.ok, ms: server),
  );
}

/// Одне речення з усього: спершу те, у чому винні ми.
Verdict verdictOf(Map<StepKey, CheckStep> steps, {required bool trouble}) {
  StepState? at(StepKey key) => steps[key]?.state;
  if (at(StepKey.internet) == StepState.fail) return Verdict.offline;
  if (at(StepKey.site) == StepState.fail) return Verdict.siteDown;
  if (trouble) return Verdict.known;
  if (at(StepKey.site) == StepState.slow) return Verdict.serverSlow;
  if (at(StepKey.voice) == StepState.ours) return Verdict.voiceOurs;
  if (at(StepKey.socket) == StepState.ours) return Verdict.socketOurs;
  if (at(StepKey.internet) == StepState.slow) return Verdict.networkSlow;
  if (at(StepKey.voice) == StepState.fail) return Verdict.voiceBlocked;
  if (at(StepKey.socket) == StepState.fail) return Verdict.socketBlocked;
  return Verdict.ok;
}

String stepLabel(StepKey key) => switch (key) {
  StepKey.internet => tr('Інтернет'),
  StepKey.site => tr('Відповідь сайту'),
  StepKey.socket => tr('Постійне з’єднання'),
  StepKey.voice => tr('Голосовий сервер'),
  StepKey.mic => tr('Мікрофон'),
};

String stepText(CheckStep step) {
  final state = switch (step.state) {
    StepState.ok => tr('Добре'),
    StepState.slow => tr('Повільно'),
    StepState.fail => tr('Немає зв’язку'),
    StepState.ours => tr('Не працює в нас'),
    StepState.ask => tr('Ще не дозволено'),
    StepState.skip => tr('Не перевіряли'),
  };
  return step.ms == null ? state : '$state · ${step.ms} ${tr('мс')}';
}

(String, String) verdictText(Verdict verdict, String? incident) => switch (verdict) {
  Verdict.ok => (tr('Зв’язок добрий'), tr('Якщо щось усе одно не працює, напишіть у підтримку — розберемося.')),
  Verdict.offline => (tr('Немає інтернету'), tr('Перевірте Wi-Fi чи мобільний інтернет і спробуйте ще раз.')),
  Verdict.siteDown => (tr('Проблема в нас: сайт не відповідає'), tr('Інтернет у вас працює. Спробуйте за кілька хвилин.')),
  Verdict.known => (tr('Проблема в нас, уже знаємо'), incident ?? tr('Лагодимо. Вам нічого робити не треба.')),
  Verdict.serverSlow => (tr('Проблема в нас: сайт відповідає повільно'), tr('Ваш інтернет ні до чого. Надішліть перевірку в підтримку — так знайдемо швидше.')),
  Verdict.voiceOurs => (tr('Проблема в нас: голосовий сервер не працює'), tr('Дзвінки й голосові кімнати зараз недоступні, решта працює.')),
  Verdict.socketOurs => (tr('Проблема в нас: немає живих оновлень'), tr('Нові повідомлення можуть з’являтися із затримкою.')),
  Verdict.networkSlow => (tr('Проблема у вашому інтернеті'), tr('Відповіді йдуть повільно або губляться. Підійдіть ближче до роутера чи перемкніться на іншу мережу.')),
  Verdict.voiceBlocked => (tr('Ваша мережа не пускає до голосового сервера'), tr('Так буває в мережах школи чи роботи та з VPN. Вимкніть VPN або спробуйте іншу мережу.')),
  Verdict.socketBlocked => (tr('Ваша мережа обриває постійне з’єднання'), tr('Повідомлення приходитимуть із затримкою. Вимкніть VPN або спробуйте іншу мережу.')),
};

typedef CheckResult = ({Map<StepKey, CheckStep> steps, Verdict verdict, String? incident, bool support});

/// Самі запити; у тестах — свої.
class ConnectionProbe {
  const ConnectionProbe();

  /// Просто http: перевірка не має перемикати застосунок у режим «без мережі».
  Future<Map<String, dynamic>> info() async {
    final r = await http.get(Uri.parse('${Api.root}/api/v1/connection'), headers: {'Accept': 'application/json'});
    if (r.statusCode != 200) throw HttpException('${r.statusCode}');
    return mapOf(jsonDecode(r.body));
  }

  /// Будь-яка відповідь — зв’язок є; що саме відповіли, не читаємо.
  Future<void> reach(String url) => http.get(Uri.parse(url));

  Future<void> socket(String url) async => (await WebSocket.connect(url)).close();

  /// Без запиту дозволу: ще не давали — лише кажемо про це.
  Future<bool> mic() async {
    final recorder = AudioRecorder();
    try {
      return await recorder.hasPermission(request: false);
    } finally {
      unawaited(recorder.dispose());
    }
  }
}

Future<bool> _succeeds(int ms, Future<void> Function() work) async {
  try {
    await work().timeout(Duration(milliseconds: ms));
    return true;
  } catch (_) {
    return false;
  }
}

/// Уся перевірка, найдовше ~14 секунд. [onStep] каже про готове.
Future<CheckResult> checkConnection(ConnectionProbe probe, void Function(StepKey, CheckStep) onStep) async {
  final steps = <StepKey, CheckStep>{};
  void done(StepKey key, StepState state, [int? ms]) => onStep(key, steps[key] = (state: state, ms: ms));
  Map<String, dynamic>? info;
  Future<CheckSample?> sample(int ms) async {
    final watch = Stopwatch()..start();
    try {
      final data = await probe.info().timeout(Duration(milliseconds: ms));
      info ??= data;
      final server = intOf(data['took']);
      return (server: server, network: (watch.elapsedMilliseconds - server).clamp(1, 60000));
    } catch (_) {
      return null;
    }
  }

  Future<void> mic() async {
    try {
      done(StepKey.mic, await probe.mic().timeout(const Duration(seconds: 3)) ? StepState.ok : StepState.ask);
    } catch (_) {
      done(StepKey.mic, StepState.skip);
    }
  }

  final first = await sample(4000);
  final known = info;
  if (first == null || known == null) {
    // Мовчимо ми чи весь інтернет? Питаємо сторонню адресу, якою це перевіряє й сам Android.
    final outside = await _succeeds(4000, () => probe.reach('https://www.gstatic.com/generate_204'));
    done(StepKey.internet, outside ? StepState.ok : StepState.fail);
    done(StepKey.site, outside ? StepState.fail : StepState.skip);
    done(StepKey.socket, StepState.skip);
    done(StepKey.voice, StepState.skip);
    await mic();
    return (steps: steps, verdict: verdictOf(steps, trouble: false), incident: null, support: false);
  }

  Future<void> service(StepKey key, Object? target, Future<void> Function(String) reach) async {
    final to = mapOf(target);
    final url = text(to['url']);
    if (url == null) return done(key, StepState.skip);
    if (to['ok'] != true) return done(key, StepState.ours);
    done(key, await _succeeds(5000, () => reach(url)) ? StepState.ok : StepState.fail);
  }

  Future<void> roads() async {
    final samples = <CheckSample?>[first];
    for (var i = 0; i < 4; i++) {
      samples.add(await sample(2000));
    }
    final road = weigh(samples);
    done(StepKey.internet, road.internet.state, road.internet.ms);
    done(StepKey.site, road.site.state, road.site.ms);
  }

  await Future.wait([roads(), service(StepKey.socket, known['socket'], probe.socket), service(StepKey.voice, known['voice'], probe.reach), mic()]);
  return (steps: steps, verdict: verdictOf(steps, trouble: known['trouble'] == true), incident: text(known['incident']), support: known['support'] == true);
}

Future<void> showConnectionCheck(BuildContext context) => showGcSheet<void>(context, title: tr('Перевірка зв’язку'), builder: (_) => const ConnectionCheckSheet());

class ConnectionCheckSheet extends StatefulWidget {
  const ConnectionCheckSheet({this.probe = const ConnectionProbe(), super.key});
  final ConnectionProbe probe;

  @override
  State<ConnectionCheckSheet> createState() => _ConnectionCheckSheetState();
}

class _ConnectionCheckSheetState extends SafeState<ConnectionCheckSheet> {
  final _steps = <StepKey, CheckStep>{};
  CheckResult? _result;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    unawaited(_run());
  }

  Future<void> _run() async {
    _steps.clear();
    setState(() => _result = null);
    final result = await checkConnection(widget.probe, (key, step) {
      if (mounted) setState(() => _steps[key] = step);
    });
    if (mounted) setState(() => _result = result);
  }

  Future<void> _send(CheckResult result) async {
    setState(() => _sending = true);
    int? ticket;
    final ok = await attempt(context, () async {
      final sent = await AppScope.read(context).session.api.post(Api.site('/support'), {
        'category': 'bug',
        'subject': tr('Перевірка зв’язку'),
        'body': [verdictText(result.verdict, result.incident).$1, '', for (final key in StepKey.values) '${stepLabel(key)}: ${stepText(result.steps[key]!)}'].join('\n'),
        'device': 'GameCon $whatsNewVersion',
      });
      ticket = intOf(sent['id']);
    });
    if (!mounted) return;
    setState(() => _sending = false);
    if (!ok) return;
    final router = GoRouter.of(context);
    Navigator.of(context).pop();
    if (ticket != null) unawaited(router.push('/support/$ticket'));
  }

  Color _dot(StepState state) => switch (state) {
    StepState.ok => green,
    StepState.slow => gold,
    StepState.fail || StepState.ours => danger,
    StepState.ask || StepState.skip => faint,
  };

  @override
  Widget build(BuildContext context) {
    final result = _result;
    final verdict = result == null ? null : verdictText(result.verdict, result.incident);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (verdict == null)
          Text(tr('Дивимося, де саме гальмує. Це до 15 секунд.'), style: body(14, color: muted))
        else
          Semantics(
            liveRegion: true,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(verdict.$1, style: body(16, weight: FontWeight.w700)),
              const SizedBox(height: 4),
              Text(verdict.$2, style: body(14, color: muted)),
            ]),
          ),
        const SizedBox(height: 12),
        for (final key in StepKey.values)
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Row(children: [
              SizedBox(
                width: 16,
                child: Center(
                  child: _steps[key] == null
                      ? SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2, color: muted))
                      : Container(width: 8, height: 8, decoration: BoxDecoration(color: _dot(_steps[key]!.state), shape: BoxShape.circle)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(stepLabel(key), style: body(14.5))),
              const SizedBox(width: 8),
              if (_steps[key] case final step?)
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.5),
                  child: step.state == StepState.ask
                      ? TextButton(onPressed: () => unawaited(showSoundCheck(context)), child: Text(tr('Перевірити звук')))
                      : Text(stepText(step), style: body(13.5, color: muted), textAlign: TextAlign.end),
                ),
            ]),
          ),
        if (result != null) ...[
          const SizedBox(height: 12),
          if (result.support) ...[
            Text(tr('У підтримку підуть висновок, ці п’ять рядків і версія застосунку. Адресу, назву мережі й список програм не збираємо.'), style: body(12.5, color: muted)),
            const SizedBox(height: 10),
            PrimaryButton(label: tr('Надіслати в підтримку'), icon: LucideIcons.send, onPressed: _sending ? null : () => unawaited(_send(result))),
            const SizedBox(height: 8),
          ],
          GhostButton(label: tr('Перевірити ще раз'), icon: LucideIcons.rotateCw, onPressed: () => unawaited(_run())),
        ],
      ]),
    );
  }
}
