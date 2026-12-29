import '../core/safe_state.dart';
import '../inline_format.dart';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../i18n.dart';
import '../skeletons.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import '../media_pick.dart';
import '../speak.dart';
import 'dates.dart';

// ───────────────────────── Статті ─────────────────────────

class ArticlesScreen extends StatelessWidget {
  const ArticlesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'articles', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/articles')),
      builder: (d, reload) {
        final list = maps(mapOf(d['articles'])['data']);
        final drafts = maps(d['drafts']);
        Future<void> write() async {
          final done = await context.push<bool>('/articles/new');
          if (done == true) await reload();
        }

        return ScreenScroll(
          onRefresh: reload,
          children: [
            PageTitle(tr('Статті'), subtitle: tr('Огляди, історії й гайди від гравців.')),
            Align(alignment: Alignment.centerLeft, child: PrimaryButton(label: tr('Написати статтю'), icon: LucideIcons.penLine, expand: false, compact: true, onPressed: write)),
            const SizedBox(height: 12),
            if (drafts.isNotEmpty) ...[
              SectionLabel(tr('Мої чернетки')),
              for (final a in drafts) Padding(padding: const EdgeInsets.only(bottom: 10), child: _ArticleTile(article: a, onChanged: reload)),
            ],
            if (list.isEmpty) EmptyState(icon: LucideIcons.bookOpen, title: tr('Статей поки немає'), text: tr('Напишіть першу — огляд гри чи гайд.')),
            for (final a in list) Padding(padding: const EdgeInsets.only(bottom: 10), child: _ArticleTile(article: a, onChanged: reload)),
          ],
        );
      },
    );
  }
}

class _ArticleTile extends StatelessWidget {
  const _ArticleTile({required this.article, required this.onChanged});
  final Map<String, dynamic> article;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) {
    final cover = text(article['cover']);
    return Glass(
      padding: EdgeInsets.zero,
      onTap: () async {
        await context.push('/articles/${article['slug']}');
        await onChanged();
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (cover != null) ClipRRect(borderRadius: const BorderRadius.vertical(top: Radius.circular(AppRadii.card)), child: AspectRatio(aspectRatio: 16 / 8, child: NetImage(cover))),
        Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(article['title']) ?? '', style: body(16, weight: FontWeight.w700)),
            if (text(article['excerpt']) case final e?) Padding(padding: const EdgeInsets.only(top: 4), child: FitText(e, style: body(13.5, color: soft), maxLines: 3)),
            const SizedBox(height: 8),
            Text(
              [
                if (article['is_published'] != true) tr('Чернетка'),
                text(mapOf(article['game'])['name']),
                tr('{n} хв читання', {'n': '${article['reading_minutes'] ?? 1}'}),
                siteDate(article['published_at'], time: false),
              ].whereType<String>().where((s) => s.isNotEmpty).join(' · '),
              style: body(12, color: faint),
            ),
          ]),
        ),
      ]),
    );
  }
}

