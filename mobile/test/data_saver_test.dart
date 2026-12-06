import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/data_saver.dart';

void main() {
  test('мобільна мережа без Wi‑Fi вмикає економію, якщо не вимкнено «сама»', () {
    expect(DataSaver.isCellular([ConnectivityResult.mobile]), isTrue);
    expect(DataSaver.isCellular([ConnectivityResult.mobile, ConnectivityResult.wifi]), isFalse);
    DataSaver.cellular.value = true;
    expect(DataSaver.on({'data_saver': false}), isTrue);
    expect(DataSaver.on({'data_saver_auto': false}), isFalse);
    expect(DataSaver.voiceBitrate({}), 24000);
    DataSaver.cellular.value = false;
    expect(DataSaver.on({'data_saver': true}), isTrue);
    expect(DataSaver.voiceBitrate({}), 48000);
  });
}
