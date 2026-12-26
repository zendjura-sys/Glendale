// T20, T35, T43, T44: значок на вибір, «Сховище», колаж і «Легке читання». Знімки — GC_SHOTS=dir.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/app_icon.dart';
import 'package:gamecon/collage.dart';
import 'package:gamecon/media_pick.dart';
import 'package:gamecon/offline.dart';
import 'package:gamecon/settings.dart';
import 'package:gamecon/state.dart';
import 'package:gamecon/storage.dart';
import 'package:gamecon/theme.dart';
import 'package:gamecon/theme_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fonts.dart';
import 'support/readable.dart';

final _key = GlobalKey();

Future<void> _show(WidgetTester tester, Widget child, {bool light = false, double width = 393, double scale = 1, double height = 850}) async {
  palette = light ? arcticPalette : neonPalette;
  addTearDown(() => palette = neonPalette);
  tester.view.physicalSize = Size(width * 2, height * 2);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  final prefs = await SharedPreferences.getInstance();
  await tester.pumpWidget(RepaintBoundary(
    key: _key,
    child: AppScope(
      session: Session(prefs),
      player: TrackPlayer(),
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: gameConTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true),
          child: ColoredBox(color: light ? const Color(0xFFDCE4F0) : const Color(0xFF16233C), child: child!),
        ),
        home: child is Scaffold || child is CollageScreen ? child : Scaffold(backgroundColor: Colors.transparent, body: SafeArea(child: child)),
      ),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 100));
}

Future<void> _shot(WidgetTester tester, String name) async {
  final out = Platform.environment['GC_SHOTS'];
  if (out == null) return;
  await tester.runAsync(() async {
    final image = await (_key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    File('$out/$name.png')
      ..parent.createSync(recursive: true)
      ..writeAsBytesSync(data!.buffer.asUint8List());
  });
}

/// Справжній диск і картинки: кроки чергуються з кадрами, доки не з’явиться потрібне.
Future<void> _until(WidgetTester tester, bool Function() ready) async {
  for (var i = 0; i < 200 && !ready(); i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await tester.pump(const Duration(milliseconds: 20));
  }
}

Future<void> _bye(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 11));
}

Future<XFile> _photo(Directory dir, String name, int w, int h, Color color) async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder)..drawRect(Rect.fromLTWH(0, 0, w * 1.0, h * 1.0), Paint()..color = color);
  canvas.drawCircle(Offset(w / 2, h / 2), h / 4, Paint()..color = Colors.white);
  final image = await recorder.endRecording().toImage(w, h);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  final file = File('${dir.path}/$name.png')..writeAsBytesSync(data!.buffer.asUint8List());
  return XFile(file.path, name: '$name.png');
}

