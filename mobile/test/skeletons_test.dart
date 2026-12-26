// Скелетони: запам'ятовують будову екрана без тексту й малюють її наступного разу.
// Знімки «перше відкриття, запам'ятоване, справжній екран» лише локально: GC_SHOTS=dir.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/account.dart';
import 'package:gamecon/clans.dart';
import 'package:gamecon/families.dart';
import 'package:gamecon/music_home.dart';
import 'package:gamecon/people.dart';
import 'package:gamecon/prefs.dart';
import 'package:gamecon/shell.dart';
import 'package:gamecon/skeleton_plans.dart';
import 'package:gamecon/skeletons.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/widgets.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';

class _Screen extends StatefulWidget {
  const _Screen({required this.gate, required this.content, this.id = 'test', super.key});
  final Future<void> gate;
  final Widget content;
  final String id;

  @override
  State<_Screen> createState() => _ScreenState();
}

class _ScreenState extends State<_Screen> {
  bool ready = false;

  @override
  void initState() {
    super.initState();
    widget.gate.then((_) {
      if (mounted) setState(() => ready = true);
    });
  }

  @override
  Widget build(BuildContext context) => ready ? widget.content : ScreenSkeleton(id: widget.id);
}

const _card = ValueKey('card');

Widget _content() => ListView(padding: const EdgeInsets.all(20), children: [
      Container(
        key: _card,
        height: 200,
        decoration: BoxDecoration(color: const Color(0xFF223344), borderRadius: BorderRadius.circular(20)),
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Таємний заголовок'),
          const SizedBox(height: 10),
          Container(width: 90, height: 40, color: const Color(0xFF0000FF)),
        ]),
      ),
      const Text('Другий рядок'),
      const Text('Третій рядок'),
      // Згорнутий блок і хвіст горизонтальної стрічки людина не бачить.
      const ClipRect(child: Align(heightFactor: 0, child: Text('Згорнуте'))),
      Padding(
        padding: const EdgeInsets.only(right: 200),
        child: SizedBox(
          height: 50,
          child: ListView(scrollDirection: Axis.horizontal, children: [for (var i = 0; i < 9; i++) Container(width: 100, margin: const EdgeInsets.only(right: 10), color: const Color(0xFFFF0000))]),
        ),
      ),
    ]);

Future<SharedPreferences> _memory([Map<String, Object> values = const {}]) async {
  SharedPreferences.setMockInitialValues(values);
  final prefs = await SharedPreferences.getInstance();
  SkeletonMemory.enabled = true;
  SkeletonMemory.attach(prefs, '1');
  addTearDown(() => SkeletonMemory.enabled = false);
  return prefs;
}

Future<void> _open(WidgetTester tester, Widget content, {String id = 'test', bool wait = true}) async {
  final gate = Completer<void>();
  await tester.pumpWidget(MaterialApp(theme: gameConTheme(), home: Scaffold(body: _Screen(key: UniqueKey(), id: id, gate: gate.future, content: content))));
  await tester.pump(const Duration(milliseconds: 400));
  gate.complete();
  await tester.pump();
  await tester.pump();
  if (wait) await tester.pump(const Duration(seconds: 1));
}

