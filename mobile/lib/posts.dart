import 'inline_format.dart';
import 'ui/flat_glass.dart' show glassMenu, GlassSurface, GlassTextField;
import 'core/widgets/notched_card.dart';
import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';

import 'affiliation_badges.dart';
import 'api.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'player_view.dart';
import 'plus.dart';
import 'shell.dart';
import 'screenshot_editor.dart';
import 'state.dart';
import 'theme.dart';
import 'track_edit.dart';
import 'widgets.dart';
import 'i18n.dart';
import 'language_picker.dart';
import 'skeletons.dart';
import 'media_pick.dart';
import 'speak.dart';

final _visibility = {'public': (LucideIcons.globe, tr('Усім')), 'friends': (LucideIcons.usersRound, tr('Друзям')), 'private': (LucideIcons.lock, tr('Тільки мені'))};

// ───────────────────────── Картка запису ─────────────────────────

class PostCard extends StatefulWidget {
  const PostCard({required this.post, this.onDeleted, this.onChanged, this.expanded = false, this.lobbyPreview = false, super.key});
  final Map<String, dynamic> post;
  final VoidCallback? onDeleted;
  final VoidCallback? onChanged;
  final bool expanded;
  final bool lobbyPreview;

  @override
  State<PostCard> createState() => _PostCardState();
}

class _PostCardState extends State<PostCard> {
  late bool liked = widget.post['liked'] == true;
  late String? reaction = text(widget.post['reaction']) ?? (liked ? 'like' : null);
  late int likes = intOf(widget.post['likes_count']);
  late int comments = intOf(widget.post['comments_count']);
  late bool showComments = widget.expanded || maps(widget.post['comments']).isNotEmpty;
  bool fullText = false;
  // Спойлер прихований, доки людина не торкнеться.
  bool revealed = false;
  bool deleted = false;

  Map<String, dynamic> get post => widget.post;

  /// Реакція як на сайті: та сама — знімає, інша — замінює.
  Future<void> _react(String next) async {
    final api = AppScope.read(context).session.api;
    final previous = reaction;
    final previousLikes = likes;
    final removing = previous == next;
    setState(() {
      reaction = removing ? null : next;
      liked = reaction != null;
      likes += previous == null ? 1 : (removing ? -1 : 0);
    });
    try {
      final result = await api.post('/api/v1/posts/${post['id']}/like', {'reaction': next});
      if (mounted) {
        setState(() {
          reaction = text(result['reaction']);
          liked = result['liked'] == true;
          likes = intOf(result['likes_count'], likes);
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          reaction = previous;
          liked = previous != null;
          likes = previousLikes;
        });
        toast(context, e);
      }
    }
  }

