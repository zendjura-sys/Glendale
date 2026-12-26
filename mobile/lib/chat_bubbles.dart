part of 'chat.dart';

class _DayLabel extends StatelessWidget {
  const _DayLabel({required this.iso, required this.onTap});
  final dynamic iso;
  final void Function(DateTime day) onTap;

  @override
  Widget build(BuildContext context) {
    final date = DateTime.tryParse('$iso')?.toLocal();
    if (date == null) return const SizedBox.shrink();
    final now = DateTime.now();
    final label = DateUtils.isSameDay(date, now)
        ? tr('Сьогодні')
        : DateUtils.isSameDay(date, now.subtract(const Duration(days: 1)))
            ? tr('Вчора')
            : '${date.day} ${monthsGenitive[date.month - 1]}${date.year == now.year ? '' : ' ${date.year}'}';
    return Center(
      child: Semantics(
        button: true,
        label: tr('{day}. Перейти до дати', {'day': label}),
        excludeSemantics: true,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => onTap(date),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 8),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
              child: Text(label, style: body(11.5, color: muted, weight: FontWeight.w600)),
            ),
          ),
        ),
      ),
    );
  }
}

/// Свайп повідомлення вліво — відповісти (як у Telegram).
class _SwipeToReply extends StatefulWidget {
  const _SwipeToReply({required this.onReply, required this.child});
  final VoidCallback onReply;
  final Widget child;

  @override
  State<_SwipeToReply> createState() => _SwipeToReplyState();
}

class _SwipeToReplyState extends SafeState<_SwipeToReply> with SingleTickerProviderStateMixin {
  static const threshold = 64.0;
  static const reach = 90.0;
  late final back = AnimationController(vsync: this, duration: const Duration(milliseconds: 220));
  double offset = 0;
  double released = 0;
  bool armed = false;

  @override
  void initState() {
    super.initState();
    back.addListener(() => setState(() => offset = released * (1 - Curves.easeOutCubic.transform(back.value))));
  }

  @override
  void dispose() {
    back.dispose();
    super.dispose();
  }

  void _update(DragUpdateDetails details) {
    back.stop();
    // Після порогу тягнеться туго, щоб було відчутно, що відповідь «спрацювала».
    final next = (offset + details.delta.dx * (offset.abs() > threshold ? 0.35 : 1)).clamp(-reach, 0.0);
    final nowArmed = next.abs() >= threshold;
    if (nowArmed && !armed) unawaited(HapticFeedback.lightImpact());
    setState(() {
      offset = next;
      armed = nowArmed;
    });
  }

  void _end() {
    if (armed) widget.onReply();
    armed = false;
    released = offset;
    unawaited(back.forward(from: 0));
  }

  @override
  Widget build(BuildContext context) {
    final progress = (offset.abs() / threshold).clamp(0.0, 1.0);
    return GestureDetector(
      behavior: HitTestBehavior.translucent,
      onHorizontalDragUpdate: _update,
      onHorizontalDragEnd: (_) => _end(),
      onHorizontalDragCancel: _end,
      child: Stack(
        alignment: Alignment.centerRight,
        children: [
          if (offset != 0)
            Positioned(
              right: 6,
              child: Opacity(
                opacity: progress,
                child: Transform.scale(
                  scale: 0.6 + 0.4 * progress,
                  child: Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(color: armed ? primary : fg.withValues(alpha: 0.12), shape: BoxShape.circle),
                    child: Icon(LucideIcons.reply, size: 17, color: onPrimary),
                  ),
                ),
              ),
            ),
          Transform.translate(offset: Offset(offset, 0), child: widget.child),
        ],
      ),
    );
  }
}

/// Той самий набір, що `MessageReaction::EMOJI` і пікер реакцій на сайті.
const messageReactions = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎'];

/// Опитування в груповому чаті — як chat-poll на сайті.
class _ChatPollCard extends StatefulWidget {
  const _ChatPollCard({
    required this.conversationId,
    required this.messageId,
    required this.poll,
    required this.own,
    required this.canClose,
    required this.onUpdated,
    this.body,
  });
  final int conversationId;
  final int messageId;
  final Map<String, dynamic> poll;
  final bool own;
  final bool canClose;
  final String? body;
  final ValueChanged<Map<String, dynamic>> onUpdated;

  @override
  State<_ChatPollCard> createState() => _ChatPollCardState();
}

class _ChatPollCardState extends SafeState<_ChatPollCard> {
  late Map<String, dynamic> poll = Map<String, dynamic>.from(widget.poll);
  late List<int> mine = _mineOf(poll);
  bool busy = false;

