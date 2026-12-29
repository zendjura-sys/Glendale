import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:gamecon/app_update.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _SiteApi extends Api {
  _SiteApi(this.answer) : super(() => null);
  final Map<String, dynamic>? answer;
  int asked = 0;

  @override
  Future<Map<String, dynamic>> get(String path, {Map<String, String>? headers}) async {
    asked++;
    return answer ?? (throw ApiException('Немає мережі', 0));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final play = <String>[];
  int? inPlay;
  late SharedPreferences prefs;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    AppUpdate.found.value = null;
    play.clear();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('gamecon/app'), (call) async {
      play.add(call.method);
      return call.method == 'playUpdate' ? inPlay : true;
    });
  });

  test('номери порівнюються частинами, а не як текст', () {
    expect(newerVersion('1.2612.11.10', '1.2612.11.9'), isTrue);
    expect(newerVersion('1.2612.12.0', '1.2612.11.10'), isTrue);
    expect(newerVersion('1.2701.0.0', '1.2612.40.9'), isTrue);
    expect(newerVersion('1.2612.11.9', '1.2612.11.9'), isFalse);
    expect(newerVersion('1.2612.11', '1.2612.11.0'), isFalse);
    expect(newerVersion('1.2612.9.9', '1.2612.11.0'), isFalse);
  });

  Map<String, dynamic> file(String version) => {'available': true, 'version': version, 'url': 'https://gamecon.online/a.apk', 'size': 5, 'changes': ['Нове']};

  test('збірка з сайту: новіший файл — картка, старий чи той самий — тиша', () async {
    await AppUpdate.check(_SiteApi(file('1.2612.11.10')), prefs, direct: true, installed: '1.2612.11.9', force: true);
    expect([AppUpdate.found.value!.version, AppUpdate.found.value!.changes], ['1.2612.11.10', ['Нове']]);
    expect(play, isEmpty, reason: 'Google Play вона не питає');
    await AppUpdate.check(_SiteApi(file('1.2612.11.9')), prefs, direct: true, installed: '1.2612.11.9', force: true);
    expect(AppUpdate.found.value, isNull);
    // «Пізніше» — до наступної версії.
    await prefs.setString(AppUpdate.laterKey, '1.2612.11.10');
    await AppUpdate.check(_SiteApi(file('1.2612.11.10')), prefs, direct: true, installed: '1.2612.11.9', force: true);
    expect(AppUpdate.found.value, isNull);
    await AppUpdate.check(_SiteApi(file('1.2612.12.0')), prefs, direct: true, installed: '1.2612.11.9', force: true);
    expect(AppUpdate.found.value, isNotNull);
  });

  test('збірка з Google Play: лише Google Play, файл сайту не пропонується', () async {
    final site = _SiteApi(file('1.2612.12.0'));
    await AppUpdate.check(site, prefs, direct: false, installed: '1.2612.11.9', force: true);
    expect(AppUpdate.found.value, isNull);
    inPlay = 300;
    await AppUpdate.check(site, prefs, direct: false, installed: '1.2612.11.9', force: true);
    expect(AppUpdate.found.value!.url, isNull);
    expect(await AppUpdate.found.value!.start(), isTrue);
    expect(play.last, 'playUpdateStart');
    expect(site.asked, 0);
  });

  test('без мережі — тихо', () async {
    await AppUpdate.check(_SiteApi(null), prefs, direct: true, force: true);
    expect(AppUpdate.found.value, isNull);
  });
}
