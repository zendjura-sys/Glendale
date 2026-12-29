import 'package:flutter_test/flutter_test.dart';
import 'package:gamecon/feed_less.dart';
import 'package:gamecon/posts.dart';

void main() {
  test('відповіді стоять у своїй гілці за часом', () {
    final threads = commentThreads([
      {'id': 1, 'parent_id': null},
      {'id': 2, 'parent_id': null},
      {'id': 4, 'parent_id': 3},
      {'id': 3, 'parent_id': 1},
      {'id': 9, 'parent_id': 404},
    ]);
    expect([for (final (root, replies) in threads) [root['id'], for (final r in replies) r['id']]], [
      [1, 3, 4],
      [2],
      [9],
    ]);
  });

  test('теми запису — без назв ігор і повторів', () {
    expect(
      HiddenPost.topicsOf({
        'body': 'Катка в #dota-2 і #Погода #погода #кіно',
        'games': [
          {'tag': 'dota-2'},
        ],
      }),
      ['погода', 'кіно'],
    );
  });
}