class ArticleScreen extends StatelessWidget {
  const ArticleScreen({required this.slug, super.key});
  final String slug;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'article', like: SkeletonLike.article,
      load: () => api.get(Api.site('/articles/$slug')),
      builder: (d, reload) {
        final a = mapOf(d['article']);
        final cover = text(a['cover']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            if (cover != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: ClipRRect(borderRadius: BorderRadius.circular(AppRadii.card), child: AspectRatio(aspectRatio: 16 / 9, child: NetImage(cover)))),
            Text(text(a['title']) ?? '', style: display(24)),
            const SizedBox(height: 6),
            Text(
              [text(mapOf(a['author'])['name']), siteDate(a['published_at'], time: false), tr('{n} хв читання', {'n': '${a['reading_minutes'] ?? 1}'})].whereType<String>().where((s) => s.isNotEmpty).join(' · '),
              style: body(12.5, color: faint),
            ),
            if (AppScope.read(context).session.pluginOn('listen_posts'))
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: GhostButton(
                    label: tr('Слухати'),
                    icon: LucideIcons.volume2,
                    expand: false,
                    compact: true,
                    onPressed: () async {
                      final plain = (text(a['html']) ?? '').replaceAll(RegExp(r'<[^>]+>'), ' ').replaceAll(RegExp(r'&[a-z]+;'), ' ');
                      final started = await Speaker.toggle('${text(a['title']) ?? ''}. $plain');
                      if (context.mounted) toast(context, started ? tr('Читаємо вголос. Ще раз «Слухати» — зупинити.') : tr('Озвучення зупинено.'));
                    },
                  ),
                ),
              ),
            if (d['can_edit'] == true)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Wrap(spacing: 8, runSpacing: 8, children: [
                  GhostButton(
                    label: tr('Редагувати'),
                    icon: LucideIcons.pencil,
                    expand: false,
                    compact: true,
                    onPressed: () async {
                      final done = await context.push<bool>('/articles/$slug/edit');
                      if (done == true) await reload();
                    },
                  ),
                  if (d['can_delete'] == true)
                    GhostButton(
                      label: tr('Видалити'),
                      icon: LucideIcons.trash2,
                      color: dangerSoft,
                      expand: false,
                      compact: true,
                      onPressed: () async {
                        if (!await confirm(context, tr('Видалити статтю?'), action: tr('Видалити'), danger: true)) return;
                        if (!context.mounted) return;
                        if (await attempt(context, () => api.delete(Api.site('/articles/$slug'))) && context.mounted) context.pop();
                      },
                    ),
                ]),
              ),
            const SizedBox(height: 16),
            HtmlBlocks(html: text(a['html']) ?? ''),
          ],
        );
      },
    );
  }
}

/// Простий показ HTML статті (абзаци, заголовки, списки, цитати, код, зображення, жирний/курсив, посилання).
class HtmlBlocks extends StatelessWidget {
  const HtmlBlocks({required this.html, super.key});
  final String html;

  static String _decode(String s) => s.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&nbsp;', ' ');

  List<InlineSpan> _inline(String raw, TextStyle base) {
    final spans = <InlineSpan>[];
    final tag = RegExp(r'<(/?)(strong|b|em|i|code|a|u|del|span)\b(?:\s+href="([^"]*)")?[^>]*>|<br\s*/?>|<[^>]+>');
    var bold = 0, italic = 0, code = 0, underline = 0, strike = 0, spoiler = 0;
    String? href;
    var at = 0;
    void push(String t) {
      if (t.isEmpty) return;
      if (spoiler > 0) {
        spans.add(spoilerSpan(_decode(t)));
        return;
      }
      var style = base;
      if (underline > 0) style = style.copyWith(decoration: TextDecoration.underline);
      if (strike > 0) style = style.copyWith(decoration: TextDecoration.lineThrough);
      if (bold > 0) style = style.copyWith(fontWeight: FontWeight.w700);
      if (italic > 0) style = style.copyWith(fontStyle: FontStyle.italic);
      if (code > 0) style = style.copyWith(fontFamily: 'monospace', backgroundColor: fg.withValues(alpha: 0.08));
      if (href != null) style = style.copyWith(color: accent, decoration: TextDecoration.underline);
      spans.add(TextSpan(text: _decode(t), style: style));
    }

    for (final m in tag.allMatches(raw)) {
      push(raw.substring(at, m.start));
      at = m.end;
      final whole = m.group(0)!;
      if (whole.startsWith('<br')) {
        spans.add(const TextSpan(text: '\n'));
        continue;
      }
      final close = m.group(1) == '/';
      switch (m.group(2)) {
        case 'u':
          underline += close ? -1 : 1;
        case 'del':
          strike += close ? -1 : 1;
        case 'span':
          if (whole.contains('gc-spoiler') || (close && spoiler > 0)) spoiler += close ? -1 : 1;
        case 'strong' || 'b':
          bold += close ? -1 : 1;
        case 'em' || 'i':
          italic += close ? -1 : 1;
        case 'code':
          code += close ? -1 : 1;
        case 'a':
          href = close ? null : m.group(3);
      }
    }
    push(raw.substring(at));
    return spans;
  }

