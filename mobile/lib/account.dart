import 'core/safe_state.dart';
import 'ui/gc_id_auth_shell.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'gcid.dart';
import 'core/widgets/arctic_glass/arctic_glass.dart';
import 'state.dart';
import 'skeletons.dart';
import 'theme.dart';
import 'widgets.dart';
import 'feed_less.dart';
import 'i18n.dart';

/// Налаштування → Акаунт: пристрої й сесії, журнал входів, образливі слова, оскарження, заморожування.
class AccountSettings extends StatelessWidget {
  const AccountSettings({super.key});

  @override
  Widget build(BuildContext context) {
    final session = AppScope.read(context).session;
    return Remote(id: 'account', like: SkeletonLike.settings,
      load: () => session.api.get('/api/v1/me/security'),
      builder: (data, reload) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (session.me?['gcid'] is Map) ...[GcIdCard(gcid: Map<String, dynamic>.from(session.me!['gcid'] as Map)), SizedBox(height: 12)],
        _Devices(data: data, reload: reload),
        SizedBox(height: 12),
        _Logins(logins: maps(data['logins'])),
        SizedBox(height: 12),
        _Profanity(initial: data['hide_profanity'] == true), const SizedBox(height: 12),
        const FeedLessCard(),
        SizedBox(height: 12),
        _Appeals(data: data, reload: reload),
        SizedBox(height: 12),
        const _DataExport(),
        SizedBox(height: 12),
        _Freeze(),
      ]),
    );
  }
}

/// Архів своїх даних (GDPR) і листи про новий вхід — як «Налаштування → Акаунт» на сайті.
class _DataExport extends StatelessWidget {
  const _DataExport();

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    return Remote(id: 'data_export', like: SkeletonLike.fields,
      load: () => api.get(Api.site('/settings/account')),
      builder: (data, reload) {
        final exports = maps(data['exports']);
        return Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Мої дані'), icon: LucideIcons.archive),
            Text(tr('Архів усього, що ви створили: профіль, записи, фото, повідомлення. Готуємо кілька хвилин, посилання діє 7 днів.'), style: body(12.5, color: muted)),
            const SizedBox(height: 10),
            for (final e in exports)
              _Row(
                icon: e['status'] == 'ready' ? LucideIcons.fileArchive : LucideIcons.loader,
                title: e['status'] == 'ready' ? tr('Архів готовий') : tr('Готуємо архів…'),
                subtitle: '${shortStamp(e['created_at'])}${e['size'] != null ? ' · ${(intOf(e['size']) / 1048576).toStringAsFixed(1)} МБ' : ''}',
                trailing: e['status'] == 'ready' && text(e['url']) != null
                    ? IconButton(tooltip: tr('Завантажити на сайті'), icon: Icon(LucideIcons.download, size: 18, color: soft), onPressed: () => launchUrl(Uri.parse('${Api.root}${e['url']}'), mode: LaunchMode.externalApplication))
                    : null,
              ),
            GhostButton(
              label: tr('Підготувати архів'),
              icon: LucideIcons.archive,
              onPressed: () async {
                if (await attempt(context, () => api.post(Api.site('/settings/account/exports')), success: tr('Готуємо архів — повідомимо, коли буде готовий.'))) await reload();
              },
            ),
            const SizedBox(height: 6),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: data['loginAlerts'] == true,
              title: Text(tr('Лист про вхід з нового пристрою'), style: body(14)),
              onChanged: (v) async {
                if (await attempt(context, () => api.put(Api.site('/settings/account/login-alerts'), {'on': v}))) await reload();
              },
            ),
          ]),
        );
      },
    );
  }
}

String _until(dynamic iso) {
  final d = DateTime.tryParse(text(iso) ?? '')?.toLocal();
  if (d == null) return '—';
  String two(int v) => v.toString().padLeft(2, '0');
  return '${two(d.day)}.${two(d.month)} ${two(d.hour)}:${two(d.minute)}';
}

String _method(String? method) => switch (method) {
      'password' => tr('Пароль'),
      'google' => 'Google',
      'discord' => 'Discord',
      'passkey' => tr('Ключ доступу'),
      '2fa' => tr('Код 2FA'),
      'app' => tr('Застосунок'),
      'register' => tr('Реєстрація'),
      _ => method ?? '—',
    };

