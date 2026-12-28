import 'package:go_router/go_router.dart';

/// Посилання сайту в застосунку: https://gamecon.online/… відкриває той самий екран тут,
/// а якщо такого екрана в застосунку немає — сторінку сайту у вбудованому браузері.

const _siteHosts = {'gamecon.online', 'www.gamecon.online'};

/// Шляхи, що збігаються з екраном застосунку лише формою, а на сайті — інша сторінка.
final _siteOnly = [
  RegExp(r'^/admin(/|$)'), // повна адмінка — на сайті; у застосунку її відкривають з меню
  RegExp(r'^/t/\d+(/|$)'), // /t/{номер} — турнір для гостей; у застосунку /t/{тег} — тема
];

/// Шлях сайту з посилання (null — це не посилання gamecon.online).
String? siteLinkPath(Uri uri) {
  if (uri.scheme != 'https' && uri.scheme != 'http') return null;
  if (!_siteHosts.contains(uri.host.toLowerCase())) return null;
  final path = uri.path.isEmpty ? '/' : uri.path;
  return uri.query.isEmpty ? path : '$path?${uri.query}';
}

/// Шлях у застосунку для посилання сайту, якщо застосунок має такий екран (інакше null).
String? appRouteForSiteLink(GoRouter router, Uri uri) {
  final path = siteLinkPath(uri);
  if (path == null || _siteOnly.any((r) => r.hasMatch(uri.path))) return null;
  final match = router.configuration.findMatch(Uri.parse(path));
  return match.isNotEmpty ? path : null;
}