  @override
  Widget build(BuildContext context) {
    final blocks = RegExp(r'<(h[1-4]|p|li|blockquote|pre)[^>]*>(.*?)</\1>|<img[^>]*src="([^"]+)"[^>]*>', dotAll: true).allMatches(html);
    final children = <Widget>[];
    for (final m in blocks) {
      if (m.group(3) != null) {
        children.add(Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: ClipRRect(borderRadius: BorderRadius.circular(14), child: NetImage(m.group(3), fit: BoxFit.fitWidth))));
        continue;
      }
      final kind = m.group(1)!;
      final inner = m.group(2)!;
      if (inner.contains('<img')) {
        final src = RegExp(r'src="([^"]+)"').firstMatch(inner)?.group(1);
        if (src != null) children.add(Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: ClipRRect(borderRadius: BorderRadius.circular(14), child: NetImage(src, fit: BoxFit.fitWidth))));
        continue;
      }
      final style = switch (kind) {
        'h1' || 'h2' => display(20),
        'h3' || 'h4' => display(17),
        'pre' => body(13.5).copyWith(fontFamily: 'monospace'),
        _ => body(15.5, color: ink.withValues(alpha: 0.92)).copyWith(height: 1.55),
      };
      Widget line = Text.rich(TextSpan(children: _inline(inner, style)));
      if (kind == 'li') line = Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('•  ', style: style), Expanded(child: line)]);
      if (kind == 'blockquote' || kind == 'pre') {
        line = Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
          child: line,
        );
      }
      children.add(Padding(padding: EdgeInsets.only(top: kind.startsWith('h') ? 14 : 4, bottom: 6), child: line));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children);
  }
}

/// Нова стаття або редагування своєї: назва, анотація, текст (Markdown), обкладинка, «опублікувати».
class ArticleEditScreen extends StatefulWidget {
  const ArticleEditScreen({this.slug, super.key});
  final String? slug;

  @override
  State<ArticleEditScreen> createState() => _ArticleEditScreenState();
}

class _ArticleEditScreenState extends SafeState<ArticleEditScreen> {
  final title = TextEditingController();
  final excerpt = TextEditingController();
  final bodyText = TextEditingController();
  XFile? cover, carouselPoster;
  bool publish = true;
  bool busy = false;
  bool loaded = false;

  bool previewing = false;