class _Row extends StatelessWidget {
  _Row({required this.icon, required this.title, required this.subtitle, this.trailing, Color? iconColor}) : iconColor = iconColor ?? muted;
  final IconData icon;
  final String title;
  final String subtitle;
  final Widget? trailing;
  final Color iconColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
      child: Row(children: [
        Icon(icon, size: 20, color: iconColor),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            FitText(title, style: body(14, weight: FontWeight.w600)),
            FitText(subtitle, style: body(12, color: muted)),
          ]),
        ),
        ?trailing,
      ]),
    );
  }
}

class _Devices extends StatelessWidget {
  const _Devices({required this.data, required this.reload});
  final Map<String, dynamic> data;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.read(context).session.api;
    final tokens = maps(data['tokens']);
    final sessions = maps(data['sessions']);
    final others = sessions.length + tokens.where((t) => t['current'] != true).length;

    Future<void> run(String path) async {
      if (await attempt(context, () => api.delete(path))) await reload();
    }

    return GcIdAuthShell(
      embedded: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Пристрої і сесії'), icon: LucideIcons.monitorSmartphone),
        const SizedBox(height: 4),
        Text(tr('Де ви зараз увійшли. Завершіть сесію, якщо не впізнаєте пристрій.'), style: body(12.5, color: muted)),
        const SizedBox(height: 12),
        GhostButton(
          label: tr('Керувати ключами доступу на сайті'), icon: LucideIcons.keyRound,
          onPressed: () => launchUrl(Uri.parse('${Api.root}/settings/security'), mode: LaunchMode.externalApplication),
        ),
        const SizedBox(height: 12),
        for (final t in tokens)
          _Row(
            icon: LucideIcons.smartphone,
            title: '${tr('Застосунок GameCon')} · ${t['name']}',
            subtitle: t['current'] == true ? tr('цей пристрій') : ago(t['last_used_at']),
            trailing: t['current'] == true
                ? Pill(label: tr('Зараз'), color: green)
                : IconButton(tooltip: tr('Вийти'), icon: Icon(LucideIcons.logOut, size: 18, color: soft), onPressed: () => run('/api/v1/me/tokens/${t['id']}')),
          ),
        for (final s in sessions)
          _Row(
            icon: LucideIcons.monitor,
            title: text(s['device']) ?? tr('Браузер'),
            subtitle: '${text(s['ip']) ?? '—'} · ${ago(s['last_active_at'])}',
            trailing: IconButton(tooltip: tr('Завершити'), icon: Icon(LucideIcons.logOut, size: 18, color: soft), onPressed: () => run('/api/v1/me/sessions/${s['id']}')),
          ),
        if (others > 0) ...[
          const SizedBox(height: 4),
          GhostButton(label: tr('Завершити всі інші сесії'), icon: LucideIcons.logOut, onPressed: () => run('/api/v1/me/sessions')),
        ],
      ]),
    );
  }
}

class _Logins extends StatelessWidget {
  const _Logins({required this.logins});
  final List<Map<String, dynamic>> logins;

  @override
  Widget build(BuildContext context) {
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Журнал входів'), icon: LucideIcons.history),
        const SizedBox(height: 12),
        if (logins.isEmpty) Text(tr('Поки що порожньо.'), style: body(13, color: muted)),
        for (final l in logins.take(15))
          _Row(
            icon: l['success'] == true ? LucideIcons.circleCheck : LucideIcons.circleX,
            iconColor: l['success'] == true ? green : dangerSoft,
            title: '${_method(text(l['method']))} · ${text(l['device']) ?? ''}',
            subtitle: [text(l['ip']) ?? '—', ago(l['at']), if (l['success'] != true) tr('невдала спроба')].join(' · '),
          ),
      ]),
    );
  }
}

class _Profanity extends StatefulWidget {
  const _Profanity({required this.initial});
  final bool initial;

  @override
  State<_Profanity> createState() => _ProfanityState();
}