  /// Шторка вибору серії: серії автора, «Нова серія», «Прибрати із серії». 0 — прибрати, null — скасовано.
  Future<int?> _pickSeries() async {
    final api = AppScope.read(context).session.api;
    final current = post['series'] is Map ? intOf(mapOf(post['series'])['id']) : null;
    final title = TextEditingController();
    final result = await showGcSheet<int>(
      context,
      title: tr('Серія записів'),
      subtitle: tr('Записи серії йдуть по порядку — читачі гортають частини.'),
      builder: (sheet) => Remote(id: 'post_series', like: SkeletonLike.fields,
        load: () => api.get(Api.site('/series/mine')),
        builder: (d, _) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final s in maps(d['series'])) _SheetAction(icon: intOf(s['id']) == current ? LucideIcons.circleCheck : LucideIcons.listOrdered, label: '${text(s['title']) ?? ''} · ${s['count']}', onTap: () => Navigator.pop(sheet, intOf(s['id']))),
              if (current != null) _SheetAction(icon: LucideIcons.x, label: tr('Прибрати із серії'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 0)),
              const SizedBox(height: 8),
              GcField(controller: title, label: tr('Нова серія, напр. «Гайд по CS2»')),
              const SizedBox(height: 10),
              PrimaryButton(
                label: tr('Створити й додати'),
                icon: LucideIcons.plus,
                onPressed: () async {
                  if (title.text.trim().length < 3) return toast(sheet, tr('Назва — щонайменше 3 символи.'));
                  try {
                    final r = await api.post(Api.site('/series'), {'title': title.text.trim()});
                    if (sheet.mounted) Navigator.pop(sheet, intOf(mapOf(r['series'])['id']));
                  } catch (e) {
                    if (sheet.mounted) toast(sheet, e);
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
    title.dispose();
    return result;
  }

  void _copyLink() {
    Clipboard.setData(ClipboardData(text: '${Api.root}/posts/${post['id']}'));
    toast(context, tr('Посилання скопійовано.'));
  }

  Future<void> _menu() async {
    final can = mapOf(post['can']);
    final api = AppScope.read(context).session.api;
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _SheetAction(icon: LucideIcons.link, label: tr('Копіювати посилання'), onTap: () => Navigator.pop(sheet, 'link')),
            if (AppScope.read(context).session.pluginOn('listen_posts') && (text(post['body']) ?? '').isNotEmpty)
              _SheetAction(icon: LucideIcons.volume2, label: tr('Слухати'), onTap: () => Navigator.pop(sheet, 'listen')),
            _SheetAction(icon: post['saved'] == true ? LucideIcons.bookmarkCheck : LucideIcons.bookmark, label: post['saved'] == true ? tr('Прибрати зі збереженого') : tr('Зберегти'), onTap: () => Navigator.pop(sheet, 'save')),
            _SheetAction(icon: LucideIcons.clock, label: tr('Прочитати пізніше'), onTap: () => Navigator.pop(sheet, 'later')),
            if (can['edit'] == true) _SheetAction(icon: LucideIcons.pencil, label: tr('Редагувати'), onTap: () => Navigator.pop(sheet, 'edit')),
            if (can['share'] == true) _SheetAction(icon: LucideIcons.share2, label: tr('Поділитися на стіні'), onTap: () => Navigator.pop(sheet, 'share')),
            if (can['quote'] == true) _SheetAction(icon: LucideIcons.quote, label: tr('Цитувати'), onTap: () => Navigator.pop(sheet, 'quote')),
            if (can['hide'] == true) _SheetAction(icon: LucideIcons.eyeOff, label: tr('Не цікаво'), onTap: () => Navigator.pop(sheet, 'hide')),
            if (can['mute'] == true) _SheetAction(icon: post['muted'] == true ? LucideIcons.volume2 : LucideIcons.volumeX, label: post['muted'] == true ? tr('Зняти заглушку') : tr('Заглушити'), onTap: () => Navigator.pop(sheet, 'mute')),
            if (can['series'] == true) _SheetAction(icon: LucideIcons.listOrdered, label: post['series'] is Map ? tr('Змінити серію') : tr('Додати в серію'), onTap: () => Navigator.pop(sheet, 'series')),
            if (can['archive'] == true) _SheetAction(icon: post['archived'] == true ? LucideIcons.archiveRestore : LucideIcons.archive, label: post['archived'] == true ? tr('Повернути на стіну') : tr('В архів'), onTap: () => Navigator.pop(sheet, 'archive')),
            if (can['pin'] == true) _SheetAction(icon: post['is_pinned'] == true ? LucideIcons.pinOff : LucideIcons.pin, label: post['is_pinned'] == true ? tr('Відкріпити') : tr('Закріпити'), onTap: () => Navigator.pop(sheet, 'pin')),
            if (can['slow_mode'] == true) _SheetAction(icon: LucideIcons.timer, label: post['slow_mode'] is Map ? tr('Повільний режим: змінити') : tr('Повільний режим'), onTap: () => Navigator.pop(sheet, 'slow')),
            if (can['delete'] == true) _SheetAction(icon: LucideIcons.trash2, label: tr('Видалити запис'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
          ],
        ),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'link') return _copyLink();
    if (choice == 'listen') {
      final started = await Speaker.toggle(text(post['body']) ?? '');
      if (mounted) toast(context, started ? tr('Читаємо вголос. Ще раз «Слухати» — зупинити.') : tr('Озвучення зупинено.'));
      return;
    }
    if (choice == 'save') {
      try {
        final result = await api.post(Api.site('/saved'), {'kind': 'post', 'id': post['id']});
        if (!mounted) return;
        setState(() => post['saved'] = result['saved'] == true);
        toast(context, post['saved'] == true ? tr('Збережено.') : tr('Прибрано зі збереженого.'));
      } catch (e) {
        if (mounted) toast(context, e);
      }
      return;
    }
    if (choice == 'slow') {
      // Повільний режим коментарів (як на сайті): один коментар на людину раз на N секунд.
      final seconds = await showGcSheet<int>(
        context,
        title: tr('Повільний режим'),
        subtitle: tr('Один коментар від людини раз на вибраний інтервал; діє годину.'),
        builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
          for (final (v, label) in [(0, tr('Вимкнути')), (15, tr('15 секунд')), (30, tr('30 секунд')), (60, tr('1 хвилина')), (120, tr('2 хвилини')), (300, tr('5 хвилин'))])
            _SheetAction(icon: v == 0 ? LucideIcons.timerOff : LucideIcons.timer, label: label, onTap: () => Navigator.pop(sheet, v)),
        ]),
      );
      if (seconds == null || !mounted) return;
      try {
        final r = await api.post(Api.site('/posts/${post['id']}/slow-mode'), {'seconds': seconds});
        if (!mounted) return;
        setState(() => post['slow_mode'] = r['slow_mode']);
        toast(context, seconds == 0 ? tr('Повільний режим вимкнено.') : tr('Повільний режим увімкнено.'));
      } catch (e) {
        if (mounted) toast(context, e);
      }
      return;
    }
    if (choice == 'later') {
      try {
        final result = await api.post(Api.site('/posts/${post['id']}/later'));
        if (mounted) toast(context, result['later'] == true ? tr('Додано до «Прочитати пізніше»') : tr('Прибрано зі списку «Прочитати пізніше»'));
      } catch (e) {
        if (mounted) toast(context, e);
      }
      return;
    }
    if (choice == 'edit') {
      final body = await askText(context, tr('Редагувати запис'), initial: text(post['body']) ?? '', maxLines: 8);
      if (body == null || body.trim().isEmpty || !mounted) return;
      if (await attempt(context, () => api.patch(Api.site('/posts/${post['id']}'), {'body': body.trim()}))) {
        setState(() => post['body'] = body.trim());
        widget.onChanged?.call();
      }
      return;
    }
    if (choice == 'share') {
      await attempt(context, () => api.post(Api.site('/posts/${post['id']}/share')), success: tr('Запис опубліковано на вашій стіні.'));
      return;
    }
    if (choice == 'quote') {
      final body = await askText(context, tr('Цитувати'), hint: tr('Ваш коментар до цитати…'), action: tr('Опублікувати'), maxLines: 5);
      if (body == null || body.trim().isEmpty || !mounted) return;
      await attempt(context, () => api.post(Api.site('/posts/${post['id']}/quote'), {'body': body.trim()}), success: tr('Цитату опубліковано.'));
      return;
    }
    if (choice == 'hide') {
      if (await attempt(context, () => api.post(Api.site('/posts/${post['id']}/hide')), success: tr('Більше не покажемо цей запис.'))) {
        setState(() => deleted = true);
        widget.onDeleted?.call();
      }
      return;
    }
    if (choice == 'mute') {
      final wasMuted = post['muted'] == true;
      if (await attempt(context, () => api.post(Api.site('/posts/${post['id']}/mute')), success: wasMuted ? tr('Заглушку знято.') : tr('Записи автора більше не з’являтимуться в стрічці.'))) {
        setState(() => post['muted'] = !wasMuted);
        widget.onChanged?.call();
      }
      return;
    }
    if (choice == 'series') {
      final picked = await _pickSeries();
      if (picked == null || !mounted) return;
      final seriesId = picked == 0 ? null : picked;
      if (await attempt(context, () => api.post(Api.site('/posts/${post['id']}/series'), {'series_id': seriesId}), success: seriesId == null ? tr('Запис прибрано із серії.') : tr('Запис додано в серію.'))) {
        widget.onChanged?.call();
      }
      return;
    }
    if (choice == 'archive') {
      final wasArchived = post['archived'] == true;
      if (await attempt(context, () => api.post(Api.site('/posts/${post['id']}/archive')))) {
        if (!mounted) return;
        toast(context, wasArchived ? tr('Запис повернуто на стіну.') : tr('Запис перенесено в архів — його бачите лише ви.'));
        // Зі стіни й стрічки запис зникає одразу, як після видалення.
        if (!wasArchived) {
          setState(() => deleted = true);
          widget.onDeleted?.call();
        } else {
          widget.onChanged?.call();
        }
      }
      return;
    }
    if (choice == 'pin') {
      if (await attempt(context, () => api.post(Api.site('/posts/${post['id']}/pin')))) {
        setState(() => post['is_pinned'] = post['is_pinned'] != true);
        widget.onChanged?.call();
      }
      return;
    }
    if (choice == 'delete') {
      if (!await confirm(context, tr('Видалити запис?'), action: tr('Видалити'), danger: true)) return;
      if (!mounted) return;
      if (await attempt(context, () => api.delete('/api/v1/posts/${post['id']}'))) {
        setState(() => deleted = true);
        widget.onDeleted?.call();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (deleted) return SizedBox.shrink();
    final author = mapOf(post['author']);
    final publisher = post['publisher'] is Map ? mapOf(post['publisher']) : null;
    final wall = post['wall'] is Map ? mapOf(post['wall']) : null;
    final who = publisher ?? author;
    final name = text(who['name']) ?? 'GameCon';
    final session = AppScope.read(context).session;
    final bodyText = maskProfanity(text(post['body']) ?? '', text(session.me?['profanity_mask']));
    final badge = post['badge'] is Map ? mapOf(post['badge']) : null;
    // Роль автора в сім'ї («Лідер STARK») і сервер під ім'ям — як на сайті.
    final tag = post['tag'] is Map ? mapOf(post['tag']) : null;
    final lang = text(post['lang']);
    final long = bodyText.length > 420 && !fullText && !widget.expanded;
    // «Списку друзів» показуємо лише значком: обрати список у застосунку можна після оновлення.
    final vis = text(post['visibility']) == 'list' ? (LucideIcons.listChecks, tr('Списку друзів')) : _visibility[text(post['visibility']) ?? 'public'] ?? _visibility['public']!;
    final images = maps(post['attachments']).where((a) => absolute(a['url']) != null).toList();
    final music = post['music'] is Map ? mapOf(post['music']) : null;
    final views = intOf(post['views_count']);
    final commentsEnabled = post['comments_enabled'] != false;

    void openWho() {
      final href = text(who['href']);
      if (href != null) {
        context.push(appPathFor(href));
      } else if (text(author['username']) != null) {
        context.push('/u/${author['username']}');
      }
    }

    return Padding(
      padding: EdgeInsets.only(bottom: 12),
      // Допис — цільна картка (NotchedCard): автор на рівні мітки «Допис», одна фігура без шва.
      child: NotchedCard(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 14),
        radius: 20,
        headerGap: 0,
        badge: NotchBadge(tr('Допис')),
        title: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                GestureDetector(
                  onTap: openWho,
                  child: Avatar(url: text(who['avatar_url']), name: name, size: 44, online: publisher == null && author['is_online'] == true, square: publisher != null, frame: publisher == null ? avatarFrameOf(author) : null),
                ),
                SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 4,
                        children: [
                          GestureDetector(
                            onTap: openWho,
                            child: PlusName(
                              name,
                              plus: publisher == null ? nameMarkOf(author) : null,
                              style: body(15, weight: FontWeight.w700),
                              maxLines: null,
                            ),
                          ),
                          if (who['is_verified'] == true) Icon(LucideIcons.badgeCheck, size: 15, color: primary),
                          // Команда GameCon (адміністратор чи модератор).
                          if (publisher == null && (author['staff'] == 'admin' || author['staff'] == 'moderator'))
                            Tooltip(message: author['staff'] == 'admin' ? tr('Адміністрація GameCon') : tr('Модератор GameCon'), child: const Icon(LucideIcons.shieldCheck, size: 15, color: Color(0xFF38BDF8))),
                          if (publisher == null && PlusMark.of(author) != null) PlusBadge(size: 15),
                          if (publisher == null) SeasonBadge(user: author),
                          if (badge != null) RoleBadge(title: text(badge['title']) ?? '', color: text(badge['color'])),
                          // Логотипи сім'ї, клану, сервера й гри (дотик — відомості).
                          if (publisher == null) AffiliationBadges(user: author),
                          if (wall != null) ...[
                            Icon(LucideIcons.chevronRight, size: 16, color: faint),
                            GestureDetector(
                              onTap: () => context.push(appPathFor(text(wall['href']))),
                              child: Text(
                                text(wall['name']) ?? '',
                                style: body(15, color: soft, weight: FontWeight.w600),
                              ),
                            ),
                          ],
                        ],
                      ),
                      SizedBox(height: 4),
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 6,
                        runSpacing: 4,
                        children: [
                          GestureDetector(
                            onTap: () => context.push('/posts/${post['id']}'),
                            child: Text(ago(post['created_at']), style: body(12, color: muted)),
                          ),
                          Icon(vis.$1, size: 13, color: muted),
                          if (tag != null)
                            GestureDetector(
                              onTap: () => context.push(appPathFor(text(tag['href']))),
                              child: Pill(label: '#${tag['name']}', color: soft),
                            ),
                          if (post['pending'] == true) Pill(label: tr('На перевірці'), icon: LucideIcons.clock, color: Color(0xFFF5B342)),
                          if (post['is_pinned'] == true) Pill(label: tr('Закріплено'), icon: LucideIcons.pin, color: Color(0xFF9FB6FF)),
                          if (post['series'] is Map)
                            GestureDetector(
                              onTap: () => context.push('/series/${mapOf(post['series'])['id']}'),
                              child: Pill(label: tr('{title} · частина {position} з {count}', {'title': text(mapOf(post['series'])['title']) ?? '', 'position': '${mapOf(post['series'])['position']}', 'count': '${mapOf(post['series'])['count']}'}), icon: LucideIcons.listOrdered, color: AppColors.accentCyan),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                IconButton(tooltip: tr('Дії з дописом'), 
                  onPressed: _menu,
                  icon: Icon(LucideIcons.ellipsis, color: muted),
                  visualDensity: VisualDensity.compact,
                ),
              ],
            ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (bodyText.isNotEmpty && lang != null && lang != I18n.locale.split('-').first)
              Padding(
                padding: EdgeInsets.only(top: 10),
                child: Text(tr('Оригінал: {language}', {'language': languageName(lang)}), style: body(11.5, color: faint)),
              ),
            if (post['spoiler'] == true && !revealed)
              Padding(
                padding: EdgeInsets.only(top: 12),
                child: ArcticPressable(
                  onTap: () => setState(() => revealed = true),
                  child: Container(
                    width: double.infinity,
                    padding: EdgeInsets.symmetric(vertical: 22, horizontal: 14),
                    decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
                    child: Column(
                      children: [
                        Icon(LucideIcons.eyeOff, color: muted),
                        SizedBox(height: 6),
                        Text(
                          tr('Спойлер — торкніться, щоб показати'),
                          textAlign: TextAlign.center,
                          style: body(13.5, color: soft, weight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            if (post['spoiler'] != true || revealed) ...[
              if (bodyText.isNotEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: Translatable(
                    api: AppScope.read(context).session.api,
                    type: 'post',
                    id: intOf(post['id']),
                    original: bodyText,
                    builder: (context, shownText) => GestureDetector(
                      onTap: long ? () => setState(() => fullText = true) : null,
                      child: Text.rich(
                        TextSpan(
                          children: [
                            ...formattedSpans(long && shownText.length > 420 ? '${shownText.substring(0, 420).trimRight()}… ' : shownText, plain: (part) => _hashtags(context, part)),
                            if (long)
                              TextSpan(
                                text: tr('Показати повністю'),
                                style: body(15, color: Color(0xFF9AA8FF), weight: FontWeight.w600),
                              ),
                          ],
                        ),
                        style: body(15, color: ink.withValues(alpha: 0.92)).copyWith(height: 1.5),
                      ),
                    ),
                  ),
                ),
              if (post['shared'] is Map) _SharedCard(shared: mapOf(post['shared']), ownText: bodyText),
              if (images.isNotEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: MediaGrid(items: images, preview: widget.lobbyPreview),
                ),
              if (music != null)
                Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: MusicAttachment(track: music),
                ),
              if (post['card'] is Map && post['card']['kind'] != 'movie')
                Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: _PostCardLink(card: mapOf(post['card'])),
                ),
              if (post['poll'] is Map)
                Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: _PollBox(postId: intOf(post['id']), poll: mapOf(post['poll'])),
                ),
              if (text(post['sticker']) case final emoji?)
                Padding(
                  padding: EdgeInsets.only(top: 10),
                  child: Text(emoji, style: TextStyle(fontSize: 64)),
                ),
            ],
            if (post['locked'] == true)
              Padding(
                padding: EdgeInsets.only(top: 12),
                child: _LockedNotice(author: text(author['name']) ?? ''),
              ),
            if (post['subscribers_only'] == true && post['locked'] != true)
              Padding(
                padding: EdgeInsets.only(top: 10),
                child: Pill(label: tr('Для підписників'), icon: LucideIcons.lock),
              ),
            SizedBox(height: 14),
            Row(
              children: [
                ReactionButton(reaction: reaction, count: likes, onPick: _react),
                SizedBox(width: 8),
                _ActionPill(icon: LucideIcons.messageCircle, label: comments > 0 ? compact(comments) : null, onTap: commentsEnabled ? () => setState(() => showComments = true) : null),
                SizedBox(width: 8),
                _ActionPill(icon: LucideIcons.link, onTap: _copyLink),
                Spacer(),
                if (views > 0) ...[Icon(LucideIcons.eye, size: 16, color: faint), SizedBox(width: 4), Text(compact(views), style: body(12, color: faint))],
              ],
            ),
            if (showComments)
              Padding(
                padding: EdgeInsets.only(top: 12),
                child: CommentsThread(endpoint: '/api/v1/posts/${post['id']}/comments', initial: maps(post['comments']), total: comments, canComment: mapOf(post['can'])['comment'] != false && commentsEnabled, onCount: (value) => setState(() => comments = value)),
              ),
          ],
        ),
      ),
    );
  }
}

class _ActionPill extends StatelessWidget {
  const _ActionPill({required this.icon, required this.onTap, this.label});
  final IconData icon;
  final VoidCallback? onTap;
  final String? label;

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: onTap == null ? 0.4 : 1,
      child: Material(
        color: fg.withValues(alpha: 0.045),
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(20),
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 18, color: soft.withValues(alpha: 0.7)),
                if (label != null) ...[
                  SizedBox(width: 6),
                  Text(
                    label!,
                    style: body(13.5, color: soft.withValues(alpha: 0.75), weight: FontWeight.w600),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SheetAction extends StatelessWidget {
  _SheetAction({required this.icon, required this.label, required this.onTap, Color? color}) : color = color ?? ink;
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color color;

  @override
  Widget build(BuildContext context) {
    // Скляна шторка малює фон DecoratedBox-ом без Material: ListTile інакше свариться, що сплеск не видно.
    return Material(
      type: MaterialType.transparency,
      child: ListTile(
        leading: Icon(icon, color: color == ink ? muted : color),
        title: Text(
          label,
          style: body(15, color: color, weight: FontWeight.w500),
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        onTap: onTap,
      ),
    );
  }
}

/// Пункт у шторці дій (використовується різними екранами).
class SheetAction extends _SheetAction {
  // ignore: use_key_in_widget_constructors
  SheetAction({required super.icon, required super.label, required super.onTap, super.color});
}

// ───────────────────────── Вкладення ─────────────────────────

bool _isVideoName(String name) => RegExp(r'\.(mp4|webm|mov|m4v|3gp)$', caseSensitive: false).hasMatch(name);

/// Медіа поста як `MediaGrid` сайту: 1 — на всю ширину, 2 — поруч, 3 — мозаїка, 4–10 — карусель-альбом.
class MediaGrid extends StatelessWidget {
  const MediaGrid({required this.items, this.preview = false, super.key});
  final bool preview;
  final List<Map<String, dynamic>> items;

  static bool isVideo(Map<String, dynamic> item) => item['type'] == 'video';

  void _open(BuildContext context, int index) {
    final item = items[index];
    if (isVideo(item)) {
      Navigator.of(context).push(
        MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => PostVideoView(url: absolute(item['url'])!)),
      );
      return;
    }
    // Переглядач гортає лише фото; відео відкриваються окремо.
    final photos = [for (final i in items) if (!isVideo(i)) i];
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (_) => PhotoViewer(urls: [for (final p in photos) absolute(p['url'])!], initial: photos.indexOf(item)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (items.length > 3) return _MediaCarousel(items: items, onOpen: (i) => _open(context, i));
    final shown = items.take(4).toList();
    Widget tile(int i, {double? height}) => TapLabel(tr('Відкрити фото {n}', {'n': i + 1}), child: GestureDetector(
      onTap: () => _open(context, i),
      child: MediaThumb(item: shown[i], height: height),
    ));
    if (preview && shown.length == 1 && !isVideo(shown.first)) {
      final width = intOf(shown.first['width']);
      final height = intOf(shown.first['height']);
      return Center(
        child: FractionallySizedBox(
          widthFactor: .5,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: AspectRatio(
              aspectRatio: width > 0 && height > 0 ? width / height : 4 / 3,
              child: TapLabel(tr('Відкрити фото'), child: GestureDetector(
                onTap: () => _open(context, 0),
                child: NetImage(text(shown.first['url']), fit: BoxFit.contain),
              )),
            ),
          ),
        ),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: switch (shown.length) {
        1 => () {
          final w = intOf(shown[0]['width']);
          final h = intOf(shown[0]['height']);
          final ratio = w > 0 && h > 0 ? (w / h).clamp(0.75, 1.9) : 4 / 3;
          return AspectRatio(aspectRatio: ratio.toDouble(), child: tile(0));
        }(),
        2 => SizedBox(
          height: 220,
          child: Row(
            children: [
              Expanded(child: tile(0, height: 220)),
              const SizedBox(width: 3),
              Expanded(child: tile(1, height: 220)),
            ],
          ),
        ),
        3 => SizedBox(
          height: 260,
          child: Row(
            children: [
              Expanded(flex: 2, child: tile(0, height: 260)),
              const SizedBox(width: 3),
              Expanded(
                child: Column(
                  children: [
                    Expanded(child: tile(1)),
                    const SizedBox(height: 3),
                    Expanded(child: tile(2)),
                  ],
                ),
              ),
            ],
          ),
        ),
        _ => const SizedBox.shrink(),
      },
    );
  }
}

/// Прев’ю вкладення: фото або темна плитка відео з кнопкою «відтворити».
class MediaThumb extends StatelessWidget {
  const MediaThumb({required this.item, this.height, super.key});
  final Map<String, dynamic> item;
  final double? height;

  @override
  Widget build(BuildContext context) {
    if (!MediaGrid.isVideo(item)) return NetImage(text(item['url']), height: height, width: double.infinity);
    return Container(
      height: height,
      width: double.infinity,
      color: Colors.black,
      alignment: Alignment.center,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: const BoxDecoration(color: Colors.white24, shape: BoxShape.circle),
        child: const Icon(LucideIcons.play, color: Colors.white),
      ),
    );
  }
}

/// Карусель альбому: гортається пальцем, лічильник угорі й крапки знизу — як на сайті.
class _MediaCarousel extends StatefulWidget {
  const _MediaCarousel({required this.items, required this.onOpen});
  final List<Map<String, dynamic>> items;
  final void Function(int index) onOpen;

  @override
  State<_MediaCarousel> createState() => _MediaCarouselState();
}

class _MediaCarouselState extends State<_MediaCarousel> {
  int current = 0;

  @override
  Widget build(BuildContext context) {
    final items = widget.items;
    return Column(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(18),
          child: AspectRatio(
            aspectRatio: 4 / 3,
            child: Stack(
              children: [
                PageView.builder(
                  itemCount: items.length,
                  onPageChanged: (i) => setState(() => current = i),
                  itemBuilder: (_, i) => TapLabel(tr('Відкрити фото {n}', {'n': i + 1}), child: GestureDetector(
                    onTap: () => widget.onOpen(i),
                    child: MediaThumb(item: items[i], height: double.infinity),
                  )),
                ),
                Positioned(
                  top: 10,
                  right: 10,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(99)),
                    child: Text('${current + 1} / ${items.length}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < items.length; i++)
              AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                margin: const EdgeInsets.symmetric(horizontal: 3),
                height: 6,
                width: i == current ? 16 : 6,
                decoration: BoxDecoration(
                  color: i == current ? Theme.of(context).colorScheme.primary : Colors.white24,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// Відео з поста на весь екран: торкання — пауза/відтворення.
class PostVideoView extends StatefulWidget {
  const PostVideoView({required this.url, super.key});
  final String url;

  @override
  State<PostVideoView> createState() => _PostVideoViewState();
}

class _PostVideoViewState extends State<PostVideoView> {
  late final VideoPlayerController controller = VideoPlayerController.networkUrl(Uri.parse(widget.url));

  @override
  void initState() {
    super.initState();
    controller.initialize().then((_) {
      if (!mounted) return;
      setState(() {});
      controller.play();
    });
    controller.addListener(_tick);
  }

  void _tick() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    controller.removeListener(_tick);
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ready = controller.value.isInitialized;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white),
      body: TapLabel(controller.value.isPlaying ? tr('Пауза') : tr('Відтворити'), child: GestureDetector(
        onTap: () => controller.value.isPlaying ? controller.pause() : controller.play(),
        child: Center(
          child: !ready
              ? const CircularProgressIndicator()
              : Stack(
                  alignment: Alignment.center,
                  children: [
                    AspectRatio(aspectRatio: controller.value.aspectRatio, child: VideoPlayer(controller)),
                    if (!controller.value.isPlaying) const Icon(LucideIcons.play, color: Colors.white, size: 56),
                    Positioned(left: 0, right: 0, bottom: 0, child: VideoProgressIndicator(controller, allowScrubbing: true)),
                  ],
                ),
        ),
      )),
    );
  }
}

class PhotoViewer extends StatefulWidget {
  const PhotoViewer({required this.urls, this.initial = 0, this.captions, super.key});
  final List<String> urls;
  final int initial;
  final List<String?>? captions;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  late final controller = PageController(initialPage: widget.initial);
  late int index = widget.initial;

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final caption = widget.captions != null && index < widget.captions!.length ? widget.captions![index] : null;
    return Scaffold(
      backgroundColor: Colors.black,
      extendBodyBehindAppBar: true,
      appBar: ArcticGlassAppBar(title: tr('{v} з {v2}', {'v': index + 1, 'v2': widget.urls.length})),
      body: Stack(
        children: [
          PageView.builder(
            controller: controller,
            itemCount: widget.urls.length,
            onPageChanged: (value) => setState(() => index = value),
            itemBuilder: (_, i) => InteractiveViewer(
              maxScale: 4,
              child: Center(child: NetImage(widget.urls[i], fit: BoxFit.contain)),
            ),
          ),
          if (caption != null && caption.isNotEmpty)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 24, 16, 28),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Colors.black87]),
                ),
                child: Text(caption, style: body(14)),
              ),
            ),
        ],
      ),
    );
  }
}

/// Трек у записі: локальний грає в програвачі застосунку, Spotify відкривається в Spotify.
class MusicAttachment extends StatelessWidget {
  const MusicAttachment({required this.track, this.list, this.onRemove, super.key});
  final Map<String, dynamic> track;
  final List<Map<String, dynamic>>? list;
  final VoidCallback? onRemove;

  bool get spotify => text(track['source']) == 'spotify';

  Future<void> _play(BuildContext context) async {
    if (spotify) {
      final link = text(track['url']) ?? text(track['external_url']) ?? 'https://open.spotify.com/track/${track['id']}';
      await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication);
      return;
    }
    final player = AppScope.read(context).player;
    final items = list ?? [track];
    await player.playList(items, items.indexWhere((t) => '${t['id']}' == '${track['id']}').clamp(0, items.length - 1));
  }

  @override
  Widget build(BuildContext context) {
    final player = AppScope.of(context).player;
    return ListenableBuilder(
      listenable: player,
      builder: (context, _) {
        final current = !spotify && player.isCurrent(track['id']);
        final playing = current && player.playing;
        return Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: current ? primary.withValues(alpha: 0.1) : fg.withValues(alpha: 0.04),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              GestureDetector(
                onTap: () => _play(context),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    TrackCover(url: absolute(track['cover_url']), seed: track['id'] ?? track['title'] ?? '', size: 48, radius: 12),
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(12)),
                      child: Icon(playing ? LucideIcons.pause : LucideIcons.play, color: Colors.white),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    FitText(text(track['title']) ?? tr('Трек'), style: body(14.5, weight: FontWeight.w700)),
                    FitText(artistOf(track['artist']), style: body(12.5, color: muted)),
                  ],
                ),
              ),
              if (spotify) const Padding(padding: EdgeInsets.only(right: 6), child: SpotifyMark(size: 18)),
              if (!spotify && intOf(track['duration']) > 0) Text(duration(track['duration']), style: body(12, color: muted)),
              if (onRemove != null)
                IconButton(tooltip: tr('Прибрати'), 
                  onPressed: onRemove,
                  icon: NeonIcon(LucideIcons.x, color: muted, size: 20),
                ),
            ],
          ),
        );
      },
    );
  }
}

