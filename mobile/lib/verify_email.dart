import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

/// Після реєстрації, коли сайт вимагає підтверджену пошту (Адмінка → Налаштування):
/// лист, повторне надсилання й перевірка без виходу з акаунта.
class VerifyEmailScreen extends StatefulWidget {
  const VerifyEmailScreen({required this.session, required this.onSignOut, super.key});
  final Session session;
  final Future<void> Function() onSignOut;

  @override
  State<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends SafeState<VerifyEmailScreen> with WidgetsBindingObserver {
  bool busy = false;
  String? message;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Повернулися з пошти — одразу перевіряємо, чи посилання вже відкрито.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check(quiet: true);
  }

  Future<void> _check({bool quiet = false}) async {
    if (busy) return;
    setState(() {
      busy = true;
      if (!quiet) message = null;
    });
    try {
      await widget.session.refreshMe();
      if (!mounted) return;
      if (widget.session.needsEmailVerification && !quiet) {
        setState(() => message = tr('Пошту ще не підтверджено. Відкрийте посилання з листа.'));
      }
    } catch (e) {
      if (mounted && !quiet) setState(() => message = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _resend() async {
    if (busy) return;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      final json = await widget.session.api.post('/api/v1/email/verification-notification');
      if (json['verified'] == true) {
        await widget.session.refreshMe();
        return;
      }
      if (mounted) setState(() => message = tr('Надіслали новий лист. Перевірте й теку «Спам».'));
    } on ApiException catch (e) {
      if (mounted) setState(() => message = e.status == 429 ? tr('Забагато спроб. Спробуйте за хвилину.') : e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final email = text(widget.session.me?['email']) ?? '';
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Icon(LucideIcons.mailCheck, size: 48, color: ink),
                const SizedBox(height: 16),
                Text(tr('Підтвердіть пошту'), textAlign: TextAlign.center, style: body(24, weight: FontWeight.w700)),
                const SizedBox(height: 8),
                Text(
                  tr('Ми надіслали лист на {v}. Відкрийте посилання з нього — і повертайтеся сюди.', {'v': email}),
                  textAlign: TextAlign.center,
                  style: body(15, color: soft),
                ),
                if (message != null) ...[
                  const SizedBox(height: 16),
                  Text(message!, textAlign: TextAlign.center, style: body(14)),
                ],
                const SizedBox(height: 24),
                PrimaryButton(label: tr('Я підтвердив пошту'), busy: busy, onPressed: busy ? null : () => _check()),
                const SizedBox(height: 8),
                TextButton(onPressed: busy ? null : _resend, child: Text(tr('Надіслати лист ще раз'))),
                TextButton(onPressed: busy ? null : () => widget.onSignOut(), child: Text(tr('Вийти'), style: body(14, color: soft))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
