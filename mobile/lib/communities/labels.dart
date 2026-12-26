import '../api.dart';
import '../widgets.dart';
import '../i18n.dart';

final communityRoles = {'owner': tr('Власник'), 'admin': tr('Адміністратор'), 'editor': tr('Редактор'), 'member': tr('Учасник')};

String communityKind(Map<String, dynamic> c) => c['type'] == 'public' ? tr('Публічна сторінка') : (c['privacy'] == 'closed' ? tr('Закрита група') : tr('Відкрита група'));

String membersLabel(Map<String, dynamic> c, int n) =>
    c['type'] == 'public' ? plural(n, 'підписник', 'підписники', 'підписників') : plural(n, 'учасник', 'учасники', 'учасників');

/// Питання анкети вступу. Картка спільноти віддає список, форма налаштувань — текст по рядках.
List<String> communityJoinQuestions(Map<String, dynamic> c) {
  final raw = c['join_questions'];
  if (raw is List) {
    return [for (final item in raw) ?text(item)];
  }
  final block = text(raw);
  if (block == null) return const [];
  return [for (final line in block.split('\n')) if (line.trim().isNotEmpty) line.trim()];
}
