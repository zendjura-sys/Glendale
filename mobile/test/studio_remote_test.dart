import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/studio_remote.dart';

void main() {
  const t = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  test('посилання пульта — лише локальна мережа з ключем', () {
    expect(studioRemoteUri('http://192.168.1.42:47800/?t=$t').toString(), 'http://192.168.1.42:47800?t=$t');
    expect(studioRemoteUri(' http://10.0.0.5:51234/?t=$t '), isNotNull);
    expect(studioRemoteUri('http://172.20.1.5:47800/?t=$t'), isNotNull);
    expect(studioRemoteUri('http://172.32.1.5:47800/?t=$t'), isNull);
    expect(studioRemoteUri('http://8.8.8.8:47800/?t=$t'), isNull);
    expect(studioRemoteUri('https://192.168.1.42:47800/?t=$t'), isNull);
    expect(studioRemoteUri('http://192.168.1.42/?t=$t'), isNull);
    expect(studioRemoteUri('http://192.168.1.42:47800/?t=short'), isNull);
    expect(studioRemoteUri('http://evil.example:47800/?t=$t'), isNull);
    expect(studioRemoteUri(null), isNull);
  });
}
