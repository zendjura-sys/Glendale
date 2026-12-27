export 'ui/menu.dart' show SheetAction, SheetActions;

import 'collage.dart';
import 'core/safe_state.dart';
import 'ui/menu.dart';
import 'inline_format.dart';
import 'ui/flat_glass.dart' show glassMenu, GlassSurface, GlassTextField;
import 'core/widgets/notched_card.dart';
import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';

import 'affiliation_badges.dart';
import 'api.dart';
import 'best_hours.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'feed_less.dart';
import 'player_view.dart';
import 'plus.dart';
import 'shell.dart';
import 'screenshot_editor.dart';
import 'post_history.dart';
import 'reactors.dart';
import 'state.dart';
import 'theme.dart';
import 'track_edit.dart';
import 'zoom_photo.dart';
import 'ui/shared_art.dart';
import 'ui/morph_menu.dart';
import 'double_tap.dart';
import 'widgets.dart';
import 'i18n.dart';
import 'language_picker.dart';
import 'skeletons.dart';
import 'image_input.dart';
import 'media_pick.dart';
import 'speak.dart';
import 'ui/big_text.dart';
import 'ui/glass_controls.dart';
import 'reports.dart';

part 'post_media.dart';
part 'post_comments.dart';
part 'post_coauthor.dart';
part 'post_composer.dart';

final _visibility = {'public': (LucideIcons.globe, tr('Усім')), 'friends': (LucideIcons.usersRound, tr('Друзям')), 'private': (LucideIcons.lock, tr('Тільки мені'))};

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

