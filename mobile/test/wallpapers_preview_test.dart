// Колекція фонів, «Моя візитка» й скляні малюнки. Знімки — GC_SHOTS=dir.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/backgrounds.dart';
import 'package:gamecon/glass_art.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/visit_card.dart';
import 'package:gamecon/widgets.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

const _ids = ['city_moon', 'sea_sunset', 'mist', 'ab_ink'];
String _url(String id, [String suffix = '']) => 'https://gamecon.online/images/wallpapers/$id$suffix.webp';

class _Api extends Api {
  _Api() : super(() => 'token');
  final saved = <Object?>[];

  @override
  Future<Map<String, dynamic>> put(String path, [Object? data]) async {
    saved.add(data);
    return {};
  }
}

class _Session extends Session {
  _Session(super.prefs, this.fake);
  final _Api fake;

  @override
  Api get api => fake;

  @override
  Future<void> refreshMe() async {}
}

void main() {
  final out = Platform.environment['GC_SHOTS'];
  setUpAll(loadTestFonts);

  Future<_Session> session(String wallpaper) async {
    SharedPreferences.setMockInitialValues({});
    return _Session(await SharedPreferences.getInstance(), _Api())
      ..me = {
        'id': 1, 'name': 'Ірина Мельник', 'username': 'iryna.m',
        'background': {
          'preset': wallpaper, 'wallpaper': _url(wallpaper), 'motion': true, 'presets': ['aurora', 'none'],
          'collection': [
            {'name': 'Нічне місто', 'items': [for (final id in _ids) {'id': id, 'name': 'Повний місяць', 'url': _url(id), 'thumb': _url(id, '-s')}]},
          ],
        },
      };
  }

  /// Справжні файли сайту замість мережі.
  Future<void> images(WidgetTester tester) => tester.runAsync(() async {
        // Чотири фони в повному розмірі не влізають у звичайний кеш картинок.
        PaintingBinding.instance.imageCache.maximumSizeBytes = 600 << 20;
        for (final id in _ids) {
          for (final suffix in ['', '-s']) {
            final codec = await ui.instantiateImageCodec(File('../public/images/wallpapers/$id$suffix.webp').readAsBytesSync());
            final image = (await codec.getNextFrame()).image;
            final provider = CachedNetworkImageProvider(_url(id, suffix));
            for (final Object key in [
              provider,
              await ResizeImage.resizeIfNeeded(NetImage.decodeWidth(84, 182, tester.view.devicePixelRatio), null, provider).obtainKey(ImageConfiguration.empty),
              await ResizeImage(provider, width: 24, policy: ResizeImagePolicy.fit).obtainKey(ImageConfiguration.empty),
            ]) {
              PaintingBinding.instance.imageCache.putIfAbsent(key, () => OneFrameImageStreamCompleter(Future.value(ImageInfo(image: image.clone()))));
            }
          }
        }
      });

  Future<void> show(WidgetTester tester, String name, _Session s, Widget child, {bool light = false, double text = 1, Size size = const Size(390, 844)}) async {
    palette = light ? arcticPalette : neonPalette;
    addTearDown(() => palette = neonPalette);
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = size * 2;
    addTearDown(tester.view.reset);
    await images(tester);
    final key = GlobalKey();
    await tester.pumpWidget(RepaintBoundary(
      key: key,
      child: AppScope(
        session: s,
        player: TrackPlayer(),
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: gameConTheme(),
          builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(text)), child: child!),
          home: child,
        ),
      ),
    ));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 150)));
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pump(const Duration(milliseconds: 600));
    expect(tester.takeException(), isNull);
    await expectReadable(tester);
    if (out == null) return;
    await tester.runAsync(() async {
      final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      File('$out/$name.png').writeAsBytesSync((await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
    });
  }

  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 11));
  }

  Widget onBackdrop(_Session s, Widget child) => Scaffold(
        backgroundColor: palette.voidColor,
        body: Stack(children: [Positioned.fill(child: UserBackdrop(session: s)), child]),
      );

  for (final (name, id, light, text, size) in [
    ('card-dark', 'city_moon', false, 1.0, const Size(390, 844)),
    ('card-light', 'mist', true, 1.0, const Size(390, 844)),
    ('card-big', 'sea_sunset', false, 2.0, const Size(320, 700)),
  ]) {
    testWidgets('візитка: $name', (tester) async {
      final s = await session(id);
      await show(tester, name, s, Builder(builder: (_) => onBackdrop(s, const VisitCardScreen())), light: light, text: text, size: size);
      expect(find.text('@iryna.m'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('QR-код мого профілю')), findsOneWidget);
      await close(tester);
    });
  }

  for (final light in [false, true]) {
    testWidgets('вибір фону й перегляд, ${light ? 'світла' : 'темна'}', (tester) async {
      final s = await session('sea_sunset');
      final t = light ? 'light' : 'dark';
      await show(tester, 'picker-$t', s, Builder(builder: (_) => onBackdrop(s, const ScreenScroll(children: [BackgroundPicker()]))), light: light);
      expect(find.text('Нічне місто'), findsOneWidget);
      await show(tester, 'preview-$t', s, WallpaperPreview(items: maps(jsonDecode(jsonEncode(s.me!['background']))['collection'][0]['items']), initial: 1, prefs: s.prefs), light: light);
      expect(find.text('Поставити фон'), findsOneWidget);
      await close(tester);
    });
  }

  for (final (name, id, light) in [('art-dark', 'city_moon', false), ('art-bright', 'sea_sunset', false), ('art-light', 'mist', true)]) {
    testWidgets('скляні малюнки: $name', (tester) async {
      final s = await session(id);
      await show(tester, name, s, Builder(builder: (_) => onBackdrop(s, ScreenScroll(children: [
        for (final (kind, title) in const [(GlassArtKind.chat, 'Тут поки тихо'), (GlassArtKind.gamepad, 'Ще немає ігор'), (GlassArtKind.vinyl, 'Музики поки немає')])
          Padding(padding: const EdgeInsets.only(bottom: 12), child: Glass(child: SizedBox(width: double.infinity, child: Column(children: [GlassArt(kind), Text(title, style: display(17)), const SizedBox(height: 10)])))),
      ]))), light: light);
      await close(tester);
    });
  }

  test('QR візитки: лише адреса профілю GameCon', () {
    expect(visitCardUrl('iryna.m'), 'https://gamecon.online/u/iryna.m');
    expect(visitCardUsername(visitCardUrl('iryna.m')), 'iryna.m');
    expect(visitCardUsername('https://gamecon.online/u/tony/card'), 'tony');
    for (final bad in ['https://evil.example/u/tony', 'http://gamecon.online/u/tony', 'https://gamecon.online/feed', 'gamecon-ticket:1', 'https://gamecon.online/u/../admin', '']) {
      expect(visitCardUsername(bad), isNull, reason: bad);
    }
  });
}
