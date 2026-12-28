<?php

/*
 * Антифрод (№229): одноразові поштові скриньки (реєстрація з них заборонена) і мінімальний
 * час заповнення форми (боти надсилають миттєво).
 */
return [
    'min_form_seconds' => 3,
    // Непомітна задача для браузера у формах гостя (HumanCheck).
    'human_check' => (bool) env('HUMAN_CHECK', true),
    'disposable_domains' => [
        'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com',
        '10minutemail.com', '10minutemail.net', 'temp-mail.org', 'tempmail.com', 'tempmail.net', 'tempmailo.com',
        'yopmail.com', 'yopmail.net', 'yopmail.fr', 'trashmail.com', 'trashmail.net', 'getnada.com', 'nada.email',
        'dispostable.com', 'maildrop.cc', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'fakeinbox.com',
        'throwawaymail.com', 'tempinbox.com', 'mailnesia.com', 'mytemp.email', 'tmpmail.org', 'tmpmail.net',
        'moakt.com', 'burnermail.io', 'spamgourmet.com', 'mail.tm', 'emailfake.com', 'fakemail.net',
        'tempr.email', 'discard.email', 'mailcatch.com', 'inboxkitten.com', 'mailpoof.com', 'linshiyouxiang.net',
        '1secmail.com', '1secmail.org', '1secmail.net', 'tempmailaddress.com', 'byom.de', 'trbvm.com',
    ],
];
