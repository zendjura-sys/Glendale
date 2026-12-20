import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

const _base = '/api/v1/direct/billing';

Future<void> directCheckout(BuildContext context, String product, {Map<String, Object> input = const {}, VoidCallback? onPaid}) async {
  if (!directApk) return;
  final session = AppScope.read(context).session;
  final paid = await showGcSheet<bool>(
    context,
    title: tr('Підтвердження покупки'),
    builder: (_) => DirectPayment(gender: text(session.me?['gender']), api: session.api, product: product, input: input),
  );
  if (paid != true) return;
  if (context.mounted) {
    toast(context, tr('Покупку підтверджено'));
    onPaid?.call();
  }
  await session.subscription.refreshSubscriptionStatus();
}

String _uah(int value) => '${value ~/ 100},${(value % 100).toString().padLeft(2, '0')} ₴';

class DirectPayment extends StatefulWidget {
  const DirectPayment({required this.api, required this.product, required this.input, this.gender, super.key});
  final String? gender;
  final Api api;
  final String product;
  final Map<String, Object> input;

  @override
  State<DirectPayment> createState() => _DirectPaymentState();
}

class _DirectPaymentState extends State<DirectPayment> with WidgetsBindingObserver {
  String get path => '$_base/${widget.product.startsWith("phone_") ? "phone" : "plans"}/${widget.product}';
  Map<String, dynamic>? quote;
  int? order;
  Uri? bank;
  String? error;
  bool consent = false;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (directApk) _run(_quote);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && order != null) _run(_check);
  }

  Future<void> _run(Future<void> Function() action) async {
    if (!directApk || busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      if (order == null) {
        quote = null;
        consent = false;
      }
      error = e.message;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _quote() async {
    final data = await widget.api.post('$path/quote');
    if (data['name'] is! String || data['amount'] is! int || data['credit'] is! int || data['discount'] is! int) {
      throw ApiException(tr('Не вдалося отримати вартість.'));
    }
    quote = data;
  }

  Future<void> _buy() async {
    if (order != null || !consent) return;
    final data = await widget.api.post('$path/purchase', {
      ...widget.input,
      'consent': true,
      'expected_amount': quote!['amount'],
      'expected_credit': quote!['credit'],
    });
    if (!mounted) return;
    if (data['id'] is! int) throw ApiException(tr('Не вдалося отримати номер замовлення.'));
    order = data['id'] as int;
    if (!_pending(data)) return;
    final uri = Uri.tryParse(data['redirect'] as String? ?? '');
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.userInfo.isNotEmpty ||
        uri.port != 443 ||
        !{'pay.mbnk.biz', 'pay.monobank.ua'}.contains(uri.host)) {
      throw ApiException(tr('Банк не повернув коректне посилання.'));
    }
    bank = uri;
    await _open();
  }

  Future<void> _open() async {
    try {
      if (await launchUrl(bank!, mode: LaunchMode.externalApplication)) return;
    } on PlatformException {
      throw ApiException(tr('Не вдалося відкрити сторінку оплати.'));
    }
    throw ApiException(tr('Не вдалося відкрити сторінку оплати.'));
  }

  bool _pending(Map<String, dynamic> data) {
    if (data['status'] == 'pending') return true;
    if (data['status'] == 'paid') {
      if (ModalRoute.of(context)?.isCurrent == true) Navigator.pop(context, true);
    } else {
      order = null;
      bank = null;
      throw ApiException(tr('Оплату не завершено.'));
    }
    return false;
  }

  Future<void> _check() async {
    final data = await widget.api.post('$_base/orders/$order');
    if (mounted) _pending(data);
  }

  @override
  Widget build(BuildContext context) {
    if (!directApk) return const SizedBox.shrink();
    final data = quote;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(error!, style: body(14, color: dangerSoft)),
            ),
          if (data == null)
            PrimaryButton(label: tr('Перевірити вартість'), busy: busy, onPressed: busy ? null : () => _run(_quote))
          else ...[
            Text(data['name'] as String, style: body(18, weight: FontWeight.w600)),
            const SizedBox(height: 8),
            if (data['discount'] > 0) Text(tr('Знижка · {sum}', {'sum': _uah(data['discount'])}), style: body(14, color: muted)),
            if (data['credit'] > 0) Text(tr('З балансу · {sum}', {'sum': _uah(data['credit'])}), style: body(14, color: muted)),
            Text(tr('До сплати · {sum}', {'sum': _uah(data['amount'])}), style: body(16)),
            const SizedBox(height: 12),
            if (order == null) ...[
              if (data['amount'] > 0) Text('plata by mono · Visa / Mastercard', style: body(14, color: muted)),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: consent,
                onChanged: busy ? null : (v) => setState(() => consent = v == true),
                title: Text(genderForm(
                  widget.gender,
                  male: tr('Згоден з умовами та правилами використання GameCon.'),
                  female: tr('Згодна з умовами та правилами використання GameCon.'),
                  neutral: tr('Погоджуюся з умовами та правилами використання GameCon.'),
                ), style: body(14)),
              ),
              PrimaryButton(
                label: widget.input['gift_to'] != null
                    ? tr('Подарувати')
                    : widget.product.startsWith('plus_')
                    ? tr('Підписатися')
                    : tr('Купити'),
                busy: busy,
                onPressed: !consent || busy ? null : () => _run(_buy),
              ),
            ] else ...[
              Text(tr('Очікуємо підтвердження банку'), style: body(14, color: muted)),
              const SizedBox(height: 12),
              PrimaryButton(label: tr('Перевірити оплату'), busy: busy, onPressed: busy ? null : () => _run(_check)),
              if (bank != null) TextButton(onPressed: busy ? null : () => _run(_open), child: Text(tr('Відкрити рахунок'))),
            ],
          ],
        ],
      ),
    );
  }
}