  List<int> _mineOf(Map<String, dynamic> source) {
    final raw = source['mine'];
    if (raw is! List) return [];
    return [for (final o in raw) intOf(o)];
  }

  @override
  void didUpdateWidget(covariant _ChatPollCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!busy && oldWidget.poll != widget.poll) {
      poll = Map<String, dynamic>.from(widget.poll);
      mine = _mineOf(poll);
    }
  }

  bool get closed => poll['closed'] == true;
  bool get multiple => poll['multiple'] == true;
  bool get reveal => closed || mine.isNotEmpty;

  Future<void> _vote(int index) async {
    if (busy || closed) return;
    final next = multiple
        ? (mine.contains(index) ? [for (final i in mine) if (i != index) i] : [...mine, index])
        : (mine.length == 1 && mine.first == index ? <int>[] : [index]);
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post(
            Api.site('/messages/${widget.conversationId}/messages/${widget.messageId}/vote'),
            {'options': next},
          );
      final message = mapOf(data['message']);
      final updated = message['poll'] is Map ? mapOf(message['poll']) : poll;
      if (!mounted) return;
      setState(() {
        poll = updated;
        mine = _mineOf(updated);
        busy = false;
      });
      widget.onUpdated(updated);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        toast(context, e);
      }
    }
  }

  Future<void> _close() async {
    if (busy || closed || !widget.canClose) return;
    setState(() => busy = true);
    try {
      final data = await AppScope.read(context).session.api.post(Api.site('/messages/${widget.conversationId}/messages/${widget.messageId}/close-poll'));
      final message = mapOf(data['message']);
      final updated = message['poll'] is Map ? mapOf(message['poll']) : poll;
      if (!mounted) return;
      setState(() {
        poll = updated;
        busy = false;
      });
      widget.onUpdated(updated);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        toast(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final options = maps(poll['options']);
    final total = intOf(poll['total']);
    final tone = widget.own ? Colors.white : ink;
    final softTone = widget.own ? soft : muted;
    final title = closed
        ? tr('Опитування закрито')
        : (poll['anonymous'] == true ? tr('Анонімне опитування') : tr('Опитування'));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Icon(LucideIcons.chartBar, size: 14, color: softTone),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            multiple ? '$title · ${tr('кілька відповідей')}' : title,
            style: body(11.5, color: softTone, weight: FontWeight.w700),
          ),
        ),
      ]),
      if (widget.body != null && widget.body!.isNotEmpty) ...[
        const SizedBox(height: 4),
        Text(widget.body!, style: body(15, color: tone, weight: FontWeight.w700)),
      ],
      const SizedBox(height: 8),
      for (var i = 0; i < options.length; i++) ...[
        if (i > 0) const SizedBox(height: 6),
        _option(options[i], i, total, tone, softTone),
      ],
      const SizedBox(height: 6),
      Row(children: [
        Text('$total ${plural(total, tr('голос'), tr('голоси'), tr('голосів'))}', style: body(12, color: softTone)),
        const Spacer(),
        if (widget.canClose && !closed)
          TextButton.icon(
            onPressed: busy ? null : () => unawaited(_close()),
            style: TextButton.styleFrom(visualDensity: VisualDensity.compact, padding: const EdgeInsets.symmetric(horizontal: 6)),
            icon: Icon(LucideIcons.lock, size: 14, color: softTone),
            label: Text(tr('Закрити'), style: body(12, color: widget.own ? ink : soft, weight: FontWeight.w600)),
          ),
      ]),
    ]);
  }

  Widget _option(Map<String, dynamic> opt, int index, int total, Color tone, Color softTone) {
    final count = intOf(opt['count']);
    final percent = total > 0 ? ((count / total) * 100).round() : 0;
    final selected = mine.contains(index);
    final voters = maps(opt['voters']);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Material(
        color: widget.own ? Colors.white.withValues(alpha: 0.08) : fg.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: closed || busy ? null : () => unawaited(_vote(index)),
          child: Stack(children: [
            if (reveal)
              Positioned.fill(
                child: FractionallySizedBox(
                  alignment: Alignment.centerLeft,
                  widthFactor: (percent / 100).clamp(0.0, 1.0),
                  child: ColoredBox(color: selected ? primary.withValues(alpha: 0.45) : Colors.white.withValues(alpha: widget.own ? 0.16 : 0.08)),
                ),
              ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              child: Row(children: [
                Container(
                  width: 16,
                  height: 16,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(multiple ? 4 : 8),
                    color: selected ? activeGlass : raised,
                  ),
                  child: selected ? Icon(LucideIcons.check, size: 11, color: ink) : null,
                ),
                const SizedBox(width: 8),
                Expanded(child: Text(text(opt['text']) ?? '', style: body(13.5, color: tone, weight: FontWeight.w600))),
                if (reveal) Text('$percent%', style: body(12, color: softTone, weight: FontWeight.w700).copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
              ]),
            ),
          ]),
        ),
      ),
      if (reveal && poll['anonymous'] != true && voters.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 4, left: 2),
          child: Row(children: [
            for (final voter in voters.take(5))
              Padding(
                padding: const EdgeInsets.only(right: 3),
                child: Avatar(url: text(voter['avatar_url']), name: text(voter['name']) ?? '', size: 18),
              ),
          ]),
        ),
    ]);
  }
}

