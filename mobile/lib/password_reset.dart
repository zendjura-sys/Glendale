import 'package:material_ui/material_ui.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'theme.dart';
import 'widgets.dart';

class PasswordResetForm extends StatefulWidget {
  const PasswordResetForm({required this.api, required this.email, super.key});
  final Api api;
  final String email;

  @override
  State<PasswordResetForm> createState() => _PasswordResetFormState();
}

class _PasswordResetFormState extends SafeState<PasswordResetForm> {
  late final email = TextEditingController(text: widget.email);
  final code = TextEditingController();
  final password = TextEditingController();
  final confirmation = TextEditingController();
  bool sent = false;
  bool busy = false;
  String? error;

  @override
  void dispose() {
    for (final field in [email, code, password, confirmation]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    final address = email.text.trim();
    if (sent && password.text != confirmation.text) {
      setState(() => error = tr('Паролі не збігаються.'));
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (!sent) {
        await widget.api.post('/api/v1/auth/password/code', {'email': address});
        if (mounted) setState(() => sent = true);
      } else {
        await widget.api.post('/api/v1/auth/password/reset', {
          'email': address,
          'code': code.text.trim(),
          'password': password.text,
          'password_confirmation': confirmation.text,
        });
        if (mounted) Navigator.of(context).pop(address);
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      GcField(
        controller: email,
        label: tr('Пошта'),
        keyboard: TextInputType.emailAddress,
        enabled: !sent && !busy,
      ),
      if (sent) ...[
        const SizedBox(height: 12),
        Text(
          tr(
            'Якщо така пошта зареєстрована, ви отримаєте код. Він діє 10 хвилин.',
          ),
          style: body(14, color: soft),
        ),
        const SizedBox(height: 12),
        GcField(
          controller: code,
          label: tr('Код із листа'),
          keyboard: TextInputType.number,
          enabled: !busy,
        ),
        const SizedBox(height: 12),
        GcField(
          controller: password,
          label: tr('Новий пароль'),
          obscure: true,
          enabled: !busy,
        ),
        const SizedBox(height: 12),
        GcField(
          controller: confirmation,
          label: tr('Повторіть новий пароль'),
          obscure: true,
          enabled: !busy,
          onSubmit: submit,
        ),
      ],
      if (error != null)
        Semantics(
          liveRegion: true,
          child: Text(error!, style: body(14, color: danger)),
        ),
      const SizedBox(height: 16),
      PrimaryButton(
        label: sent ? tr('Змінити пароль') : tr('Надіслати код'),
        busy: busy,
        onPressed: busy ? null : submit,
      ),
      if (sent)
        TextButton(
          onPressed: busy
              ? null
              : () => setState(() {
                  sent = false;
                  error = null;
                  code.clear();
                  password.clear();
                  confirmation.clear();
                }),
          child: Text(tr('Змінити пошту або надіслати код ще раз')),
        ),
    ],
  );
}