class _ProfanityState extends SafeState<_Profanity> {
  late bool on = widget.initial;

  Future<void> _toggle(bool value) async {
    final session = AppScope.read(context).session;
    setState(() => on = value);
    if (await attempt(context, () => session.api.put('/api/v1/me/profanity', {'hide': value}))) {
      await session.refreshMe();
    } else if (mounted) {
      setState(() => on = !value);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Glass(
      child: SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: on,
        onChanged: _toggle,
        title: Text(tr('Приховувати образливі слова'), style: body(14.5, weight: FontWeight.w600)),
        subtitle: Text(tr('Мат зірочками в записах, коментарях і чатах — лише для вас'), style: body(12.5, color: muted)),
      ),
    );
  }
}

class _Appeals extends StatefulWidget {
  const _Appeals({required this.data, required this.reload});
  final Map<String, dynamic> data;
  final Future<void> Function() reload;

  @override
  State<_Appeals> createState() => _AppealsState();
}

class _AppealsState extends SafeState<_Appeals> {
  final bodyCtrl = TextEditingController();
  late String kind = widget.data['mute'] is Map ? 'mute' : 'content';
  bool busy = false;

  @override
  void dispose() {
    bodyCtrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final api = AppScope.read(context).session.api;
    setState(() => busy = true);
    final ok = await attempt(context, () => api.post('/api/v1/me/appeals', {'kind': kind, 'body': bodyCtrl.text.trim()}), success: tr('Оскарження надіслано модераторам.'));
    if (!mounted) return;
    setState(() => busy = false);
    if (ok) {
      bodyCtrl.clear();
      await widget.reload();
    }
  }

  String _status(String? status) => switch (status) {
        'accepted' => tr('Прийнято'),
        'rejected' => tr('Відхилено'),
        _ => tr('На розгляді'),
      };

  @override
  Widget build(BuildContext context) {
    final kinds = mapOf(widget.data['appeal_kinds']);
    final mute = widget.data['mute'] is Map ? mapOf(widget.data['mute']) : null;
    final appeals = maps(widget.data['appeals']);
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Оскарження рішення модерації'), icon: LucideIcons.gavel),
        const SizedBox(height: 4),
        Text(tr('Якщо вам обмежили можливість писати або видалили вміст помилково'), style: body(12.5, color: muted)),
        if (mute != null) ...[
          const SizedBox(height: 10),
          Text(tr('Вам заборонено писати до {date}.', {'date': _until(mute['until'])}) + (text(mute['reason']) != null ? ' ${mute['reason']}' : ''), style: body(13, color: gold)),
        ],
        // Прозорість модерації: за яке правило страйк і що з оскарженням.
        for (final s in maps(widget.data['strikes'])) ...[
          const SizedBox(height: 8),
          Opacity(
            opacity: s['active'] == true ? 1 : 0.45,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (text(s['rule']) != null) Text(tr('Правило {rule}', {'rule': text(s['rule'])!}), style: body(12, color: gold, weight: FontWeight.w700)),
              Text(text(s['reason']) ?? '', style: body(13, color: soft)),
              if (text(s['appeal']) != null) Text(_status(text(s['appeal'])), style: body(12, color: muted)),
            ]),
          ),
        ],
        if (widget.data['trust'] is Map) ...[
          const SizedBox(height: 10),
          Text('${tr('Рівень довіри')}: ${text(mapOf(widget.data['trust'])['label']) ?? ''}', style: body(13, weight: FontWeight.w600)),
          for (final l in (mapOf(widget.data['trust'])['limits'] as List? ?? const [])) Text('• $l', style: body(12, color: muted)),
          if (text(mapOf(widget.data['trust'])['next']) != null) Text(tr('Далі: {next}', {'next': text(mapOf(widget.data['trust'])['next'])!}), style: body(12, color: muted)),
        ],
        const SizedBox(height: 12),
        GcSelect<String>(
          value: kind,
          expand: true,
          items: [for (final e in kinds.entries) (e.key, tr('${e.value}'))],
          onChanged: (v) => setState(() => kind = v ?? kind),
        ),
        const SizedBox(height: 10),
        GcField(controller: bodyCtrl, label: tr('Що сталося і чому рішення варто переглянути'), maxLines: 5, minLines: 3, onChanged: (_) => setState(() {})),
        const SizedBox(height: 10),
        PrimaryButton(label: tr('Надіслати'), busy: busy, onPressed: bodyCtrl.text.trim().length < 10 ? null : _send),
        for (final a in appeals) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${tr('${kinds[a['kind']] ?? a['kind']}')} · ${ago(a['created_at'])} · ${_status(text(a['status']))}', style: body(12, color: muted)),
              const SizedBox(height: 4),
              Text(text(a['body']) ?? '', style: body(13.5, color: soft)),
              if (text(a['reply']) != null) ...[
                const SizedBox(height: 6),
                Text(text(a['reply'])!, style: body(13, color: ink)),
              ],
            ]),
          ),
        ],
      ]),
    );
  }
}