class SpotifyMark extends StatelessWidget {
  const SpotifyMark({this.size = 20, super.key});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(color: Color(0xFF1ED760), shape: BoxShape.circle),
      child: Icon(LucideIcons.audioLines, size: size * 0.66, color: Colors.black),
    );
  }
}

class MovieAttachment extends StatelessWidget {
  const MovieAttachment({required this.movie, super.key});
  final Map<String, dynamic> movie;

  @override
  Widget build(BuildContext context) {
    return Glass(
      padding: const EdgeInsets.all(10),
      radius: 18,
      onTap: () {
        final slug = text(movie['slug']);
        if (slug != null) context.push('/cinema/$slug');
      },
      child: Row(
        children: [
          SizedBox(width: 56, height: 80, child: NetImage(text(movie['poster']), radius: 10)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                FitText(text(movie['title']) ?? '', style: body(15, weight: FontWeight.w700), maxLines: 2),
                const SizedBox(height: 4),
                Text([movie['year'], text(movie['type_label'])].whereType<Object>().join(' · '), style: body(12.5, color: muted)),
              ],
            ),
          ),
          Icon(LucideIcons.circlePlay, color: primary, size: 30),
        ],
      ),
    );
  }
}

// ───────────────────────── Коментарі ─────────────────────────

class CommentsThread extends StatefulWidget {
  const CommentsThread({required this.endpoint, required this.initial, required this.total, required this.canComment, required this.onCount, this.deletePath, this.likePath, super.key});

  /// GET/POST коментарів (`/api/v1/posts/1/comments`, `/api/v1/site/photos/3/comments`).
  final String endpoint;
  final List<Map<String, dynamic>> initial;
  final int total;
  final bool canComment;
  final ValueChanged<int> onCount;
  final String Function(dynamic id)? deletePath;
  final String Function(dynamic id)? likePath;

  @override
  State<CommentsThread> createState() => _CommentsThreadState();
}

