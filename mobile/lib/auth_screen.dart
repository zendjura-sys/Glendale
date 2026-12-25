import 'dart:convert';
import 'core/safe_state.dart';
import 'ui/flat_glass.dart';
import 'ui/gc_id_auth_shell.dart';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import 'account_store.dart';
import 'auth_greeting.dart';
import 'password_reset.dart';
import 'accounts.dart';
import 'api.dart';
import 'app_integrity.dart';
import 'gcid.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';
import 'i18n.dart';
import 'language_picker.dart';

const googleWebClientId = '142512043248-9aa67rq1ki4lucintlei0fena6hm98iq.apps.googleusercontent.com';

class AuthScreen extends StatefulWidget {
  const AuthScreen({required this.session, this.previewBackground, this.previewRegistration, super.key});
  final Session session;

  /// Лише для знімків екрана в тестах: одразу крок «Завершіть реєстрацію» з цим профілем.
  final Map<String, dynamic>? previewRegistration;

  /// Лише для знімків екрана в тестах: фон без мережі.
  final ImageProvider? previewBackground;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends SafeState<AuthScreen> {
  /// Обране раз на відкриття екрана: під час набору заголовок не стрибає, а після зміни мови — перекладається.
  final _openedAt = DateTime.now();

  String _greeting() {
    final saved = widget.session.accounts;
    return authGreeting(
      now: _openedAt,
      seed: _openedAt.millisecondsSinceEpoch ~/ 1000,
      name: saved.isEmpty || widget.session.addingAccount ? null : saved.first.name.split(' ').first,
    );
  }

  final email = TextEditingController();
  bool remember = true;
  bool backup = false;
  final confirmation = TextEditingController();
  final password = TextEditingController();
  final first = TextEditingController();
  final last = TextEditingController();
  final code = TextEditingController();
  final username = TextEditingController();
  bool register = false;

  /// GC ID: дата народження, згода з правилами і незавершена реєстрація через Google чи Discord.
  DateTime? birthday;
  bool terms = false;
  String? regToken;
  Map<String, dynamic>? regProfile;
  bool busy = false;
  String? error;
  String? ticket;
  static const _channel = MethodChannel('gamecon/app');
  bool passkeys = false;

  Future<void> _checkPasskeys() async {
    try {
      if (await _channel.invokeMethod<bool>('passkeyAvailable') != true || !mounted) return;
      final status = await widget.session.api.get('/api/v1/auth/passkey/status');
      if (mounted && status['enabled'] == true) setState(() => passkeys = true);
    } on MissingPluginException {
      return; // Non-Android client.
    } on PlatformException {
      return;
    } on ApiException {
      return; // Older server or offline.
    }
  }

  Future<void> _passkey() => _run(() async {
    final api = widget.session.api;
    final start = await api.post('/api/v1/auth/passkey/options');
    if (!mounted) return {};
    try {
      final assertion = await _channel.invokeMethod<String>('passkeyLogin', jsonEncode(start['options']));
      if (assertion == null) throw ApiException(tr('Вхід скасовано.'));
      return await api.post('/api/v1/auth/passkey/verify', {
        'ticket': start['ticket'],
        'credential': jsonDecode(assertion),
        'device': 'GameCon Android',
      });
    } on PlatformException {
      throw ApiException(tr('Ключ доступу недоступний. Спробуйте інший спосіб входу.'));
    }
  });

  @override
  void initState() {
    super.initState();
    widget.session.addListener(_onLink);
    _checkPasskeys();
    final preview = widget.previewRegistration;
    if (preview != null) WidgetsBinding.instance.addPostFrameCallback((_) => _startRegistration('preview', preview));
  }

  @override
  void dispose() {
    widget.session.removeListener(_onLink);
    email.dispose();
    password.dispose();
    confirmation.dispose();
    first.dispose();
    last.dispose();
    code.dispose();
    username.dispose();
    super.dispose();
  }

  void _onLink() {
    final uri = widget.session.handoff;
    if (uri == null || uri.host != 'auth') return;
    widget.session.consumeLink();
    final failure = uri.queryParameters['error'];
    final exchange = uri.queryParameters['code'];
    final pending = uri.queryParameters['ticket'];
    final registration = uri.queryParameters['register'];
    if (failure != null && failure.isNotEmpty) {
      setState(() => error = Uri.decodeComponent(failure));
    } else if (exchange != null) {
      _run(() => widget.session.api.post('/api/v1/auth/exchange', {'code': exchange, 'device': 'GameCon Flutter'}));
    } else if (pending != null) {
      setState(() => ticket = pending);
    } else if (registration != null) {
      _loadRegistration(registration);
    }
  }

  /// Discord повернув нову людину: показуємо крок «Завершіть реєстрацію» з даними провайдера.
  Future<void> _loadRegistration(String token) async {
    try {
      final d = await widget.session.api.get('/api/v1/auth/social/$token');
      _startRegistration(token, d['profile'] is Map ? Map<String, dynamic>.from(d['profile'] as Map) : const {});
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  void _startRegistration(String token, Map<String, dynamic> profile) {
    if (!mounted) return;
    setState(() {
      regToken = token;
      regProfile = profile;
      first.text = text(profile['first_name']) ?? '';
      last.text = text(profile['last_name']) ?? '';
      username.text = text(profile['username']) ?? '';
      birthday = null;
      terms = false;
      error = null;
    });
  }

  /// Дата народження й згода — перевіряємо ще до запиту, щоб не ганяти форму на сервер.
  String? _consentError() {
    if (birthday == null) return tr('Вкажіть дату народження.');
    if (!terms) return tr('Прийміть правила й політику приватності.');
    return null;
  }

  Future<void> _run(Future<Map<String, dynamic>> Function() call) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final json = await call();
      if (!mounted) return;
      if (json['two_factor'] == true && text(json['ticket']) != null) {
        setState(() => ticket = text(json['ticket']));
        return;
      }
      if (json['registration_required'] == true && text(json['token']) != null) {
        _startRegistration(text(json['token'])!, json['profile'] is Map ? Map<String, dynamic>.from(json['profile'] as Map) : const {});
        return;
      }
      final token = text(json['token']);
      if (token == null) throw ApiException(tr('Сервер не повернув сесію.'));
      final user = json['user'] is Map ? Map<String, dynamic>.from(json['user'] as Map) : null;
      await widget.session.saveToken(token, user, remember: remember);
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _submit() {
    if (busy) return;
    if (ticket != null) {
      if (code.text.trim().isEmpty || (!backup && code.text.length != 6)) {
        setState(() => error = tr('Введіть 6 цифр із застосунку-автентифікатора або резервний код.'));
        return;
      }
      _run(() => widget.session.api.post('/api/v1/auth/two-factor', {'ticket': ticket, 'code': code.text.trim()}));
      return;
    }
    if (regToken != null || register) {
      final problem = _consentError();
      if (problem != null) {
        setState(() => error = problem);
        return;
      }
    }
    if (register && regToken == null && confirmation.text != password.text) {
      setState(() => error = tr('Паролі не збігаються.'));
      return;
    }
    final consent = {'birthday': isoDate(birthday ?? DateTime(1900)), 'terms': true};
    if (regToken != null) {
      final token = regToken!;
      _run(() async => widget.session.api.post('/api/v1/auth/social/complete', {
            'token': token,
            'username': username.text.trim(),
            'first_name': first.text.trim(),
            'last_name': last.text.trim(),
            ...consent,
            'device': 'GameCon Flutter',
            'integrity': ?await integrityProof(widget.session.api, 'social', token),
          }));
      return;
    }
    _run(() async {
      final proof = await integrityProof(widget.session.api, register ? 'register' : 'login', email.text.trim());
      if (register) {
        return widget.session.api.post('/api/v1/auth/register', {
          if (username.text.trim().isNotEmpty) 'username': username.text.trim(),
          ...consent,
          'first_name': first.text.trim(),
          'last_name': last.text.trim(),
          'email': email.text.trim(),
          'password': password.text,
          'password_confirmation': confirmation.text,
          'device': 'GameCon Flutter',
          'integrity': ?proof,
        });
      }
      return widget.session.api.post('/api/v1/auth/login', {
        'email': email.text.trim(),
        'password': password.text,
        'device': 'GameCon Flutter',
        'integrity': ?proof,
      });
    });
  }

  /// Фон входу з адмінки (телефон / планшет); останній збережений показуємо одразу.
  String? background;

  Future<void> _loadBackground(bool tablet) async {
    final key = tablet ? 'auth_bg_tablet' : 'auth_bg_phone';
    final cached = widget.session.prefs.getString(key);
    if (cached != null && background == null) setState(() => background = cached.isEmpty ? null : cached);
    try {
      final d = await widget.session.api.get('/api/v1/auth-images');
      final url = text(d[tablet ? 'app_tablet' : 'app_phone']) ?? text(d[tablet ? 'app_phone' : 'app_tablet']);
      await widget.session.prefs.setString(key, url ?? '');
      if (mounted && url != background) setState(() => background = url);
    } catch (_) {}
  }

  bool? _tablet;

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    // Телефон (< 600) — вертикальний фон, планшет і ширше — широкий.
    final tablet = size.width >= 600;
    if (_tablet != tablet) {
      _tablet = tablet;
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadBackground(tablet));
    }
    final bg = background;
    return GcIdAuthShell(
      background: widget.previewBackground ?? (bg == null ? null : NetworkImage(bg)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: _form()),
    );
  }

  Future<void> _continueAs(StoredAccount account) async {
    setState(() {
      busy = true;
      error = null;
    });
    final ok = await widget.session.switchTo(account.id);
    if (ok) {
      refreshHomeWidgets(widget.session);
      return;
    }
    if (!mounted) return;
    setState(() {
      busy = false;
      error = tr('Цей акаунт більше не збережено на пристрої — увійдіть ще раз.');
    });
  }

  Future<void> _cancelAdd() async {
    setState(() {
      busy = true;
      error = null;
    });
    final ok = await widget.session.cancelAdd();
    if (ok) refreshHomeWidgets(widget.session);
    if (mounted) setState(() => busy = false);
  }

  Widget _savedAccount(StoredAccount account) {
    final username = account.username;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        child: InkWell(
          onTap: busy ? null : () => _continueAs(account),
          borderRadius: BorderRadius.circular(999),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(children: [
              Avatar(url: account.avatarUrl, name: account.name, size: 32),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(account.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: body(14, color: ink, weight: FontWeight.w600)),
                  if (username != null) Text('@$username', maxLines: 1, overflow: TextOverflow.ellipsis, style: body(12, color: soft)),
                ]),
              ),
            ]),
          ),
        ),
      ),
    );
  }

  List<Widget> _form() {
    const gap = SizedBox(height: 16);
    final session = widget.session;
    final saved = session.accounts;
    return [
      if (session.addingAccount) ...[
        Text(tr('Додати акаунт'), textAlign: TextAlign.center, style: display(22, color: ink)),
        const SizedBox(height: 8),
        GestureDetector(
          onTap: busy ? null : _cancelAdd,
          child: Text(tr('Скасувати'), textAlign: TextAlign.center, style: body(14, color: soft, weight: FontWeight.w600)),
        ),
        const SizedBox(height: 20),
      ],
      if (ticket == null && regToken == null && saved.isNotEmpty) ...[
        Text(tr('Продовжити як'), textAlign: TextAlign.center, style: body(13, color: soft, weight: FontWeight.w600)),
        const SizedBox(height: 10),
        for (final account in saved) _savedAccount(account),
        const SizedBox(height: 8),
      ],
      if (regToken != null) ...[
        Text(tr('Завершіть реєстрацію'), textAlign: TextAlign.center, style: display(22, color: ink)),
        const SizedBox(height: 6),
        Text(
          tr('Вхід через {provider} підтверджено. Ще кілька даних — і GC ID готовий.', {'provider': text(regProfile?['label']) ?? text(regProfile?['provider']) ?? ''}),
          textAlign: TextAlign.center,
          style: body(13.5, color: soft),
        ),
        if (text(regProfile?['email']) != null) ...[
          const SizedBox(height: 4),
          Text(text(regProfile?['email'])!, textAlign: TextAlign.center, style: body(13, color: ink, weight: FontWeight.w600)),
        ],
      ] else if (ticket == null) ...[
        Text(
          register ? tr('Реєстрація GC ID') : _greeting(),
          textAlign: TextAlign.center,
          style: display(25, color: ink),
        ),
      ] else ...[
        Text(tr('Код підтвердження'), textAlign: TextAlign.center, style: display(22, color: ink)),
        const SizedBox(height: 6),
        Text(tr('Введіть 6 цифр із застосунку-автентифікатора або резервний код.'), textAlign: TextAlign.center, style: body(13.5, color: soft)),
      ],
      const SizedBox(height: 24),
      if (error != null) ...[
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: field, borderRadius: BorderRadius.circular(16)),
          child: Text(error!, style: body(13, color: ink)),
        ),
        gap,
      ],
      // Набір полів міняється плавно на тому самому екрані.
      AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 260),
        curve: Curves.easeOutCubic,
        alignment: Alignment.topCenter,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (ticket != null) ...[
            if (backup)
              _PillField(controller: code, hint: tr('Резервний код'), icon: LucideIcons.keyRound, autofocus: true, onSubmit: _submit)
            else
              GcOtp(controller: code, onSubmit: _submit),
            TextButton(onPressed: busy ? null : () => setState(() {
              backup = !backup;
              code.clear();
              error = null;
            }), child: Text(backup ? tr('Код підтвердження') : tr('Резервний код'))),
          ] else if (regToken != null) ...[
            _PillField(controller: username, hint: tr('Нікнейм'), icon: LucideIcons.atSign),
            gap,
            _PillField(controller: first, hint: tr('Ім’я'), icon: LucideIcons.userRound),
            gap,
            _PillField(controller: last, hint: tr('Прізвище (необов’язково)'), icon: LucideIcons.userRound),
            gap,
            _consent(),
          ] else ...[
            if (register) ...[
              _PillField(controller: first, hint: tr('Ім’я'), icon: LucideIcons.userRound),
              gap,
              _PillField(controller: last, hint: tr('Прізвище (необов’язково)'), icon: LucideIcons.userRound),
              gap,
              _PillField(controller: username, hint: tr('Нікнейм (можна пізніше)'), icon: LucideIcons.atSign),
              gap,
            ],
            _PillField(controller: email, hint: tr('Пошта'), icon: LucideIcons.mail, keyboard: TextInputType.emailAddress),
            gap,
            _PillField(controller: password, hint: tr('Пароль'), icon: LucideIcons.lockKeyhole, obscure: true, onSubmit: _submit),
            if (register) ...[
              const SizedBox(height: 8),
              ValueListenableBuilder(valueListenable: password, builder: (_, value, _) {
                final pw = value.text;
                final strength = [pw.length >= 8, pw.length >= 12, RegExp(r'[0-9]').hasMatch(pw), RegExp(r'[^\w]').hasMatch(pw)].where((v) => v).length;
                return LinearProgressIndicator(value: strength / 4, color: ink, backgroundColor: line, semanticsLabel: tr('Надійність пароля'));
              }),
              gap,
              _PillField(controller: confirmation, hint: tr('Підтвердження пароля'), icon: LucideIcons.lockKeyhole, obscure: true, onSubmit: _submit),
              gap, _consent(),
            ] else if (saved.isEmpty && !session.addingAccount)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero, dense: true, controlAffinity: ListTileControlAffinity.leading,
                value: remember, title: Text(tr('Запам’ятати мене'), style: body(14)),
                onChanged: busy ? null : (v) => setState(() => remember = v ?? false),
              ),
          ],
        ]),
      ),
      const SizedBox(height: 24),
      PrimaryButton(
        label: ticket != null ? tr('Підтвердити') : (register || regToken != null ? tr('Створити GC ID') : tr('Увійти')),
        busy: busy,
        onPressed: busy ? null : _submit,
      ),
      if (!register && ticket == null && regToken == null)
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Row(children: [
            _recoveryLink(tr('Забули пароль?'), '/forgot-password', 41),
            Container(width: 1, height: 14, color: ink.withValues(alpha: .32)),
            _recoveryLink(tr('Інші способи'), '/account-recovery', 59),
          ]),
        )
      else
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () {
              if (ticket != null || regToken != null) {
                setState(() {
                  ticket = null;
                  code.clear();
                  backup = false;
                  regToken = null;
                  regProfile = null;
                  error = null;
                });
                return;
              }
              launchUrl(Uri.parse('${Api.root}/help/start'), mode: LaunchMode.externalApplication);
            },
            child: Text(
              ticket != null || regToken != null ? tr('Назад') : tr('Потрібна допомога?'),
              style: body(14, color: soft, weight: FontWeight.w500),
            ),
          ),
        ),
      if (ticket == null && regToken == null) ...[
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: Divider(color: line)),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 14), child: Text(tr('або'), style: body(13, color: soft))),
          Expanded(child: Divider(color: line)),
        ]),
        const SizedBox(height: 10),
        if (passkeys && !register) ...[
          GhostButton(label: tr('Увійти з ключем доступу'), icon: LucideIcons.keyRound, onPressed: busy ? null : _passkey),
          const SizedBox(height: 10),
        ],
        Row(children: [
          Expanded(child: GhostButton(label: 'Google', leading: const ProviderMark('google', size: 20), onPressed: busy ? null : _google)),
          const SizedBox(width: 12),
          Expanded(child: GhostButton(label: 'Discord', leading: const ProviderMark('discord', size: 20), onPressed: busy ? null : _discord)),
        ]),
        const SizedBox(height: 12),
        TextButton(
          onPressed: busy ? null : () => setState(() {
            register = !register;
            remember = true;
            password.clear();
            confirmation.clear();
            error = null;
          }),
          child: Text(register ? tr('Вхід') : tr('Реєстрація'), style: body(15, weight: FontWeight.w700)),
        ),
        LanguagePicker(api: widget.session.api, signedIn: false),
      ],
    ];
  }

  Future<void> _recoverPassword() async {
    final address = await showGcSheet<String>(context,
      title: tr('Відновлення пароля'),
      builder: (_) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
        child: PasswordResetForm(api: widget.session.api, email: email.text),
      ),
    );
    if (!mounted || address == null) return;
    email.text = address;
    password.clear();
    setState(() => error = null);
    toast(context, tr('Пароль змінено. Увійдіть із новим паролем.'));
  }

  Widget _recoveryLink(String label, String path, int flex) => Expanded(
    flex: flex,
    child: TextButton(
      style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 5), minimumSize: const Size(0, 48)),
      onPressed: busy ? null : path == '/forgot-password'
          ? _recoverPassword
          : () => launchUrl(Uri.parse('${Api.root}$path'), mode: LaunchMode.externalApplication),
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Text(label, maxLines: 1, style: body(13, color: ink, weight: FontWeight.w500)),
      ),
    ),
  );

  Widget _consent() => GcIdConsent(
        color: ink,
        birthday: birthday,
        onBirthday: (d) => setState(() => birthday = d),
        terms: terms,
        onTerms: (v) => setState(() => terms = v),
        minAge: (regProfile?['min_age'] as num?)?.toInt() ?? 13,
      );

  /// initialize() можна викликати лише раз за запуск застосунку.
  static Future<void>? _googleReady;

  Future<void> _google() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final google = GoogleSignIn.instance;
      await (_googleReady ??= google.initialize(serverClientId: googleWebClientId));
      final idToken = (await google.authenticate()).authentication.idToken;
      if (idToken == null) throw ApiException(tr('Google не повернув токен.'));
      await _run(() => widget.session.api.post('/api/v1/auth/google', {'google_token': idToken, 'device': 'GameCon Flutter'}));
    } on GoogleSignInException catch (e) {
      final message = await _googleFailure(e);
      if (mounted) setState(() => error = message);
    } catch (e) {
      if (mounted) setState(() => error = e is ApiException ? e.message : tr('Не вдалося увійти через Google.\n{e}', {'e': e}));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<String?> _googleFailure(GoogleSignInException error) async {
    final raw = error.description ?? '';
    // Непідписана у Firebase збірка: Google закриває вікно з [28444] і видає це за скасування.
    if (raw.contains('28444') || error.code == GoogleSignInExceptionCode.clientConfigurationError) {
      final sha1 = await _signingSha1();
      return tr('Google не приймає вхід у цій збірці. Увійдіть поштою або через Discord.{v}', {'v': sha1 == null ? '' : '\nПідпис: $sha1'});
    }
    if (error.code == GoogleSignInExceptionCode.canceled) return null;
    // Без коду Google показуємо сирий текст помилки — інакше причину не видно.
    return tr('Не вдалося увійти через Google. Спробуйте пошту або Discord.{v}', {'v': '\n${error.code.name}: $raw'});
  }

  Future<String?> _signingSha1() async {
    try {
      final list = await const MethodChannel('gamecon/app').invokeListMethod<String>('signingSha1');
      return list == null || list.isEmpty ? null : list.last;
    } catch (_) {
      return null;
    }
  }

  Future<void> _discord() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final json = await widget.session.api.post('/api/v1/auth/discord');
      final url = text(json['url']);
      if (url == null) throw ApiException(tr('Discord не відповів.'));
      final opened = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (!opened) throw ApiException(tr('Не вдалося відкрити Discord.'));
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }
}

