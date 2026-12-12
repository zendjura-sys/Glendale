import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'api.dart';
import 'i18n.dart';
import 'shell.dart' show appPathFor;
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Внутрішнє посилання в чаті: постер, назва, підпис (жанри) і кнопка «Відкрити».
class ChatLinkCard extends StatelessWidget {
  const ChatLinkCard({super.key, required this.card, required this.own});

  final Map<String, dynamic> card;
  final bool own;

  static const _icons = {
    'movie': LucideIcons.clapperboard,
    'game': LucideIcons.gamepad2,
    'track': LucideIcons.music2,
    'server': LucideIcons.server,
    'community': LucideIcons.users,
    'family': LucideIcons.users,
    'clan': LucideIcons.shield,
    'profile': LucideIcons.user,
  };

  @override
  Widget build(BuildContext context) {
    final kind = text(card['kind']) ?? '';
    final poster = kind == 'movie' || kind == 'game';
    final image = text(card['image']);
    final tags = [for (final t in (card['tags'] is List ? card['tags'] as List : const [])) '$t'];
    final size = poster ? const Size(62, 88) : const Size(62, 62);
    final fg = own ? Colors.white : ink;
    final href = text(card['href']);
    return Container(
      width: 280,
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: own ? Colors.white.withValues(alpha: 0.12) : Colors.black.withValues(alpha: 0.2),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.white.withValues(alpha: own ? 0.15 : 0.08)),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(kind == 'profile' ? 31 : 12),
          child: SizedBox(
            width: size.width,
            height: size.height,
            child: image != null
                ? Image.network(image, fit: BoxFit.cover, errorBuilder: (_, _, _) => _placeholder(kind))
                : _placeholder(kind),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr(text(card['hint']) ?? ''), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11, color: fg.withValues(alpha: 0.6))),
            Text(text(card['title']) ?? '', maxLines: 2, overflow: TextOverflow.ellipsis, style: body(14, color: fg, weight: FontWeight.w700)),
            if (tags.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Wrap(spacing: 4, runSpacing: 4, children: [
                  for (final tag in tags)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
                      child: Text(tag, style: body(10.5, color: fg.withValues(alpha: 0.85))),
                    ),
                ]),
              ),
            const SizedBox(height: 8),
            GestureDetector(
              onTap: href == null ? null : () => context.push(appPathFor(href)),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(20)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text(tr('Відкрити'), style: body(12, color: Colors.white, weight: FontWeight.w700)),
                  const SizedBox(width: 4),
                  const Icon(LucideIcons.arrowUpRight, size: 14, color: Colors.white),
                ]),
              ),
            ),
          ]),
        ),
      ]),
    );
  }

  Widget _placeholder(String kind) => Container(
        color: accent.withValues(alpha: 0.15),
        alignment: Alignment.center,
        child: Icon(_icons[kind] ?? LucideIcons.compass, color: accent, size: 24),
      );
}

/// Пошук кіно, музики чи гри для картки в чаті (скріпка → «Кіно» / «Музика» / «Гра»).
class ChatCardPicker extends StatefulWidget {
  const ChatCardPicker({super.key, required this.kind, required this.onPick});

  final String kind;
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  State<ChatCardPicker> createState() => _ChatCardPickerState();
}

class _ChatCardPickerState extends State<ChatCardPicker> {
  final query = TextEditingController();
  List<Map<String, dynamic>> cards = [];
  Timer? debounce;
  bool loading = false;

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _search() async {
    final q = query.text.trim();
    if (q.length < 2) return;
    setState(() => loading = true);
    try {
      final data = await AppScope.read(context).session.api.get('/api/v1/messages/cards?kind=${widget.kind}&q=${Uri.encodeQueryComponent(q)}');
      if (mounted && query.text.trim() == q) setState(() => cards = maps(data['cards']));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final label = switch (widget.kind) {
      'movie' => tr('Назва фільму чи серіалу'),
      'track' => tr('Назва пісні чи виконавець'),
      _ => tr('Назва гри'),
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(children: [
        GcField(
          controller: query,
          label: label,
          icon: LucideIcons.search,
          dense: true,
          onChanged: (_) {
            debounce?.cancel();
            debounce = Timer(const Duration(milliseconds: 300), _search);
          },
        ),
        const SizedBox(height: 8),
        Expanded(
          child: cards.isEmpty
              ? QuietEmpty(icon: LucideIcons.search, text: loading ? tr('Шукаємо…') : tr('Почніть вводити назву'))
              : ListView(children: [
                  for (final card in cards)
                    ListTile(
                      contentPadding: const EdgeInsets.symmetric(vertical: 4),
                      onTap: () => widget.onPick(card),
                      leading: ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: SizedBox(
                          width: 40,
                          height: widget.kind == 'track' ? 40 : 56,
                          child: text(card['image']) != null
                              ? Image.network(text(card['image'])!, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox())
                              : Container(color: accent.withValues(alpha: 0.15)),
                        ),
                      ),
                      title: Text(text(card['title']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, weight: FontWeight.w600)),
                      subtitle: Text(tr(text(card['hint']) ?? ''), maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: muted)),
                    ),
                ]),
        ),
      ]),
    );
  }
}