/// Повідомлення: текст, відповідь, фото, файли, голосове, відеокружок, стікер, контакт, системне.
/// Повідомлення, схоже на шахрайство: розмите з поясненням, відкривається на вимогу.
/// Фото від незнайомця видно лише після згоди.
class _StrangerPhotoGate extends StatefulWidget {
  const _StrangerPhotoGate({required this.veiled, required this.child});
  final bool veiled;
  final Widget child;

  @override
  State<_StrangerPhotoGate> createState() => _StrangerPhotoGateState();
}

class _StrangerPhotoGateState extends SafeState<_StrangerPhotoGate> {
  bool shown = false;

  @override
  Widget build(BuildContext context) {
    if (!widget.veiled || shown) return widget.child;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(LucideIcons.imageOff, size: 22, color: muted),
        const SizedBox(height: 6),
        Text(tr('Фото від людини, яка вам не друг'), textAlign: TextAlign.center, style: body(13)),
        TextButton(onPressed: () => setState(() => shown = true), child: Text(tr('Показати'))),
      ]),
    );
  }
}

class _ScamGate extends StatefulWidget {
  const _ScamGate({required this.warning, required this.child});
  final String warning;
  final Widget child;

  @override
  State<_ScamGate> createState() => _ScamGateState();
}

class _ScamGateState extends SafeState<_ScamGate> {
  bool shown = false;

