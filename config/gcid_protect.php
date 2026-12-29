<?php

/*
 * GC ID Protect Certification — власний центр сертифікації GameCon.
 * Ключі центру лежать поза репозиторієм (каталог нижче), кореневий ключ — зашифрований паролем власника.
 * Створення: php artisan gcid-protect:init (див. docs/SECRETS.md).
 */
return [
    // Де лежать сертифікати й зашифровані ключі центру (не в git).
    'dir' => env('GCID_PROTECT_DIR', storage_path('app/private/gcid-protect')),
    // Розміри ключів центру: кореневий, видавничий (проміжний) і службовий ключ GameCon.
    'root_bits' => (int) env('GCID_PROTECT_ROOT_BITS', 4096),
    'issuing_bits' => (int) env('GCID_PROTECT_ISSUING_BITS', 3072),
    'service_bits' => (int) env('GCID_PROTECT_SERVICE_BITS', 3072),
];