void main() {
  setUpAll(loadTestFonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (name, light, width, scale) in [('dark', false, 393.0, 1.0), ('light', true, 393.0, 1.0), ('big320', true, 320.0, 1.5)]) {
    testWidgets('значок і легке читання: $name', (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      final asked = <Object?>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(AppIconPicker.channel, (call) async {
        if (call.method == 'appIcon') return 'neon';
        if (call.method == 'setAppIcon') {
          asked.add(call.arguments);
          return true;
        }
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(AppIconPicker.channel, null));
      await _show(tester, ListView(padding: const EdgeInsets.all(14), children: const [AppIconPicker(), SizedBox(height: 12), EasyReadingCard()]), light: light, width: width, scale: scale);
      await tester.runAsync(() async {
        for (final e in find.byType(Image).evaluate()) {
          await precacheImage((e.widget as Image).image, e);
        }
      });
      await tester.pump();
      expect(find.text('Святковий'), findsOneWidget);
      await expectReadable(tester);
      await _shot(tester, 'icon-$name');
      await tester.tap(find.text('Темне скло'));
      await tester.pump();
      expect(asked, ['glass_dark']);
      expect(tester.takeException(), isNull);
      await _bye(tester);
      debugDefaultTargetPlatformOverride = null;
    });
  }

  test('кожен значок є в маніфесті, у Kotlin і картинкою; увімкнений типово — один', () {
    const app = 'android/app/src';
    final main = File('$app/main/AndroidManifest.xml').readAsStringSync(), phone = File('$app/phone/AndroidManifest.xml').readAsStringSync();
    final kotlin = File('$app/main/kotlin/online/gamecon/gamecon/AppIcon.kt').readAsStringSync();
    expect('activity-alias\n'.allMatches('$main$phone'), hasLength(appIcons.length));
    expect(RegExp(r'activity-alias\s[^>]*android:enabled="true"').allMatches('$main$phone'), hasLength(1));
    // Стара назва: за нею телефон пам’ятає ярлик, поставлений до оновлення.
    expect(main, contains('android:name=".MainActivity"'));
    for (final (key, _) in appIcons) {
      expect(File('assets/icons/$key.webp').existsSync(), isTrue, reason: key);
      if (key == 'neon') continue;
      expect(phone, contains('@mipmap/ic_launcher_$key"'));
      final alias = RegExp('"$key" to "([^"]+)"').firstMatch(kotlin)!.group(1)!;
      expect(phone, contains('android:name="$alias"'));
      expect(File('$app/phone/res/mipmap-anydpi-v26/ic_launcher_$key.xml').existsSync(), isTrue);
    }
    // Ярлики за довгим натисканням ведуть у пакет застосунку, а не в назву коду.
    final package = RegExp('applicationId = "([^"]+)"').firstMatch(File('android/app/build.gradle.kts').readAsStringSync())!.group(1);
    for (final m in RegExp('targetPackage="([^"]+)"').allMatches(File('$app/main/res/xml/shortcuts.xml').readAsStringSync())) {
      expect(m.group(1), package);
    }
  });

  testWidgets('легке читання міняє шрифт одразу й запам’ятовується', (tester) async {
    final prefs = await SharedPreferences.getInstance();
    ThemeController.instance.init(prefs);
    addTearDown(() => easyReading = false);
    await _show(tester, ListView(children: const [EasyReadingCard()]));
    expect(body(14).fontFamily, 'Onest');
    await tester.tap(find.byType(Switch));
    await tester.pump();
    expect(body(14).fontFamily, 'GC Read');
    expect(tester.widget<Text>(find.text('Легке читання')).style!.fontFamily, 'GC Read');
    expect(prefs.getBool('easy_reading'), isTrue);
    await tester.pump(const Duration(milliseconds: 500));
    expect(tester.widget<Switch>(find.byType(Switch)).value, isTrue);
    await _shot(tester, 'reading-on');
    await _bye(tester);
  });

  test('сховище: прибирає старе, а свіже, чергу надсилання й чуже лишає', () async {
    final root = Directory.systemTemp.createTempSync('gc-storage');
    addTearDown(() {
      root.deleteSync(recursive: true);
      Storage.temp = null;
      OfflineCache.dir = null;
      Outbox.instance.jobs.clear();
    });
    File make(String path, int days, [int size = 1000]) => File('${root.path}/$path')
      ..createSync(recursive: true)
      ..writeAsBytesSync(Uint8List(size))
      ..setLastModifiedSync(DateTime.now().subtract(Duration(days: days, minutes: 5)));
    Storage.temp = Directory('${root.path}/cache')..createSync();
    OfflineCache.dir = Directory('${root.path}/offline')..createSync();
    final fresh = make('cache/picked.jpg', 0), week = make('cache/shot.png', 7), old = make('cache/old.png', 40);
    final voice = make('cache/share/voice.m4a', 2, 3000), web = make('cache/WebView/x', 90), photo = make('cache/libCachedImageData/a.jpg', 90, 5000);
    final waiting = make('cache/waiting.png', 60), page = make('offline/abc/feed.json', 2), queued = make('offline/outbox/p.jpg', 60);
    Outbox.instance.jobs.add(OutboxJob(id: '1', kind: 'report', path: '/x', fields: const {}, files: [{'field': 'f', 'path': waiting.path, 'name': 'p'}], label: '', created: DateTime.now()));

    expect(await Storage.measure(), (photos: 5000, video: 3000, other: 5000));

    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await Storage.autoClean(prefs);
    expect([old.existsSync(), week.existsSync(), page.existsSync()], [false, true, true]);
    // Друге прибирання того самого дня нічого не робить.
    final late = make('cache/late.png', 40);
    await Storage.autoClean(prefs);
    expect(late.existsSync(), isTrue);

    await Storage.clearVideo();
    expect([voice.existsSync(), week.existsSync()], [false, true]);
    await Storage.clearOther();
    expect([week.existsSync(), page.existsSync(), late.existsSync()], [false, false, false]);
    expect([fresh, waiting, queued, web, photo].map((f) => f.existsSync()), everyElement(isTrue));
  });

  test('сховище: на комп’ютері спільну тимчасову теку не чіпає', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    expect(Storage.supported, isFalse);
    expect(await Storage.measure(), (photos: 0, video: 0, other: 0));
  });

  for (final (name, light, width, scale) in [('dark', false, 393.0, 1.0), ('big320', true, 320.0, 1.5)]) {
    testWidgets('екран «Сховище»: $name', (tester) async {
      final root = Directory.systemTemp.createTempSync('gc-storage-ui');
      Storage.temp = Directory('${root.path}/cache')..createSync();
      OfflineCache.dir = Directory('${root.path}/offline')..createSync();
      addTearDown(() {
        root.deleteSync(recursive: true);
        Storage.temp = null;
        OfflineCache.dir = null;
      });
      for (final (path, size) in [('cache/libCachedImageData/a', 9000000), ('cache/v.mp4', 4000000), ('offline/me/feed', 1500000)]) {
        File('${root.path}/$path')
          ..createSync(recursive: true)
          ..writeAsBytesSync(Uint8List(size));
      }
      await _show(tester, const StorageScreen(), light: light, width: width, scale: scale);
      await _until(tester, () => find.text('13,8 МБ').evaluate().isNotEmpty);
      expect(find.text('13,8 МБ'), findsOneWidget);
      await expectReadable(tester);
      await _shot(tester, 'storage-$name');
      expect(tester.takeException(), isNull);
      await _bye(tester);
    });
  }

  test('колаж: ряд займає всю ширину, кадри не перекриваються', () {
    for (final entry in collageLayouts.entries) {
      for (final rows in entry.value) {
        expect(rows.fold(0, (a, b) => a + b), entry.key);
        final got = collageRects([for (var i = 0; i < entry.key; i++) i.isEven ? 16 / 9 : 0.46], rows);
        expect(got.cells, hasLength(entry.key));
        for (final (i, a) in got.cells.indexed) {
          expect(a.right, lessThanOrEqualTo(990.01));
          expect(a.bottom, lessThan(got.height));
          for (final b in got.cells.skip(i + 1)) {
            expect(a.overlaps(b), isFalse);
          }
        }
      }
    }
  });

  testWidgets('колаж: було / стало, підпис, обмін місцями й готовий файл', (tester) async {
    final dir = Directory.systemTemp.createTempSync('gc-collage');
    addTearDown(() => dir.deleteSync(recursive: true));
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('plugins.flutter.io/path_provider'), (_) async => dir.path);
    late List<XFile> photos;
    await tester.runAsync(() async => photos = [await _photo(dir, 'a', 2560, 1440, Colors.indigo), await _photo(dir, 'b', 1080, 2400, Colors.teal)]);
    XFile? made;
    await _show(tester, Builder(builder: (context) => TextButton(onPressed: () async => made = await makeCollage(context, photos), child: const Text('go'))));
    await tester.tap(find.text('go'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await _until(tester, () => find.byType(CircularProgressIndicator).evaluate().isEmpty);
    await tester.tap(find.text('Було / стало'));
    await tester.tap(find.text('Дата й час'));
    await tester.pump();
    await _shot(tester, 'collage');
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Додати'));
    await _until(tester, () => made != null);
    expect(made, isNotNull);
    await tester.runAsync(() async {
      final bytes = await File(made!.path).readAsBytes();
      final image = (await (await ui.instantiateImageCodec(bytes)).getNextFrame()).image;
      expect(image.width, 1440);
      expect(image.width * image.height, lessThan(3600000));
      if (Platform.environment['GC_SHOTS'] case final out?) File('$out/collage-file.png').writeAsBytesSync(bytes);
    });
    await _bye(tester);
  });
}
