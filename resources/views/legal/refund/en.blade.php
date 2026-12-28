{{-- Refund & Cancellation Policy — English translation. Master version: uk.blade.php. --}}
<p>This policy forms an integral part of the <a href="{{ $legal['site'] }}/terms">public offer</a> and explains how to cancel a subscription and when payments for paid {{ $legal['name'] }} electronic services are refunded. It follows the Civil Code of Ukraine and the Laws of Ukraine "On Consumer Rights Protection", "On Digital Content and Digital Services" and "On Electronic Commerce". It does not limit any rights that the law does not allow to be limited by contract. In case of discrepancies the Ukrainian version prevails.</p>

<h2>1. In short</h2>
<ul>
    <li>Voluntary refunds for GameCon+ and GameCon+ for families may be requested within 24 hours under section 3. See section 10 for Google Play purchases.</li>
    <li>Sections 4 and 5 cover other services. Statutory rights continue independently of the voluntary refund window.</li>
    <li>Double charges, charges without the service being provided, or a service that does not work through our fault are <strong>always refunded</strong> (section 5).</li>
</ul>

<h2>2. How payment works</h2>
<ul>
    <li>On the website and in the direct-download Android app, card payments are processed by <strong>plata by mono (JSC Universal Bank)</strong>. The payment page shows available methods, which may include Visa, Mastercard, Apple Pay or Google Pay. GameCon does not receive the full card number or CVV.</li>
    <li>The checkout box confirms acceptance of the GameCon terms and rules of use. It does not waive consumer rights.</li>
    <li>Access starts after payment confirmation or on the agreed date. Keep the receipt and order number.</li>
</ul>

<h2>3. Subscription refund within 24 hours</h2>
<ul>
    <li>Applies to <strong>GameCon+</strong> and <strong>GameCon+ for families</strong> — both the first payment and an automatic renewal.</li>
    <li>The request must be sent <strong>within 24 hours</strong> of the payment time shown on the receipt (Kyiv time). We refund the <strong>full amount</strong>, no reason needed.</li>
    <li>With the refund the subscription for that payment is switched off immediately; the days added by that payment are removed.</li>
    <li>After 24 hours the voluntary programme ends. You can cancel renewal and submit statutory claims under sections 5 and 8.</li>
    <li>The voluntary refund is available once every 90 days. See section 8 for the grounds for refusal.</li>
</ul>

<h2>4. Exclusions from the voluntary programme</h2>
<p>The exclusions below apply only to the additional guarantee in section 3 and do not restrict statutory rights.</p>
<ul>
    <li>GameCon+ gifts;</li>
    <li>server and community promotion (catalogue placement, banner, highlighted card);</li>
    <li>GameCon balance top-ups — units are credited immediately and cannot be exchanged for money;</li>
    <li>Creator subscriptions and access to locked content paid with balance units;</li>
    <li>numbers, cosmetics, frames and other digital goods;</li>
    <li>a GameCon+ subscription more than 24 hours after payment.</li>
</ul>

<h2>5. Refunds guaranteed by law</h2>
<p>We review the following cases independently of the voluntary programme.</p>
<ul>
    <li>For duplicate charges on one order, we refund the extra payment in full.</li>
    <li>If payment was credited but the service was not supplied, we refund the undelivered service. Under Article 11 of Law No. 3321-IX you may also demand supply and terminate if the additional agreed or reasonable deadline passes. Immediate termination is possible if non-delivery is clear, we refuse delivery or miss an essential deadline.</li>
    <li>We remedy non-conformity free of charge within the agreed or reasonable period without significant inconvenience. If a remedy is impossible, disproportionate, delayed, the issue recurs or immediate relief is justified, you may seek a proportionate price reduction or, for material non-conformity, termination. For continuing services, refunds on termination cover the affected period and prepaid remainder under Articles 12–14 of Law No. 3321-IX.</li>
</ul>

<h2>6. Cancelling a subscription (auto-renewal)</h2>
<ul>
    <li>On the website turn off renewal under GameCon+ → Payments &amp; subscriptions. Direct-download Android purchases are one-time payments. Manage Google Play subscriptions in Google Play.</li>
    <li>After switching it off you keep access until the end of the paid period; there will be no further charges.</li>
    <li>We remind you about the next charge in advance. If a renewal has already happened and you did not want it, you have 24 hours to request a refund (section 3).</li>
</ul>

<h2>7. How refunds are paid</h2>
<ul>
    <li>To the same card used for the payment, via plata by mono — within 7 days of receiving the request (the statutory limit is 14 days). The time for the money to reach the card depends on the issuing bank.</li>
    <li>If part of the price was paid with GameCon balance units, those units are returned to the balance.</li>
    <li>We agree any alternative refund method with you, such as a transfer if your card is closed. We charge no refund fee (Article 16 of Law No. 3321-IX).</li>
    <li><strong>Alternative at your choice</strong> (for double charges and failures under section 5): instead of a refund we can provide <strong>2 months of GameCon+ free of charge</strong> as a personal promo code. The code is given only with your written consent (e-mail or ticket), is valid for your account only, has no cash value and cannot be exchanged for money. Accepting it is your right, not an obligation: you keep the right to a monetary refund.</li>
</ul>

<h2>8. When we may refuse</h2>
@include('legal.partials.refusal_en')

<h2>9. How to request a refund</h2>
<p>Write to <a href="mailto:{{ $legal['email'] }}">{{ $legal['email'] }}</a> from your account e-mail or via Help → Support: username, order number (GC-…, see payment history), payment date and reason. For a subscription refund it is enough that your e-mail or ticket arrives within 24 hours of payment. We reply within 3 business days.</p>

<h2>10. In-app purchases via Google Play</h2>
<ul>
    <li>Cancel a subscription bought through Google Play in Google Play → Payments &amp; subscriptions. Access continues until the end of the paid period.</li>
    <li>Google accepts the payment, so refunds for such purchases are made by Google under Google Play rules (play.google.com → Order history → "Report a problem"). We can also initiate a refund within 24 hours of payment — write to us with the GPA.… order number.</li>
    <li>After a refund Google notifies us and GameCon+ for that purchase is switched off automatically.</li>
</ul>

<h2>11. Chargebacks</h2>
<p>Please contact us before disputing a payment with your bank — it is faster. If the bank reverses the payment, the related access ends.</p>

<h2>12. Disputes</h2>
<p>We resolve disputes through negotiation. You may also contact the State Service of Ukraine on Food Safety and Consumer Protection or a court under the laws of Ukraine.</p>

<h2>13. Seller details</h2>
@include('legal.partials.seller_en')