class _CommentsThreadState extends State<CommentsThread> {
  late List<Map<String, dynamic>> comments = [...widget.initial];
  late bool loadedAll = widget.initial.length >= widget.total;
  final input = TextEditingController();
  final focus = FocusNode();
  Map<String, dynamic>? replyTo;
  bool sending = false;

  @override
  void initState() {
    super.initState();
    if (comments.isEmpty && widget.total > 0) _loadAll();
  }

  @override
  void dispose() {
    input.dispose();
    focus.dispose();
    super.dispose();
  }

  Api get api => AppScope.read(context).session.api;

  Future<void> _loadAll() async {
    try {
      final data = await api.get(widget.endpoint);
      if (mounted) {
        setState(() {
          comments = maps(data['comments']);
          loadedAll = true;
        });
      }
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _send() async {
    final value = input.text.trim();
    if (value.isEmpty || sending) return;
    setState(() => sending = true);
    try {
      final data = await api.post(widget.endpoint, {'body': value, 'parent_id': replyTo?['id']});
      if (data['comment'] is Map) comments.add(mapOf(data['comment']));
      widget.onCount(intOf(data['comments_count'], comments.length));
      input.clear();
      replyTo = null;
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> _remove(Map<String, dynamic> comment) async {
    if (!await confirm(context, tr('Видалити коментар?'), action: tr('Видалити'), danger: true)) return;
    try {
      final path = widget.deletePath?.call(comment['id']) ?? Api.site('/comments/${comment['id']}');
      final data = await api.delete(path);
      setState(() => comments.removeWhere((c) => '${c['id']}' == '${comment['id']}' || '${c['parent_id']}' == '${comment['id']}'));
      widget.onCount(intOf(data['comments_count'], comments.length));
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> _like(Map<String, dynamic> comment) async {
    final was = comment['liked'] == true;
    setState(() {
      comment['liked'] = !was;
      comment['likes_count'] = intOf(comment['likes_count']) + (was ? -1 : 1);
    });
    try {
      final path = widget.likePath?.call(comment['id']) ?? Api.site('/comments/${comment['id']}/like');
      final data = await api.post(path);
      if (!mounted) return;
      setState(() {
        comment['liked'] = data['liked'] == true;
        comment['likes_count'] = intOf(data['likes_count'], intOf(comment['likes_count']));
      });
    } catch (e) {
      // Оптимістичний лайк: сервер не прийняв — повертаємо як було й кажемо чому.
      if (!mounted) return;
      setState(() {
        comment['liked'] = was;
        comment['likes_count'] = intOf(comment['likes_count']) + (was ? 1 : -1);
      });
      toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = AppScope.of(context).session.me ?? {};
    final byId = {for (final c in comments) '${c['id']}': c};
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Divider(height: 1, color: line),
        const SizedBox(height: 10),
        if (!loadedAll && widget.total > comments.length)
          TextButton(
            onPressed: _loadAll,
            child: Text(
              tr('Показати всі {total} {v}', {'total': widget.total, 'v': plural(widget.total, 'коментар', 'коментарі', 'коментарів')}),
              style: body(13, color: const Color(0xFF9AA8FF), weight: FontWeight.w600),
            ),
          ),
        for (final comment in comments) _comment(comment, byId[text(comment['parent_id']) ?? '']),
        if (widget.canComment) ...[
          if (replyTo != null)
            Padding(
              padding: const EdgeInsets.only(left: 44, bottom: 4),
              child: Row(
                children: [
                  Icon(LucideIcons.cornerDownRight, size: 14, color: muted),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(tr('Відповідь {v}', {'v': text(mapOf(replyTo!['user'])['first_name']) ?? ''}), style: body(12, color: muted)),
                  ),
                  TapLabel(tr('Скасувати'), child: GestureDetector(
                    onTap: () => setState(() => replyTo = null),
                    child: Icon(LucideIcons.x, size: 16, color: muted),
                  )),
                ],
              ),
            ),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 34),
              const SizedBox(width: 10),
              Expanded(
                child: GlassTextField(child: TextField(
                  controller: input,
                  focusNode: focus,
                  minLines: 1,
                  maxLines: 5,
                  style: body(16),
                  decoration: InputDecoration(
                    hintText: tr('Написати коментар…'),
                    hintStyle: body(14.5, color: faint),
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),

                  ),
                )),
              ),
              const SizedBox(width: 6),
              RoundIcon(icon: LucideIcons.send, onTap: sending ? null : _send, filled: true, size: 40),
            ],
          ),
        ],
      ],
    );
  }

