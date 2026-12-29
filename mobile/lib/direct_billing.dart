import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:url_launcher/url_launcher.dart';

import 'core/safe_state.dart';
import 'api.dart';
import 'i18n.dart';
import 'state.dart';
import 'theme.dart';
import 'widgets.dart';

const _base = '/api/v1/direct/billing';

/// Каталожна ціна до застосування особистого балансу та промокоду.
Future<int?> directPlanPrice(Api api, String product) async {
  if (!directApk) return null;
  try {
    final data = await api.post('$_base/plans/$product/quote');
    final amount = data['amount'],
        credit = data['credit'],
        discount = data['discount'];
    if (amount is int &&
        credit is int &&
        discount is int &&
        amount >= 0 &&
        credit >= 0 &&
        discount >= 0) {
      return amount + credit + discount;
    }
  } on ApiException {
    // Кінцева ціна все одно перевіряється заново при підтвердженні.
    return null;
  }
  return null;
}

Future<void> directCheckout(
  BuildContext context,
  String product, {
  Map<String, Object> input = const {},
  VoidCallback? onPaid,
}) async {
  if (!directApk) return;
  final session = AppScope.read(context).session;
  final paid = await showGcSheet<bool>(
    context,
    title: tr('Підтвердження покупки'),
    builder: (_) => DirectPayment(
      gender: text(session.me?['gender']),
      api: session.api,
      product: product,
      input: input,
    ),
  );
  if (paid != true) return;
  if (context.mounted) {
    toast(context, tr('Покупку підтверджено'));
    onPaid?.call();
  }
  await session.subscription.refreshSubscriptionStatus();
}

String _uah(int value) =>
    '${value ~/ 100},${(value % 100).toString().padLeft(2, '0')} ₴';

class DirectPayment extends StatefulWidget {
  const DirectPayment({
    required this.api,
    required this.product,
    required this.input,
    this.gender,
    super.key,
  });
  final String? gender;
  final Api api;
  final String product;
  final Map<String, Object> input;

  @override
  State<DirectPayment> createState() => _DirectPaymentState();
}

class _DirectPaymentState extends SafeState<DirectPayment>
    with WidgetsBindingObserver {
  String get path =>
      '$_base/${widget.product.startsWith("phone_") ? "phone" : "plans"}/${widget.product}';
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
    if (data['name'] is! String ||
        data['amount'] is! int ||
        data['credit'] is! int ||
        data['discount'] is! int) {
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
    if (data['id'] is! int) {
      throw ApiException(tr('Не вдалося отримати номер замовлення.'));
    }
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
      if (ModalRoute.of(context)?.isCurrent == true) {
        Navigator.pop(context, true);
      }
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

  Widget _amount(String label, String value, {bool total = false}) => Padding(
    padding: EdgeInsets.only(top: total ? 8 : 0, bottom: total ? 0 : 6),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: body(total ? 15 : 13, color: total ? ink : muted),
          ),
        ),
        const SizedBox(width: 8),
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              value,
              style: total ? display(26) : body(14, weight: FontWeight.w600),
            ),
          ),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    if (!directApk) return const SizedBox.shrink();
    final data = quote;
    final gift =
        widget.input['gift_to'] != null || widget.product.startsWith('gift_');
    return SingleChildScrollView(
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
            PrimaryButton(
              label: tr('Перевірити вартість'),
              busy: busy,
              onPressed: busy ? null : () => _run(_quote),
            )
          else ...[
            Glass(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        gift
                            ? Icons.card_giftcard_outlined
                            : Icons.receipt_long_outlined,
                        color: ink,
                        size: 21,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          data['name'] as String,
                          style: body(16, weight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  if (data['discount'] > 0 || data['credit'] > 0)
                    _amount(
                      tr('Ціна'),
                      _uah(data['amount'] + data['discount'] + data['credit']),
                    ),
                  if (data['discount'] > 0)
                    _amount(tr('Знижка'), '−${_uah(data['discount'])}'),
                  if (data['credit'] > 0)
                    _amount(tr('З балансу'), '−${_uah(data['credit'])}'),
                  _amount(tr('До сплати'), _uah(data['amount']), total: true),
                ],
              ),
            ),
            const SizedBox(height: 14),
            if (order == null) ...[
              if (data['amount'] > 0)
                Row(
                  children: [
                    Icon(Icons.credit_card_rounded, color: muted, size: 19),
                    const SizedBox(width: 9),
                    Expanded(
                      child: Text(
                        'plata by mono · Visa / Mastercard',
                        style: body(13, color: muted),
                      ),
                    ),
                  ],
                ),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: consent,
                onChanged: busy
                    ? null
                    : (v) => setState(() => consent = v == true),
                title: Text(
                  genderForm(
                    widget.gender,
                    male: tr(
                      'Згоден з умовами та правилами використання GameCon.',
                    ),
                    female: tr(
                      'Згодна з умовами та правилами використання GameCon.',
                    ),
                    neutral: tr(
                      'Погоджуюся з умовами та правилами використання GameCon.',
                    ),
                  ),
                  style: body(14),
                ),
              ),
              const SizedBox(height: 8),
              PrimaryButton(
                label: gift
                    ? tr('Подарувати')
                    : widget.product.startsWith('plus_')
                    ? tr('Підписатися')
                    : tr('Купити'),
                busy: busy,
                onPressed: !consent || busy ? null : () => _run(_buy),
              ),
            ] else ...[
              Text(
                tr('Очікуємо підтвердження банку'),
                style: body(14, color: muted),
              ),
              const SizedBox(height: 12),
              PrimaryButton(
                label: tr('Перевірити оплату'),
                busy: busy,
                onPressed: busy ? null : () => _run(_check),
              ),
              if (bank != null)
                TextButton(
                  onPressed: busy ? null : () => _run(_open),
                  child: Text(tr('Відкрити рахунок')),
                ),
            ],
          ],
        ],
      ),
    );
  }
}
