part of 'posts.dart';

/// «Що нового, Tonny?» — як PostComposer сайту: текст, фото, музика, видимість, стіна друга або спільноти.
class Composer extends StatefulWidget {
  final bool compact;
  const Composer({this.compact = false, this.wall, this.wallName, this.community, this.communityName, this.canPostAsCommunity = false, this.communityAvatar, this.initialImages = const [], this.initialText = '', required this.onPosted, super.key});

  /// Фото, з якими композер відкривається (ярлик «Камера в пост»).
  final List<XFile> initialImages;

  /// Текст чи посилання із системного «Поділитися».
  final String initialText;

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

class _ComposerState extends SafeState<Composer> {
  late final input = TextEditingController(text: widget.initialText);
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

  List<XFile> get _stills => [for (final f in images) if (!_isVideoName(f.name) && !f.name.toLowerCase().endsWith('.gif')) f];

  /// Колаж стає на місце фото, з яких його зібрано.
  Future<void> _makeCollage() async {
    final used = _stills.take(maxCollagePhotos).toList();
    final made = await makeCollage(context, used);
    if (made == null || !mounted) return;
    setState(() {
      final at = images.indexOf(used.first);
      images
        ..removeWhere(used.contains)
        ..insert(at.clamp(0, images.length), made);
    });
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
    final day = await pickGlassDate(context: context, firstDate: now, lastDate: now.add(const Duration(days: 60)), initialDate: publishAt ?? now);
    if (day == null || !mounted) return;
    final time = await pickGlassTime(context: context, initialTime: TimeOfDay.fromDateTime(publishAt ?? now.add(const Duration(hours: 1))));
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
    _Tool(LucideIcons.imagePlus, tr('Фото й відео'), ink, active: images.isNotEmpty, onTap: _pickImages),
    if (session.pluginOn('screenshot_editor') && _stills.length >= 2) _Tool(LucideIcons.layoutGrid, tr('Колаж'), ink, onTap: _makeCollage),
    if (session.pluginOn('gif_search')) _Tool(LucideIcons.imagePlay, 'GIF', ink, active: gif != null, onTap: _pickGif),
    _Tool(LucideIcons.smile, tr('Стікер'), ink, active: sticker != null, onTap: _pickSticker),
    _Tool(LucideIcons.panelsTopLeft, carouselPoster == null ? tr('Постер каруселі · 1320 × 600') : tr('Прибрати постер'), ink,
      active: carouselPoster != null,
      onTap: () async {
        final picked = carouselPoster == null ? await MediaPick.image(imageQuality: 90) : null;
        if (mounted) setState(() => carouselPoster = picked);
      },
    ),
    if (session.modules?.contains('music') ?? true) _Tool(LucideIcons.music2, tr('Музика'), ink, active: track != null, onTap: _pickMusic),
    if (session.modules?.contains('games') ?? true) _Tool(LucideIcons.gamepad2, tr('Гра / Конфіг'), ink, active: card?['kind'] == 'game' || card?['kind'] == 'game_event', onTap: () => _pickCard('game')),
    if (session.modules?.contains('servers') ?? true) _Tool(LucideIcons.server, tr('Сервер GTA'), ink, active: card?['kind'] == 'server' || card?['kind'] == 'server_event', onTap: () => _pickCard('server')),
    _Tool(LucideIcons.chartColumn, tr('Опитування'), ink, active: pollQuestion != null, onTap: _togglePoll),
    if (session.pluginOn('meme_maker') && widget.community == null)
      _Tool(
        LucideIcons.laugh,
        tr('Мем'),
        ink,
        onTap: () async {
          if (await context.push<bool>('/memes/new') == true) widget.onPosted();
        },
      ),
  ];