  Widget _comment(Map<String, dynamic> comment, Map<String, dynamic>? parent) {
    final user = mapOf(comment['user']);
    final name = text(user['name']) ?? tr('Гравець');
    return Padding(
      padding: EdgeInsets.only(bottom: 10, left: comment['parent_id'] != null ? 36 : 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          GestureDetector(
            onTap: () => context.push('/u/${user['username']}'),
            child: Avatar(url: text(user['avatar_url']), name: name, size: 32),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
                  decoration: BoxDecoration(
                    color: fg.withValues(alpha: 0.045),
                    borderRadius: const BorderRadius.only(topLeft: Radius.circular(6), topRight: Radius.circular(18), bottomLeft: Radius.circular(18), bottomRight: Radius.circular(18)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 4, children: [Text(name, style: body(13, weight: FontWeight.w700)), AffiliationBadges(user: user, size: 15)]),
                      const SizedBox(height: 2),
                      Translatable(
                        api: AppScope.read(context).session.api,
                        type: 'comment',
                        id: intOf(comment['id']),
                        original: maskProfanity(text(comment['body']) ?? '', text(AppScope.read(context).session.me?['profanity_mask'])),
                        builder: (context, shownText) => Text.rich(
                          TextSpan(
                            children: [
                              if (parent != null)
                                TextSpan(
                                  text: '${text(mapOf(parent['user'])['first_name']) ?? ''}, ',
                                  style: body(14, color: const Color(0xFF9AA8FF)),
                                ),
                              ...formattedSpans(shownText),
                            ],
                          ),
                          style: body(14, color: ink.withValues(alpha: 0.88)).copyWith(height: 1.35),
                        ),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 8, top: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Wrap(
                          spacing: 12,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(ago(comment['created_at']), style: body(11.5, color: faint)),
                            if (widget.canComment)
                              GestureDetector(
                                onTap: () {
                                  setState(() => replyTo = comment);
                                  focus.requestFocus();
                                },
                                child: Text(tr('Відповісти'), style: body(11.5, color: muted, weight: FontWeight.w600)),
                              ),
                            if (comment['can_thank'] == true)
                              ThanksButton(
                                key: ValueKey('thanks-${comment['id']}'),
                                kind: 'comment',
                                id: intOf(comment['id']),
                                thanked: comment['thanked'] == true,
                                compact: true,
                                onChanged: (thanked, _) => setState(() => comment['thanked'] = thanked),
                              ),
                            if (comment['can_delete'] == true)
                              TapLabel(tr('Видалити'), child: GestureDetector(
                                onTap: () => _remove(comment),
                                child: Icon(LucideIcons.trash2, size: 15, color: faint),
                              )),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onTap: () => _like(comment),
                        child: Row(
                          children: [
                            Icon(comment['liked'] == true ? LucideIcons.heart600 : LucideIcons.heart, size: 15, color: comment['liked'] == true ? const Color(0xFFFB7185) : faint),
                            if (intOf(comment['likes_count']) > 0) ...[const SizedBox(width: 3), Text(compact(comment['likes_count']), style: body(11.5, color: muted))],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ───────────────────────── Редактор запису ─────────────────────────

/// «Що нового, Tonny?» — як PostComposer сайту: текст, фото, музика, видимість, стіна друга або спільноти.
class Composer extends StatefulWidget {
  final bool compact;
  const Composer({this.compact = false, this.wall, this.wallName, this.community, this.communityName, this.canPostAsCommunity = false, this.communityAvatar, this.initialImages = const [], required this.onPosted, super.key});

  /// Фото, з якими композер відкривається (ярлик «Камера в пост»).
  final List<XFile> initialImages;

  /// Стіна друга (username) — пишемо йому на стіну.
  final String? wall;
  final String? wallName;

  /// Спільнота (slug) — запис у стрічку спільноти.
  final String? community;
  final String? communityName;
  final String? communityAvatar;
  final bool canPostAsCommunity;
  final VoidCallback onPosted;

  @override
  State<Composer> createState() => _ComposerState();
}

class _ComposerState extends State<Composer> {
  final input = TextEditingController();
  XFile? carouselPoster;
  late final images = <XFile>[...widget.initialImages];
  Map<String, dynamic>? track;
  Map<String, dynamic>? gif;
  Map<String, dynamic>? card;
  String? sticker;
  // Опитування: питання, 2–4 варіанти, анонімне чи відкрите.
  TextEditingController? pollQuestion;
  final pollOptions = <TextEditingController>[];
  final pollImages = <TextEditingController, XFile>{};
  bool pollAnonymous = true;
  bool spoiler = false;
  bool subscribersOnly = false;
  DateTime? publishAt;
  String visibility = 'public';
  late bool asCommunity = widget.canPostAsCommunity;
  bool busy = false;
  bool focused = false;
  bool tools = false;
  bool emoji = false;

  /// Вставити емодзі в місце курсора.
  void _insertEmoji(String value) {
    final sel = input.selection;
    final at = sel.isValid ? sel.start : input.text.length;
    final end = sel.isValid ? sel.end : input.text.length;
    final next = input.text.replaceRange(at, end, value);
    setState(() {
      input.value = TextEditingValue(
        text: next,
        selection: TextSelection.collapsed(offset: at + value.length),
      );
    });
  }

  @override
  void dispose() {
    input.dispose();
    _clearPoll();
    super.dispose();
  }

  bool get _hasPoll => pollQuestion != null && pollQuestion!.text.trim().isNotEmpty && pollOptions.where((o) => o.text.trim().isNotEmpty).length >= 2;

  bool get ready => input.text.trim().isNotEmpty || images.isNotEmpty || track != null || gif != null || card != null || sticker != null || _hasPoll;

  void _clearPoll() {
    pollQuestion?.dispose();
    pollQuestion = null;
    for (final o in pollOptions) {
      o.dispose();
    }
    pollOptions.clear();
    pollImages.clear();
  }

  Future<void> _pickImages() async {
    // Фото й відео разом — альбом до 10, як на сайті.
    final picked = await MediaPick.media(imageQuality: 88);
    if (picked.isNotEmpty) setState(() => images.addAll(picked.take(10 - images.length)));
  }

  Future<void> _pickMusic() async {
    final picked = await pickMusic(context);
    if (picked != null) setState(() => track = picked);
  }

  Future<void> _pickGif() async {
    final picked = await showGifPicker(context);
    if (picked != null) setState(() => gif = picked);
  }

  Future<void> _pickSticker() async {
    final picked = await showGcSheet<String>(
      context,
      title: tr('Стікер'),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
        child: GridView.count(
          crossAxisCount: 4,
          shrinkWrap: true,
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          children: [
            for (final entry in postStickers.entries)
              ArcticPressable(
                onTap: () => Navigator.pop(sheet, entry.key),
                child: Container(
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(18)),
                  child: Text(entry.value, style: const TextStyle(fontSize: 34)),
                ),
              ),
          ],
        ),
      ),
    );
    if (picked != null) setState(() => sticker = picked);
  }

  Future<void> _pickCard([String? kind]) async {
    final title = switch (kind) {
      'movie' => tr('Кіно'),
      'server' => tr('Сервер GTA'),
      'game' => tr('Гра / Конфіг'),
      _ => tr('Картка'),
    };
    final picked = await showGcSheet<Map<String, dynamic>>(
      context,
      title: title,
      height: MediaQuery.sizeOf(context).height * 0.6,
      builder: (sheet) => _CardPicker(kind: kind),
    );
    if (picked != null) setState(() => card = picked);
  }

  void _togglePoll() => setState(() {
    if (pollQuestion != null) {
      _clearPoll();
    } else {
      pollQuestion = TextEditingController();
      pollOptions.addAll([TextEditingController(), TextEditingController()]);
    }
  });

  Future<void> _schedule() async {
    final now = DateTime.now();
    final day = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 60)), initialDate: publishAt ?? now);
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(publishAt ?? now.add(const Duration(hours: 1))));
    if (time == null || !mounted) return;
    final at = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    if (!at.isAfter(now)) {
      toast(context, tr('Оберіть час у майбутньому.'));
      return;
    }
    setState(() => publishAt = at);
  }

  Future<void> _publish({bool draft = false}) async {
    if (!ready || busy) return;
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    try {
      final filled = pollOptions.where((o) => o.text.trim().isNotEmpty).toList();
      final options = [for (final o in filled) o.text.trim()];
      final fields = <String, String>{
        'body': input.text.trim(),
        'visibility': visibility,
        if (widget.wall != null) 'wall': widget.wall!,
        if (widget.community != null) 'community': widget.community!,
        if (widget.community != null) 'as_community': asCommunity ? '1' : '0',
        ...musicFields(track),
        if (gif != null) 'gif[url]': text(gif!['url']) ?? '',
        if (gif != null) 'gif[title]': text(gif!['title']) ?? 'GIF',
        if (card != null) 'card[kind]': '${card!['kind']}',
        if (card != null) 'card[id]': '${card!['id']}',
        'sticker': ?sticker,
        if (_hasPoll) 'poll[question]': pollQuestion!.text.trim(),
        if (_hasPoll)
          for (final (i, o) in options.indexed) 'poll[options][$i]': o,
        if (_hasPoll) 'poll[anonymous]': pollAnonymous ? '1' : '0',
        if (spoiler) 'spoiler': '1',
        if (subscribersOnly) 'subscribers_only': '1',
        if (draft) 'draft': '1',
        if (!draft && publishAt != null) 'publish_at': publishAt!.toUtc().toIso8601String(),
      };
      final files = [
        for (final image in images) await http.MultipartFile.fromPath('images[]', image.path, filename: image.name),
        if (carouselPoster case final poster?) await http.MultipartFile.fromPath('carousel_poster', poster.path, filename: poster.name),
        // Картинка варіанта — під тим самим номером, що й варіант.
        if (_hasPoll)
          for (final (i, o) in filled.indexed)
            if (pollImages[o] case final picture?) await http.MultipartFile.fromPath('poll[images][$i]', picture.path, filename: picture.name),
      ];
      await api.upload('/api/v1/posts', fields, files);
      if (!mounted) return;
      if (draft) {
        toast(context, tr('Збережено в чернетках.'));
      } else if (publishAt != null) {
        toast(context, tr('Запис опублікується в запланований час.'));
      }
      input.clear();
      images.clear();
      carouselPoster = null;
      setState(() {
        track = null;
        gif = null;
        card = null;
        sticker = null;
        _clearPoll();
        spoiler = false;
        subscribersOnly = false;
        publishAt = null;
        tools = false;
      });
      FocusManager.instance.primaryFocus?.unfocus();
      widget.onPosted();
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  /// Стрічка вкладень під «+» (як на сайті): фото, GIF, стікер, музика, кіно, гра/конфіг, сервер, опитування, мем.
  List<_Tool> _attachments(Session session) => [
    _Tool(LucideIcons.imagePlus, tr('Фото й відео'), const Color(0xFF38BDF8), active: images.isNotEmpty, onTap: _pickImages),
    if (session.pluginOn('gif_search')) _Tool(LucideIcons.imagePlay, 'GIF', const Color(0xFF34D399), active: gif != null, onTap: _pickGif),
    _Tool(LucideIcons.smile, tr('Стікер'), const Color(0xFFFBBF24), active: sticker != null, onTap: _pickSticker),
    _Tool(LucideIcons.panelsTopLeft, carouselPoster == null ? tr('Постер каруселі · 1320 × 600') : tr('Прибрати постер'), ink,
      active: carouselPoster != null,
      onTap: () async {
        final picked = carouselPoster == null ? await MediaPick.image(imageQuality: 90) : null;
        if (mounted) setState(() => carouselPoster = picked);
      },
    ),
    if (session.modules?.contains('music') ?? true) _Tool(LucideIcons.music2, tr('Музика'), const Color(0xFF22D3EE), active: track != null, onTap: _pickMusic),
    if (session.modules?.contains('games') ?? true) _Tool(LucideIcons.gamepad2, tr('Гра / Конфіг'), const Color(0xFF34D399), active: card?['kind'] == 'game' || card?['kind'] == 'game_event', onTap: () => _pickCard('game')),
    if (session.modules?.contains('servers') ?? true) _Tool(LucideIcons.server, tr('Сервер GTA'), const Color(0xFFFBBF24), active: card?['kind'] == 'server' || card?['kind'] == 'server_event', onTap: () => _pickCard('server')),
    _Tool(LucideIcons.chartColumn, tr('Опитування'), const Color(0xFF22D3EE), active: pollQuestion != null, onTap: _togglePoll),
    if (session.pluginOn('meme_maker') && widget.community == null)
      _Tool(
        LucideIcons.laugh,
        tr('Мем'),
        const Color(0xFFFBBF24),
        onTap: () async {
          if (await context.push<bool>('/memes/new') == true) widget.onPosted();
        },
      ),
  ];

  /// Параметри запису — компактно значками біля кнопки «Пост».
  List<_Tool> _options(Session session) => [
    _Tool(LucideIcons.eyeOff, tr('Спойлер'), const Color(0xFF94A3B8), active: spoiler, onTap: () => setState(() => spoiler = !spoiler)),
    if (session.pluginOn('author_subscriptions') && widget.wall == null && widget.community == null) _Tool(LucideIcons.lock, tr('Підписникам'), const Color(0xFF94A3B8), active: subscribersOnly, onTap: () => setState(() => subscribersOnly = !subscribersOnly)),
    if (session.pluginOn('scheduled_posts')) _Tool(LucideIcons.calendarClock, tr('Розклад'), const Color(0xFF94A3B8), active: publishAt != null, onTap: _schedule),
    _Tool(LucideIcons.filePen, tr('Чернетка'), const Color(0xFF94A3B8), onTap: ready ? () => _publish(draft: true) : null),
    _Tool(LucideIcons.files, tr('Мої чернетки'), const Color(0xFF94A3B8), onTap: () => context.push('/drafts')),
  ];

  @override
  Widget build(BuildContext context) {
    final session = AppScope.of(context).session;
    final me = session.me ?? {};
    final first = text(me['first_name']) ?? text(me['name']) ?? '';
    final placeholder = widget.community != null
        ? (asCommunity ? tr('Новина від імені «{v}»…', {'v': widget.communityName ?? ''}) : tr('Напишіть у спільноту…'))
        : widget.wall != null
        ? tr('Напишіть щось {v}…', {'v': widget.wallName ?? ''})
        : (first.isEmpty ? tr('Що нового?') : tr('Що нового, {first}?', {'first': first}));
    final expanded = focused || ready;
    final compact = widget.compact && !expanded && !tools && !emoji;
    final still = MediaQuery.disableAnimationsOf(context);
    final vis = _visibility[visibility] ?? _visibility['public']!;
    Widget removable(Widget child, VoidCallback onRemove) => Stack(
      children: [
        child,
        Positioned(
          right: 6,
          top: 6,
          child: TapLabel(tr('Прибрати'), child: GestureDetector(
            onTap: onRemove,
            child: Container(
              padding: const EdgeInsets.all(4),
              decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle),
              child: const Icon(LucideIcons.x, size: 14, color: Colors.white),
            ),
          )),
        ),
      ],
    );
    return Glass(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
      radius: 24,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              asCommunity && widget.community != null ? Avatar(url: widget.communityAvatar, name: widget.communityName ?? '?', size: 40, square: true) : Avatar(url: text(me['avatar_url']), name: text(me['name']) ?? tr('Я'), size: 40),
              const SizedBox(width: 12),
              Expanded(
                child: Focus(
                  onFocusChange: (value) => setState(() => focused = value),
                  child: GlassTextField(child: TextField(
                    controller: input,
                    minLines: expanded ? 3 : 1,
                    maxLines: 12,
                    onChanged: (_) => setState(() {}),
                    style: body(16).copyWith(height: 1.45),
                    decoration: InputDecoration(
                      hintText: placeholder,
                      hintStyle: body(15, color: faint),
                      isDense: true,
                      contentPadding: const EdgeInsets.fromLTRB(4, 12, 4, 12),
                      // Ліворуч — емодзі, праворуч — «+» зі стрічкою вкладень.
                      prefixIcon: compact ? IconButton(tooltip: tr('Фото й відео'), onPressed: _pickImages, icon: Icon(LucideIcons.image, size: 20, color: ink)) : IconButton(
                        tooltip: tr('Емодзі'),
                        onPressed: () => setState(() => emoji = !emoji),
                        icon: Icon(LucideIcons.smile, size: 21, color: emoji ? const Color(0xFF38BDF8) : muted),
                      ),
                      suffixIcon: IconButton(
                        tooltip: tr('Додати до запису'),
                        onPressed: () => setState(() => tools = !tools),
                        icon: AnimatedRotation(
                          turns: tools ? 0.125 : 0,
                          duration: still ? Duration.zero : const Duration(milliseconds: 220),
                          child: Icon(LucideIcons.circlePlus, size: 21, color: tools ? const Color(0xFF38BDF8) : muted),
                        ),
                      ),
                    ),
                  )),
                ),
              ),
            ],
          ),
          if (emoji)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: _EmojiPanel(onPick: _insertEmoji),
            ),
          // Стрічка вкладень: прокручується вбік, кнопки — суцільні плашки.
          AnimatedSize(
            duration: still ? Duration.zero : const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: !tools
                ? const SizedBox(width: double.infinity)
                : SizedBox(
                    height: 50,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.only(top: 8),
                      itemCount: _attachments(session).length,
                      separatorBuilder: (_, _) => const SizedBox(width: 8),
                      itemBuilder: (_, i) {
                        final tool = _attachments(session)[i];
                        return ArcticPressable(
                          onTap: tool.onTap,
                          scale: 0.97,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            decoration: BoxDecoration(color: tool.active ? (palette.isLight ? const Color(0xFFE0F2FE) : const Color(0xFF0B2942)) : raised, borderRadius: BorderRadius.circular(12)),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(tool.icon, size: 17, color: tool.color),
                                const SizedBox(width: 7),
                                Text(tool.label, style: body(13, weight: FontWeight.w600)),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
          ),
          if (images.isNotEmpty)
            SizedBox(
              height: 84,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.only(top: 8),
                itemCount: images.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, i) => removable(
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: _isVideoName(images[i].name)
                        ? Container(
                            width: 76,
                            height: 76,
                            color: Colors.black87,
                            alignment: Alignment.center,
                            child: const Icon(LucideIcons.play, color: Colors.white),
                          )
                        : Stack(children: [
                            Image(image: XFileImage(images[i]), width: 76, height: 76, fit: BoxFit.cover),
                            if (AppScope.read(context).session.pluginOn('screenshot_editor'))
                              Positioned(
                                left: 6,
                                bottom: 6,
                                child: GestureDetector(
                                  onTap: () async {
                                    final edited = await editScreenshot(context, images[i]);
                                    if (edited != null && mounted) setState(() => images[i] = edited);
                                  },
                                  child: Container(
                                    padding: const EdgeInsets.all(4),
                                    decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle),
                                    child: Icon(LucideIcons.penLine, size: 14, color: Colors.white, semanticLabel: tr('Розмити ніки, стрілки, текст')),
                                  ),
                                ),
                              ),
                          ]),
                  ),
                  () => setState(() => images.removeAt(i)),
                ),
              ),
            ),
          if (track != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: MusicAttachment(track: track!, onRemove: () => setState(() => track = null)),
            ),
          if (gif != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: removable(
                ClipRRect(
                  borderRadius: BorderRadius.circular(14),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 220),
                    child: NetImage(text(gif!['url']), fit: BoxFit.cover),
                  ),
                ),
                () => setState(() => gif = null),
              ),
            ),
          if (sticker != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: removable(
                Container(
                  width: 88,
                  height: 88,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(20)),
                  child: Text(postStickers[sticker] ?? '', style: const TextStyle(fontSize: 46)),
                ),
                () => setState(() => sticker = null),
              ),
            ),
          if (card != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: removable(
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(12, 10, 36, 10),
                  decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(14)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(tr(text(card!['hint']) ?? ''), style: body(11.5, color: faint)),
                      FitText(text(card!['title']) ?? '', style: body(14.5, weight: FontWeight.w600)),
                    ],
                  ),
                ),
                () => setState(() => card = null),
              ),
            ),
          if (pollQuestion != null)
            Container(
              margin: const EdgeInsets.only(top: 10),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  GcField(controller: pollQuestion!, label: tr('Питання опитування'), dense: true),
                  for (final (i, option) in pollOptions.indexed)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Row(children: [
                        Expanded(child: GcField(controller: option, label: tr('Варіант {n}', {'n': '${i + 1}'}), dense: true)),
                        if (session.pluginOn('poll_images'))
                          IconButton(
                            tooltip: pollImages[option] == null ? tr('Додати картинку до варіанта {n}', {'n': '${i + 1}'}) : tr('Прибрати картинку варіанта {n}', {'n': '${i + 1}'}),
                            onPressed: () async {
                              if (pollImages.containsKey(option)) return setState(() => pollImages.remove(option));
                              final picked = await MediaPick.image(maxWidth: 1200, imageQuality: 85);
                              if (picked != null && mounted && pollOptions.contains(option)) setState(() => pollImages[option] = picked);
                            },
                            icon: pollImages[option] == null
                                ? Icon(LucideIcons.imagePlus, size: 20, color: muted)
                                : ClipRRect(borderRadius: BorderRadius.circular(8), child: Image(image: XFileImage(pollImages[option]!), width: 32, height: 32, fit: BoxFit.cover)),
                          ),
                      ]),
                    ),
                  Row(
                    children: [
                      if (pollOptions.length < 4) TextButton.icon(onPressed: () => setState(() => pollOptions.add(TextEditingController())), icon: const Icon(LucideIcons.plus, size: 16), label: Text(tr('Варіант'))),
                      const Spacer(),
                      if (session.pluginOn('open_polls')) ...[Text(tr('Анонімне'), style: body(13, color: muted)), GcSwitch(value: pollAnonymous, onChanged: (v) => setState(() => pollAnonymous = v))],
                    ],
                  ),
                ],
              ),
            ),
          if (spoiler || subscribersOnly || publishAt != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  if (spoiler) Pill(label: tr('Спойлер'), icon: LucideIcons.eyeOff, color: soft),
                  if (subscribersOnly) Pill(label: tr('Для підписників'), icon: LucideIcons.lock, color: accent),
                  if (publishAt != null)
                    GestureDetector(
                      onTap: () => setState(() => publishAt = null),
                      child: Pill(label: tr('Опублікується {at} ✕', {'at': '${publishAt!.day.toString().padLeft(2, '0')}.${publishAt!.month.toString().padLeft(2, '0')} ${publishAt!.hour.toString().padLeft(2, '0')}:${publishAt!.minute.toString().padLeft(2, '0')}'}), icon: LucideIcons.calendarClock, color: accent),
                    ),
                ],
              ),
            ),
          if (!compact) const SizedBox(height: 10),
          if (!compact)
          // Компактна панель, як на сайті: фото, «+» з рештою інструментів, видимість поруч із «Пост».
          Row(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final opt in _options(session))
                        Padding(
                          padding: const EdgeInsets.only(right: 2),
                          child: IconButton(
                            tooltip: opt.label,
                            visualDensity: VisualDensity.compact,
                            onPressed: opt.onTap,
                            icon: Icon(opt.icon, size: 19, color: opt.active ? const Color(0xFF38BDF8) : (opt.onTap == null ? faint : muted)),
                          ),
                        ),
                      if (widget.community != null && widget.canPostAsCommunity)
                        GestureDetector(
                          onTap: () => setState(() => asCommunity = !asCommunity),
                          child: Padding(
                            padding: const EdgeInsets.only(left: 6),
                            child: Pill(label: asCommunity ? tr('Від спільноти') : tr('Від себе'), icon: LucideIcons.arrowLeftRight, color: accent),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              if (widget.wall == null && widget.community == null)
                PopupMenuButton<String>(
                  tooltip: tr('Хто бачить запис'),
                  color: Colors.transparent,
                  menuPadding: EdgeInsets.zero,
                  elevation: 0,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                  onSelected: (v) => setState(() => visibility = v),
                  position: PopupMenuPosition.under,
                  itemBuilder: (_) => glassMenu<String>([
                    for (final entry in _visibility.entries)
                      PopupMenuItem(
                        value: entry.key,
                        child: Row(
                          children: [
                            Icon(entry.value.$1, size: 18, color: muted),
                            const SizedBox(width: 12),
                            Expanded(child: Text(entry.value.$2, style: body(14.5))),
                            if (entry.key == visibility) Icon(LucideIcons.check, size: 18, color: accent),
                          ],
                        ),
                      ),
                  ]),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(vis.$1, size: 19, color: soft),
                        const SizedBox(width: 2),
                        Icon(LucideIcons.chevronDown, size: 15, color: muted),
                      ],
                    ),
                  ),
                ),
              const SizedBox(width: 6),
              PrimaryButton(label: publishAt != null ? tr('Запланувати') : tr('Пост'), icon: LucideIcons.sparkles, onPressed: ready ? _publish : null, busy: busy, expand: false, compact: true),
            ],
          ),
        ],
      ),
    );
  }
}