class _PostCardState extends SafeState<PostCard> {
  late bool liked = widget.post['liked'] == true;
  late String? reaction = text(widget.post['reaction']) ?? (liked ? 'like' : null);
  late int likes = intOf(widget.post['likes_count']);
  late int comments = intOf(widget.post['comments_count']);
  late bool showComments = widget.expanded || maps(widget.post['comments']).isNotEmpty;
  bool fullText = false;
  // Спойлер прихований, доки людина не торкнеться.
  bool revealed = false;
  /// У самих даних запису, а не в картці: під час гортання картка створюється заново.
  bool get deleted => widget.post['deleted_here'] == true;
  set deleted(bool value) => widget.post['deleted_here'] = value;
  bool hidden = false;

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
          child: SheetActions(children: [
              for (final s in maps(d['series'])) SheetAction(icon: intOf(s['id']) == current ? LucideIcons.circleCheck : LucideIcons.listOrdered, label: '${text(s['title']) ?? ''} · ${s['count']}', onTap: () => Navigator.pop(sheet, intOf(s['id']))),
              if (current != null) SheetAction(icon: LucideIcons.x, label: tr('Прибрати із серії'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 0)),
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

  /// Співавтор чи запрошення змінилися: беремо лише це, решта картки лишається як була.
  void _together(Map<String, dynamic>? fresh) {
    if (!mounted) return;
    setState(() {
      for (final key in ['coauthor', 'coauthor_invite']) {
        fresh?[key] == null ? post.remove(key) : post[key] = fresh![key];
      }
      if (fresh != null) post['can'] = fresh['can'];
    });
  }

  void _copyLink() {
    Clipboard.setData(ClipboardData(text: '${Api.root}/posts/${post['id']}'));
    toast(context, tr('Посилання скопійовано.'));
  }

  Future<void> _menu(BuildContext button) async {
    final can = mapOf(post['can']);
    final api = AppScope.read(context).session.api;
    final choice = await showGcSheet<String>(
      context,
      from: button,
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
            if (likes > 0 && AppScope.read(context).session.pluginOn('reactions')) SheetAction(icon: LucideIcons.users, label: tr('Хто поставив реакцію'), onTap: () => Navigator.pop(sheet, 'who')),
            SheetAction(icon: LucideIcons.link, label: tr('Копіювати посилання'), onTap: () => Navigator.pop(sheet, 'link')),
            if (AppScope.read(context).session.pluginOn('listen_posts') && (text(post['body']) ?? '').isNotEmpty)
              SheetAction(icon: LucideIcons.volume2, label: tr('Слухати'), onTap: () => Navigator.pop(sheet, 'listen')),
            SheetAction(icon: post['saved'] == true ? LucideIcons.bookmarkCheck : LucideIcons.bookmark, label: post['saved'] == true ? tr('Прибрати зі збереженого') : tr('Зберегти'), onTap: () => Navigator.pop(sheet, 'save')),
            SheetAction(icon: LucideIcons.clock, label: tr('Прочитати пізніше'), onTap: () => Navigator.pop(sheet, 'later')),
            if (can['edit'] == true) SheetAction(icon: LucideIcons.pencil, label: tr('Редагувати'), onTap: () => Navigator.pop(sheet, 'edit')),
            if (can['history'] == true) SheetAction(icon: LucideIcons.history, label: tr('Історія правок'), onTap: () => Navigator.pop(sheet, 'history')),
            if (can['share'] == true) SheetAction(icon: LucideIcons.share2, label: tr('Поділитися на стіні'), onTap: () => Navigator.pop(sheet, 'share')),
            if (can['quote'] == true) SheetAction(icon: LucideIcons.quote, label: tr('Цитувати'), onTap: () => Navigator.pop(sheet, 'quote')),
            if (can['hide'] == true) SheetAction(icon: LucideIcons.eyeOff, label: tr('Не цікаво'), onTap: () => Navigator.pop(sheet, 'hide')),
            if (can['mute'] == true) SheetAction(icon: post['muted'] == true ? LucideIcons.volume2 : LucideIcons.volumeX, label: post['muted'] == true ? tr('Зняти заглушку') : tr('Заглушити'), onTap: () => Navigator.pop(sheet, 'mute')),
            if (can['invite_coauthor'] == true) SheetAction(icon: LucideIcons.userPlus, label: tr('Покликати співавтора'), onTap: () => Navigator.pop(sheet, 'coauthor')),
            if (post['coauthor'] is Map && [intOf(mapOf(post['coauthor'])['id']), intOf(mapOf(post['author'])['id'])].contains(AppScope.read(context).session.myId))
              SheetAction(icon: LucideIcons.userMinus, label: intOf(mapOf(post['coauthor'])['id']) == AppScope.read(context).session.myId ? tr('Вийти зі співавторів') : tr('Прибрати співавтора'), onTap: () => Navigator.pop(sheet, 'uncoauthor')),
            if (can['series'] == true) SheetAction(icon: LucideIcons.listOrdered, label: post['series'] is Map ? tr('Змінити серію') : tr('Додати в серію'), onTap: () => Navigator.pop(sheet, 'series')),
            if (can['archive'] == true) SheetAction(icon: post['archived'] == true ? LucideIcons.archiveRestore : LucideIcons.archive, label: post['archived'] == true ? tr('Повернути на стіну') : tr('В архів'), onTap: () => Navigator.pop(sheet, 'archive')),
            if (can['pin'] == true) SheetAction(icon: post['is_pinned'] == true ? LucideIcons.pinOff : LucideIcons.pin, label: post['is_pinned'] == true ? tr('Відкріпити') : tr('Закріпити'), onTap: () => Navigator.pop(sheet, 'pin')),
            if (can['slow_mode'] == true) SheetAction(icon: LucideIcons.timer, label: post['slow_mode'] is Map ? tr('Повільний режим: змінити') : tr('Повільний режим'), onTap: () => Navigator.pop(sheet, 'slow')),
            if (intOf(mapOf(post['author'])['id']) != AppScope.read(context).session.myId) SheetAction(icon: LucideIcons.flag, label: tr('Поскаржитися'), onTap: () => Navigator.pop(sheet, 'report')),
            if (can['delete'] == true) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити запис'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
          ],
        ),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'link') return _copyLink();
    if (choice == 'who') return showReactors(context, '/posts/${post['id']}/reactions');
    if (choice == 'history') return showPostHistory(context, intOf(post['id']));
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
        if (post['saved'] == true) {
          toast(context, tr('Збережено.'));
        } else {
          toastUndo(context, tr('Прибрано зі збереженого.'), () async {
            final again = await api.post(Api.site('/saved'), {'kind': 'post', 'id': post['id']});
            post['saved'] = again['saved'] == true;
            if (mounted) setState(() {});
          });
        }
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
        subtitle: tr('Один коментар від людини раз на обраний інтервал; діє годину.'),
        builder: (sheet) => SheetActions(children: [
          for (final (v, label) in [(0, tr('Вимкнути')), (15, tr('15 секунд')), (30, tr('30 секунд')), (60, tr('1 хвилина')), (120, tr('2 хвилини')), (300, tr('5 хвилин'))])
            SheetAction(icon: v == 0 ? LucideIcons.timerOff : LucideIcons.timer, label: label, onTap: () => Navigator.pop(sheet, v)),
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
        setState(() {
          // Цитувати можна лише опубліковане: правки чернетки не позначаємо.
          if (body.trim() != post['body'] && can['quote'] == true) {
            post['edited_at'] = DateTime.now().toUtc().toIso8601String();
            if (AppScope.read(context).session.pluginOn('post_history')) post['can'] = {...can, 'history': true};
          }
          post['body'] = body.trim();
        });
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
      if (await attempt(context, () => api.post(Api.site('/posts/${post['id']}/hide'), {'scope': 'post'}))) {
        setState(() => hidden = true);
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
    if (choice == 'coauthor') {
      final friend = await pickCoauthor(context, intOf(post['id']));
      if (friend == null || !mounted) return;
      await attempt(context, () async => _together(mapOf((await api.post(Api.site('/posts/${post['id']}/coauthor'), {'user_id': friend}))['post'])), success: tr('Запрошення надіслано.'));
      return;
    }
    if (choice == 'uncoauthor') {
      final mine = intOf(mapOf(post['author'])['id']) == AppScope.read(context).session.myId;
      await attempt(context, () async {
        final r = await api.delete(Api.site('/posts/${post['id']}/coauthor'));
        _together(r['post'] is Map ? mapOf(r['post']) : null);
      }, success: mine ? tr('Співавтора прибрано.') : tr('Ви більше не співавтор цього запису.'));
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
    if (choice == 'report') return reportContent(context, 'post', intOf(post['id']));
    if (choice == 'delete') {
      dynamic undo;
      if (!await attempt(context, () async {
        undo = (await api.delete('/api/v1/posts/${post['id']}'))['undo'];
      }) || !mounted) {
        return;
      }
      setState(() => deleted = true);
      final drop = widget.onDeleted;
      // Зі списку запис прибираємо, коли «Повернути» вже зникло; з його сторінки — одразу.
      Timer? later;
      toastUndo(context, tr('Запис видалено.'), () async {
        later?.cancel();
        await restoreDeleted(api, undo);
        deleted = false;
        if (mounted) setState(() {});
      });
      if (widget.expanded) {
        drop?.call();
      } else {
        later = Timer(const Duration(seconds: 6), () {
          if (deleted) drop?.call();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (deleted) return SizedBox.shrink();
    if (hidden) return HiddenPost(post: post, onRestore: () => setState(() => hidden = false));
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

    final quick = AppScope.read(context).session.quickReaction;
    return Padding(
      padding: EdgeInsets.only(bottom: 12),
      // Допис — цільна картка (NotchedCard): автор на рівні мітки «Допис», одна фігура без шва.
      child: NotchedCard(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 14),
        radius: 20,
        headerGap: 0,
        badge: NotchBadge(tr('Запис')),
        title: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                GestureDetector(
                  onTap: openWho,
                  child: SharedArt(tag: publisher == null ? 'u:${author['username']}' : null, child: Avatar(url: text(who['avatar_url']), name: name, size: 44, online: publisher == null && author['is_online'] == true, square: publisher != null, frame: publisher == null ? avatarFrameOf(author) : null)),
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
                          if (publisher == null) UserTitle(user: author),
                          if (badge != null) RoleBadge(title: text(badge['title']) ?? '', color: text(badge['color'])),
                          // Логотипи сім'ї, клану, сервера й гри (дотик — відомості).
                          if (publisher == null) AffiliationBadges(user: author),
                          if (publisher == null && post['coauthor'] is Map) ...[
                            Text(tr('і'), style: body(15, color: muted)),
                            GestureDetector(
                              onTap: () => context.push('/u/${mapOf(post['coauthor'])['username']}'),
                              child: Text(text(mapOf(post['coauthor'])['name']) ?? '', style: body(15, weight: FontWeight.w700)),
                            ),
                            if (mapOf(post['coauthor'])['is_verified'] == true) Icon(LucideIcons.badgeCheck, size: 15, color: primary),
                          ],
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
                            child: Text(post['edited_at'] == null ? ago(post['created_at']) : '${ago(post['created_at'])} · ${tr('змінено')}', style: body(12, color: muted)),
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
                              child: Pill(label: tr('{title} · частина {position} з {count}', {'title': text(mapOf(post['series'])['title']) ?? '', 'position': '${mapOf(post['series'])['position']}', 'count': '${mapOf(post['series'])['count']}'}), icon: LucideIcons.listOrdered, color: ink),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                Builder(builder: (button) => IconButton(
                  tooltip: tr('Дії з записом'),
                  onPressed: () => _menu(button),
                  icon: Icon(LucideIcons.ellipsis, color: muted),
                  visualDensity: VisualDensity.compact,
                )),
              ],
            ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (post['coauthor_invite'] is Map) CoauthorInviteBar(post: post, onChanged: _together),
            if (text(post['followed_topic']) case final topic?)
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => context.push('/t/${Uri.encodeComponent(topic)}'),
                child: Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(LucideIcons.hash, size: 13, color: muted),
                    const SizedBox(width: 4),
                    Flexible(child: Text(tr('Ви стежите за #{tag}', {'tag': topic}), style: body(12, color: muted), maxLines: 1, overflow: TextOverflow.ellipsis)),
                  ]),
                ),
              ),
            // Подвійний дотик по вмісту — улюблена реакція; посилання й фото спрацьовують як і раніше.
            DoubleTapReact(
              emoji: quick,
              behavior: HitTestBehavior.opaque,
              onReact: postReactionFor(quick) == null ? null : () => _react(postReactionFor(quick)!),
              child: SizedBox(
                width: double.infinity,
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
                  ],
                ),
              ),
            ),
            SizedBox(height: 14),
            Row(
              children: [
                ReactionButton(reaction: reaction, count: likes, onPick: _react, onWho: () => showReactors(context, '/posts/${post['id']}/reactions')),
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

const reactionGlyphs = [('like', '❤️', 'Подобається'), ('fire', '🔥', 'Вогонь'), ('laugh', '😂', 'Смішно'), ('gg', '🎮', 'Добре зіграно'), ('sad', '😢', 'Шкода')];

/// Одна кнопка реакції: дотик — «подобається» (або зняти свою), довге натискання — смужка емоцій.
class ReactionButton extends StatelessWidget {
  const ReactionButton({super.key, required this.reaction, required this.count, required this.onPick, this.onWho});
  final String? reaction;
  final int count;
  final ValueChanged<String> onPick;
  /// Остання кнопка смужки — хто поставив реакцію.
  final VoidCallback? onWho;

  Future<void> _openPicker(BuildContext context) async {
    final box = context.findRenderObject() as RenderBox?;
    if (box == null) return;
    final anchor = box.localToGlobal(Offset.zero);
    HapticFeedback.selectionClick();
    final who = onWho != null && count > 0;
    final stripWidth = (who ? 6 : 5) * 48.0 + 12;
    void done(String? picked) => picked == 'who' ? onWho?.call() : (picked == null ? null : onPick(picked));
    Widget strip(BuildContext menu) => Padding(
                  padding: const EdgeInsets.all(6),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (final (id, glyph, label) in reactionGlyphs)
                        Tooltip(
                          message: tr(label),
                          child: InkResponse(
                            onTap: () => Navigator.of(menu).pop(id),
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
                      if (who)
                        Tooltip(
                          message: tr('Хто поставив реакцію'),
                          child: InkResponse(
                            onTap: () => Navigator.of(menu).pop('who'),
                            radius: 24,
                            child: SizedBox(width: 48, height: 44, child: Icon(LucideIcons.users, size: 20, color: ink)),
                          ),
                        ),
                    ],
                  ),
                );
    if (canMorph(context, context)) {
      final picked = await showMorph<String>(context, from: context, width: stripWidth, radius: 30, label: tr('Реакція'), builder: strip);
      done(picked);
      return;
    }
    final picked = await showGeneralDialog<String>(
      context: context,
      barrierDismissible: true,
      barrierLabel: tr('Закрити'),
      barrierColor: Colors.transparent,
      transitionDuration: const Duration(milliseconds: 160),
      pageBuilder: (ctx, _, _) {
        final width = MediaQuery.sizeOf(ctx).width;
        final left = anchor.dx.clamp(8.0, width - stripWidth - 8);
        return Stack(
          children: [
            Positioned(
              left: left,
              top: anchor.dy - 62,
              child: GlassSurface(
                floating: true,
                radius: 30,
                child: strip(ctx),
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
    done(picked);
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

/// Плашка ролі біля ніка, як на сайті: роль команди (зі щитом) має перевагу над власною роллю GameCon+.
class UserTitle extends StatelessWidget {
  const UserTitle({required this.user, super.key});
  final Map<String, dynamic> user;

  static const _tones = {
    'sky': (Color(0xff0369a1), Color(0xff7dd3fc)),
    'emerald': (Color(0xff047857), Color(0xff6ee7b7)),
    'amber': (Color(0xffb45309), Color(0xfffde68a)),
    'rose': (Color(0xffbe123c), Color(0xfffda4af)),
    'violet': (Color(0xff6d28d9), Color(0xffc4b5fd)),
    'orange': (Color(0xffc2410c), Color(0xfffdba74)),
    'teal': (Color(0xff0f766e), Color(0xff5eead4)),
    'slate': (Color(0xff334155), Color(0xffe2e8f0)),
  };

  static Color tone(String? color) {
    final pair = _tones[color] ?? _tones['sky']!;
    return palette.isLight ? pair.$1 : pair.$2;
  }

  @override
  Widget build(BuildContext context) {
    final staff = user['staff_title'] is Map;
    final role = staff ? mapOf(user['staff_title']) : mapOf(user['title']);
    final name = text(role['name']);
    if (name == null) return const SizedBox.shrink();
    final color = tone(text(role['color']));
    return Container(
      constraints: const BoxConstraints(maxWidth: 190),
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(color: color.withValues(alpha: .15), borderRadius: BorderRadius.circular(6)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (staff) ...[Icon(LucideIcons.shieldCheck, size: 12, color: color), const SizedBox(width: 3)],
        Flexible(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(11, color: color, weight: FontWeight.w600))),
      ]),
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

class _PollBoxState extends SafeState<_PollBox> {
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
                      Icon(LucideIcons.listOrdered, size: 16, color: ink),
                      const SizedBox(width: 6),
                      Text(
                        tr('Серія записів · {count}', {'count': '${posts.length}'}),
                        style: body(12.5, color: ink, weight: FontWeight.w600),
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