class _PillField extends StatefulWidget {
  const _PillField({required this.controller, required this.hint, required this.icon, this.obscure = false, this.keyboard, this.autofocus = false, this.onSubmit});
  final TextEditingController controller;
  final String hint;
  final IconData icon;
  final bool obscure;
  final TextInputType? keyboard;
  final bool autofocus;
  final VoidCallback? onSubmit;

  @override
  State<_PillField> createState() => _PillFieldState();
}

class _PillFieldState extends SafeState<_PillField> {
  bool visible = false;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Text(widget.hint, style: body(13, color: ink.withValues(alpha: .7))),
    const SizedBox(height: 5),
    GlassTextField(child: TextField(
      controller: widget.controller,
      textAlignVertical: TextAlignVertical.center,
      keyboardType: widget.keyboard, autofocus: widget.autofocus,
      obscureText: widget.obscure && !visible,
      autocorrect: false, enableSuggestions: !widget.obscure,
      style: body(16),
      textInputAction: widget.onSubmit == null ? TextInputAction.next : TextInputAction.done,
      onSubmitted: (_) => widget.onSubmit?.call(),
      decoration: InputDecoration(
        border: InputBorder.none, filled: false,
        prefixIcon: Icon(widget.icon, size: 18, color: soft),
        suffixIcon: widget.obscure ? IconButton(
          tooltip: visible ? tr('Приховати пароль') : tr('Показати пароль'),
          onPressed: () => setState(() => visible = !visible),
          icon: Icon(visible ? LucideIcons.eyeOff : LucideIcons.eye, color: soft, size: 18),
        ) : null,
      ),
    )),
  ]);
}
