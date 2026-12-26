import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/thumb.dart';

void main() {
  tearDown(() => Thumbs.ext = null);

  test('легка копія — найменша, що покриває потрібні пікселі', () {
    const url = 'https://gamecon.online/storage/avatars/2026/12/a.webp';
    expect(Thumbs.of(url, 120), url, reason: 'сервер копій не робить');
    Thumbs.ext = 'avif';
    expect(Thumbs.of(url, 120), 'https://gamecon.online/storage/thumb/160/avatars/2026/12/a.webp.avif');
    expect(Thumbs.of(url, 700), 'https://gamecon.online/storage/thumb/1280/avatars/2026/12/a.webp.avif');
    expect(Thumbs.of(url, 2000), url);
    expect(Thumbs.of('https://gamecon.online/storage/moments/1/t.jpg', 100), 'https://gamecon.online/storage/moments/1/t.jpg');
    expect(Thumbs.of('https://i.ytimg.com/vi/x/default.jpg', 100), 'https://i.ytimg.com/vi/x/default.jpg');
  });

  test('копія не відкрилась — далі одразу оригінал', () {
    Thumbs.ext = 'webp';
    const url = '/storage/posts/b.jpg';
    Thumbs.failed(Thumbs.of(url, 100));
    expect(Thumbs.of(url, 100), url);
  });
}
