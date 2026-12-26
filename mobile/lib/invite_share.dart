import 'package:flutter/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'widgets.dart';

/// Посилання-запрошення на 14 днів (створює керівник) — одразу в меню «Поділитися».
Future<void> shareInvite(BuildContext context, String path, {String? name}) => attempt(context, () async {
      final data = await AppScope.read(context).session.api.post(Api.site(path));
      final url = text(data['url']);
      if (url != null) await SharePlus.instance.share(ShareParams(text: url, subject: name));
      return null;
    });

/// Кнопка «Запросити за посиланням».
class InviteShareButton extends StatelessWidget {
  const InviteShareButton({required this.path, this.name, super.key});
  final String path;
  final String? name;

  @override
  Widget build(BuildContext context) => GhostButton(
        label: tr('Запросити за посиланням'),
        icon: LucideIcons.link,
        onPressed: () => shareInvite(context, path, name: name),
      );
}
