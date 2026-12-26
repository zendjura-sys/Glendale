import '../core/safe_state.dart';
import '../core/theme/motion_tokens.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../i18n.dart';
import '../posts.dart';
import '../skeletons.dart';
import '../state.dart';
import '../widgets.dart';

// ───────────────────────── Теми (#тег) ─────────────────────────

class TopicScreen extends StatefulWidget {
  const TopicScreen({required this.tag, super.key});
  final String tag;

  @override
  State<TopicScreen> createState() => _TopicScreenState();
}

class _TopicScreenState extends SafeState<TopicScreen> {
  bool? following;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'topic', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/t/${Uri.encodeComponent(widget.tag)}')),
      builder: (d, reload) {
        final posts = maps(mapOf(d['posts'])['data']);
        final on = following ?? d['following'] == true;
        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle('#${widget.tag}', subtitle: tr('Публічні записи з цим тегом.')),
            Align(
              alignment: Alignment.centerLeft,
              child: on
                  ? GhostButton(label: tr('Ви стежите'), icon: LucideIcons.check, expand: false, compact: true, onPressed: () => _toggle(api, on))
                  : PrimaryButton(label: tr('Стежити за темою'), icon: LucideIcons.plus, expand: false, compact: true, onPressed: () => _toggle(api, on)),
            ),
            const SizedBox(height: 12),
            if (posts.isEmpty) EmptyState(icon: LucideIcons.hash, title: tr('Поки що тут порожньо'), text: tr('Додайте #{tag} у свій запис — і він з’явиться тут.', {'tag': widget.tag})),
            for (final post in posts) Padding(padding: const EdgeInsets.only(bottom: 12), child: PostCard(key: ValueKey('post-${post['id']}'), post: post)),
          ],
        );
      },
    );
  }

  Future<void> _toggle(Api api, bool on) async {
    Haptics.select();
    setState(() => following = !on);
    try {
      final r = await api.post(Api.site('/t/${Uri.encodeComponent(widget.tag)}/follow'));
      if (mounted) setState(() => following = r['following'] == true);
    } catch (e) {
      if (mounted) {
        setState(() => following = on);
        toast(context, e);
      }
    }
  }
}