  /// Параметри запису — компактно значками біля кнопки «Пост».
  List<_Tool> _options(Session session) => [
    _Tool(LucideIcons.eyeOff, tr('Спойлер'), ink, active: spoiler, onTap: () => setState(() => spoiler = !spoiler)),
    if (session.pluginOn('author_subscriptions') && widget.wall == null && widget.community == null) _Tool(LucideIcons.lock, tr('Підписникам'), ink, active: subscribersOnly, onTap: () => setState(() => subscribersOnly = !subscribersOnly)),
    if (session.pluginOn('scheduled_posts')) _Tool(LucideIcons.calendarClock, tr('Розклад'), ink, active: publishAt != null, onTap: _schedule),
    _Tool(LucideIcons.filePen, tr('Чернетка'), ink, onTap: ready ? () => _publish(draft: true) : null),
    _Tool(LucideIcons.files, tr('Мої чернетки'), ink, onTap: () => context.push('/drafts')),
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
                      hintMaxLines: 1,
                      hintStyle: body(15, color: faint),
                      isDense: true,
                      contentPadding: const EdgeInsets.fromLTRB(4, 12, 4, 12),
                      // Ліворуч — емодзі, праворуч — «+» зі стрічкою вкладень.
                      prefixIcon: compact ? IconButton(tooltip: tr('Фото й відео'), onPressed: _pickImages, icon: Icon(LucideIcons.image, size: 20, color: ink)) : IconButton(
                        tooltip: tr('Емодзі'),
                        onPressed: () => setState(() => emoji = !emoji),
                        icon: Icon(LucideIcons.smile, size: 21, color: emoji ? ink : muted),
                      ),
                      suffixIcon: IconButton(
                        tooltip: tr('Додати до запису'),
                        onPressed: () => setState(() => tools = !tools),
                        icon: AnimatedRotation(
                          turns: tools ? 0.125 : 0,
                          duration: still ? Duration.zero : const Duration(milliseconds: 220),
                          child: Icon(LucideIcons.circlePlus, size: 21, color: tools ? ink : muted),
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
            duration: still ? sizeStill : const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: !tools
                ? const SizedBox(width: double.infinity)
                : SizedBox(
                    height: grow(context, 50),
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
                            decoration: BoxDecoration(color: tool.active ? activeGlass : raised, borderRadius: BorderRadius.circular(12)),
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
            ...[Container(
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
            ), const SizedBox(height: 10)],
          if (spoiler || subscribersOnly || publishAt != null)
            ...[Padding(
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
            ), const SizedBox(height: 10)],
          if (publishAt != null) BestHours(value: publishAt, onPick: (at) => setState(() => publishAt = at)),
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
                            icon: Icon(opt.icon, size: 19, color: opt.active ? ink : (opt.onTap == null ? faint : muted)),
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
                      menuOption(entry.key, icon: entry.value.$1, label: entry.value.$2, selected: entry.key == visibility),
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
              PrimaryButton(label: publishAt != null ? tr('Запланувати') : tr('Опублікувати'), icon: LucideIcons.sparkles, onPressed: ready ? _publish : null, busy: busy, expand: false, compact: true),
            ],
          ),
        ],
      ),
    );
  }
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

class _CardPickerState extends SafeState<_CardPicker> {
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

class _MusicPickerState extends SafeState<_MusicPicker> {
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

class _GifPickerState extends SafeState<_GifPicker> {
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

/// Компактна панель емодзі композера: вкладки категорій і сітка; вибір вставляє емодзі в курсор.
class _EmojiPanel extends StatefulWidget {
  const _EmojiPanel({required this.onPick});
  final ValueChanged<String> onPick;

  @override
  State<_EmojiPanel> createState() => _EmojiPanelState();
}

class _EmojiPanelState extends SafeState<_EmojiPanel> {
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
    final active = activeGlass;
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

class _CameraPostScreenState extends SafeState<CameraPostScreen> {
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
      PageTitle(tr('Новий запис')),
      if (shot == null) ...[
        if (!asked) const PostSkeleton(),
      ] else
        Composer(initialImages: [shot], onPosted: () => context.go('/feed')),
    ]);
  }
}