  @override
  Widget build(BuildContext context) {
    if (shown) return widget.child;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        const Icon(LucideIcons.shieldAlert, size: 16, color: Color(0xFFFFC66B)),
        const SizedBox(width: 6),
        Flexible(child: Text('${tr('Схоже на шахрайство')}: ${widget.warning}', style: body(13, color: const Color(0xFFFFC66B), weight: FontWeight.w600))),
      ]),
      const SizedBox(height: 4),
      ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: 5, sigmaY: 5), child: ExcludeSemantics(child: widget.child)),
      TextButton(onPressed: () => setState(() => shown = true), child: Text(tr('Однаково показати'))),
    ]);
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({
    required this.message,
    required this.own,
    required this.group,
    required this.channel,
    required this.read,
    required this.onMenu,
    required this.onQuote,
    required this.conversationId,
    this.onThread,
    this.canReact = false,
    this.canClosePoll = false,
    this.mine,
    this.onToggle,
    this.onAdd,
    this.onWho,
    this.onBotResult,
    this.veilPhotos = false,
    this.held = false,
  });

  /// Запит на листування: картки й файли незнайомця не відкриваються, поки запит не прийнято.
  final bool held;
  /// Підлітку: фото від незнайомого дорослого — спершу закрите.
  final bool veilPhotos;
  final Map<String, dynamic> message;
  final bool own;
  final bool group;
  final bool channel;
  final bool read;
  final VoidCallback onMenu;
  final ValueChanged<int> onQuote;
  final int conversationId;
  final VoidCallback? onThread;
  final bool canReact;
  final bool canClosePoll;
  final String? mine;
  final ValueChanged<String>? onToggle;
  final VoidCallback? onAdd;
  /// Довге натискання на реакцію — хто її поставив.
  final VoidCallback? onWho;
  final ValueChanged<Map<String, dynamic>>? onBotResult;

  Widget _hold(BuildContext context, Widget child) => !held || own
      ? child
      : GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => toast(context, tr('Прийміть запит, щоб відкривати посилання й файли.')),
          child: AbsorbPointer(child: child),
        );

  @override
  Widget build(BuildContext context) {
    final type = text(message['type']) ?? 'text';
    final quick = AppScope.read(context).session.quickReaction;
    if (type == 'system') {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 20),
        child: Text(text(message['body']) ?? '', textAlign: TextAlign.center, style: body(12, color: muted)),
      );
    }
    final user = mapOf(message['user']);
    final rank = user['family_rank'] is Map ? mapOf(user['family_rank']) : null;
    final bot = messageIsBot(message);
    final guest = !bot && messageIsGuest(message);
    final authorName = bot ? messageBotName(message) : (guest ? messageGuestName(message) : (text(user['name']) ?? ''));
    final showAuthor = !channel && !own && (group || bot || guest);
    final attachments = maps(message['attachments']);
    final photos = attachments.where((a) => a['type'] == 'image' && a['view_once'] != true).toList();
    final once = attachments.where((a) => a['view_once'] == true).toList();
    final thread = message['thread'] is Map ? mapOf(message['thread']) : null;
    final docs = attachments.where((a) => a['type'] == 'file').toList();
    final voice = attachments.where((a) => a['type'] == 'voice').toList();
    final notes = attachments.where((a) => a['type'] == 'video_note').toList();
    final sticker = message['sticker'] is Map ? mapOf(message['sticker']) : null;
    final contact = message['contact'] is Map ? mapOf(message['contact']) : null;
    final reply = message['reply_to'] is Map ? mapOf(message['reply_to']) : null;
    final rawBody = text(message['body']);
    final bodyText = rawBody == null ? null : maskProfanity(rawBody, text(AppScope.read(context).session.me?['profanity_mask']));
    final bareNote = notes.length == 1 &&
        photos.isEmpty &&
        once.isEmpty &&
        docs.isEmpty &&
        voice.isEmpty &&
        contact == null &&
        reply == null &&
        (bodyText == null || bodyText.isEmpty) &&
        (thread == null || intOf(thread['count']) == 0);
    // Keep rich cards and their ownership-specific controls intact.
    final invite = partyInvite(rawBody);
    final flat = channel && type == 'text' && attachments.isEmpty && contact == null &&
        message['card'] == null && invite == null;
    final meta = Row(mainAxisSize: MainAxisSize.min, children: [
      if (message['quiet'] == true) ...[
        Icon(LucideIcons.bellOff, size: 12, color: own && !channel ? fg.withValues(alpha: 0.60) : muted, semanticLabel: tr('Надіслано без звуку')),
        const SizedBox(width: 4),
      ],
      if (message['edited_at'] != null) Text(tr('ред. '), style: body(11, color: own && !channel ? fg.withValues(alpha: 0.60) : muted)),
      Text(clock(message['created_at']), style: body(11, color: own && !channel ? fgSoft : muted)),
      if (own) ...[const SizedBox(width: 3), Icon(read ? LucideIcons.checkCheck : LucideIcons.check, size: 14, color: channel ? muted : fgSoft)],
    ]);

    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (showAuthor)
          Padding(
            padding: const EdgeInsets.only(bottom: 3),
            child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text(authorName, style: body(12.5, color: guest ? muted : ink, weight: FontWeight.w700)),
              if (bot) Pill(label: tr('бот'), color: const Color(0xFF8FA5FF)),
              if (guest) Pill(label: tr('гість'), color: muted),
              if (rank != null && !bot && !guest) Pill(label: '${rank['rank']} ${rank['title'] ?? ''}'.trim(), color: muted),
              if (message['ephemeral'] == true) Text(tr('Бачите лише ви'), style: body(11, color: muted)),
            ]),
          ),
        if (message['interaction'] is Map) BotInteractionLine(interaction: mapOf(message['interaction'])),
        if (reply != null)
          GestureDetector(
            onTap: reply['deleted'] == true ? null : () => onQuote(intOf(reply['id'])),
            child: Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(reply['author']) ?? '', style: body(11.5, color: ink, weight: FontWeight.w700)),
                FitText(reply['deleted'] == true ? tr('Повідомлення видалено') : (text(reply['preview']) ?? ''), style: body(12, color: own && !flat ? fgSoft : muted), maxLines: 2),
              ]),
            ),
          ),
        if (type == 'poll' && message['poll'] is Map)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: _ChatPollCard(
              conversationId: conversationId,
              messageId: intOf(message['id']),
              poll: mapOf(message['poll']),
              body: bodyText,
              own: own,
              canClose: own || canClosePoll || message['can_close_poll'] == true,
              onUpdated: (next) => message['poll'] = next,
            ),
          )
        else if (type == 'time_poll' && message['time_poll'] is Map)
          TimePollCard(
            key: ValueKey('time-${message['id']}'),
            message: message,
            conversation: conversationId,
            own: own,
            canClose: own || canClosePoll,
            onUpdated: (next) => message.addAll(next),
          )
        else if (type == 'call_plan' && message['call_plan'] is Map)
          CallPlanCard(
            key: ValueKey('plan-${message['id']}'),
            message: message,
            conversation: conversationId,
            canManage: own || canClosePoll,
            onUpdated: (next) => message.addAll(next),
          )
        else if (photos.isNotEmpty)
          Padding(padding: const EdgeInsets.only(bottom: 4), child: SizedBox(width: 240, child: _StrangerPhotoGate(veiled: veilPhotos && !own, child: MediaGrid(items: photos)))),
        if (type != 'poll') for (final a in once) ViewOnceChip(attachment: a, own: own),
        for (final doc in docs) _hold(context, _FileChip(file: doc, own: own)),
        for (final clip in voice) _VoiceClip(clip: clip, own: own, conversationId: conversationId, messageId: intOf(message['id'])),
        if (!bareNote)
          for (final note in notes)
            Padding(padding: const EdgeInsets.only(bottom: 4), child: VideoNotePlayer(key: ValueKey('vn-${note['id']}'), note: note)),
        if (contact != null)
          GestureDetector(
            onTap: () => context.push('/u/${contact['username']}'),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Avatar(url: text(contact['avatar_url']), name: text(contact['name']) ?? '?', size: 38),
              const SizedBox(width: 10),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(contact['name']) ?? '', style: body(14, weight: FontWeight.w700)),
                Text('@${contact['username']}', style: body(12, color: own && !flat ? fgSoft : muted)),
              ]),
            ]),
          ),
        if (message['card'] is Map && mapOf(message['card'])['kind'] != 'gif')
          _hold(context, ChatLinkCard(card: mapOf(message['card']), own: own, conversationId: conversationId, onJump: onQuote)),
        if (type == 'game' && message['game'] is Map)
          ChatGameCard(key: ValueKey('game-${message['id']}'), message: message, conversationId: conversationId, own: own)
        else if (invite != null)
          _PartyInviteCard(invite: invite, own: own)
        else if (type != 'poll' && message['call_plan'] is! Map && message['time_poll'] is! Map && bodyText != null && bodyText.isNotEmpty)
          if (!own && text(message['scam']) != null)
            _ScamGate(
              warning: text(message['scam'])!,
              child: emojiText(bodyText, mapOf(message['emoji']), body(15, color: ink).copyWith(height: 1.35)),
            )
          else
            emojiText(bodyText, mapOf(message['emoji']), body(15, color: own && !flat ? ink : ink).copyWith(height: 1.35)),
        if (message['loading'] == true) BotThinking(name: authorName),
        if (maps(message['embeds']).isNotEmpty) BotEmbeds(embeds: maps(message['embeds'])),
        if (maps(message['components']).isNotEmpty)
          BotComponents(message: message, onResult: (result) => onBotResult?.call(result)),
        if (thread != null && intOf(thread['count']) > 0)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onThread,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(LucideIcons.messagesSquare, size: 14, color: own && !flat ? ink : primary),
                const SizedBox(width: 6),
                Text(tr('{count} відп. у гілці', {'count': '${intOf(thread['count'])}'}), style: body(12.5, color: own && !flat ? ink : primary, weight: FontWeight.w600)),
              ]),
            ),
          ),
        const SizedBox(height: 3),
        if (!channel) Align(alignment: Alignment.bottomRight, widthFactor: 1, child: meta),
      ],
    );

    final bubble = sticker != null
        ? Column(crossAxisAlignment: own && !channel ? CrossAxisAlignment.end : CrossAxisAlignment.start, children: [
            if (showAuthor)
              Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(authorName, style: body(12, color: ink, weight: FontWeight.w700)),
                if (bot) Pill(label: tr('бот'), color: const Color(0xFF8FA5FF)),
                if (guest) Pill(label: tr('гість'), color: muted),
              ]),
            SizedBox(width: 130, height: 130, child: StickerView(text(sticker['url']))),
            if (sticker['group'] is Map) Padding(padding: const EdgeInsets.only(bottom: 2), child: Pill(label: '${mapOf(sticker['group'])['name'] ?? ''}', icon: LucideIcons.shieldCheck)),
            if (!channel) meta,
          ])
        : bareNote
            ? Column(crossAxisAlignment: own && !channel ? CrossAxisAlignment.end : CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                if (showAuthor)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(authorName, style: body(12.5, color: guest ? muted : ink, weight: FontWeight.w700)),
                      if (bot) Pill(label: tr('бот'), color: const Color(0xFF8FA5FF)),
                      if (guest) Pill(label: tr('гість'), color: muted),
                    ]),
                  ),
                VideoNotePlayer(key: ValueKey('vn-${notes.first['id']}'), note: notes.first),
                const SizedBox(height: 3),
                if (!channel) meta,
              ])
        : flat ? content : ConstrainedBox(
            constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.74),
            child: FlatGlass(
              radius: 22, grouped: true, pressed: own,
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
              child: content,
            ),
          );

    return Padding(
      padding: EdgeInsets.symmetric(vertical: channel ? 8 : 3),
      child: Row(
        mainAxisAlignment: own && !channel ? MainAxisAlignment.end : MainAxisAlignment.start,
        crossAxisAlignment: channel ? CrossAxisAlignment.start : CrossAxisAlignment.end,
        children: [
          if (channel || (showAuthor && group)) ...[
            if (bot)
              Container(
                width: 30,
                height: 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: primary.withValues(alpha: 0.2), shape: BoxShape.circle),
                child: const Icon(LucideIcons.bot, size: 16, color: Color(0xFF8FA5FF)),
              )
            else if (guest)
              Avatar(name: authorName, size: 30)
            else
              GestureDetector(onTap: text(user['username']) == null ? null : () => context.push('/u/${user['username']}'), child: Avatar(url: text(user['avatar_url']), name: authorName.isEmpty ? '?' : authorName, size: 30)),
            const SizedBox(width: 6),
          ],
          Flexible(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: own && !channel ? CrossAxisAlignment.end : CrossAxisAlignment.start,
              children: [
                if (channel)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(authorName, style: body(14, color: own ? accent : ink, weight: FontWeight.w700)),
                      if (bot) Pill(label: tr('бот'), color: accent),
                      if (guest) Pill(label: tr('гість'), color: muted),
                      if (rank != null && !bot && !guest) Pill(label: '${rank['rank']} ${rank['title'] ?? ''}'.trim(), color: muted),
                      meta,
                    ]),
                  ),
                DoubleTapReact(
                  emoji: quick,
                  onLongPress: onMenu,
                  onReact: !canReact || quick.isEmpty || onToggle == null ? null : () => onToggle!(quick),
                  child: bubble,
                ),
                if (maps(message['role_pick']) case final picks when picks.isNotEmpty) RolePickButtons(items: picks, mine: mine, onPick: canReact ? onToggle : null),
                _ReactionRow(reactions: maps(message['reactions']), own: own && !channel, mine: mine, canReact: canReact, onToggle: onToggle, onAdd: onAdd, onWho: onWho),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Пікер із восьми емодзі чату. Повтор уже своєї реакції знімає її.
class _ReactionPicker extends StatelessWidget {
  const _ReactionPicker({required this.mine, required this.onPick});
  final String? mine;
  final ValueChanged<String> onPick;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
      child: Wrap(
        alignment: WrapAlignment.center,
        spacing: 2,
        runSpacing: 2,
        children: [
          for (final emoji in messageReactions)
            GestureDetector(
              onTap: () => onPick(emoji),
              child: Semantics(
                button: true,
                selected: emoji == mine,
                label: tr('Реакція {emoji}', {'emoji': emoji}),
                child: Container(
                  width: 40,
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: emoji == mine ? primary.withValues(alpha: 0.25) : null,
                    shape: BoxShape.circle,
                  ),
                  child: Text(emoji, style: const TextStyle(fontSize: 22)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Чіпи під повідомленням: емодзі й кількість. Своя реакція підсвічена; тап перемикає її.
class _ReactionRow extends StatelessWidget {
  const _ReactionRow({required this.reactions, required this.own, required this.mine, required this.canReact, this.onToggle, this.onAdd, this.onWho});
  final List<Map<String, dynamic>> reactions;
  final bool own;
  final String? mine;
  final bool canReact;
  final ValueChanged<String>? onToggle;
  final VoidCallback? onAdd;
  final VoidCallback? onWho;

  @override
  Widget build(BuildContext context) {
    final chips = [for (final reaction in reactions) if (text(reaction['emoji']) != null) reaction];
    if (chips.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Wrap(
        spacing: 4,
        runSpacing: 4,
        alignment: own ? WrapAlignment.end : WrapAlignment.start,
        children: [
          for (final reaction in chips)
            _ReactionChip(
              emoji: text(reaction['emoji'])!,
              count: intOf(reaction['count']),
              selected: text(reaction['emoji']) == mine,
              onTap: canReact && onToggle != null ? () => onToggle!(text(reaction['emoji'])!) : null,
              onLongPress: onWho,
            ),
          if (canReact && onAdd != null)
            Tooltip(
              message: tr('Реакція'),
              child: GestureDetector(
                onTap: onAdd,
                child: Container(
                  width: 28,
                  height: 28,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: fg.withValues(alpha: 0.07), shape: BoxShape.circle),
                  child: Icon(LucideIcons.smilePlus, size: 15, color: muted),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _ReactionChip extends StatelessWidget {
  const _ReactionChip({required this.emoji, required this.count, required this.selected, this.onTap, this.onLongPress});
  final String emoji;
  final int count;
  final bool selected;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final chip = Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: selected ? activeGlass : raised,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Text(emoji, style: const TextStyle(fontSize: 14, height: 1.2)),
        if (count > 1) ...[
          const SizedBox(width: 4),
          Text('$count', style: body(12, color: selected ? ink : muted, weight: FontWeight.w600)),
        ],
      ]),
    );
    if (onTap == null && onLongPress == null) return chip;
    return GestureDetector(
      onTap: onTap,
      onLongPress: onLongPress,
      child: Semantics(button: true, selected: selected, label: tr('Реакція {emoji}', {'emoji': emoji}), child: chip),
    );
  }
}

class _FileChip extends StatelessWidget {
  const _FileChip({required this.file, required this.own});
  final Map<String, dynamic> file;
  final bool own;

  Future<void> _save(BuildContext context) async {
    final api = AppScope.read(context).session.api;
    try {
      final bytes = await api.bytes('/api/v1/messages/attachments/${file['id']}');
      final saved = await MediaPick.saveFile(fileName: text(file['name']) ?? 'file', bytes: Uint8List.fromList(bytes));
      if (saved != null && context.mounted) toast(context, tr('Файл збережено.'));
    } catch (e) {
      if (context.mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final size = intOf(file['size']);
    final label = size > 1024 * 1024 ? tr('{v} МБ', {'v': (size / 1024 / 1024).toStringAsFixed(1)}) : tr('{v} КБ', {'v': (size / 1024).ceil()});
    return GestureDetector(
      onTap: () => _save(context),
      child: Container(
        margin: const EdgeInsets.only(bottom: 4),
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: own ? fg.withValues(alpha: 0.24) : raised, borderRadius: BorderRadius.circular(10)),
            child: Icon(LucideIcons.download, size: 18, color: ink),
          ),
          const SizedBox(width: 10),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(file['name']) ?? tr('Файл'), style: body(13.5, weight: FontWeight.w600)),
              Text(label, style: body(11.5, color: own ? fgSoft : muted)),
            ]),
          ),
        ]),
      ),
    );
  }
}

String voiceUrl(Map<String, dynamic> clip) => absolute(clip['url']) ?? '${Api.root}/api/v1/messages/attachments/${clip['id']}';

/// Голосове повідомлення: грає спільний [VoicePlayer], музична черга лишається на місці.
class _VoiceClip extends StatefulWidget {
  const _VoiceClip({required this.clip, required this.own, required this.conversationId, required this.messageId});
  final int conversationId;
  final int messageId;
  final Map<String, dynamic> clip;
  final bool own;

  @override
  State<_VoiceClip> createState() => _VoiceClipState();
}

class _VoiceClipState extends SafeState<_VoiceClip> {
  Future<void> _toggle() async {
    final session = AppScope.read(context).session;
    try {
      await VoicePlayer.instance.toggle(
        (message: widget.messageId, url: voiceUrl(widget.clip)),
        {if (session.token != null) 'Authorization': 'Bearer ${session.token}'},
      );
    } catch (e) {
      if (mounted) toast(context, tr('Не вдалося відтворити запис.'));
    }
  }

  /// Розшифровка (плагін voice_transcripts): сервер розпізнає раз і зберігає.
  late String? transcript = text(widget.clip['transcript']);
  bool transcribing = false;
  bool showText = false;

  Future<void> _transcribe() async {
    if (transcript != null) return setState(() => showText = !showText);
    setState(() => transcribing = true);
    try {
      final data = await AppScope.read(context).session.api.post(Api.site('/messages/${widget.conversationId}/messages/${widget.messageId}/transcribe'));
      if (mounted) setState(() => (transcript = '${data['text'] ?? ''}', showText = true));
    } catch (e) {
      if (mounted) toast(context, e is ApiException ? e.message : tr('Не вдалося розшифрувати.'));
    } finally {
      if (mounted) setState(() => transcribing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canTranscribe = transcript != null || AppScope.read(context).session.pluginOn('voice_transcripts');
    final waveform = (widget.clip['waveform'] is List ? (widget.clip['waveform'] as List) : const []).map((v) => (v is num ? v / 100 : 0.3).clamp(0.08, 1.0)).toList();
    final bars = waveform.isEmpty ? List<double>.filled(28, 0.35) : waveform;
    return ListenableBuilder(listenable: VoicePlayer.instance, builder: (context, _) {
    final voice = VoicePlayer.instance;
    final mine = voice.current == widget.messageId;
    final playing = mine && voice.playing;
    final progress = mine ? voice.progress : 0.0;
    final speed = voice.speed == 1.5 ? '1,5×' : '${voice.speed.toInt()}×';
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(mainAxisSize: MainAxisSize.min, children: [
        TapLabel(playing ? tr('Пауза') : tr('Відтворити'), child: GestureDetector(
          onTap: _toggle,
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: widget.own ? fg.withValues(alpha: 0.24) : primary, shape: BoxShape.circle),
            child: Icon(playing ? LucideIcons.pause : LucideIcons.play, color: onPrimary, size: 22),
          ),
        )),
        const SizedBox(width: 8),
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapUp: mine ? (d) => unawaited(voice.seek(d.localPosition.dx / 112)) : null,
          child: SizedBox(
          width: 112,
          height: 32,
          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            for (var i = 0; i < bars.length && i < 40; i++)
              Expanded(
                child: Center(
                  child: Container(
                    width: 2.2,
                    height: 4 + bars[i] * 20,
                    decoration: BoxDecoration(
                      color: (i / bars.length) <= progress ? Colors.white : fg.withValues(alpha: 0.35),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
              ),
          ]),
          ),
        ),
        const SizedBox(width: 4),
        // Швидкість одна для всіх голосових і пам'ятається.
        Semantics(
          button: true,
          label: tr('Швидкість голосових: {n}', {'n': speed}),
          excludeSemantics: true,
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => unawaited(voice.cycleSpeed()),
            child: SizedBox(width: 40, height: 36, child: Center(child: Text(speed, style: body(12.5, color: widget.own ? fgSoft : muted, weight: FontWeight.w700)))),
          ),
        ),
        const SizedBox(width: 2),
        Text(duration(widget.clip['duration']), style: body(11.5, color: widget.own ? fgSoft : muted)),
        if (canTranscribe) ...[
          const SizedBox(width: 4),
          IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: tr('Текст'),
            onPressed: transcribing ? null : _transcribe,
            icon: transcribing
                ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                : Icon(LucideIcons.captions, size: 18, color: widget.own ? fgSoft : muted),
          ),
        ],
      ]),
      if (showText && transcript != null)
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 260),
          child: Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(transcript!.isEmpty ? tr('Слів не розпізнано.') : transcript!, style: body(13.5, color: widget.own ? ink : null)),
          ),
        ),
      ]),
    );
    });
  }
}