class _Freeze extends StatelessWidget {
  const _Freeze();

  Future<void> _freeze(BuildContext context) async {
    final session = AppScope.read(context).session;
    final password = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialog) => GlassAlert(
        title: Text(tr('Заморозити акаунт?')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Сторінку ніхто не бачить, усі сесії закриваються. Дані лишаються — щоб повернутися, просто увійдіть.')),
          const SizedBox(height: 12),
          GcField(controller: password, label: tr('Пароль для підтвердження'), obscure: true),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialog, false), child: Text(tr('Скасувати'))),
          TextButton(onPressed: () => Navigator.pop(dialog, true), child: Text(tr('Заморозити'), style: const TextStyle(color: dangerSoft))),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    if (await attempt(context, () => session.api.post('/api/v1/me/freeze', {'password': password.text}))) {
      await session.clear();
      if (context.mounted) context.go('/');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Glass(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        CardTitle(tr('Заморозити акаунт'), icon: LucideIcons.snowflake),
        const SizedBox(height: 4),
        Text(tr('Сторінку ніхто не бачить, усі сесії закриваються. Дані лишаються — щоб повернутися, просто увійдіть.'), style: body(12.5, color: muted)),
        const SizedBox(height: 12),
        GhostButton(label: tr('Заморозити'), icon: LucideIcons.snowflake, onPressed: () => _freeze(context)),
      ]),
    );
  }
}

/// Відгук адмінам: ідея, помилка чи думка.
Future<void> showFeedbackSheet(BuildContext context, {String screen = 'menu'}) async {
  final api = AppScope.read(context).session.api;
  final bodyCtrl = TextEditingController();
  var kind = 'idea';
  final send = await showRootSheet<bool>(
    context: context,
    isScrollControlled: true,
    builder: (sheet) => ArcticGlassSheetSurface(child: StatefulBuilder(
      builder: (sheet, setSheet) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(sheet).bottom),
        child: SafeArea(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(tr('Відгук адмінам'), style: display(18)),
            const SizedBox(height: 4),
            Text(tr('Ідея, помилка чи просто думка — читаємо все.'), style: body(13, color: muted)),
            const SizedBox(height: 12),
            Segmented(
              options: [
                SegmentOption('idea', tr('Ідея'), icon: LucideIcons.lightbulb),
                SegmentOption('bug', tr('Помилка'), icon: LucideIcons.bug),
                SegmentOption('other', tr('Інше'), icon: LucideIcons.messageCircle),
              ],
              selected: kind,
              onSelect: (v) => setSheet(() => kind = v),
            ),
            const SizedBox(height: 10),
            GcField(controller: bodyCtrl, label: tr('Що варто покращити?'), maxLines: 6, minLines: 3),
            const SizedBox(height: 12),
            PrimaryButton(label: tr('Надіслати'), onPressed: () => Navigator.pop(sheet, true)),
          ]),
        ),
      ),
    )),
  );
  if (send != true || !context.mounted || bodyCtrl.text.trim().length < 5) return;
  await attempt(
    context,
    () => api.post('/api/v1/feedback', {'kind': kind, 'body': bodyCtrl.text.trim(), 'screen': screen}),
    success: tr('Дякуємо! Відгук отримали адміністратори.'),
  );
}