String _key(String id) => SkeletonMemory.keyOf(id, 800, 1);

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  test('запасні вигляди: у межах екрана за будь-якої ширини й збільшеного тексту', () {
    for (final like in SkeletonLike.values) {
      for (final width in [240.0, 292.0, 362.0, 900.0]) {
        for (final scale in [1.0, 2.0]) {
          final shapes = skeletonPlan(like, width: width, scale: scale);
          expect(shapes, isNotEmpty, reason: '$like');
          for (final s in shapes) {
            expect(s.x >= 0 && s.x + s.w <= 1003 && s.y >= 0 && s.w > 0 && s.h > 0, isTrue, reason: '$like $width×$scale: ${SkeletonShape.encode([s])}');
          }
        }
      }
    }
  });

  test('запис форм повертається тим самим, зіпсований відкидається', () {
    final shapes = skeletonPlan(SkeletonLike.group, width: 360);
    expect(SkeletonShape.encode(SkeletonShape.decode(SkeletonShape.encode(shapes))!), SkeletonShape.encode(shapes));
    expect(SkeletonShape.decode('1,2,x'), isNull);
    expect(SkeletonShape.decode(''), isNull);
  });

  test('кожен скелетон у застосунку має назву й вид', () {
    final bare = <String>[];
    for (final file in Directory('lib').listSync().whereType<File>()) {
      if (file.path.contains('skeleton')) continue;
      final lines = file.readAsLinesSync();
      for (final (i, line) in lines.indexed) {
        if (RegExp(r'\b(Screen|Loading|List|Grid|Feed)Skeleton\(\)').hasMatch(line)) bare.add('${file.path}:${i + 1}');
        if (RegExp(r'\bRemote\(').hasMatch(line) && !line.contains('const Remote') && !line.contains('id: ')) bare.add('${file.path}:${i + 1}');
      }
    }
    expect(bare, isEmpty, reason: 'Додайте id і like: інакше скелетон не схожий на екран.');
  });

  testWidgets('запам’ятовує форми на їхніх місцях, без тексту, і малює наступного разу', (tester) async {
    final prefs = await _memory();
    await _open(tester, _content());

    final shapes = SkeletonMemory.of(_key('test'))!;
    final card = tester.getRect(find.byKey(_card));
    expect(shapes.first.kind, SkeletonShape.card);
    expect((shapes.first.x * .8, shapes.first.y, shapes.first.h, shapes.first.r), (card.left, card.top.round(), 200, 20));
    // Картка, заголовок, кнопка, два рядки й лише видима частина стрічки (560 px: п'ять повних і шматок).
    expect(shapes.length, 1 + 1 + 1 + 2 + 6);
    expect(shapes.every((s) => s.x + s.w <= 726), isFalse);
    expect(shapes.where((s) => s.y > 270).every((s) => s.x + s.w <= 726), isTrue);

    final saved = prefs.getString('skeletons.v1')!;
    expect(saved, isNot(contains('Таємний')));
    expect(RegExp(r'[а-яіїєґ]', caseSensitive: false).hasMatch(saved), isFalse);

    // Новий запуск: читаємо зі сховища.
    SkeletonMemory.attach(prefs, '1');
    await tester.pumpWidget(MaterialApp(theme: gameConTheme(), home: Scaffold(body: _Screen(gate: Completer<void>().future, content: const SizedBox()))));
    expect(tester.getSize(find.byType(ScreenSkeleton)).height, shapes.map((s) => s.bottom).reduce((a, b) => a > b ? a : b));

    // Нова версія: старі зліпки не показуємо.
    SkeletonMemory.attach(prefs, '2');
    expect(SkeletonMemory.of(_key('test')), isNull);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
  });

  testWidgets('блок у списку й FutureBuilder: знімаємо лише те, що стало на місце скелетона', (tester) async {
    await _memory();
    final data = Completer<int>();
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: ListView(children: [
          Container(height: 150, color: const Color(0xFF112233)),
          FutureBuilder<int>(
            future: data.future,
            builder: (_, snap) => snap.hasData ? Column(children: [for (var i = 0; i < 5; i++) Container(height: 30, margin: const EdgeInsets.only(bottom: 10), color: const Color(0xFF445566))]) : const ListSkeleton(id: 'block'),
          ),
        ]),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 100));
    data.complete(1);
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    final shapes = SkeletonMemory.of(_key('block'))!;
    expect([for (final s in shapes) s.y], [0, 40, 80, 120, 160]);
  });

  testWidgets('картинка в заокругленій рамці бере радіус рамки', (tester) async {
    await _memory();
    final image = await tester.runAsync(() async {
      final recorder = ui.PictureRecorder();
      Canvas(recorder).drawColor(const Color(0xFF00FF00), BlendMode.src);
      return recorder.endRecording().toImage(10, 10);
    });
    await _open(tester, Column(children: [
      for (var i = 0; i < 4; i++) Padding(padding: const EdgeInsets.all(10), child: ClipRRect(borderRadius: BorderRadius.circular(18), child: RawImage(image: image, width: 100, height: 80, fit: BoxFit.cover))),
    ]));
    expect([for (final s in SkeletonMemory.of(_key('test'))!) (s.h, s.r)], List.filled(4, (80, 18)));
  });

  testWidgets('порожній стан, закритий екран і прокрутка не псують пам’ять', (tester) async {
    await _memory();
    await _open(tester, const EmptyState(icon: Icons.info, title: 'Порожньо', text: 'Нічого немає', action: 'Дія'));
    expect(SkeletonMemory.of(_key('test')), isNull);

    await _open(tester, _content(), wait: false);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    expect(SkeletonMemory.of(_key('test')), isNull);

    await _open(tester, ListView(children: [for (var i = 0; i < 60; i++) Text('Рядок $i')]), wait: false);
    await tester.drag(find.byType(ListView), const Offset(0, -200));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(SkeletonMemory.of(_key('test')), isNull);
    expect(tester.takeException(), isNull);
  });

  testWidgets('пам’ять тримає не більше 40 екранів, зіпсоване сховище не заважає', (tester) async {
    final prefs = await _memory({'skeletons.v1': '{зіпсовано'});
    expect(SkeletonMemory.of(_key('test')), isNull);
    for (var i = 0; i < 45; i++) {
      SkeletonMemory.put('s$i', skeletonPlan(SkeletonLike.rows, width: 300));
    }
    expect(SkeletonMemory.of('s4'), isNull);
    expect(SkeletonMemory.of('s44'), isNotNull);
    expect((jsonDecode(prefs.getString('skeletons.v1')!)['s'] as Map).length, 40);
  });

  testWidgets('без анімацій скелетон не рухається й має підпис для читача екрана', (tester) async {
    await tester.pumpWidget(MaterialApp(home: MediaQuery(data: const MediaQueryData(disableAnimations: true, size: Size(320, 640)), child: const Scaffold(body: ScreenSkeleton(like: SkeletonLike.profile)))));
    await tester.pumpAndSettle();
    expect(tester.hasRunningAnimations, isFalse);
    expect(find.bySemanticsLabel('Завантаження'), findsOneWidget);
  });

  testWidgets('ціна зняття великого екрана', (tester) async {
    await _memory();
    await _open(tester, SingleChildScrollView(
      child: Column(children: [for (var i = 0; i < 300; i++) Glass(child: Row(children: [const Avatar(name: 'Я'), Expanded(child: Text('Рядок $i'))]))]),
    ));
    final root = tester.element(find.byType(Scaffold));
    final watch = Stopwatch()..start();
    for (var i = 0; i < 20; i++) {
      SkeletonCamera(root.renderObject!, Offset.zero, 800, 660).shoot(root);
    }
    // ignore: avoid_print
    print('зняття: ${watch.elapsedMicroseconds / 20000} мс, форм ${SkeletonMemory.of(_key('test'))?.length}');
    expect(watch.elapsedMilliseconds / 20, lessThan(60));
  });

  Map<String, dynamic> user(int id, String name) => {'id': id, 'username': 'u$id', 'name': name, 'first_name': name.split(' ').first, 'is_online': id.isEven, 'relation': 'friend', 'mutual': id};
  Map<String, dynamic> respond(Uri url) {
    final p = url.path;
    if (p.endsWith('/friends')) return {'users': [for (final (i, n) in ['Олег Коваль', 'Ірина Мельник', 'Макс Бондар', 'Юля Ткач', 'Денис Кравець', 'Настя Гнатюк', 'Артем Шевчук'].indexed) user(i + 2, n)], 'data': [for (final (i, n) in ['Олег Коваль', 'Ірина Мельник', 'Макс Бондар', 'Юля Ткач'].indexed) user(i + 2, n)], 'counts': {}, 'meta': {}};
    if (p.contains('/u/') || p.contains('/users/')) {
      return {
        'profile': {...user(1, 'Тоні Старк'), 'status': 'Граю по вечорах', 'city': 'Київ', 'about': 'Люблю тактичні шутери й довгі рейди.'},
        'relation': 'self',
        'canSeeContent': true,
        'stats': {'friends': 42, 'followers': 128, 'posts': 17, 'photos': 9},
        'friends': [user(2, 'Олег Коваль'), user(3, 'Ірина Мельник'), user(4, 'Макс Бондар')],
        'photos': [],
      };
    }
    if (p.endsWith('/clans/wolf')) {
      return {
        'clan': {'id': 1, 'slug': 'wolf', 'tag': 'WOLF', 'name': 'Iron Wolves', 'type': 'clan', 'members_count': 24, 'verified': true, 'description': 'Рейди щочетверга, дружня атмосфера й голосові кімнати.', 'game': {'name': 'World of Warcraft', 'slug': 'wow'}, 'features': ['news', 'events', 'rating'], 'treasury': 1200, 'currency': 'GC', 'conversation_id': 4},
        'me': {'nickname': 'TonyWolf', 'rank_title': 'Лідер', 'contributed': 300, 'is_owner': true, 'can': {'settings.manage': true}},
        'members': [for (final (i, n) in ['Олег Коваль', 'Ірина Мельник', 'Макс Бондар'].indexed) {'id': i, 'user': user(i + 2, n), 'rank_title': 'Боєць'}],
        'applications': [],
      };
    }
    if (p.endsWith('/families')) {
      return {
        'mine': [],
        'servers': [],
        'stats': {'families': 128, 'members': 2400, 'recruiting': 37},
        'families': {'data': [for (final (i, n) in ['Corleone', 'Сірі вовки', 'Нічна варта'].indexed) {'id': i, 'slug': 'f$i', 'tag': 'F$i', 'name': n, 'members_count': 20 + i, 'server': {'name': 'Arizona RP'}, 'description': 'Збираємося щовечора, допомагаємо новачкам і разом ходимо на заходи.'}], 'last_page': 1},
      };
    }
    if (p.endsWith('/settings/appearance')) {
      return {'languages': ['uk'], 'quiet': {'enabled': true, 'from': '23:00', 'to': '08:00'}, 'notify': {'likes': true, 'comments': true, 'mentions': true, 'events': false, 'playing': true, 'push': true, 'email': false}, 'muteWords': [], 'friends': [], 'closeFriends': []};
    }
    if (p.endsWith('/music/home')) {
      final tracks = [for (final (i, n) in ['Neon Skyline', 'Північне сяйво', 'Хвиля', 'Дорога додому'].indexed) {'source': 'local', 'id': i + 1, 'key': 'local:$i', 'title': n, 'artist': 'Aurora Lab', 'duration': 200, 'url': '/s/$i.mp3', 'favorite': i.isEven}];
      return {
        'home': {
          'top_picks': [],
          'recently_played': tracks,
          'made_for_you': [for (final k in ['discovery', 'chill']) {'kind': 'mix', 'key': k, 'colors': ['#3d63ff', '#0b1638'], 'covers': [], 'href': '/music/mix/$k'}],
          'friends': [],
          'stations': [],
        },
      };
    }
    return {};
  }

  final screens = <(String, String, Widget)>[
    ('profile', '/u/tonny', const ProfileScreen(username: 'tonny')),
    ('clan', '/clans/wolf', const ClanScreen(slug: 'wolf')),
    ('families', '/families', const FamiliesScreen()),
    ('notify', '/settings/notifications', const NotifyPrefsScreen()),
    ('music', '/music', const MusicHub()),
  ];
  for (final (name, location, screen) in screens) {
    for (final (mode, size, scale) in [('dark', const Size(390, 844), 1.0), ('light', const Size(390, 844), 1.0), ('narrow', const Size(320, 640), 1.6), ('tablet', const Size(1024, 768), 1.0)]) {
      testWidgets('справжній екран: $name $mode', (tester) async {
        final prefs = await _memory({'whats_new': whatsNewVersion});
        palette = mode == 'light' ? arcticPalette : neonPalette;
        addTearDown(() => palette = neonPalette);
        tester.view.physicalSize = size * 2;
        tester.view.devicePixelRatio = 2;
        tester.view.padding = const FakeViewPadding(top: 60, bottom: 40);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        final shots = <ui.Image>[];
        for (final pass in ['перше', 'друге']) {
          var gate = Completer<void>();
          await http.runWithClient(() async {
            final session = Session(prefs)..me = {'id': 1, 'name': 'Тоні Старк', 'first_name': 'Тоні', 'username': 'tonny', 'role': 'user', 'prefs': {'notify_sound': 'soft'}};
            final router = GoRouter(initialLocation: location, routes: [
              ShellRoute(
                builder: (_, _, child) => AppShell(session: session, player: TrackPlayer()..session = session, child: child),
                routes: [GoRoute(path: location, builder: (_, _) => screen)],
              ),
            ]);
            final key = GlobalKey();
            Future<void> shot() async {
              if (out == null) return;
              await tester.runAsync(() async => shots.add(await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2)));
            }

            await tester.pumpWidget(RepaintBoundary(key: key, child: MaterialApp.router(debugShowCheckedModeBanner: false, theme: gameConTheme(), routerConfig: router)));
            await tester.pump(const Duration(milliseconds: 400));
            expect(find.byWidgetPredicate((w) => w is Skeleton && w.id != null), findsWidgets);
            await shot();
            gate.complete();
            for (var i = 0; i < 16; i++) {
              await tester.pump(const Duration(milliseconds: 100));
            }
            await tester.pump(const Duration(seconds: 1));
            expect(prefs.getString('skeletons.v1'), isNotNull, reason: pass);
            if (pass == 'друге') await shot();
            await tester.pumpWidget(const SizedBox());
            await tester.pump(const Duration(seconds: 1));
          }, () => MockClient((request) async {
                await gate.future;
                return http.Response(jsonEncode(respond(request.url)), 200, headers: {'content-type': 'application/json; charset=utf-8'});
              }));
        }
        if (out != null) {
          await tester.runAsync(() async {
            final recorder = ui.PictureRecorder();
            final canvas = Canvas(recorder);
            var x = 0.0;
            for (final image in shots) {
              canvas.drawImage(image, Offset(x, 0), Paint());
              x += image.width + 24;
            }
            final image = await recorder.endRecording().toImage(x.toInt() - 24, shots.first.height);
            final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
            File('$out/e38_${name}_$mode.png').writeAsBytesSync(bytes!.buffer.asUint8List());
          });
        }
      });
    }
  }
}
