import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/api.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('великий файл іде частинами й переживає обрив і загублену відповідь', () async {
    final source = Uint8List.fromList(List.generate(9 * 1024 * 1024, (i) => i % 251));
    final server = BytesBuilder();
    var calls = 0;
    String? form;
    final client = MockClient((request) async {
      final path = request.url.path;
      if (path.endsWith('/uploads')) return http.Response(jsonEncode({'id': 'abc', 'received': 0}), 201);
      if (path.endsWith('/uploads/abc')) {
        calls++;
        if (calls == 2) throw http.ClientException('обрив');
        final offset = int.parse(request.headers['Upload-Offset']!);
        if (offset != server.length) return http.Response(jsonEncode({'received': server.length}), 409);
        server.add(request.bodyBytes);
        // Третя частина дійшла, але відповідь загубилась.
        if (calls == 3) throw http.ClientException('обрив після запису');
        return http.Response(jsonEncode({'received': server.length}), 200);
      }
      form = request.body;
      return http.Response('{"ok":true}', 200);
    });
    final progress = <double>[];
    final answer = await http.runWithClient(
      () => Api(() => 't').upload('/x', {'a': '1'}, [http.MultipartFile.fromBytes('files[]', source, filename: 'v.mp4'), http.MultipartFile.fromBytes('cover', [1, 2], filename: 'c.jpg')], onProgress: progress.add),
      () => client,
    );
    expect(answer['ok'], true);
    expect(server.toBytes(), source);
    expect(progress.last, 1);
    expect(form, contains('name="_upload[files][0]"'));
    expect(form, contains('filename="c.jpg"'));
    expect(form, isNot(contains('v.mp4')));
  });
}