/// Що нового в цій версії застосунку — один раз після оновлення.
const whatsNewVersion = '1.2612.18.0';

/// Головне в цій версії — коли історію із сервера не вдалося прочитати (немає інтернету).
/// Повна історія спільна для сайту, Android і ПК: app/Support/Changelog/Changelog.php.
List<String> _whatsNewCurrent() => [
      tr('У спільнотах з’явилися «Файли»: діліться модами, збірками й гайдами. Керівник вирішує, хто додає й завантажує.'),
      tr('Мапа тривог більше не пише «тривог немає», якщо офіційних даних зараз немає.'),
      tr('Налаштування зібрано в центри: акаунт, безпека, спілкування, ігри, медіа, вигляд, підтримка. Пошук знає і старі назви.'),
      tr('Свій вигляд після реєстрації й перший тиждень крок за кроком'),
      tr('У записі «змінено»? У меню «⋯» є «Історія правок». Попередній текст бачать лише автор і модератори.'),
      tr('Коди відновлення 2FA тепер вмикаєте самі: у «Безпеці» є перемикач. Раніше збережені коди діють далі.'),
      tr('Пісня більше не мовчить, якщо її назва уточнилася, поки вона завантажувалася.'),
      tr('Довге натискання на значок GameCon показує розділи, які ви відкриваєте найчастіше. Закріпити свої: Налаштування → Меню.'),
      tr('Android Auto: голосові відповіді лише в особистих чатах. Повторний вибір треку не ставить його на паузу. Після зміни акаунта плеєр очищає історію.'),
      tr('Розділи сім’ї відкриваються з першого дотику.'),
      tr('Сім’ї, клани й спільноти: у розділах коротка шапка, переможці рейтингу — в один ряд, а кнопки складу й змін більше не тісняться.'),
      tr('Не завантажилося — побачите причину й кнопку «Спробувати ще раз», а не вічне очікування'),
      tr('«Збери вечір» тепер називається «Пограти разом»'),
      tr('Мої ігри на ПК: видно, на якому комп’ютері встановлено гру.'),
      tr('«Ігри на телефоні»: знайдемо після вашої згоди, відкриємо одним дотиком, покажемо спільні з друзями'),
      tr('«Пограти разом»: своя гра через пошук і друзі, яких можна обрати вручну'),
      tr('Закритий плеєр більше не повертається: «Продовжити слухати» чекає в «Музиці»'),
      tr('«Що нового»: кнопки більше не ховаються під меню, а свіжі зміни показано знімками'),
      tr('GameCon+ від партнерської програми тепер видно і на сторінці підписки'),
      tr('Гру на своєму комп’ютері можна запустити з телефона: дозвольте це в програмі для ПК.'),
      tr('У «Мої ігри на ПК» видно всі лаунчери й скільки ви награли.'),
      tr('Дзвінки: олівець і стрілка поверх показу екрана, коли той, хто показує, це дозволив'),
      tr('Голосові кімнати: позначка «Гість» і запрошення гостя за посиланням, коли адміністрація це ввімкне'),
      tr('Зберегти листування: меню чату → дні, з фото чи без, один файл без інтернету'),
      tr('Спільний пост: покличте друга в співавтори через меню запису'),
      tr('Профіль: «Шлях гравця» — сім’ї, клани й ранги. Вмикається в «Моя сторінка»'),
      tr('Сервери: відлік до рестарту й вайпу та нагадування за 30 хвилин'),
      tr('Чат групи: «Коли всім зручно» — варіанти часу, а з найкращого — дзвінок чи подія'),
      tr('Показ альбому на весь екран, підпис на фото, таємний подарунок із вішлиста й підказка, коли краще публікувати.'),
      tr('Сім’я: справи, підвищення з екзаменом, заступник на час і порівняння місяців'),
      tr('У налаштуваннях з’явився «Кошик»: видалені записи й фото можна повернути ще 30 днів'),
      tr('Ігровий оверлей перероблено: крапля з’являється разом із грою, у широкій грі панель стоїть збоку, а дзвінок не закриває екран'),
      tr('Не відповіли — залиште голосове. Свій звук для чату. Сповіщення можна відкласти'),
      tr('Пауза сповіщень: на пів години, годину або до ранку.'),
      tr('«Перевірити зв’язок»: де гальмує — у вас чи в нас'),
      tr('Записи з хештегами, за якими ви стежите, — тепер у стрічці'),
      tr('Затримайте палець на реакції — побачите, хто її поставив'),
      tr('Виходите із сім’ї? Можна анонімно сказати чому'),
      tr('Заявку відхилено? Тепер видно чому й коли можна подати знову'),
      tr('Терміновий збір сім’ї: покличте тих, хто зараз у грі, і побачте, хто їде'),
      tr('Накрутили налаштування? Внизу розділу — «Повернути типові» зі списком змін'),
      tr('«Як мене бачать» у меню профілю: ваша сторінка очима гостя, учасника чи друга.'),
      tr('Над стрічкою з’являється кнопка «5 нових записів» — натисніть, коли готові їх побачити.'),
      tr('Посилання на повідомлення: скопіюйте його з меню — чат відкриється саме на цьому місці.'),
      tr('Надіслати без звуку: утримуйте кнопку надсилання — сповіщення прийде тихо.'),
      tr('Кнопки й підказки говорять однаково: одна річ — одне слово.'),
      tr('Великий шрифт з налаштувань телефона тепер працює: тексти більші, нічого не ріжеться. Полагоджено сторінку «Моя сторінка» в налаштуваннях.'),
      tr('Заплануйте дзвінок у чаті: «+» → «Запланувати дзвінок». Нагадаємо за 10 хвилин, зайти можна з картки'),
      tr('Чат поверх гри: особисті повідомлення кружечком (налаштування сповіщень)'),
      tr('Торкніться дати в чаті, щоб перейти до потрібного дня'),
      tr('Відеодзвінок не зникає, коли згортаєте застосунок: лишається у віконці'),
      tr('«Перевірити звук» у налаштуваннях сповіщень і в розмові: чи чути вас, чим слухати'),
      tr('Вибір кількох повідомлень: переслати, скопіювати чи видалити разом'),
      tr('Чат відкривається на першому непрочитаному, з рискою і лічильником'),
      tr('Запити на листування: повідомлення незнайомих — окремо, без сповіщень'),
      tr('Пошук у чатах — під великим пальцем, для лівої чи правої руки'),
      tr('Мапа сім’ї: мітки «збір», «майно», «небезпека» на мапі вашого сервера'),
      tr('«Пограти разом» на головній: хто з друзів вільний, спільна гра й час — одним натисканням'),
      tr('Дзвінок можна перенести на інший пристрій: «Ви в дзвінку на комп’ютері — перейти сюди»'),
      tr('Тактична дошка в розмові: малюйте разом під час дзвінка, ставте свій скриншот і надсилайте план у чат'),
      tr('Бінго вечора в чаті: меню чату → Міні-гра'),
      tr('Картка дня для сторіс: три стилі, лише те, що видно у вашому профілі'),
      tr('Відпустка в сім’ї та клані: «Мене не буде з … до …»'),
      tr('Повний сервер: «Сповістити, коли буде місце» на його сторінці'),
      tr('Фото з’являються з кольору, а не з сірого місця'),
      tr('«Повернути» замість зайвих питань: запис, коментар, фото, збережене, черга й плейлист'),
      tr('Простий старт для нових акаунтів: головне й один розділ на вибір'),
      tr('Налаштування: перелік розділів за змістом, зміни зберігаються самі'),
      tr('Звук входу в голосову: з набору або свій, до 2 секунд'),
      tr('За 15 хвилин до оновлення сайту застосунок попередить, щоб ви встигли зберегти написане.'),
      tr('Скло на ваш смак: об’ємне, пласке чи лише на панелях, прозоріше або щільніше. Налаштування → Центр вигляду.'),
      tr('Шість значків застосунку на вибір: Налаштування → Центр вигляду.'),
      tr('Легке читання: шрифт із виразними літерами й більші проміжки.'),
      tr('Колаж із 2–6 фото: сітки, «Було / стало», підписи — для запису чи звіту.'),
      tr('«Сховище» в налаштуваннях: скільки місця займає застосунок і що можна прибрати.'),
      tr('Захист від двійників: якщо незнайомець схожий на вашого друга чи лідера, у заявці й чаті буде попередження.'),
      tr('GameCon у меню «Поділитися» телефона: фото, відео чи посилання — у чат, запис або історію.'),
      tr('Віджети музики на головному екрані: обкладинка з кнопками й широкий з «Улюбленим».'),
      tr('Відлік до події просто в шторці: хто йде, хто вже в голосі й кнопка входу.'),
      tr('Сповіщення складаються в групи: чати, спільноти, ігри й решта.'),
      tr('Жест «назад» веде сторінку за пальцем — видно, куди повернетеся.'),
      tr('Вийшла нова версія застосунку — підкажемо на головній і покажемо, що нового.'),
      tr('Стікер зі свого фото: застосунок сам вирізає людину чи предмет, а ви додаєте підпис.'),
      tr('Голосові грають одне за одним, пам’ятають швидкість 1,5× чи 2×, а біля вуха звучать тихо.'),
      tr('«Нагадати» в меню повідомлення: через годину, увечері, завтра або коли скажете.'),
      tr('Подвійний дотик ставить реакцію на повідомлення чи запис.'),
      tr('Картинки й GIF вставляються з клавіатури в чат і коментар.'),
      tr('Фото, відео, файли й посилання чату розкладено за місяцями.'),
      tr('Утримайте чат, трек чи друга: картка підіймається, а меню з’являється просто біля неї.'),
      tr('Обкладинки й аватари плавно переїжджають з картки на сторінку й назад.'),
      tr('Новий рівень і рідкісне досягнення святкує скляна медаль.'),
      tr('«Моя візитка»: скляна картка з QR — друг сканує й одразу бачить ваш профіль.'),
      tr('Фон сам добирає затемнення, щоб текст читався на будь-якому фото.'),
      tr('Головна заново: одна картка «Сьогодні» замість розсипу смуг, історії вгорі, ігри й музика — на матовому склі.'),
      tr('Уночі блоки стрічки знову з матового скла: прикраси й сніг під ними м’яко розмиті.'),
      tr('Поки сайт оновлюється, застосунок показує збережене, а написане надсилає сам, щойно сайт відкриється.'),
      tr('Застосунок більше не падає, якщо вийти з екрана, поки він ще завантажується.'),
      tr('Панель лідера заново: одразу видно, що чекає вашого рішення, а капсула показує обрану групу.'),
      tr('Меню треку стало коротким: часті дії — плитками, решта — за «Ще».'),
      tr('GameCon на годиннику намальовано заново під круглий екран: дзвінок і плеєр на весь циферблат, великі кнопки, нічого не ховається за краєм.'),
      tr('Усі розділи на телефоні — на одному екрані, без прокрутки.'),
      tr('Довідка заново: актуальні статті з картинками, які можна збільшити дотиком.'),
      tr('Форми не гублять набране: ні через помилку, ні від випадкового дотику повз.'),
      tr('Адмінка в застосунку: скарги, підтримка, люди й стан системи — для команди сайту.'),
      tr('«Мій центр» зібрано наново: що чекає на вас, найближчі події, завдання й нагорода дня.'),
      tr('Скло стало справжнім: крізь блоки видно кольори фону, а прикраси більше не закривають вміст.'),
      tr('Те, що раніше було лише на сайті: стікери й запрошення групи, союзники клану, нотатки про друзів, спільні альбоми, випуски подкастів.'),
      tr('Розділи зібрано в групи з однаковими назвами на сайті, в Android і на ПК. Зручний порядок можна скласти самому.'),
      tr('Оголошення паті тепер зі спільним часом і рангом, а покинуті зникають самі.'),
      tr('Треки переходять один в одного без тиші, перемішування не повторюється, а почате на комп’ютері продовжується на телефоні.'),
      tr('Один лист замість десяти: сповіщення зібрано разом, однакові не повторюються.'),
      tr('Видалений акаунт можна повернути протягом 14 днів.'),
      tr('Вхід не зривається через збій пошти, а «Не можу увійти» веде до відновлення.'),
    ];