/// Текст запису з #тегами, що ведуть на сторінку теми (/t/тег), як на сайті.
List<InlineSpan> _hashtags(BuildContext context, String value) {
  final spans = <InlineSpan>[];
  var at = 0;
  for (final m in RegExp(r'(?<![\w#])#([\p{L}\p{N}_]{2,30})', unicode: true).allMatches(value)) {
    if (m.start > at) spans.add(TextSpan(text: value.substring(at, m.start)));
    final tag = m.group(1)!;
    spans.add(
      TextSpan(
        text: m.group(0),
        style: TextStyle(color: accent, fontWeight: FontWeight.w600),
        recognizer: TapGestureRecognizer()..onTap = () => context.push('/t/${Uri.encodeComponent(tag.toLowerCase())}'),
      ),
    );
    at = m.end;
  }
  if (at < value.length) spans.add(TextSpan(text: value.substring(at)));
  return spans;
}

/// Стікери записів — ті самі, що на сайті (App\Support\Stickers::ITEMS).
const postStickers = {'gg': '🏆', 'fire': '🔥', 'heart': '💙', 'laugh': '😂', 'clap': '👏', 'game': '🎮', 'star': '⭐', 'cool': '😎'};

class _Tool {
  const _Tool(this.icon, this.label, this.color, {required this.onTap, this.active = false});
  final IconData icon;
  final String label;
  final Color color;
  final bool active;
  final VoidCallback? onTap;
}

/// Пошук картки гри, сервера чи події для запису (`/site/cards/search`).
class _CardPicker extends StatefulWidget {
  const _CardPicker({this.kind});

  /// movie | game | server — кнопки «Кіно», «Гра / Конфіг», «Сервер GTA» у стрічці вкладень.
  final String? kind;

  @override
  State<_CardPicker> createState() => _CardPickerState();
}

class _CardPickerState extends State<_CardPicker> {
  final query = TextEditingController();
  Timer? debounce;
  String last = '';
  List<Map<String, dynamic>> hits = [];

  @override
  void initState() {
    super.initState();
    query.addListener(() {
      final q = query.text.trim();
      if (q == last) return;
      last = q;
      debounce?.cancel();
      debounce = Timer(const Duration(milliseconds: 250), () => _search(q));
    });
  }

  @override
  void dispose() {
    debounce?.cancel();
    query.dispose();
    super.dispose();
  }

