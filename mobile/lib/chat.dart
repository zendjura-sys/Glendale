import 'core/safe_state.dart';
import 'ui/glass_controls.dart' show pickGlassDate;
import 'ui/flat_glass.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:material_ui/material_ui.dart';

import 'core/widgets/arctic_glass/arctic_fit_text.dart';
import 'package:flutter/services.dart';
import 'package:gc_chat_bubbles/gc_chat_bubbles.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'ai_tools.dart';
import 'api.dart';
import 'data_saver.dart';
import 'catch_up.dart';
import 'chat_bots.dart';
import 'chat_bubble.dart';
import 'chat_call_plan.dart';
import 'chat_time_poll.dart';
import 'chat_cards.dart';
import 'chat_extras.dart';
import 'chat_fun.dart';
import 'chat_save.dart';
import 'chat_reminders.dart';
import 'double_tap.dart';
import 'group_stickers.dart';
import 'image_input.dart';
import 'voice_player.dart';
import 'chat_tools.dart';
import 'listen_together.dart';
import 'offline.dart';
import 'screenshot_editor.dart';
import 'posts.dart';
import 'push.dart';
import 'role_mentions.dart';
import 'reactors.dart';
import 'state.dart';
import 'theme.dart';
import 'video_note.dart';
import 'voice_note.dart';
import 'voice_room.dart';
import 'ui/thumb_bar.dart';
import 'widgets.dart';
import 'window_mode.dart';
import 'family_rally.dart';
import 'lookalike.dart';
import 'message_request.dart';
import 'i18n.dart';
import 'skeletons.dart';
import 'media_pick.dart';
import 'share_in.dart';
import 'ui/big_text.dart';
import 'ui/trail_pill.dart';
import 'notify_actions.dart';
import 'pause.dart';
import 'ui/menu.dart';

part 'chat_list.dart';
part 'chat_bubbles.dart';
part 'chat_panels.dart';
part 'chat_select.dart';
part 'chat_unread.dart';
part 'chat_past.dart';

class ChatScreen extends StatefulWidget {
  const ChatScreen({required this.id, this.message, this.save = false, super.key});
  final int id;

  /// Зі сповіщення «Листування збережено»: одразу показати файл.
  final bool save;