/// «Що нового»: після оновлення — один раз; [force] — відкрити з меню будь-коли.
/// Щойно встановленому застосунку порівнювати нема з чим — людині показуємо сам GameCon, а не список змін.
Future<void> showWhatsNew(BuildContext context, SharedPreferences prefs, {bool force = false}) async {
  final seen = prefs.getString('whats_new');
  if (!force && seen == whatsNewVersion) return;
  await prefs.setString('whats_new', whatsNewVersion);
  if (!force && seen == null) return;
  if (!context.mounted) return;
  final api = AppScope.read(context).session.api;
  await showRootSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (sheet) => ArcticGlassSheetSurface(
      child: SafeArea(
        child: SizedBox(
          height: MediaQuery.sizeOf(sheet).height * 0.86,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 10),
              child: Row(children: [
                Expanded(child: Text(tr('Що нового'), style: display(20), maxLines: 1, overflow: TextOverflow.ellipsis)),
                const SizedBox(width: 8),
                Text(tr('Версія {v}', {'v': whatsNewVersion}), style: body(13, color: soft)),
              ]),
            ),
            Expanded(child: _ReleaseHistory(load: () => api.get('/api/v1/changelog?on=android'))),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 4),
              child: PrimaryButton(label: tr('Зрозуміло'), onPressed: () => Navigator.pop(sheet)),
            ),
            TextButton(
              onPressed: () {
                Navigator.pop(sheet);
                showFeedbackSheet(context, screen: 'whats_new');
              },
              child: Text(tr('Розкажіть, що думаєте'), style: body(13.5, color: accent, weight: FontWeight.w600)),
            ),
          ]),
        ),
      ),
    ),
  );
}