  Future<void> _search(String q) async {
    if (q.length < 2) {
      setState(() => hits = []);
      return;
    }
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/cards/search?q=${Uri.encodeQueryComponent(q)}${widget.kind == null ? '' : '&kind=${widget.kind}'}'));
      if (mounted && q == query.text.trim()) setState(() => hits = maps(data['cards']));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Column(
        children: [
          SearchField(
            controller: query,
            hint: switch (widget.kind) {
              'movie' => tr('Назва фільму чи серіалу'),
              'server' => tr('Назва сервера'),
              _ => tr('Гра, конфіг або подія'),
            },
            onSearch: _search,
          ),
          const SizedBox(height: 8),
          Expanded(
            child: hits.isEmpty
                ? QuietEmpty(icon: LucideIcons.sparkles, text: tr('Почніть вводити назву гри, сервера чи події.'))
                : ListView(
                    children: [
                      for (final hit in hits)
                        ListTile(
                          contentPadding: const EdgeInsets.symmetric(horizontal: 6),
                          title: FitText(text(hit['title']) ?? '', style: body(14.5, weight: FontWeight.w600)),
                          subtitle: Text(tr(text(hit['hint']) ?? ''), style: body(12, color: faint)),
                          onTap: () => Navigator.pop(context, hit),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

/// `XFile` як ImageProvider (прев’ю перед відправкою).
class XFileImage extends FileImageProxy {
  XFileImage(XFile file) : super(file.path);
}

class FileImageProxy extends ResizeImage {
  FileImageProxy(String path) : super(FileImageLoader(path), width: 240);
}

class FileImageLoader extends ImageProvider<FileImageLoader> {
  FileImageLoader(this.path);
  final String path;

  @override
  Future<FileImageLoader> obtainKey(ImageConfiguration configuration) async => this;

  @override
  ImageStreamCompleter loadImage(FileImageLoader key, ImageDecoderCallback decode) {
    return OneFrameImageStreamCompleter(_load(decode));
  }

  Future<ImageInfo> _load(ImageDecoderCallback decode) async {
    final bytes = await XFile(path).readAsBytes();
    final buffer = await ImmutableBuffer.fromUint8List(bytes);
    final codec = await decode(buffer);
    final frame = await codec.getNextFrame();
    return ImageInfo(image: frame.image);
  }

  @override
  bool operator ==(Object other) => other is FileImageLoader && other.path == path;

  @override
  int get hashCode => path.hashCode;
}

Map<String, String> musicFields(Map<String, dynamic>? track) {
  if (track == null) return const {};
  final spotify = text(track['source']) == 'spotify';
  return {
    'music[source]': spotify ? 'spotify' : 'local',
    'music[id]': '${track['id']}',
    if (spotify) ...{'music[title]': text(track['title']) ?? '', 'music[artist]': text(track['artist']) ?? '', if (text(track['album']) != null) 'music[album]': text(track['album'])!, if (track['duration'] != null) 'music[duration]': '${intOf(track['duration'])}', if (text(track['cover_url']) != null) 'music[cover_url]': text(track['cover_url'])!},
  };
}

/// «Прикріпити музику»: вкладки Мої / Усі на GameCon / Spotify, як MusicPicker сайту.
Future<Map<String, dynamic>?> pickMusic(BuildContext context) {
  return showGcSheet<Map<String, dynamic>>(
    context,
    title: tr('Прикріпити музику'),
    subtitle: tr('Оберіть трек — він з’явиться у записі з плеєром.'),
    height: MediaQuery.sizeOf(context).height * 0.8,
    builder: (sheet) => _MusicPicker(onPick: (track) => Navigator.pop(sheet, track)),
  );
}

class _MusicPicker extends StatefulWidget {
  const _MusicPicker({required this.onPick});
  final ValueChanged<Map<String, dynamic>> onPick;

  @override
  State<_MusicPicker> createState() => _MusicPickerState();
}

class _MusicPickerState extends State<_MusicPicker> {
  final query = TextEditingController();
  String source = 'mine';
  List<Map<String, dynamic>> tracks = [];
  bool loading = false;
  String? error;
  Timer? debounce;

  @override
  void initState() {
    super.initState();
    _search();
  }

  @override
  void dispose() {
    query.dispose();
    debounce?.cancel();
    super.dispose();
  }

  Future<void> _search() async {
    final api = AppScope.read(context).session.api;
    final q = query.text.trim();
    if (source == 'spotify' && q.isEmpty) {
      setState(() {
        tracks = [];
        error = null;
      });
      return;
    }
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final params = Uri(queryParameters: {'q': q, if (source != 'spotify') 'scope': source == 'all' ? 'all' : 'mine'}).query;
      final data = await api.get(source == 'spotify' ? Api.site('/music/spotify/search?$params') : Api.site('/music/search?$params'));
      if (mounted) setState(() => tracks = maps(data['tracks']));
    } catch (e) {
      if (mounted) {
        setState(() {
          tracks = [];
          error = '$e';
        });
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(
        children: [
          Segmented(
            options: [SegmentOption('mine', tr('Мої')), SegmentOption('all', tr('Усі на GameCon')), SegmentOption('spotify', 'Spotify')],
            selected: source,
            onSelect: (value) {
              setState(() => source = value);
              _search();
            },
          ),
          const SizedBox(height: 12),
          GcField(
            controller: query,
            label: source == 'spotify' ? tr('Пошук у Spotify') : tr('Назва або виконавець'),
            icon: LucideIcons.search,
            dense: true,
            onChanged: (_) {
              debounce?.cancel();
              debounce = Timer(const Duration(milliseconds: 350), _search);
            },
          ),
          const SizedBox(height: 10),
          Expanded(
            child: loading
                ? const ListSkeleton(id: 'music_picker', like: SkeletonLike.tracks, rows: 5)
                : error != null
                ? QuietEmpty(icon: LucideIcons.circleAlert, text: error!)
                : tracks.isEmpty
                ? QuietEmpty(icon: source == 'spotify' ? LucideIcons.audioLines : LucideIcons.volumeOff, text: source == 'spotify' && query.text.trim().isEmpty ? tr('Почніть вводити назву треку') : tr('Нічого не знайдено'))
                : ListView.builder(
                    itemCount: tracks.length,
                    itemBuilder: (_, i) => TrackRow(track: tracks[i], onTap: () => widget.onPick(tracks[i]), compactRow: true),
                  ),
          ),
        ],
      ),
    );
  }
}

/// Рядок треку (обкладинка, назва, виконавець, тривалість).
class TrackRow extends StatelessWidget {
  const TrackRow({required this.track, this.onTap, this.trailing, this.playing = false, this.compactRow = false, super.key});
  final Map<String, dynamic> track;
  final VoidCallback? onTap;
  final Widget? trailing;
  final bool playing;
  final bool compactRow;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
        decoration: BoxDecoration(color: playing ? primary.withValues(alpha: 0.08) : Colors.transparent, borderRadius: BorderRadius.circular(14)),
        child: Row(
          children: [
            Stack(
              alignment: Alignment.center,
              children: [
                TrackCover(url: absolute(track['cover_url']), seed: track['id'] ?? track['title'] ?? '', size: 46, radius: 12),
                if (playing) const Icon(LucideIcons.audioLines, color: Colors.white),
              ],
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FitText(text(track['title']) ?? tr('Без назви'), style: body(14.5, color: playing ? accent : ink, weight: FontWeight.w600)),
                  FitText(artistOf(track['artist'], '—'), style: body(12.5, color: muted)),
                ],
              ),
            ),
            if (text(track['source']) == 'spotify') const Padding(padding: EdgeInsets.only(right: 8), child: SpotifyMark(size: 16)),
            if (intOf(track['duration']) > 0) Text(duration(track['duration']), style: body(12, color: muted)),
            ?trailing,
          ],
        ),
      ),
    );
  }
}

const reactionGlyphs = [('like', '❤️', 'Подобається'), ('fire', '🔥', 'Вогонь'), ('laugh', '😂', 'Смішно'), ('gg', '🎮', 'Добре зіграно'), ('sad', '😢', 'Шкода')];

/// Одна кнопка реакції: дотик — «подобається» (або зняти свою), довге натискання — смужка емоцій.
class ReactionButton extends StatelessWidget {
  const ReactionButton({super.key, required this.reaction, required this.count, required this.onPick});
  final String? reaction;
  final int count;
  final ValueChanged<String> onPick;

  Future<void> _openPicker(BuildContext context) async {
    final box = context.findRenderObject() as RenderBox?;
    if (box == null) return;
    final anchor = box.localToGlobal(Offset.zero);
    HapticFeedback.selectionClick();
    final picked = await showGeneralDialog<String>(
      context: context,
      barrierDismissible: true,
      barrierLabel: tr('Закрити'),
      barrierColor: Colors.transparent,
      transitionDuration: const Duration(milliseconds: 160),
      pageBuilder: (ctx, _, _) {
        final width = MediaQuery.sizeOf(ctx).width;
        const stripWidth = 5 * 48.0 + 12;
        final left = anchor.dx.clamp(8.0, width - stripWidth - 8);
        return Stack(
          children: [
            Positioned(
              left: left,
              top: anchor.dy - 62,
              child: GlassSurface(
                floating: true,
                radius: 30,
                child: Padding(
                  padding: const EdgeInsets.all(6),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (final (id, glyph, label) in reactionGlyphs)
                        Tooltip(
                          message: tr(label),
                          child: InkResponse(
                            onTap: () => Navigator.of(ctx).pop(id),
                            radius: 24,
                            child: Container(
                              width: 48,
                              height: 44,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(color: reaction == id ? fg.withValues(alpha: 0.12) : null, shape: BoxShape.circle),
                              child: Text(glyph, style: const TextStyle(fontSize: 24)),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        );
      },
      transitionBuilder: (ctx, animation, _, child) => FadeTransition(
        opacity: animation,
        child: SlideTransition(
          position: Tween(begin: const Offset(0, 0.02), end: Offset.zero).animate(animation),
          child: child,
        ),
      ),
    );
    if (picked != null) onPick(picked);
  }

  @override
  Widget build(BuildContext context) {
    final current = reactionGlyphs.where((r) => r.$1 == reaction).firstOrNull;
    return Material(
      color: current != null ? fg.withValues(alpha: 0.1) : fg.withValues(alpha: 0.045),
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: () => onPick(reaction ?? 'like'),
        onLongPress: () => _openPicker(context),
        borderRadius: BorderRadius.circular(20),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (current != null) Text(current.$2, style: const TextStyle(fontSize: 16, height: 1.1)) else Icon(LucideIcons.heart, size: 18, color: soft.withValues(alpha: 0.7)),
              if (count > 0) ...[
                const SizedBox(width: 6),
                Text(
                  compact(count),
                  style: body(13.5, color: current != null ? ink : soft.withValues(alpha: 0.75), weight: FontWeight.w600),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

const _badgeColors = {'indigo': Color(0xFF9AA8FF), 'sky': Color(0xFF9CBCFF), 'emerald': Color(0xFF22D3A6), 'amber': Color(0xFFF5B342), 'rose': Color(0xFFFF7A59), 'violet': Color(0xFFA58BFF)};

/// Підпис ролі учасника спільноти з кольором (як на сайті).
class RoleBadge extends StatelessWidget {
  const RoleBadge({super.key, required this.title, this.color});
  final String title;
  final String? color;

  @override
  Widget build(BuildContext context) {
    final tone = _badgeColors[color] ?? _badgeColors['indigo']!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(20)),
      child: Text(
        title,
        style: body(11, color: tone, weight: FontWeight.w600),
      ),
    );
  }
}

/// Поширений запис: звідки він (спільнота або людина) і його текст.
class _SharedCard extends StatelessWidget {
  const _SharedCard({required this.shared, required this.ownText});
  final Map<String, dynamic> shared;
  final String ownText;

  @override
  Widget build(BuildContext context) {
    final community = shared['community'] is Map ? mapOf(shared['community']) : null;
    final source = text(shared['body']) ?? '';
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => context.push(appPathFor(text(shared['post_href']) ?? text(shared['href']))),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  if (community != null) ...[Icon(LucideIcons.usersRound, size: 13, color: muted), const SizedBox(width: 4)],
                  Flexible(
                    child: FitText(community != null ? tr('Із спільноти «{name}»', {'name': community['name']}) : tr('Запис'), style: body(11.5, color: muted)),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(text(shared['name']) ?? '', style: body(13.5, weight: FontWeight.w600)),
              if (source.isNotEmpty && source != ownText) ...[
                const SizedBox(height: 4),
                FitText(source, style: body(13.5, color: soft), maxLines: 3),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Картка в записі (гра, фільм, сервер…); GIF показується як зображення.
class _PostCardLink extends StatelessWidget {
  const _PostCardLink({required this.card});
  final Map<String, dynamic> card;

  @override
  Widget build(BuildContext context) {
    final image = text(card['image']);
    if (card['kind'] == 'gif' && image != null) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: Image.network(image, fit: BoxFit.cover, width: double.infinity, gaplessPlayback: true),
      );
    }
    return Glass(
      padding: const EdgeInsets.all(10),
      radius: 16,
      // Картка матчу веде на Faceit/OpenDota — відкриваємо в браузері.
      onTap: text(card['href']) == null
          ? null
          : card['kind'] == 'match'
              ? () => launchUrl(Uri.parse(text(card['href'])!), mode: LaunchMode.externalApplication)
              : () => context.push(appPathFor(text(card['href']))),
      child: Row(
        children: [
          SizedBox(
            width: 48,
            height: 48,
            child: image != null ? NetImage(image, radius: 12) : CoverPlaceholder(seed: card['title'] ?? '', radius: 12, icon: LucideIcons.sparkles),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(tr(text(card['hint']) ?? ''), style: body(11.5, color: muted)),
                FitText(text(card['title']) ?? '', style: body(14, weight: FontWeight.w600)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Опитування в записі: голос одним дотиком, відсотки після голосу; у відкритому — хто як голосував.
class _PollBox extends StatefulWidget {
  const _PollBox({required this.postId, required this.poll});
  final int postId;
  final Map<String, dynamic> poll;

  @override
  State<_PollBox> createState() => _PollBoxState();
}

class _PollBoxState extends State<_PollBox> {
  late Map<String, dynamic> poll = widget.poll;
  bool busy = false;

  Future<void> _vote(int optionId) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final next = await AppScope.read(context).session.api.post(Api.site('/posts/${widget.postId}/poll'), {'option_id': optionId});
      if (mounted) setState(() => poll = next);
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = intOf(poll['total']);
    final voted = poll['voted'];
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: card.withValues(alpha: card.a * 0.5),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(text(poll['question']) ?? '', style: body(14.5, weight: FontWeight.w600)),
          const SizedBox(height: 10),
          for (final o in maps(poll['options']))
            Builder(
              builder: (context) {
                final share = total > 0 ? (intOf(o['votes']) / total) : 0.0;
                final chosen = voted == o['id'];
                final voters = maps(o['voters']);
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => _vote(intOf(o['id'])),
                    child: Container(
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        color: chosen ? activeGlass : raised,
                      ),
                      child: Stack(
                        children: [
                          if (voted != null)
                            Positioned.fill(
                              child: FractionallySizedBox(
                                alignment: Alignment.centerLeft,
                                widthFactor: share,
                                child: Container(color: primary.withValues(alpha: 0.22)),
                              ),
                            ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                            child: Row(
                              children: [
                                if (text(o['image']) case final String image)
                                  Padding(
                                    padding: const EdgeInsets.only(right: 10),
                                    child: ClipRRect(borderRadius: BorderRadius.circular(8), child: NetImage(image, width: 56, height: 56)),
                                  ),
                                Expanded(child: Text(text(o['label']) ?? '', style: body(14))),
                                for (final v in voters.take(3))
                                  Padding(
                                    padding: const EdgeInsets.only(left: 2),
                                    child: Avatar(url: text(v['avatar_url']), name: text(v['name']) ?? '', size: 20),
                                  ),
                                if (voted != null)
                                  Padding(
                                    padding: const EdgeInsets.only(left: 8),
                                    child: Text('${(share * 100).round()}%', style: body(12, color: muted)),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
          Text('${tr('{total} голосів', {'total': '$total'})} · ${poll['anonymous'] == false ? tr('відкрите опитування') : tr('анонімне')}', style: body(12, color: muted)),
        ],
      ),
    );
  }
}

/// Запис лише для платних підписників автора. Підписки продаються тільки на сайті (правила Google Play),
/// тому тут — лише пояснення, без посилань на оплату.
class _LockedNotice extends StatelessWidget {
  const _LockedNotice({required this.author});
  final String author;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(16)),
      child: Row(
        children: [
          Icon(LucideIcons.lock, size: 20, color: accent),
          const SizedBox(width: 12),
          Expanded(child: Text(tr('Запис лише для підписників {name}.', {'name': author}), style: body(14))),
        ],
      ),
    );
  }
}

// ───────────────────────── Пошук GIF ─────────────────────────

/// Шторка пошуку GIF (Giphy через міст сайту `/site/gifs`): популярні одразу, пошук під час набору.
/// Повертає `{url, title}` вибраного GIF.
Future<Map<String, dynamic>?> showGifPicker(BuildContext context) {
  return showGcSheet<Map<String, dynamic>>(context, title: tr('GIF'), height: MediaQuery.sizeOf(context).height * 0.75, builder: (sheet) => const _GifPicker());
}

class _GifPicker extends StatefulWidget {
  const _GifPicker();

  @override
  State<_GifPicker> createState() => _GifPickerState();
}

class _GifPickerState extends State<_GifPicker> {
  final query = TextEditingController();
  Timer? debounce;
  String last = '';
  List<Map<String, dynamic>>? gifs;
  bool configured = true;
  Object? error;

  @override
  void initState() {
    super.initState();
    // Пошук під час набору — з невеликою паузою, щоб не смикати сервер на кожну літеру.
    query.addListener(() {
      if (query.text.trim() == last) return;
      last = query.text.trim();
      debounce?.cancel();
      debounce = Timer(const Duration(milliseconds: 350), _load);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    debounce?.cancel();
    query.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final q = query.text.trim();
    try {
      final data = await AppScope.read(context).session.api.get(Api.site('/gifs${q.isEmpty ? '' : '?q=${Uri.encodeQueryComponent(q)}'}'));
      if (!mounted || q != query.text.trim()) return;
      setState(() {
        configured = data['configured'] != false;
        gifs = maps(data['gifs']);
        error = null;
      });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = gifs;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: Column(
        children: [
          SearchField(controller: query, hint: tr('Пошук GIF'), onSearch: (_) => _load()),
          const SizedBox(height: 12),
          Expanded(
            child: error != null
                ? QuietEmpty(icon: LucideIcons.wifiOff, text: tr('Не вдалося завантажити GIF.'))
                : list == null
                ? const GridSkeleton(id: 'gif_picker', aspect: 1)
                : !configured
                ? QuietEmpty(icon: LucideIcons.sticker, text: tr('Пошук GIF ще не налаштовано.'))
                : list.isEmpty
                ? QuietEmpty(icon: LucideIcons.searchX, text: tr('Нічого не знайшли.'))
                : GridView.builder(
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, mainAxisSpacing: 6, crossAxisSpacing: 6),
                    itemCount: list.length,
                    itemBuilder: (_, i) => ArcticPressable(
                      onTap: () => Navigator.pop(context, {'url': list[i]['url'], 'title': list[i]['title']}),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: NetImage(text(list[i]['preview']) ?? text(list[i]['url']), fit: BoxFit.cover),
                      ),
                    ),
                  ),
          ),
          const SizedBox(height: 6),
          Text(tr('GIF від GIPHY'), style: body(11, color: faint)),
        ],
      ),
    );
  }
}

/// Серія записів: назва, автор і записи по порядку частин; автор може видалити серію (записи лишаються).
class SeriesScreen extends StatelessWidget {
  const SeriesScreen({required this.id, super.key});
  final int id;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'series', like: SkeletonLike.listing,
      load: () => api.get(Api.site('/series/$id')),
      builder: (d, reload) {
        final series = mapOf(d['series']);
        final posts = maps(d['posts']);
        return ScreenScroll(
          onRefresh: reload,
          children: [
            Glass(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(LucideIcons.listOrdered, size: 16, color: AppColors.accentCyan),
                      const SizedBox(width: 6),
                      Text(
                        tr('Серія записів · {count}', {'count': '${posts.length}'}),
                        style: body(12.5, color: AppColors.accentCyan, weight: FontWeight.w600),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(text(series['title']) ?? '', style: display(22)),
                  if (text(series['description']) != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(text(series['description'])!, style: body(14, color: soft)),
                    ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: Text(text(mapOf(series['author'])['name']) ?? '', style: body(13, color: muted)),
                      ),
                      if (series['mine'] == true)
                        TextButton.icon(
                          onPressed: () async {
                            if (!await confirm(context, tr('Видалити серію? Самі записи залишаться.'), danger: true)) return;
                            if (!context.mounted) return;
                            if (await attempt(context, () => api.delete(Api.site('/series/$id'))) && context.mounted) context.pop();
                          },
                          icon: Icon(LucideIcons.trash2, size: 16, color: dangerSoft),
                          label: Text(tr('Видалити серію'), style: body(13, color: dangerSoft)),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (posts.isEmpty) EmptyState(icon: LucideIcons.listOrdered, title: tr('У серії поки немає записів'), text: tr('Автор додає записи в серію з меню «…» на записі.')),
            for (final post in posts)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: PostCard(post: post, onChanged: () => reload()),
              ),
          ],
        );
      },
    );
  }
}

/// Компактна панель емодзі композера: вкладки категорій і сітка; вибір вставляє емодзі в курсор.
class _EmojiPanel extends StatefulWidget {
  const _EmojiPanel({required this.onPick});
  final ValueChanged<String> onPick;

  @override
  State<_EmojiPanel> createState() => _EmojiPanelState();
}

class _EmojiPanelState extends State<_EmojiPanel> {
  int group = 0;

  static final _groups = <(String, String Function(), String)>[
    ('😀', () => tr('Смайли'), '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 👾 🤖'),
    ('👍', () => tr('Жести'), '👍 👎 👊 ✊ 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✌️ 🤞 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💪 🦾 ✍️ 🤳 💅 👀 🧠 🫶'),
    ('❤️', () => tr('Серця'), '❤️ 🧡 💛 💚 💙 🩵 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 ⚡'),
    ('🎮', () => tr('Ігри'), '🎮 🕹️ 👾 🎯 🎲 ♟️ 🧩 🏆 🥇 🥈 🥉 🏅 🎖️ ⚔️ 🗡️ 🛡️ 🏹 🔫 💣 🧨 🪖 🚀 🛸 🏎️ 🏁 ⚽ 🏀 🏈 ⚾ 🎾 🏐 🏓 🥊 🥋 🎳 ⛳ 🎣 🛹 🎰 🃏'),
    ('🐱', () => tr('Тварини'), '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🦎 🐙 🦀 🐠 🐬 🐳 🦈 🐊 🐘 🦒'),
    ('🍕', () => tr('Їжа'), '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶️ 🥦 🍞 🧀 🥚 🍳 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🍝 🍜 🍣 🍤 🍩 🍪 🎂 🍰 🍫 🍬 🍭 🍿 ☕ 🍵 🥤 🍺 🍻 🥂 🍷'),
    ('🚗', () => tr('Подорожі'), '🚗 🚕 🚙 🚌 🏎️ 🚓 🚑 🚒 🚚 🏍️ 🛵 🚲 ✈️ 🚁 ⛵ 🚤 🚢 🚂 🗺️ 🏙️ 🌆 🌇 🌃 🏠 🏰 🗼 🗽 🌋 🏔️ 🏕️ 🏖️ 🌅 🌌 🌙 ☀️ ⛅ 🌧️ ⛈️ ❄️ ☃️ 🌈 🌊'),
    ('💡', () => tr('Предмети'), '⌚ 📱 💻 ⌨️ 🖥️ 🖱️ 🎧 🎤 🎬 📷 📸 📹 📺 🎙️ 💡 🔦 💰 💵 💸 💳 💎 🔑 🔨 🔧 ⚙️ 🧪 💊 🎁 🎈 🎉 🎊 📦 📌 ✏️ 📝 📚 🔔 🎵 🎶 🎸 🥁 🎹 🎺 🎷'),
    ('✅', () => tr('Символи'), '✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ❓ ❗ ‼️ ⁉️ ⚠️ 🚫 ⛔ 🔞 ♻️ 🆗 🆕 🆒 🆓 🔝 ▶️ ⏸️ ⏹️ ⏭️ ⏮️ 🔁 🔀 🔊 🔇 💤 💬 💭 ♠️ ♣️ ♥️ ♦️ 🔴 🟠 🟡 🟢 🔵 ⚫ ⚪'),
    ('🇺🇦', () => tr('Прапори'), '🇺🇦 🏁 🚩 🏴 🏳️ 🇵🇱 🇩🇪 🇫🇷 🇬🇧 🇺🇸 🇨🇦 🇮🇹 🇪🇸 🇵🇹 🇳🇱 🇧🇪 🇨🇿 🇸🇰 🇲🇩 🇷🇴 🇱🇹 🇱🇻 🇪🇪 🇬🇪 🇯🇵 🇰🇷 🇹🇷'),
  ];

  @override
  Widget build(BuildContext context) {
    final l2 = raised;
    final active = palette.isLight ? const Color(0xFFE0F2FE) : const Color(0xFF0B2942);
    final current = _groups[group];
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(color: l2, borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 38,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _groups.length,
              separatorBuilder: (_, _) => const SizedBox(width: 4),
              itemBuilder: (_, i) => GestureDetector(
                onTap: () => setState(() => group = i),
                child: Container(
                  width: 38,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: i == group ? active : Colors.transparent, borderRadius: BorderRadius.circular(10)),
                  child: Text(_groups[i].$1, style: const TextStyle(fontSize: 19)),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 6, 4, 4),
            child: Text(
              current.$2(),
              style: body(11.5, color: muted, weight: FontWeight.w700),
            ),
          ),
          SizedBox(
            height: 180,
            child: GridView.count(
              crossAxisCount: 8,
              children: [
                for (final e in current.$3.split(' '))
                  InkWell(
                    borderRadius: BorderRadius.circular(8),
                    onTap: () => widget.onPick(e),
                    child: Center(child: Text(e, style: const TextStyle(fontSize: 22))),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// «Камера в пост» одним жестом (ярлик іконки): одразу камера, потім композер із цим фото.
class CameraPostScreen extends StatefulWidget {
  const CameraPostScreen({super.key});

  @override
  State<CameraPostScreen> createState() => _CameraPostScreenState();
}

class _CameraPostScreenState extends State<CameraPostScreen> {
  XFile? photo;
  bool asked = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _shoot());
  }

  Future<void> _shoot() async {
    XFile? file;
    try {
      file = await MediaPick.image(source: ImageSource.camera, imageQuality: 88);
    } catch (_) {
      if (mounted) toast(context, tr('Немає доступу до камери.'));
    }
    if (!mounted) return;
    if (file == null) {
      context.go('/feed');
      return;
    }
    setState(() {
      photo = file;
      asked = true;
    });
  }

  @override
  Widget build(BuildContext context) {
    final shot = photo;
    return ScreenScroll(children: [
      PageTitle(tr('Новий пост')),
      if (shot == null) ...[
        if (!asked) const PostSkeleton(),
      ] else
        Composer(initialImages: [shot], onPosted: () => context.go('/feed')),
    ]);
  }
}