  /// Відкрити на цьому повідомленні (нагадування, обране).
  final int? message;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends SafeState<ChatScreen> with _Past, _UnreadTrail, _Selection {
  @override
  Map<String, dynamic>? conversation;
  @override
  final messages = <Map<String, dynamic>>[];
  bool hasMore = false;
  bool loadingOlder = false;
  Object? error;
  Timer? poll;
  @override
  final scroll = ScrollController();
  final input = TextEditingController();
  final focus = FocusNode();
  SharedPreferences? _prefs;
  String? _draftCache;
  bool _drafts = false;
  bool _draftListening = false;
  Timer? _draftTimer;
  Map<String, dynamic>? replyTo;
  Map<String, dynamic>? editing;
  final images = <XFile>[];
  final files = <PickedFile>[];
  bool sending = false;

  final recorder = VoiceRecorder();
  bool holding = false;
  bool locked = false;
  Offset drag = Offset.zero;
  @override
  final bubbleKeys = <int, GlobalKey>{};
  int? flashId;
  bool catchUpClosed = false;
  final _reacting = <int>{};
  List<Map<String, dynamic>> botCommands = const [];

  Api get api => AppScope.read(context).session.api;
  @override
  int? get myId => AppScope.read(context).session.myId;

  @override
  void initState() {
    super.initState();
    recorder.addListener(_onRecorder);
    recorder.onLimit = () => _stopVoice(send: true);
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      _armDrafts();
      _takeShared();
      final app = AppScope.read(context);
      VoicePlayer.instance
        ..prefs = app.session.prefs
        ..next = _voiceAfter
        ..pauseMusic = () {
          if (!app.player.playing) return false;
          unawaited(app.player.pause());
          return true;
        }
        ..resumeMusic = () => unawaited(app.player.toggle(forcePlay: true));
      await _load();
      if (mounted && widget.message != null && messages.isNotEmpty) await _jumpTo(widget.message!);
      if (mounted && widget.save && app.session.pluginOn('chat_save')) await showChatSave(context, widget.id);
    });
    unawaited(Push.instance?.seenChat(widget.id));
    Outbox.instance.addListener(_onOutbox);
    _queued = Outbox.instance.of('message', '/api/v1/messages/${widget.id}').length;
    poll = Timer.periodic(const Duration(seconds: 4), (_) => _refresh());
    scroll.addListener(() {
      if (scroll.position.pixels > scroll.position.maxScrollExtent - 300 && placed) _older();
      onTrailScroll();
    });
  }

  /// Скільки повідомлень цієї бесіди чекало в черзі; черга поменшала — підтягуємо надіслане.
  int _queued = 0;

  void _onOutbox() {
    final now = Outbox.instance.of('message', '/api/v1/messages/${widget.id}').length;
    final sent = now < _queued;
    _queued = now;
    if (sent && mounted) unawaited(_load());
  }

  @override
  void didUpdateWidget(covariant ChatScreen old) {
    super.didUpdateWidget(old);
    if (widget.message != null && widget.message != old.message && messages.isNotEmpty) unawaited(_jumpTo(widget.message!));
  }

  /// Наступне голосове нижче в чаті: вмикається саме, коли дограло попереднє.
  VoiceItem? _voiceAfter(int message) {
    Map<String, dynamic>? best;
    for (final m in messages) {
      final id = intOf(m['id']);
      if (id <= message || (best != null && id > intOf(best['id']))) continue;
      if (maps(m['attachments']).any((a) => a['type'] == 'voice')) best = m;
    }
    if (best == null) return null;
    return (message: intOf(best['id']), url: voiceUrl(maps(best['attachments']).firstWhere((a) => a['type'] == 'voice')));
  }

  /// Картинка чи GIF з клавіатури або буфера — у прев'ю над полем.
  void _addImage(XFile image) {
    if (!mounted || editing != null) return;
    if (images.length + files.length >= 10) return toast(context, tr('До одного повідомлення — не більше 10 файлів.'));
    setState(() => images.add(image));
  }

  @override
  void dispose() {
    if (VoicePlayer.instance.next == _voiceAfter) {
      VoicePlayer.instance.next = null;
      // Після кадру: сповіщати про зміни, поки екран розбирається, не можна.
      scheduleMicrotask(VoicePlayer.instance.stop);
    }
    Outbox.instance.removeListener(_onOutbox);
    poll?.cancel();
    _seenTimer?.cancel();
    _draftTimer?.cancel();
    if (_draftListening) input.removeListener(_scheduleDraft);
    // Останні символи могли ще не встигнути зберегтися (пауза 300 мс). Редагування чужого тексту не пишемо.
    if (_drafts && editing == null && _prefs != null) unawaited(ChatDrafts.write(_prefs!, widget.id, input.text));
    scroll.dispose();
    input.dispose();
    focus.dispose();
    recorder
      ..removeListener(_onRecorder)
      ..dispose();
    super.dispose();
  }

  void _onRecorder() {
    if (mounted) setState(() {});
  }

  /// Як useDraft на сайті: підставити збережене, якщо поле порожнє, далі писати з паузою 300 мс.
  /// Ключа `local_drafts` у профілі застосунку може не бути — тоді чернетки увімкнені, як дефолт сайту.
  void _armDrafts() {
    if (!mounted || _prefs != null) return;
    final session = AppScope.read(context).session;
    _prefs = session.prefs;
    final plugins = session.me?['plugins'];
    _drafts = plugins is! Map || !plugins.containsKey('local_drafts') || plugins['local_drafts'] == true;
    if (!_drafts) return;
    final saved = ChatDrafts.read(session.prefs, widget.id);
    _draftCache = saved;
    if (saved.isNotEmpty && input.text.trim().isEmpty && editing == null) {
      input.value = TextEditingValue(text: saved, selection: TextSelection.collapsed(offset: saved.length));
      setState(() {});
    }
    input.addListener(_scheduleDraft);
    _draftListening = true;
  }

  /// Надіслане сюди із системного «Поділитися»: лягає в поле, а відправляє людина сама.
  void _takeShared() {
    final share = ShareIn.instance.takeFor(widget.id);
    if (share == null || !mounted) return;
    setState(() {
      for (final file in share.files.take(10)) {
        if (file.video) {
          files.add((path: file.path, name: file.name));
        } else {
          images.add(XFile(file.path, name: file.name));
        }
      }
      if (share.text.isNotEmpty) {
        final next = [if (input.text.trim().isNotEmpty) input.text.trim(), share.text].join('\n');
        input.value = TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length));
      }
    });
  }

  void _scheduleDraft() {
    if (!_drafts || editing != null) return;
    // Пам’ять одразу, SharedPreferences — з паузою, як localStorage на сайті.
    _draftCache = input.text;
    _draftTimer?.cancel();
    _draftTimer = Timer(const Duration(milliseconds: 300), _flushDraft);
  }

  void _flushDraft() {
    _draftTimer?.cancel();
    if (!_drafts || editing != null) return;
    _draftCache ??= input.text;
    final prefs = _prefs;
    if (prefs == null) return;
    unawaited(ChatDrafts.write(prefs, widget.id, _draftCache!));
  }

  /// Повернути чернетку в поле (після редагування повідомлення поле знову порожнє).
  void _fillDraft() {
    final saved = _drafts ? (_draftCache ?? '') : '';
    input.value = TextEditingValue(text: saved, selection: TextSelection.collapsed(offset: saved.length));
  }

  Future<void> _load() async {
    try {
      final data = await api.get('/api/v1/messages/${widget.id}${conversation == null ? '?opening=1' : ''}');
      if (!mounted) return;
      final first = conversation == null;
      final history = mapOf(data['history']);
      setState(() {
        conversation = mapOf(data['conversation']);
        messages
          ..clear()
          ..addAll(maps(history['messages']));
        hasMore = history['has_more'] == true;
        error = null;
        // Відкрили на конкретному повідомленні — туди й гортаємо, а не до риски.
        if (first && widget.message == null) armMark(mapOf(data['conversation'])['unread_mark']);
        if (first && widget.message != null) placed = true;
      });
      markRead();
      if (devBotsOn(context)) {
        unawaited(loadBotCommands(api, widget.id).then((list) {
          if (mounted) setState(() => botCommands = list);
        }));
      }
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  /// Нові повідомлення й межа прочитаного (на сайті — через Reverb).
  Future<void> _refresh() async {
    if (conversation == null || sending) return;
    try {
      final data = await api.get('/api/v1/messages/${widget.id}');
      if (!mounted) return;
      final fresh = maps(mapOf(data['history'])['messages']);
      final freshIds = {for (final m in fresh) '${m['id']}'};
      final oldest = fresh.isEmpty ? 0 : intOf(fresh.first['id']);
      keepPlace();
      setState(() {
        conversation = mapOf(data['conversation']);
        // Замінюємо «вікно» останніх повідомлень, залишаючи старіші, підвантажені раніше.
        messages.removeWhere((m) => intOf(m['id']) >= oldest || freshIds.contains('${m['id']}'));
        messages.addAll(fresh);
      });
      markRead();
    } catch (_) {}
  }

  Future<void> _older() async {
    if (!hasMore || loadingOlder || messages.isEmpty) return;
    loadingOlder = true;
    try {
      final data = await api.get('/api/v1/messages/${widget.id}/history?before=${messages.first['id']}');
      if (!mounted) return;
      setState(() {
        messages.insertAll(0, maps(data['messages']));
        hasMore = data['has_more'] == true;
      });
    } catch (_) {
    } finally {
      loadingOlder = false;
    }
  }

  /// Своє надіслане: фонове оновлення могло вже принести його — тоді замінюємо, а не дублюємо.
  void _append(Object? raw) {
    if (raw is! Map) return;
    final message = mapOf(raw);
    leavePast();
    messages
      ..removeWhere((m) => m['id'] == message['id'])
      ..add(message);
  }

  /// Утримання кнопки надсилання: повідомлення прийде тихо — без звуку й вібрації.
  Future<void> _sendMenu() async {
    final quiet = await showGcSheet<bool>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          SheetAction(icon: LucideIcons.bellOff, label: tr('Надіслати без звуку'), onTap: () => Navigator.pop(sheet, true)),
        ]),
      ),
    );
    if (quiet == true && mounted) await _send(quiet: true);
  }

  Future<void> _send({Map<String, String>? extra, bool quiet = false}) async {
    final value = input.text.trim();
    if (sending) return;
    if (editing != null) return _saveEdit(value);
    if (value.isEmpty && images.isEmpty && files.isEmpty && extra == null) return;
    setState(() => sending = true);
    try {
      final fields = <String, String>{
        'client_key': Outbox.clientKey(),
        if (value.isNotEmpty && extra == null) 'body': value,
        if (replyTo != null) 'reply_to_id': '${replyTo!['id']}',
        if (quiet) 'quiet': '1',
        ...?extra,
      };
      final parts = <http.MultipartFile>[
        if (extra == null) for (final image in images) await http.MultipartFile.fromPath('images[]', image.path, filename: image.name),
        if (extra == null)
          for (final file in files)
            await http.MultipartFile.fromPath('files[]', file.path, filename: file.name),
      ];
      final Map<String, dynamic> data;
      try {
        data = await api.upload('/api/v1/messages/${widget.id}', fields, parts);
      } on ApiException catch (e) {
        // Немає зв’язку — у чергу: піде саме, щойно з’явиться мережа (група 14D).
        if (!Outbox.waits(e)) rethrow;
        await Outbox.instance.add(
          kind: 'message',
          path: '/api/v1/messages/${widget.id}',
          fields: fields,
          files: extra != null ? const [] : [
            for (final image in images) (field: 'images[]', path: image.path, name: image.name),
            for (final file in files)
              (field: 'files[]', path: file.path, name: file.name),
          ],
          label: value.isEmpty ? tr('Вкладення') : value,
        );
        if (!mounted) return;
        setState(() {
          if (extra == null) {
            input.clear();
            images.clear();
            files.clear();
            _flushDraft();
          }
          replyTo = null;
        });
        toast(context, tr('Немає мережі — повідомлення в черзі, надішлемо саме.'));
        return;
      }
      if (!mounted) return;
      setState(() {
        _append(data['message']);
        // Відповідь приймає запит на листування.
        conversation?['request'] = false;
        if (extra == null) {
          input.clear();
          images.clear();
          files.clear();
          _flushDraft();
        }
        replyTo = null;
      });
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> _saveEdit(String value) async {
    final message = editing!;
    if (value.isEmpty) return;
    setState(() => sending = true);
    try {
      final data = await api.patch(Api.site('/messages/${widget.id}/messages/${message['id']}'), {'body': value});
      if (!mounted) return;
      setState(() {
        if (data['message'] is Map) replaceMessage(mapOf(data['message']));
        editing = null;
        _fillDraft();
      });
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  /// Запис голосу чи відео: немає мережі — чекає в черзі разом із файлом (тоді повертає null).
  Future<Map<String, dynamic>?> _uploadOrQueue(Map<String, String> fields, ({String field, String path, String name}) file, String label) async {
    final path = '/api/v1/messages/${widget.id}';
    final all = {'client_key': Outbox.clientKey(), ...fields};
    try {
      return await api.upload(path, all, [await http.MultipartFile.fromPath(file.field, file.path, filename: file.name)]);
    } on ApiException catch (e) {
      if (!Outbox.waits(e)) rethrow;
      await Outbox.instance.add(kind: 'message', path: path, fields: all, files: [file], label: label);
      if (!mounted) return null;
      setState(() => replyTo = null);
      toast(context, tr('Немає мережі — повідомлення в черзі, надішлемо саме.'));
      return null;
    }
  }

  // ── Голосові ──

  Future<void> _startVoice({required bool hold}) async {
    if (recorder.active || sending) return;
    holding = hold;
    locked = !hold;
    drag = Offset.zero;
    final player = AppScope.read(context).player;
    if (player.engine.playing) unawaited(player.engine.pause());
    final ok = await recorder.start(bitRate: DataSaver.voiceBitrate(AppScope.read(context).session.me?['prefs']));
    if (!mounted) return;
    if (!ok) {
      toast(context, tr('Дозвольте доступ до мікрофона в налаштуваннях, щоб записувати голосові.'));
      return;
    }
    // Палець відпустили, поки система питала дозвіл.
    if (hold && !holding) {
      await recorder.cancel();
      return;
    }
    unawaited(HapticFeedback.mediumImpact());
  }

  Future<void> _stopVoice({required bool send}) async {
    if (!recorder.active) return;
    final tooShort = recorder.elapsed < const Duration(milliseconds: 700);
    holding = false;
    locked = false;
    drag = Offset.zero;
    if (!send || tooShort) {
      await recorder.cancel();
      if (send && tooShort && mounted) toast(context, tr('Утримуйте мікрофон, щоб записати голосове.'));
      return;
    }
    final note = await recorder.finish();
    if (note != null) await _sendVoice(note);
  }

  /// Відеокружок: системна камера або коротке відео з галереї (окремого пакета камери немає).
  Future<void> _videoNote() async {
    if (recorder.active || sending) return;
    final choice = await showGcSheet<String>(
      context,
      title: tr('Відеокружок'),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          _AttachOption(icon: LucideIcons.camera, title: tr('Зняти'), subtitle: tr('Фронтальна камера, до 60 с'), onTap: () => Navigator.pop(sheet, 'camera')),
          _AttachOption(icon: LucideIcons.image, title: tr('З галереї'), subtitle: tr('Коротке відео до 60 с'), onTap: () => Navigator.pop(sheet, 'gallery')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    final XFile? file;
    try {
      file = await MediaPick.video(
        source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery,
        preferredCameraDevice: CameraDevice.front,
        maxDuration: const Duration(seconds: videoNoteMaxSeconds),
      );
    } catch (_) {
      if (mounted) toast(context, tr('Немає доступу до камери або мікрофона.'));
      return;
    }
    if (file == null || !mounted) return;
    final prepared = await prepareVideoNote(path: file.path, name: file.name, mime: file.mimeType);
    if (!mounted) return;
    if (prepared.error != null) {
      toast(context, prepared.error!);
      return;
    }
    await _sendVideoNote(prepared);
  }

  Future<void> _sendVideoNote(PreparedVideoNote note) async {
    final path = note.path;
    final filename = note.filename;
    final seconds = note.seconds;
    if (path == null || filename == null || seconds == null) return;
    setState(() => sending = true);
    try {
      final data = await _uploadOrQueue(
        {
          'video_duration': '$seconds',
          if (replyTo != null) 'reply_to_id': '${replyTo!['id']}',
        },
        (field: 'video_note', path: path, name: filename),
        tr('Відеоповідомлення'),
      );
      if (data == null) return;
      if (!mounted) return;
      setState(() {
        _append(data['message']);
        replyTo = null;
      });
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> _sendVoice(VoiceNote note) async {
    setState(() => sending = true);
    try {
      final data = await _uploadOrQueue(
        {
          'voice_duration': '${note.seconds}',
          'voice_waveform': jsonEncode(note.waveform),
          if (replyTo != null) 'reply_to_id': '${replyTo!['id']}',
        },
        (field: 'voice', path: note.path, name: 'voice.m4a'),
        tr('Голосове повідомлення'),
      );
      if (data == null) return;
      if (!mounted) return;
      setState(() {
        _append(data['message']);
        replyTo = null;
      });
      if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  void _onHoldMove(LongPressMoveUpdateDetails details) {
    if (!recorder.active || locked) return;
    setState(() => drag = details.offsetFromOrigin);
    if (drag.dx < -110) {
      unawaited(HapticFeedback.lightImpact());
      unawaited(_stopVoice(send: false));
    } else if (drag.dy < -80) {
      unawaited(HapticFeedback.selectionClick());
      setState(() {
        locked = true;
        holding = false;
        drag = Offset.zero;
      });
    }
  }

  void _onHoldEnd() {
    if (locked) return;
    holding = false;
    if (recorder.active) unawaited(_stopVoice(send: true));
  }

  // ── Відповіді ──

  void _reply(Map<String, dynamic> message) {
    unawaited(HapticFeedback.lightImpact());
    setState(() {
      final wasEditing = editing != null;
      editing = null;
      if (wasEditing) _fillDraft();
      replyTo = message;
    });
    focus.requestFocus();
  }

  /// Прокручує до повідомлення, на яке відповіли, підвантажуючи старіші за потреби.
  @override
  Future<void> _jumpTo(int id) async {
    if (past != null) return _flash(id);
    var pages = 0;
    for (var attempt = 0; attempt < 40 && mounted; attempt++) {
      final target = bubbleKeys[id]?.currentContext;
      if (target != null && target.mounted) return _flash(id);
      // Щойно завантажили бесіду — список ще не намальовано.
      if (!scroll.hasClients) {
        await WidgetsBinding.instance.endOfFrame;
        continue;
      }
      final position = scroll.position;
      final known = messages.any((m) => intOf(m['id']) == id);
      // Недалеке догортуємо, далеке показуємо окремо разом із розмовою навколо.
      if (!known && (pages >= 3 || (position.pixels >= position.maxScrollExtent - 1 && !hasMore))) break;
      scroll.jumpTo(math.min(position.pixels + position.viewportDimension * 0.8, position.maxScrollExtent));
      if (!known) {
        pages++;
        await _older();
      }
      await WidgetsBinding.instance.endOfFrame;
    }
    if (mounted) await showMessageAround(context, conversation: widget.id, message: id);
  }

  /// Показати повідомлення: видиме — підсвітити на місці, далеке — разом із розмовою навколо.
  Future<void> _flash(int id) async {
    final target = bubbleKeys[id]?.currentContext;
    if (target == null || !target.mounted) return showMessageAround(context, conversation: widget.id, message: id);
    await Scrollable.ensureVisible(target, alignment: 0.4, duration: const Duration(milliseconds: 350), curve: Curves.easeOutCubic);
    if (!mounted) return;
    setState(() => flashId = id);
    await Future<void>.delayed(const Duration(seconds: 2));
    if (mounted && flashId == id) setState(() => flashId = null);
  }

  Future<void> _attach() async {
    final chat = mapOf(conversation);
    final group = chat['type'] == 'group';
    final planning = chat['can_call'] == true && chat['calls_enabled'] == true && chat['community_channel_id'] == null && AppScope.read(context).session.pluginOn('call_plans');
    final modules = AppScope.read(context).session.modules;
    final copied = await clipboardHasImage();
    if (!mounted) return;
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          _AttachOption(icon: LucideIcons.image, title: tr('Фото'), subtitle: 'JPG, PNG, WebP, GIF', onTap: () => Navigator.pop(sheet, 'photo')),
          if (copied) _AttachOption(icon: LucideIcons.clipboardPaste, title: tr('Вставити картинку'), subtitle: tr('Скопійовану в буфер'), onTap: () => Navigator.pop(sheet, 'paste')),
          if (AppScope.read(context).session.pluginOn('view_once'))
            _AttachOption(icon: LucideIcons.eye, title: tr('Фото на один перегляд'), subtitle: tr('Відкриється лише раз'), onTap: () => Navigator.pop(sheet, 'once')),
          _AttachOption(icon: LucideIcons.file, title: tr('Файл'), subtitle: tr('до 50 МБ'), onTap: () => Navigator.pop(sheet, 'file')),
          _AttachOption(icon: LucideIcons.userRound, title: tr('Контакт'), subtitle: tr('Пошук на GameCon'), onTap: () => Navigator.pop(sheet, 'contact')),
          if (group)
            _AttachOption(icon: LucideIcons.chartBar, title: tr('Опитування'), subtitle: tr('Голосування в групі'), onTap: () => Navigator.pop(sheet, 'poll')),
          if (group && AppScope.read(context).session.pluginOn('time_polls'))
            _AttachOption(icon: LucideIcons.calendarCheck, title: tr('Коли всім зручно'), subtitle: tr('Обрати час разом'), onTap: () => Navigator.pop(sheet, 'time-poll')),
          if (planning) _AttachOption(icon: LucideIcons.calendarClock, title: tr('Запланувати дзвінок'), subtitle: tr('Тема, час і нагадування'), onTap: () => Navigator.pop(sheet, 'call-plan')),
          if (modules == null || modules.contains('music'))
            _AttachOption(icon: LucideIcons.music2, title: tr('Музика'), subtitle: tr('Пісня з обкладинкою'), onTap: () => Navigator.pop(sheet, 'track')),
          if (modules == null || modules.contains('games'))
            _AttachOption(icon: LucideIcons.gamepad2, title: tr('Гра'), subtitle: tr('Назва, жанри й постер'), onTap: () => Navigator.pop(sheet, 'game')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    switch (choice) {
      case 'photo':
        final picked = await MediaPick.images(imageQuality: 88);
        if (picked.isNotEmpty) setState(() => images.addAll(picked.take(10 - images.length - files.length)));
      case 'paste':
        final pasted = await clipboardImage();
        if (pasted != null) _addImage(pasted);
      case 'file':
        final result = await MediaPick.files(allowMultiple: true);
        if (result.isNotEmpty) setState(() => files.addAll(result.take(10 - images.length - files.length)));
      case 'once':
        final picked = await MediaPick.image(imageQuality: 88);
        if (picked != null) await _sendOnce(picked);
      case 'contact':
        final user = await _pickContact();
        if (user != null) await _send(extra: {'contact_id': '${user['id']}'});
      case 'poll':
        await _createPoll();
      case 'time-poll':
        _sent(await askTime(context, conversation: widget.id));
      case 'call-plan':
        _sent(await planCall(context, conversation: widget.id));
      case 'track' || 'game':
        final card = await showGcSheet<Map<String, dynamic>>(
          context,
          title: switch (choice) { 'track' => tr('Музика в чат'), _ => tr('Гра в чат') },
          height: MediaQuery.sizeOf(context).height * 0.75,
          builder: (sheet) => ChatCardPicker(kind: choice, onPick: (card) => Navigator.pop(sheet, card)),
        );
        if (card != null) await _send(extra: {'card[kind]': '${card['kind']}', 'card[id]': '${card['id']}'});
    }
  }

  /// Нове опитування в групі: питання, 2–10 варіантів, кілька відповідей, анонімно.
  Future<void> _createPoll() async {
    final question = TextEditingController();
    final options = [TextEditingController(), TextEditingController()];
    final retired = <TextEditingController>[];
    var multiple = false;
    var anonymous = false;
    var busy = false;
    final created = await showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Опитування'),
      height: MediaQuery.sizeOf(context).height * 0.78,
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) {
          final filled = [for (final o in options) if (o.text.trim().isNotEmpty) o.text.trim()];
          final ready = question.text.trim().length >= 2 && filled.length >= 2;
          Future<void> submit() async {
            if (busy || !ready) return;
            setSheet(() => busy = true);
            try {
              final data = await api.post(Api.site('/messages/${widget.id}/polls'), {
                'question': question.text.trim(),
                'options': filled,
                'multiple': multiple,
                'anonymous': anonymous,
              });
              if (sheet.mounted && data['message'] is Map) Navigator.pop(sheet, mapOf(data['message']));
            } catch (e) {
              if (sheet.mounted) {
                setSheet(() => busy = false);
                toast(sheet, e);
              }
            }
          }

          return SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              GlassTextField(child: TextField(
                controller: question,
                maxLength: 200,
                autofocus: true,
                onChanged: (_) => setSheet(() {}),
                decoration: InputDecoration(hintText: tr('Питання'), counterText: ''),
              )),
              for (var i = 0; i < options.length; i++)
                Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                  Expanded(
                    child: GlassTextField(child: TextField(
                      controller: options[i],
                      maxLength: 80,
                      onChanged: (_) => setSheet(() {}),
                      decoration: InputDecoration(hintText: tr('Варіант {n}', {'n': '${i + 1}'}), counterText: ''),
                    )),
                  ),
                  if (options.length > 2)
                    IconButton(
                      tooltip: tr('Прибрати варіант'),
                      onPressed: () {
                        final removed = options[i];
                        setSheet(() {
                          options.removeAt(i);
                          retired.add(removed);
                        });
                      },
                      icon: NeonIcon(LucideIcons.x, size: 18, color: muted),
                    ),
                ]),
              if (options.length < 10)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () => setSheet(() => options.add(TextEditingController())),
                    icon: const Icon(LucideIcons.plus, size: 16),
                    label: Text(tr('Додати варіант')),
                  ),
                ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: multiple,
                onChanged: busy ? null : (v) => setSheet(() => multiple = v),
                title: Text(tr('Можна обрати кілька'), style: body(14)),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: anonymous,
                onChanged: busy ? null : (v) => setSheet(() => anonymous = v),
                title: Text(tr('Анонімне — не показувати, хто як голосував'), style: body(14)),
              ),
              const SizedBox(height: 8),
              PrimaryButton(
                label: tr('Надіслати опитування'),
                icon: LucideIcons.chartBar,
                busy: busy,
                onPressed: busy || !ready ? null : () => unawaited(submit()),
              ),
            ]),
          );
        },
      ),
    );
    question.dispose();
    for (final o in [...options, ...retired]) {
      o.dispose();
    }
    _sent(created);
  }

  /// Нова картка (опитування, запланований дзвінок) — у чат і до неї.
  void _sent(Map<String, dynamic>? created) {
    if (created == null || !mounted) return;
    setState(() => _append(created));
    if (scroll.hasClients) unawaited(scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut));
  }

  /// Одне фото «на один перегляд» — одразу, без підпису.
  Future<void> _sendOnce(XFile image) async {
    setState(() => sending = true);
    try {
      final data = await api.upload('/api/v1/messages/${widget.id}', {'view_once': '1'}, [await http.MultipartFile.fromPath('images[]', image.path, filename: image.name)]);
      if (mounted && data['message'] is Map) setState(() => _append(mapOf(data['message'])));
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<Map<String, dynamic>?> _pickContact() {
    return showGcSheet<Map<String, dynamic>>(
      context,
      title: tr('Надіслати контакт'),
      height: MediaQuery.sizeOf(context).height * 0.7,
      builder: (sheet) => _ContactPicker(onPick: (user) => Navigator.pop(sheet, user)),
    );
  }

  Future<void> _stickers() async {
    final sticker = await showGcSheet<Map<String, dynamic>>(
      context,
      height: MediaQuery.sizeOf(context).height * 0.55,
      builder: (sheet) => _StickerPicker(
        onSticker: (sticker) => Navigator.pop(sheet, sticker),
        onEmoji: (emoji) {
          final selection = input.selection;
          final at = selection.isValid ? selection.start : input.text.length;
          input.text = input.text.replaceRange(at, selection.isValid ? selection.end : at, emoji);
          input.selection = TextSelection.collapsed(offset: at + emoji.length);
          setState(() {});
        },
      ),
    );
    if (sticker != null) await _send(extra: {'sticker_id': '${sticker['id']}'});
  }

  /// Є кого показати; в анонімному опитуванні не показуємо нікого.
  bool _reactorsShown(Map<String, dynamic> message) => maps(message['reactions']).isNotEmpty && mapOf(message['poll'])['anonymous'] != true;

  Future<void> _messageMenu(Map<String, dynamic> message) async {
    final own = intOf(mapOf(message['user'])['id']) == myId;
    final hasText = (text(message['body']) ?? '').isNotEmpty;
    final session = AppScope.read(context).session;
    final chat = conversation ?? const {};
    final group = chat['type'] == 'group';
    final threads = group && session.pluginOn('chat_threads');
    final canPin = session.pluginOn('chat_pins') && (chat['can_pin'] == true || (!group && chat['can_pin'] != false));
    final pinned = maps(chat['pins']).any((p) => intOf(p['id']) == intOf(message['id']));
    final reactionsOn = session.pluginOn('message_reactions') && message['type'] != 'system';
    final system = message['type'] == 'system';
    final canForward = _Selection.forwardable(message) && session.pluginOn('forward_message');
    final linkable = !system && session.pluginOn('message_links');
    final canStar = !system && session.pluginOn('favorite_messages');
    final canBan = canOfferGuestBan(chat, message, ipBansOn: session.pluginOn('ip_bans'), isAdmin: session.isAdmin, myRole: text(chat['my_role']));
    final canRestrict = !own && canOfferChatRestrict(chat, message, restrictionsOn: session.pluginOn('chat_restrictions'));
    final choice = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          if (reactionsOn) _ReactionPicker(mine: _myReaction(message), onPick: (emoji) => Navigator.pop(sheet, emoji)),
          if (reactionsOn && _reactorsShown(message)) SheetAction(icon: LucideIcons.users, label: tr('Хто поставив реакцію'), onTap: () => Navigator.pop(sheet, 'who')),
          SheetAction(icon: LucideIcons.reply, label: tr('Відповісти'), onTap: () => Navigator.pop(sheet, 'reply')),
          if (threads) SheetAction(icon: LucideIcons.messagesSquare, label: tr('Відповісти в гілці'), onTap: () => Navigator.pop(sheet, 'thread')),
          if (canPin) SheetAction(icon: LucideIcons.pin, label: pinned ? tr('Відкріпити') : tr('Закріпити'), onTap: () => Navigator.pop(sheet, 'pin')),
          if (canForward) SheetAction(icon: LucideIcons.forward, label: tr('Переслати'), onTap: () => Navigator.pop(sheet, 'forward')),
          if (pickable(message)) SheetAction(icon: LucideIcons.circleCheckBig, label: tr('Обрати'), onTap: () => Navigator.pop(sheet, 'select')),
          if (canStar) SheetAction(icon: LucideIcons.star, label: message['starred'] == true ? tr('Прибрати з обраних') : tr('В обрані'), onTap: () => Navigator.pop(sheet, 'star')),
          if (!system && session.pluginOn('message_reminders')) SheetAction(icon: LucideIcons.alarmClock, label: tr('Нагадати'), onTap: () => Navigator.pop(sheet, 'remind')),
          if (hasText) SheetAction(icon: LucideIcons.copy, label: tr('Копіювати текст'), onTap: () => Navigator.pop(sheet, 'copy')),
          if (linkable) SheetAction(icon: LucideIcons.link, label: tr('Копіювати посилання'), onTap: () => Navigator.pop(sheet, 'link')),
          if (own && hasText && message['type'] == 'text') SheetAction(icon: LucideIcons.pencil, label: tr('Редагувати'), onTap: () => Navigator.pop(sheet, 'edit')),
          if (own) SheetAction(icon: LucideIcons.trash2, label: tr('Видалити'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'delete')),
          if (!own && hasText && I18n.translate) SheetAction(icon: LucideIcons.languages, label: tr('Перекласти'), onTap: () => Navigator.pop(sheet, 'translate')),
          if (canRestrict) SheetAction(icon: LucideIcons.gavel, label: tr('Тайм-аут або виключення'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'restrict')),
          if (canBan) SheetAction(icon: LucideIcons.ban, label: tr('Заблокувати гостя'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'ban')),
          if (!own) SheetAction(icon: LucideIcons.flag, label: tr('Поскаржитися'), color: dangerSoft, onTap: () => Navigator.pop(sheet, 'report')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    if (messageReactions.contains(choice)) {
      final mine = _myReaction(message);
      await _react(message, choice == mine ? null : choice);
      return;
    }
    switch (choice) {
      case 'who':
        await showReactors(context, '/messages/${widget.id}/messages/${message['id']}/reactions');
      case 'thread':
        await _openThread(message);
      case 'select':
        pick(message);
      case 'pin':
        try {
          final r = await api.post(Api.site('/messages/${widget.id}/messages/${message['id']}/pin'));
          if (mounted) setState(() => conversation?['pins'] = r['pins']);
        } catch (e) {
          if (mounted) toast(context, e);
        }
      case 'forward':
        if (await forwardMessages(context, conversation: widget.id, ids: [intOf(message['id'])]) && mounted) await _refresh();
      case 'star':
        try {
          final r = await api.post(Api.site('/messages/${widget.id}/messages/${message['id']}/favorite'));
          if (!mounted) return;
          setState(() => message['starred'] = r['starred'] == true);
          toast(context, r['starred'] == true ? tr('Збережено в «Обраних повідомленнях».') : tr('Прибрано з обраних.'));
        } catch (e) {
          if (mounted) toast(context, e);
        }
      case 'remind':
        await remindMessage(context, conversation: widget.id, message: intOf(message['id']));
      case 'reply':
        _reply(message);
      case 'copy':
        await Clipboard.setData(ClipboardData(text: text(message['body']) ?? ''));
        if (mounted) toast(context, tr('Скопійовано.'));
      case 'link':
        await Clipboard.setData(ClipboardData(text: '${Api.root}/messages/${widget.id}?m=${message['id']}'));
        if (mounted) toast(context, tr('Посилання скопійовано.'));
      case 'edit':
        _flushDraft();
        setState(() {
          replyTo = null;
          editing = message;
          input.text = text(message['body']) ?? '';
        });
        focus.requestFocus();
      case 'delete':
        if (!await confirm(context, tr('Видалити повідомлення?'), text: tr('Його не побачить ніхто з учасників.'), action: tr('Видалити'), danger: true)) return;
        if (!mounted) return;
        if (await attempt(context, () => api.delete(Api.site('/messages/${widget.id}/messages/${message['id']}')))) {
          setState(() => dropMessages([intOf(message['id'])]));
        }
      case 'report':
        await _report(message);
      case 'ban':
        await _banGuest(message);
      case 'restrict':
        final user = mapOf(message['user']);
        if (await showChatRestrict(context, conversationId: widget.id, user: user) && mounted) await _refresh();
      case 'translate':
        await _translate(message);
    }
  }

  /// Емодзі, який поставила ця людина (одна реакція на повідомлення).
  String? _myReaction(Map<String, dynamic> message) {
    final me = myId;
    if (me == null) return null;
    for (final reaction in maps(message['reactions'])) {
      final ids = reaction['user_ids'];
      if (ids is List && ids.any((id) => intOf(id) == me)) return text(reaction['emoji']);
    }
    return null;
  }

  /// Поставити або замінити реакцію. null — зняти (той самий емодзі ще раз).
  Future<void> _react(Map<String, dynamic> message, String? emoji) async {
    final id = intOf(message['id']);
    if (message['type'] == 'system' || _reacting.contains(id)) return;
    _reacting.add(id);
    try {
      final data = await api.post(Api.site('/messages/${widget.id}/messages/$id/react'), {'emoji': emoji});
      if (!mounted) return;
      final updated = data['message'];
      if (updated is Map) {
        setState(() {
          replaceMessage(mapOf(updated));
        });
      }
    } catch (e) {
      if (mounted) toast(context, e);
    } finally {
      _reacting.remove(id);
    }
  }

  Future<void> _openReactions(Map<String, dynamic> message) async {
    final mine = _myReaction(message);
    final picked = await showGcSheet<String>(
      context,
      title: tr('Реакція'),
      builder: (sheet) => _ReactionPicker(mine: mine, onPick: (emoji) => Navigator.pop(sheet, emoji)),
    );
    if (!mounted || picked == null) return;
    await _react(message, picked == mine ? null : picked);
  }

  /// Гілка під повідомленням групи — у шторці; після закриття оновлюємо лічильник.
  Future<void> _openThread(Map<String, dynamic> message) async {
    await showGcSheet<void>(
      context,
      title: tr('Гілка'),
      height: MediaQuery.sizeOf(context).height * 0.8,
      builder: (sheet) => Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: ThreadSheet(conversationId: widget.id, rootId: intOf(message['id']))),
    );
    unawaited(_refresh());
  }

  Future<void> _editNote() async {
    final saved = await editChatNote(context, widget.id, text(conversation?['note']));
    if (saved != null && mounted) setState(() => conversation?['note'] = saved.isEmpty ? null : saved);
  }

  /// Переклад повідомлення мовою інтерфейсу (DeepL, кешується на сервері).
  Future<void> _translate(Map<String, dynamic> message) async {
    try {
      final result = await api.post('/api/v1/translate', {'type': 'message', 'id': message['id']});
      if (!mounted) return;
      if (result['same'] == true) {
        toast(context, tr('Текст уже вашою мовою.'));
        return;
      }
      await showGcSheet<void>(
        context,
        title: tr('Переклад'),
        builder: (sheet) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: SelectableText(text(result['translation']) ?? '', style: body(15, color: ink).copyWith(height: 1.45)),
        ),
      );
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  /// Бан гостя гостьового чату: той самий строк і «на всьому сайті», що в діалозі сайту. Повідомлення зникає.
  Future<void> _banGuest(Map<String, dynamic> message) async {
    final session = AppScope.read(context).session;
    final staff = session.isAdmin || session.me?['role'] == 'moderator';
    final channelId = int.tryParse('${conversation?['community_channel_id']}');
    final guestChat = conversation?['guest_chat'] == true || (channelId != null && channelId > 0);
    final banned = await confirmGuestBan(
      context,
      conversationId: widget.id,
      messageId: intOf(message['id']),
      guestName: messageGuestName(message),
      canEverywhere: staff,
      preferEverywhere: staff && !guestChat,
    );
    if (banned && mounted) setState(() => dropMessages([intOf(message['id'])]));
  }

  /// Скарга на повідомлення — потрапляє в Адмінку → Модерація (а в чаті сім’ї — ще й керівництву).
  Future<void> _report(Map<String, dynamic> message) async {
    final reasons = [('spam', tr('Спам або реклама')), ('abuse', tr('Образи чи мат')), ('scam', tr('Шахрайство')), ('child_safety', tr('Загроза дитині, сексуальна експлуатація')), ('other', tr('Інше'))];
    final reason = await showGcSheet<String>(
      context,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          for (final r in reasons) SheetAction(icon: LucideIcons.flag, label: r.$2, onTap: () => Navigator.pop(sheet, r.$1)),
        ]),
      ),
    );
    if (!mounted || reason == null) return;
    await attempt(
      context,
      () => api.post(Api.site('/messages/${widget.id}/messages/${message['id']}/report'), {'reason': reason}),
      success: tr('Дякуємо! Скаргу надіслано модераторам.'),
    );
  }

  Future<void> _toggleMute() async {
    final next = conversation?['is_muted'] != true;
    if (await attempt(context, () => api.post('/api/v1/messages/${widget.id}/mute', {'muted': next}), success: next ? tr('Сповіщення вимкнено.') : tr('Сповіщення увімкнено.'))) {
      setState(() => conversation?['is_muted'] = next);
    }
  }

  @override
  Widget build(BuildContext context) {
    final chat = conversation;
    if (chat == null) {
      return error != null
          ? Center(child: Padding(padding: const EdgeInsets.all(20), child: EmptyState(icon: LucideIcons.messageCircle, title: tr('Чат недоступний'), text: '$error', action: tr('Назад'), onAction: () => context.go('/messages'))))
          : const ScreenSkeleton(id: 'chat', like: SkeletonLike.chat);
    }
    final channel = intOf(chat['community_channel_id']) > 0;
    final group = chat['type'] == 'group';
    final session = AppScope.of(context).session;
    final backgroundsOn = session.pluginOn('chat_backgrounds');
    final timeout = chatTimeoutText(chat['timeout_until']);
    final locked = chat['can_write'] == false || timeout != null;
    final peer = chat['peer'] is Map ? mapOf(chat['peer']) : null;
    final readUpTo = intOf(chat['read_up_to']);
    final reversed = messages.reversed.toList();
    final unreadAt = lineAt;
    final subtitle = group
        ? '${chat['members_count']} ${plural(intOf(chat['members_count']), 'учасник', 'учасники', 'учасників')}'
        : (peer?['is_online'] == true ? tr('онлайн') : (text(peer?['last_seen_at']) != null ? lastActivity(peer?['gender'], ago(peer?['last_seen_at'])) : ''));

    Widget row(Map<String, dynamic> message, Map<String, dynamic>? previous) {
      final day = _dayOf(message['created_at']);
      final showDay = previous == null || _dayOf(previous['created_at']) != day;
      final id = intOf(message['id']);
      final reactionsOn = session.pluginOn('message_reactions') && message['type'] != 'system';
      final bubble = _Bubble(
        message: message,
        own: intOf(mapOf(message['user'])['id']) == myId,
        group: group,
        channel: channel,
        read: id <= readUpTo,
        onMenu: id <= 0 ? () {} : () => _messageMenu(message),
        onQuote: _jumpTo,
        onBotResult: _botResult,
        veilPhotos: chat['photos_from'] is List && !(chat['photos_from'] as List).contains(intOf(mapOf(message['user'])['id'])),
        held: chat['request'] == true,
        conversationId: widget.id,
        onThread: () => _openThread(message),
        canReact: reactionsOn,
        canClosePoll: group && chat['can_pin'] == true,
        mine: _myReaction(message),
        onToggle: reactionsOn ? (emoji) => _react(message, emoji) : null,
        onAdd: reactionsOn ? () => _openReactions(message) : null,
        onWho: reactionsOn && _reactorsShown(message) ? () => showReactors(context, '/messages/${widget.id}/messages/${message['id']}/reactions') : null,
      );
      // Мій дзвінок без відповіді, і після нього я ще нічого не писав.
      final leaveVoice = message['missed_call'] != null &&
          intOf(message['missed_call']) == session.myId &&
          chat['can_write'] != false &&
          !messages.any((m) => intOf(m['id']) > id && m['type'] != 'system' && mapOf(m['user'])['id'] == session.myId);
      return Column(key: bubbleKeys.putIfAbsent(id, GlobalKey.new), children: [
        if (id == unreadAt) _UnreadLine(count: intOf(mark?['count'])),
        if (showDay) _DayLabel(iso: message['created_at'], onTap: pickDay),
        AnimatedContainer(
          duration: const Duration(milliseconds: 300),
          decoration: BoxDecoration(color: flashId == id ? primary.withValues(alpha: 0.16) : Colors.transparent, borderRadius: BorderRadius.circular(14)),
          child: selectable(message, message['type'] == 'system' || locked || picked != null ? bubble : _SwipeToReply(onReply: () => _reply(message), child: bubble)),
        ),
        if (leaveVoice)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: GhostButton(label: tr('Залишити голосове'), icon: LucideIcons.mic, compact: true, onPressed: recorder.active ? null : () => unawaited(_startVoice(hold: false))),
          ),
      ]);
    }

    // «Назад» спершу скасовує вибір, а вже потім закриває чат.
    return PopScope(
      canPop: picked == null,
      onPopInvokedWithResult: (did, _) {
        if (!did) stopPicking();
      },
      child: Padding(
      padding: EdgeInsets.fromLTRB(10, siteHeaderInset(context) + 4, 10, 0),
      child: Glass(
        padding: EdgeInsets.zero,
        radius: 24,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 8, 6, 8),
              child: Row(children: [
                if (ChatBubble.inside)
                  IconButton(tooltip: tr('Відкрити в GameCon'), onPressed: () => unawaited(GcChatBubbles.openApp('/messages/${widget.id}')), icon: Icon(LucideIcons.maximize2, size: 20, color: soft))
                else
                  IconButton(tooltip: tr('Назад'), onPressed: () => context.canPop() ? context.pop() : context.go('/messages'), icon: NeonIcon(LucideIcons.arrowLeft, color: soft)),
                Expanded(
                  child: GestureDetector(
                    onTap: () => group ? _showMembers() : (peer != null ? context.push('/u/${peer['username']}') : null),
                    child: Row(children: [
                      channel
                          ? Icon(LucideIcons.hash, size: 25, color: accent)
                          : group && text(chat['avatar_url']) == null
                          ? Container(width: 38, height: 38, decoration: BoxDecoration(color: raised, shape: BoxShape.circle), child: Icon(LucideIcons.usersRound, size: 20, color: ink))
                          : Avatar(url: text(chat['avatar_url']), name: text(chat['title']) ?? '?', size: 38, online: peer?['is_online'] == true),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          // Один рядок і «…»: назва не ламається по літерах, коли праворуч кілька кнопок.
                          Text(text(chat['title']) ?? tr('Чат'), maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: body(15, weight: FontWeight.w700)),
                          if (subtitle.isNotEmpty) Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: body(12, color: peer?['is_online'] == true ? green : muted)),
                        ]),
                      ),
                    ]),
                  ),
                ),
                if (!group && session.pluginOn('chat_streaks')) StreakFlame(conversationId: widget.id),
                if (chat['is_muted'] == true || pauseLabel(chat['folder_muted']) != null) Icon(LucideIcons.bellOff, size: 16, color: muted, semanticLabel: tr('Сповіщення вимкнено.')),
                _CallButton(chat: chat, conversation: widget.id),
                Builder(builder: (button) => IconButton(tooltip: tr('Меню чату'), onPressed: () => _chatMenu(button), icon: Icon(LucideIcons.ellipsisVertical, color: muted))),
              ]),
            ),
            Divider(height: 1, color: line),
            if (session.pluginOn('chat_pins')) PinnedBar(pins: maps(chat['pins']), onJump: _jumpTo),
            if (chat['rally_family'] is Map) RallyBar(slug: '${mapOf(chat['rally_family'])['slug']}', padding: const EdgeInsets.fromLTRB(12, 8, 12, 0)),
            if (chat['lookalike'] is Map && chat['peer'] is Map)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                child: LookalikeNotice(
                  lookalike: mapOf(chat['lookalike']),
                  username: '${mapOf(chat['peer'])['username']}',
                  name: text(mapOf(chat['peer'])['name']) ?? '',
                ),
              ),
            if (session.pluginOn('chat_notes') && text(chat['note']) != null)
              InkWell(
                onTap: _editNote,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  child: Row(children: [
                    Icon(LucideIcons.stickyNote, size: 14, color: ink),
                    const SizedBox(width: 8),
                    Expanded(child: FitText(text(chat['note'])!, style: body(12.5, color: muted))),
                  ]),
                ),
              ),
            _CallBanner(chat: chat, conversation: widget.id),
            Expanded(
              child: Stack(
                children: [
                  if (backgroundsOn)
                    Positioned.fill(
                      child: IgnorePointer(child: ChatBackdrop(background: chat['background'] is Map ? mapOf(chat['background']) : null)),
                    ),
                  Positioned.fill(
                    child: messages.isEmpty
                        ? QuietEmpty(icon: LucideIcons.hand, text: tr('Напишіть перше повідомлення'))
                        : past != null
                        ? pastView(row)
                        : Opacity(
                          key: listKey,
                          opacity: placed ? 1 : 0,
                          child: ListView.builder(
                            controller: scroll,
                            reverse: true,
                            padding: const EdgeInsets.fromLTRB(10, 12, 10, 12),
                            itemCount: reversed.length,
                            itemBuilder: (context, i) {
                              return row(reversed[i], i + 1 < reversed.length ? reversed[i + 1] : null);
                            },
                          )),
                  ),
                  if (mark?['far'] == true && !farSeen && chat['catch_up'] is! Map)
                    Positioned(
                      top: 8,
                      left: 0,
                      right: 0,
                      child: Center(
                        child: TrailPill(
                          icon: LucideIcons.arrowUp,
                          label: tr('До першого непрочитаного'),
                          onTap: () {
                            setState(() => farSeen = true);
                            unawaited(_jumpTo(intOf(mark?['first_id'])));
                          },
                        ),
                      ),
                    ),
                  if (past != null)
                    Positioned(
                      bottom: 10,
                      left: 0,
                      right: 0,
                      child: Center(
                        child: TrailPill(
                          icon: LucideIcons.arrowDown,
                          label: below > 0 ? '${tr('До останніх')} · $below' : tr('До останніх'),
                          onTap: () => setState(() {
                            leavePast();
                            below = 0;
                          }),
                        ),
                      ),
                    ),
                  if (past == null && below > 0 && placed)
                    Positioned(
                      bottom: 10,
                      right: 12,
                      child: TrailPill(icon: LucideIcons.arrowDown, label: '$below', hint: tr('До нових повідомлень: {count}', {'count': below}), onTap: toEnd),
                    ),
                  if (!catchUpClosed && group && session.pluginOn('chat_catch_up') && chat['catch_up'] is Map && intOf(mapOf(chat['catch_up'])['count']) > 0)
                    Positioned(
                      left: 8,
                      right: 8,
                      top: 8,
                      child: CatchUpCard(
                        key: cardKey,
                        atFirst: unreadAt != null,
                        data: mapOf(chat['catch_up']),
                        onClose: () => setState(() => catchUpClosed = true),
                        onJump: (id) {
                          setState(() => catchUpClosed = true);
                          _jumpTo(id);
                        },
                      ),
                    ),
                ],
              ),
            ),
            if (chat['bot'] is Map) DirectBotBar(conversationId: widget.id, bot: mapOf(chat['bot']), onChanged: () => unawaited(_refresh())),
            QueuedMessages(path: '/api/v1/messages/${widget.id}'),
            if (picked != null)
              selectionBar()
            else if (timeout != null)
              Padding(
                padding: EdgeInsets.fromLTRB(16, 14, 16, 16 + ShellChrome.bottomOf(context)),
                child: Text(timeout, textAlign: TextAlign.center, style: body(13, color: muted)),
              )
            else if (chat['can_write'] == false)
              Padding(
                padding: const EdgeInsets.all(16),
                child: Text(text(chat['locked_text']) ?? (group ? tr('Тут пишуть лише адміністратори.') : tr('Ви не можете написати цьому користувачу.')), textAlign: TextAlign.center, style: body(13, color: muted)),
              )
            else ...[
              if (chat['request'] == true)
                MessageRequestBar(conversationId: widget.id, name: text(chat['title']) ?? '', onAccepted: () => unawaited(_refresh()))
              else if (session.pluginOn('smart_replies'))
                SmartReplyChips(
                  conversationId: widget.id,
                  lastId: intOf(messages.lastWhere((m) => m['user_id'] != session.myId && mapOf(m['user'])['id'] != session.myId && m['type'] != 'system', orElse: () => const <String, dynamic>{})['id']),
                  onPick: (reply) {
                    input.text = reply;
                    input.selection = TextSelection.collapsed(offset: reply.length);
                  },
                ),
              _composer(),
            ],
          ],
        ),
      ),
    ),
    );
  }

  String _dayOf(dynamic iso) {
    final date = DateTime.tryParse('$iso')?.toLocal();
    return date == null ? '' : '${date.year}-${date.month}-${date.day}';
  }

  /// Відповідь бота на команду чи кнопку: ефемерну показуємо одразу (її немає в історії), решта прийде з оновленням.
  void _botResult(Map<String, dynamic> result) {
    final ephemeral = result['ephemeral'];
    if (ephemeral is Map) {
      setState(() => _append(mapOf(ephemeral)));
    } else {
      unawaited(_refresh());
    }
  }

  Future<void> _pickBotCommand(Map<String, dynamic> command) async {
    input.clear();
    setState(() {});
    final values = await askBotOptions(context, command);
    if (values == null || !mounted) return;
    try {
      final result = await api.post(Api.site('/messages/${widget.id}/commands/${command['id']}'), {'options': values});
      if (!mounted) return;
      if (result['pending'] == true && result['ephemeral'] is! Map) {
        toast(context, tr('{name} обробляє команду…', {'name': text(mapOf(command['bot'])['name']) ?? ''}));
      }
      _botResult(result);
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Widget _composer() {
    final roleHits = roleMatches(maps(conversation?['mention_roles']), input.value);
    final slash = botCommands.isEmpty ? const <Map<String, dynamic>>[] : slashMatches(botCommands, input.text);
    final banner = editing != null
        ? (tr('Редагування'), text(editing!['body']) ?? '', LucideIcons.pencil)
        : replyTo != null
            ? (tr('Відповідь {v}', {'v': text(mapOf(replyTo!['user'])['first_name']) ?? ''}), text(replyTo!['preview']) ?? '', LucideIcons.reply)
            : null;
    return FlatGlass(
      radius: 24,
      panel: true,
      padding: EdgeInsets.fromLTRB(10, 8, 10, 8 + math.max(ShellChrome.bottomOf(context), 8)),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (roleHits.isNotEmpty) RoleMentionBar(roles: roleHits, onPick: (role) => setState(() => input.value = withRole(input.value, role))),
          if (editing == null && slash.isNotEmpty) BotSlashMenu(commands: slash, onPick: _pickBotCommand),
          if (banner != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 2, 0, 6),
              child: Row(children: [
                Icon(banner.$3, size: 16, color: primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(banner.$1, style: body(12, color: primary, weight: FontWeight.w700)),
                    FitText(banner.$2, style: body(12.5, color: muted)),
                  ]),
                ),
                IconButton(tooltip: tr('Скасувати'), 
                  visualDensity: VisualDensity.compact,
                  onPressed: () => setState(() {
                    final wasEditing = editing != null;
                    editing = null;
                    replyTo = null;
                    if (wasEditing) _fillDraft();
                  }),
                  icon: NeonIcon(LucideIcons.x, size: 18, color: muted),
                ),
              ]),
            ),
          if (images.isNotEmpty || files.isNotEmpty)
            SizedBox(
              height: 64,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.only(bottom: 6, left: 4),
                children: [
                  for (var i = 0; i < images.length; i++)
                    _Pending(
                      onRemove: () => setState(() => images.removeAt(i)),
                      child: TapLabel(tr('Редагувати фото'), child: GestureDetector(
                        // Тап по фото — редактор скріншота: розмити ніки, стрілки, текст, обрізка.
                        onTap: AppScope.read(context).session.pluginOn('screenshot_editor')
                            ? () async {
                                final edited = await editScreenshot(context, images[i]);
                                if (edited != null && mounted) setState(() => images[i] = edited);
                              }
                            : null,
                        child: ClipRRect(borderRadius: BorderRadius.circular(10), child: Image(image: XFileImage(images[i]), width: 56, height: 56, fit: BoxFit.cover)),
                      )),
                    ),
                  for (var i = 0; i < files.length; i++)
                    _Pending(
                      onRemove: () => setState(() => files.removeAt(i)),
                      child: Container(
                        width: 120,
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(10)),
                        child: Row(children: [
                          Icon(LucideIcons.file, size: 18, color: ink),
                          const SizedBox(width: 6),
                          Expanded(child: FitText(files[i].name, style: body(11), maxLines: 2)),
                        ]),
                      ),
                    ),
                ],
              ),
            ),
          // Три елементи: вкладення · капсула тексту · мікрофон/надіслати
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (editing == null && !recorder.active) ...[
                RoundIcon(icon: LucideIcons.paperclip, onTap: _attach, color: soft, size: 42, tooltip: tr('Вкладення')),
                const SizedBox(width: 8),
              ],
              Expanded(child: recorder.active ? _recordingBar() : _field()),
              const SizedBox(width: 8),
              _trailing(),
            ],
          ),
        ],
      ),
    );
  }

  Widget _trailing() {
    final empty = input.text.trim().isEmpty && images.isEmpty && files.isEmpty;
    if (recorder.active && locked) {
      return RoundIcon(icon: LucideIcons.send, onTap: sending ? null : () => _stopVoice(send: true), filled: true, size: 44, tooltip: tr('Надіслати голосове'));
    }
    if (editing != null || !empty) {
      final quiet = editing == null && !empty && !sending && AppScope.read(context).session.pluginOn('quiet_messages');
      return RoundIcon(icon: editing != null ? LucideIcons.check : LucideIcons.send, onTap: sending || empty ? null : _send, onLongPress: quiet ? _sendMenu : null, filled: true, size: 44);
    }
    final recording = recorder.active;
    final notes = AppScope.read(context).session.pluginOn('video_notes');
    return Row(mainAxisSize: MainAxisSize.min, children: [
      if (notes && !recording) ...[
        RoundIcon(icon: LucideIcons.camera, onTap: sending ? null : _videoNote, color: soft, size: 44, tooltip: tr('Відеокружок')),
        const SizedBox(width: 6),
      ],
      Tooltip(
        message: tr('Утримуйте, щоб записати голосове'),
        child: GestureDetector(
          onTap: sending ? null : () => _startVoice(hold: false),
          onLongPressStart: sending ? null : (_) => _startVoice(hold: true),
          onLongPressMoveUpdate: _onHoldMove,
          onLongPressEnd: (_) => _onHoldEnd(),
          onLongPressCancel: _onHoldEnd,
          child: AnimatedScale(
            scale: recording ? 1.3 : 1,
            duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 160),
            child: SizedBox.square(dimension: 44, child: Icon(LucideIcons.mic, color: ink, size: 26)),
          ),
        ),
      ),
    ]);
  }

  Widget _recordingBar() {
    final seconds = recorder.elapsed.inSeconds;
    final recent = recorder.levels.length > 34 ? recorder.levels.sublist(recorder.levels.length - 34) : recorder.levels;
    final cancelHint = (1 + drag.dx / 110).clamp(0.25, 1.0);
    return Container(
      height: 44,
      padding: const EdgeInsets.symmetric(horizontal: 6),
      decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(22)),
      child: Row(children: [
        if (locked)
          IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: tr('Скасувати'),
            onPressed: () => _stopVoice(send: false),
            icon: const Icon(LucideIcons.trash2, size: 19, color: dangerSoft),
          )
        else
          const SizedBox(width: 8),
        _RecDot(),
        const SizedBox(width: 6),
        Text(duration(seconds), style: body(13.5, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
        const SizedBox(width: 8),
        Expanded(
          child: locked
              ? Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  for (final level in recent)
                    Container(
                      width: 2.4,
                      height: 4 + level / 100 * 22,
                      margin: const EdgeInsets.symmetric(horizontal: 1),
                      decoration: BoxDecoration(color: primary, borderRadius: BorderRadius.circular(2)),
                    ),
                ])
              : Opacity(
                  opacity: cancelHint,
                  child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                    Icon(LucideIcons.chevronLeft, size: 16, color: muted),
                    Flexible(child: FitText(tr('Вліво — скасувати'), style: body(12.5, color: muted))),
                    const SizedBox(width: 8),
                    Icon(LucideIcons.lock, size: 14, color: faint),
                    Icon(LucideIcons.chevronUp, size: 14, color: faint),
                    const SizedBox(width: 4),
                  ]),
                ),
        ),
      ]),
    );
  }

  Widget _field() {
    final aiWriter = AppScope.read(context).session.aiOn('ai_writer');
    return GlassTextField(child: TextField(
      textAlignVertical: TextAlignVertical.center,
      controller: input,
      focusNode: focus,
      contentInsertionConfiguration: imageInsertion(_addImage),
      minLines: 1,
      maxLines: 5,
      textCapitalization: TextCapitalization.sentences,
      onChanged: (_) => setState(() {}),
      style: body(15),
      decoration: InputDecoration(
        hintText: tr('Повідомлення...'),
        hintMaxLines: 1,
        hintStyle: body(15, color: faint),
        filled: false,
        isDense: true,
        contentPadding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
        border: InputBorder.none,
        suffixIcon: editing == null || aiWriter
            ? Row(mainAxisSize: MainAxisSize.min, children: [
                if (aiWriter) AiWriterButton(input: input),
                if (editing == null)
                  IconButton(tooltip: tr('Стікери'), 
                    visualDensity: VisualDensity.compact,
                    onPressed: _stickers,
                    icon: Icon(LucideIcons.smile, size: 20, color: muted),
                  ),
              ])
            : null,
      ),
    ));
  }

  /// Меню бесіди: матеріали, фон, боти (групи), «Підсумок від ШІ» і відомості про бесіду.
  Future<void> _chatMenu(BuildContext button) async {
    final session = AppScope.read(context).session;
    final chat = conversation ?? const <String, dynamic>{};
    final group = chat['type'] == 'group';
    final summary = session.aiOn('ai_summary') && group;
    final shared = session.pluginOn('chat_media_panel');
    final backgrounds = session.pluginOn('chat_backgrounds');
    final bots = group && chatCanModerate(chat) && chatBotsOn(session);
    final choice = await showGcSheet<String>(
      context,
      from: button,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: SheetActions(children: [
          if (chat['rally_family'] is Map) SheetAction(icon: LucideIcons.megaphone, label: tr('Терміновий збір'), onTap: () => Navigator.pop(sheet, 'rally')),
          SheetAction(icon: LucideIcons.search, label: tr('Пошук у чаті'), onTap: () => Navigator.pop(sheet, 'search')),
          SheetAction(icon: chat['is_muted'] == true ? LucideIcons.bell : LucideIcons.bellOff, label: chat['is_muted'] == true ? tr('Увімкнути сповіщення') : tr('Вимкнути сповіщення'), onTap: () => Navigator.pop(sheet, 'mute')),
          if (session.pluginOn('chat_sounds') && chat['is_muted'] != true) SheetAction(icon: LucideIcons.volume2, label: tr('Звук чату'), onTap: () => Navigator.pop(sheet, 'sound')),
          SheetAction(icon: LucideIcons.headphones, label: tr('Слухати музику разом'), onTap: () => Navigator.pop(sheet, 'listen')),
          if (session.pluginOn('chat_games') && chat['can_write'] != false) SheetAction(icon: LucideIcons.gamepad2, label: tr('Міні-гра'), onTap: () => Navigator.pop(sheet, 'game')),
          if (shared) SheetAction(icon: LucideIcons.folderOpen, label: tr('Матеріали чату'), onTap: () => Navigator.pop(sheet, 'shared')),
          if (session.pluginOn('chat_save')) SheetAction(icon: LucideIcons.download, label: tr('Зберегти листування'), onTap: () => Navigator.pop(sheet, 'save')),
          if (backgrounds) SheetAction(icon: LucideIcons.wallpaper, label: tr('Фон чату'), onTap: () => Navigator.pop(sheet, 'background')),
          if (session.pluginOn('chat_notes')) SheetAction(icon: LucideIcons.stickyNote, label: tr('Нотатка до чату'), onTap: () => Navigator.pop(sheet, 'note')),
          if (session.pluginOn('read_receipts')) SheetAction(icon: LucideIcons.checkCheck, label: chat['share_receipts'] == false ? tr('Показувати, що я прочитав') : tr('Не показувати, що я прочитав'), onTap: () => Navigator.pop(sheet, 'receipts')),
          if (bots) SheetAction(icon: LucideIcons.bot, label: tr('Боти чату'), onTap: () => Navigator.pop(sheet, 'bots')),
          if (summary) SheetAction(icon: LucideIcons.scrollText, label: tr('Підсумок від ШІ'), color: cyan, onTap: () => Navigator.pop(sheet, 'summary')),
          if (group) SheetAction(icon: LucideIcons.info, label: tr('Учасники й налаштування'), onTap: () => Navigator.pop(sheet, 'members')),
        ]),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'search') return showChatSearch(context, conversationId: widget.id, onJump: (id) => unawaited(_jumpTo(id)));
    if (choice == 'rally') return askRally(context, '${mapOf(chat['rally_family'])['slug']}');
    if (choice == 'mute') return _toggleMute();
    if (choice == 'save') return showChatSave(context, widget.id);
    if (choice == 'note') return _editNote();
    if (choice == 'sound') {
      final sound = await pickChatSound(context, widget.id, current: text(chat['sound']));
      if (sound != null && mounted) setState(() => conversation?['sound'] = sound == 'default' ? null : sound);
      return;
    }
    if (choice == 'listen') return startListening(context, trackId: AppScope.read(context).player.current?.id, conversationId: widget.id);
    if (choice == 'receipts') {
      final shared = chat['share_receipts'] != false;
      if (await attempt(context, () => api.post(Api.site('/messages/${widget.id}/receipts')), success: shared ? tr('Співрозмовник не бачитиме, що ви прочитали.') : tr('Співрозмовник бачитиме, що ви прочитали.')) && mounted) {
        setState(() => conversation?['share_receipts'] = !shared);
      }
      return;
    }
    if (choice == 'game') {
      return startChatGame(context, widget.id, (message) {
        if (mounted && !messages.any((m) => m['id'] == message['id'])) setState(() => _append(message));
      });
    }
    if (choice == 'shared') await showChatShared(context, conversationId: widget.id, onJump: _jumpTo);
    if (!mounted) return;
    if (choice == 'background') {
      final saved = await showChatBackground(
        context,
        conversationId: widget.id,
        current: text(conversation?['my_background']),
        shared: text(conversation?['shared_background']),
        canShare: chatCanModerate(conversation ?? chat),
      );
      if (saved != null && mounted && conversation != null) setState(() => applyChatBackground(conversation!, saved));
    }
    if (!mounted) return;
    if (choice == 'bots') await showChatBots(context, widget.id);
    if (!mounted) return;
    if (choice == 'summary') await showAiSummary(context, widget.id);
    if (!mounted) return;
    if (choice == 'members') await _showMembers();
  }

  // ── Учасники групи ──

  Future<void> _showMembers() async {
    final chat = conversation;
    if (chat == null || chat['type'] != 'group') return;
    await showGcSheet<void>(
      context,
      title: text(chat['title']) ?? tr('Чат'),
      subtitle: '${chat['members_count']} ${plural(intOf(chat['members_count']), 'учасник', 'учасники', 'учасників')}',
      height: MediaQuery.sizeOf(context).height * 0.8,
      builder: (sheet) => _GroupInfo(
        conversation: chat,
        myId: myId,
        onJump: _jumpTo,
        onChanged: () async {
          await _load();
        },
        onLeft: () {
          Navigator.pop(sheet);
          context.go('/messages');
        },
      ),
    );
    await _load();
  }
}

/// Повідомлення-запрошення — замість посилання показуємо картку з кнопкою «Приєднатися».
PartyInvite? partyInvite(String? body) {
  final match = body == null ? null : _partyPattern.firstMatch(body);
  if (match == null) return null;
  return (kind: match.group(2)!, title: match.group(1)!.trim(), path: '/${match.group(2)}/${match.group(3)}');
}