/// Запрошення «слухати / дивитися разом» з чату: тип, назва й шлях кімнати в застосунку.
typedef PartyInvite = ({String kind, String title, String path});

final _partyPattern = RegExp(r'^\s*(?:🎧|🎬)?\s*(.+?):\s*https?://[^\s/]+/(listen)/([A-Za-z0-9_-]+)\s*$', unicode: true);

class _PartyInviteCard extends StatelessWidget {
  const _PartyInviteCard({required this.invite, required this.own});
  final PartyInvite invite;
  final bool own;

  @override
  Widget build(BuildContext context) {
    final listen = invite.kind == 'listen';
    final icon = listen ? LucideIcons.headphones : LucideIcons.clapperboard;
    return ConstrainedBox(
      constraints: const BoxConstraints(minWidth: 220),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(12)),
            child: Icon(icon, size: 20, color: const Color(0xFF38BDF8)),
          ),
          const SizedBox(width: 10),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(listen ? tr('Запрошення слухати разом') : tr('Запрошення дивитися разом'), style: body(12, color: own ? soft : muted)),
              Text(invite.title, style: body(14.5, color: own ? ink : ink, weight: FontWeight.w600)),
            ]),
          ),
        ]),
        const SizedBox(height: 10),
        PrimaryButton(label: tr('Приєднатися'), icon: icon, compact: true, onPressed: () => context.push(invite.path)),
      ]),
    );
  }
}