  Future<void> _preview() async {
    final source = bodyText.text;
    if (busy || previewing || source.trim().isEmpty) return;
    FocusScope.of(context).unfocus();
    setState(() => previewing = true);
    final Map<String, dynamic> result;
    try {
      result = await AppScope.read(context).session.api.post(Api.site('/articles/preview/render'), {'body': source});
    } catch (error) {
      if (mounted) toast(context, error);
      return;
    } finally {
      if (mounted) setState(() => previewing = false);
    }
    if (!mounted || source != bodyText.text) return;
    await showGcSheet<void>(
      context,
      title: tr('Попередній перегляд'),
      height: MediaQuery.sizeOf(context).height * .8,
      builder: (_) => SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: HtmlBlocks(html: text(result['html']) ?? ''),
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    if (widget.slug == null) {
      loaded = true;
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        try {
          final d = await AppScope.read(context).session.api.get(Api.site('/articles/${widget.slug}/edit'));
          final a = mapOf(d['article']);
          title.text = text(a['title']) ?? '';
          excerpt.text = text(a['excerpt']) ?? '';
          bodyText.text = text(a['body']) ?? '';
          publish = a['is_published'] == true;
        } catch (e) {
          if (mounted) toast(context, e);
        }
        if (mounted) setState(() => loaded = true);
      });
    }
  }

  @override
  void dispose() {
    title.dispose();
    excerpt.dispose();
    bodyText.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    final ok = await attempt(
      context,
      () async => api.upload(
        Api.site(widget.slug == null ? '/articles' : '/articles/${widget.slug}'),
        {'title': title.text.trim(), 'excerpt': excerpt.text.trim(), 'body': bodyText.text, 'publish': publish ? '1' : '0'},
        [
          if (cover != null) await http.MultipartFile.fromPath('cover', cover!.path, filename: cover!.name),
          if (carouselPoster case final poster?) await http.MultipartFile.fromPath('carousel_poster', poster.path, filename: poster.name),
        ],
      ),
      success: publish ? tr('Статтю опубліковано.') : tr('Чернетку збережено.'),
    );
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) context.pop(true);
  }

  /// Завантажити картинку й вставити її Markdown-рядком туди, де стоїть курсор у тексті.
  Future<void> _insertImage() async {
    final picked = await MediaPick.image(imageQuality: 88);
    if (picked == null || !mounted) return;
    final api = AppScope.read(context).session.api;
    String? url;
    await attempt(context, () async {
      final r = await api.upload(Api.site('/articles/images'), {}, [await http.MultipartFile.fromPath('image', picked.path, filename: picked.name)]);
      url = text(r['url']);
      return r;
    });
    final link = url;
    if (link == null || !mounted) return;
    final at = bodyText.selection.isValid ? bodyText.selection.start : bodyText.text.length;
    final line = '\n![]($link)\n';
    bodyText.text = bodyText.text.replaceRange(at, at, line);
    bodyText.selection = TextSelection.collapsed(offset: at + line.length);
  }

  @override
  Widget build(BuildContext context) {
    if (!loaded) return const ScreenSkeleton(id: 'article_edit', like: SkeletonLike.form);
    return ScreenScroll(children: [
      PageTitle(widget.slug == null ? tr('Нова стаття') : tr('Редагування статті'), subtitle: tr('Markdown, HTML і BBCode. ## Заголовок, **жирний**, <i>курсив</i>, [u]підкреслення[/u], ||спойлер||.')),
      Glass(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          GcField(controller: title, label: tr('Назва')),
          const SizedBox(height: 10),
          GcField(controller: excerpt, label: tr('Коротко про що (необов’язково)'), maxLines: 2),
          const SizedBox(height: 10),
          GcField(controller: bodyText, label: tr('Текст статті'), maxLines: 14),
          const SizedBox(height: 10),
          ValueListenableBuilder(
            valueListenable: bodyText,
            builder: (_, value, _) => GhostButton(
              label: tr('Попередній перегляд'),
              icon: LucideIcons.eye,
              compact: true,
              onPressed: busy || previewing || value.text.trim().isEmpty ? null : _preview,
            ),
          ),
          const SizedBox(height: 8),
          GhostButton(label: tr('Картинка в текст'), icon: LucideIcons.imagePlus, compact: true, onPressed: _insertImage),
          const SizedBox(height: 8),
          GhostButton(
            label: cover == null ? tr('Обкладинка') : tr('Обкладинку обрано'),
            icon: LucideIcons.image,
            compact: true,
            onPressed: () async {
              final picked = await MediaPick.image(imageQuality: 88);
              if (picked != null) setState(() => cover = picked);
            },
          ),
          const SizedBox(height: 8),
          GhostButton(
            label: carouselPoster == null ? tr('Постер каруселі · 1320 × 600') : tr('Прибрати постер'),
            icon: carouselPoster == null ? LucideIcons.panelsTopLeft : LucideIcons.x,
            compact: true,
            onPressed: () async {
              final picked = carouselPoster == null ? await MediaPick.image(imageQuality: 90) : null;
              if (mounted) setState(() => carouselPoster = picked);
            },
          ),
          const SizedBox(height: 8),
          Row(children: [Expanded(child: Text(tr('Опублікувати одразу'), style: body(14))), GcSwitch(value: publish, onChanged: (v) => setState(() => publish = v))]),
          const SizedBox(height: 12),
          PrimaryButton(label: publish ? tr('Опублікувати') : tr('Зберегти чернетку'), icon: LucideIcons.check, busy: busy, onPressed: previewing ? null : _save),
        ]),
      ),
    ]);
  }
}