/// Історія оновлень: головне — картками з картинкою, решта — списком. Без мережі — головне цієї версії.
class _ReleaseHistory extends StatefulWidget {
  const _ReleaseHistory({required this.load});
  final Future<Map<String, dynamic>> Function() load;

  @override
  State<_ReleaseHistory> createState() => _ReleaseHistoryState();
}

class _ReleaseHistoryState extends SafeState<_ReleaseHistory> {
  static const _shown = 6;
  late final Future<Map<String, dynamic>> _future = widget.load();
  final _opened = <String>{};

  Widget _row(String item) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Text(item, style: body(14.5).copyWith(height: 1.4)),
      );

  Widget _list(List<Widget> rows) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: rows),
      );

  Widget _card(Map<String, dynamic> card) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(color: raised, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (text(card['image']) != null) AspectRatio(aspectRatio: 16 / 9, child: NetImage(text(card['image']))),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(card['title']) ?? '', style: body(15.5, weight: FontWeight.w700)),
              const SizedBox(height: 4),
              Text(text(card['text']) ?? '', style: body(14, color: soft).copyWith(height: 1.4)),
            ]),
          ),
        ]),
      );

  List<Widget> _release(Map<String, dynamic> r) {
    final id = text(r['id']) ?? '';
    final more = [for (final m in maps(r['more'])) text(m['text']) ?? ''];
    final open = _opened.contains(id) || more.length <= _shown;
    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(2, 10, 2, 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(fullDate(r['date']), style: body(13, color: soft)),
          if (text(r['title']) != null) Text(text(r['title'])!, style: display(18)),
        ]),
      ),
      for (final c in maps(r['cards'])) _card(c),
      if (more.isNotEmpty) _list([for (final item in open ? more : more.take(_shown)) _row(item)]),
      if (!open)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: () => setState(() => _opened.add(id)),
            child: Text(tr('Показати ще {n}', {'n': '${more.length - _shown}'}), style: body(14, color: accent, weight: FontWeight.w600)),
          ),
        ),
    ];
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const LoadingSkeleton(like: SkeletonLike.feed);
          final releases = maps(snap.data?['entries']);
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            children: releases.isEmpty
                ? [_list([for (final item in _whatsNewCurrent()) _row(item)])]
                : [for (final r in releases) ..._release(r)],
          );
        },
      );
}
