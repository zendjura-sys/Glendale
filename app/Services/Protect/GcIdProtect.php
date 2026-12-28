<?php

namespace App\Services\Protect;

use App\Models\DeveloperApp;
use App\Models\ProtectCertificate;
use App\Models\User;
use App\Services\Developer\DeveloperPro;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use OpenSSLAsymmetricKey;
use RuntimeException;

/**
 * GC ID Protect Certification — центр сертифікації GameCon.
 *
 * Ланцюг: «GC ID Protect Root CA» (кореневий, ключ під паролем власника) → «GC ID Protect Issuing CA»
 * (видає сертифікати) → сертифікати розробників і службовий сертифікат GameCon.
 * Розробник надсилає CSR — приватний ключ лишається в нього; ми підписуємо відкритий ключ.
 * Рівень захисту записано в політиці сертифіката (OID 2.25.…/1, /2, /3).
 *
 * Сертифікат потрібен, щоб GameCon шифрував дані людей для застосунку (JWE: RSA-OAEP + A256GCM)
 * і щоб розробник перевіряв підпис GameCon на вебхуках.
 */
class GcIdProtect
{
    /** Рівні захисту: строк дії, мінімальний ключ RSA і що потрібно від власника. */
    public const LEVELS = [
        'basic' => ['label' => 'Базовий', 'days' => 365, 'bits' => 2048, 'oid' => 1, 'needs' => 'Підтверджена пошта власника'],
        'advanced' => ['label' => 'Посилений', 'days' => 180, 'bits' => 3072, 'oid' => 2, 'needs' => 'Двофакторний вхід (2FA) власника'],
        'maximum' => ['label' => 'Максимальний', 'days' => 90, 'bits' => 4096, 'oid' => 3, 'needs' => '2FA і GameCon Dev Pro'],
    ];

    /** Власна гілка ідентифікаторів політик (2.25 = UUID, не потребує реєстрації). */
    public const POLICY_ARC = '2.25.125291377977181909537802785956947392373';

    /** Скільки чинних сертифікатів може мати застосунок (щоб плавно змінити ключ). */
    public const ACTIVE_LIMIT = 3;

    public const ROOT_DAYS = 7305;

    public const ISSUING_DAYS = 3652;

    public const SERVICE_DAYS = 365;

    public function __construct(private readonly DeveloperPro $pro) {}

    public function dir(): string
    {
        return rtrim((string) config('gcid_protect.dir'), '/');
    }

    public function ready(): bool
    {
        return is_file($this->dir().'/root.crt') && is_file($this->dir().'/issuing.crt') && is_file($this->dir().'/issuing.key');
    }

    public function rootPem(): string
    {
        return $this->read('root.crt');
    }

    public function issuingPem(): string
    {
        return $this->read('issuing.crt');
    }

    /** Ланцюг для перевірки: видавничий + кореневий. */
    public function chainPem(): string
    {
        return $this->issuingPem().$this->rootPem();
    }

    /**
     * Створює центр: кореневий і видавничий сертифікати та службовий сертифікат GameCon.
     *
     * @return array{root: string, issuing: string, service: string}
     */
    public function init(string $passphrase, bool $force = false): array
    {
        if (mb_strlen($passphrase) < 12) {
            throw new RuntimeException('Пароль кореневого ключа — щонайменше 12 символів.');
        }
        if ($this->ready() && ! $force) {
            throw new RuntimeException('Центр сертифікації вже створено. Щоб створити заново, додайте --force (усі видані сертифікати стануть недійсними).');
        }
        File::ensureDirectoryExists($this->dir(), 0700);

        $rootKey = $this->newKey((int) config('gcid_protect.root_bits', 4096));
        $root = $this->sign(
            ['commonName' => 'GC ID Protect Root CA', 'organizationName' => 'GameCon', 'countryName' => 'UA'],
            $rootKey, null, $rootKey, self::ROOT_DAYS,
            "basicConstraints=critical,CA:TRUE,pathlen:1\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n",
        );
        $issuingKey = $this->newKey((int) config('gcid_protect.issuing_bits', 3072));
        $issuing = $this->sign(
            ['commonName' => 'GC ID Protect Issuing CA', 'organizationName' => 'GameCon', 'countryName' => 'UA'],
            $issuingKey, $root, $rootKey, self::ISSUING_DAYS,
            "basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\ncertificatePolicies=".self::POLICY_ARC."\n",
        );

        openssl_pkey_export($rootKey, $rootKeyPem, $passphrase, ['encrypt_key_cipher' => OPENSSL_CIPHER_AES_256_CBC]);
        openssl_pkey_export($issuingKey, $issuingKeyPem);
        $this->write('root.crt', $root);
        $this->write('root.key', (string) $rootKeyPem);
        $this->write('issuing.crt', $issuing);
        $this->write('issuing.key', Crypt::encryptString((string) $issuingKeyPem));

        if ($force) {
            ProtectCertificate::query()->whereNull('revoked_at')->update(['revoked_at' => now(), 'revoke_reason' => 'Центр сертифікації створено заново']);
        }
        $service = $this->renewService();
        Log::info('gcid_protect.init', ['force' => $force]);

        return ['root' => $root, 'issuing' => $issuing, 'service' => $service->certificate];
    }

    /** Новий службовий сертифікат GameCon (підпис вебхуків і відповідей статусу). */
    public function renewService(): ProtectCertificate
    {
        $key = $this->newKey((int) config('gcid_protect.service_bits', 3072));
        $pem = $this->sign(['commonName' => 'GameCon Webhooks', 'organizationName' => 'GameCon', 'countryName' => 'UA'], $key, $this->issuingPem(), $this->issuingKey(), self::SERVICE_DAYS, $this->leafExtensions('URI:https://gamecon.online', 'maximum'));
        openssl_pkey_export($key, $keyPem);
        $this->write('service.key', Crypt::encryptString((string) $keyPem));

        return $this->store($pem, null, null, 'maximum');
    }

    public function serviceCertificate(): ?ProtectCertificate
    {
        if (! $this->ready() || ! is_file($this->dir().'/service.key')) {
            return null;
        }

        return ProtectCertificate::query()->whereNull('developer_app_id')->active()->latest('id')->first();
    }

    /**
     * Підпис GameCon службовим ключем (RSA-SHA256, base64) — для вебхуків і відповідей статусу.
     *
     * @return array{serial: string, signature: string}|null
     */
    public function signService(string $data): ?array
    {
        $cert = $this->serviceCertificate();
        if ($cert === null) {
            return null;
        }
        $key = openssl_pkey_get_private(Crypt::decryptString($this->read('service.key')));
        if ($key === false || ! openssl_sign($data, $signature, $key, OPENSSL_ALGO_SHA256)) {
            return null;
        }

        return ['serial' => $cert->serial, 'signature' => base64_encode($signature)];
    }

    /** Чого бракує власникові для рівня (null — можна). */
    public function missing(User $user, string $level): ?string
    {
        $twoFactor = $user->two_factor_confirmed_at !== null;

        return match ($level) {
            'basic' => $user->email_verified_at === null ? 'Підтвердьте пошту акаунта.' : null,
            'advanced' => $twoFactor ? null : 'Увімкніть двофакторний вхід (2FA) у налаштуваннях безпеки.',
            'maximum' => ! $twoFactor ? 'Увімкніть двофакторний вхід (2FA) у налаштуваннях безпеки.'
                : (! $this->pro->active($user) ? 'Максимальний рівень — для GameCon Dev Pro.' : null),
            default => 'Невідомий рівень захисту.',
        };
    }

    /** Видає сертифікат застосунку за CSR розробника. */
    public function issue(DeveloperApp $app, User $by, string $csr, string $level): ProtectCertificate
    {
        if (! $this->ready()) {
            throw ValidationException::withMessages(['csr' => 'Центр сертифікації ще не запущено. Спробуйте пізніше.']);
        }
        if (($reason = $this->missing($by, $level)) !== null) {
            throw ValidationException::withMessages(['level' => $reason]);
        }
        if ($app->protectCertificates()->active()->count() >= self::ACTIVE_LIMIT) {
            throw ValidationException::withMessages(['csr' => 'У застосунку вже '.self::ACTIVE_LIMIT.' чинні сертифікати. Відкличте старий, щоб випустити новий.']);
        }
        $csr = trim($csr);
        $public = str_contains($csr, 'BEGIN CERTIFICATE REQUEST') ? @openssl_csr_get_public_key($csr) : false;
        if ($public === false) {
            throw ValidationException::withMessages(['csr' => 'Не вдалося прочитати запит. Потрібен CSR у форматі PEM (-----BEGIN CERTIFICATE REQUEST-----).']);
        }
        $details = openssl_pkey_get_details($public);
        $bits = (int) ($details['bits'] ?? 0);
        if (($details['type'] ?? null) !== OPENSSL_KEYTYPE_RSA || $bits > 8192) {
            throw ValidationException::withMessages(['csr' => 'Потрібен ключ RSA (до 8192 біт).']);
        }
        $min = self::LEVELS[$level]['bits'];
        if ($bits < $min) {
            throw ValidationException::withMessages(['csr' => "Для цього рівня ключ RSA має бути щонайменше {$min} біт (зараз {$bits})."]);
        }
        $subject = openssl_csr_get_subject($csr, true) ?: [];
        if (($subject['CN'] ?? null) !== $app->client_id) {
            throw ValidationException::withMessages(['csr' => 'CN у запиті має дорівнювати Client ID застосунку ('.$app->client_id.').']);
        }
        // Інші поля — від розробника, але видавати себе за GameCon не можна.
        foreach ($subject as $field => $value) {
            if ($field !== 'CN' && preg_match('/game\s*con|gc\s*id/iu', implode(' ', (array) $value))) {
                throw ValidationException::withMessages(['csr' => 'Поля запиту не можуть містити «GameCon» чи «GC ID».']);
            }
        }

        $pem = $this->sign(null, $csr, $this->issuingPem(), $this->issuingKey(), self::LEVELS[$level]['days'], $this->leafExtensions('URI:gcid:app:'.$app->client_id, $level));
        $cert = $this->store($pem, $app, $by, $level);
        Log::info('gcid_protect.issued', ['by' => $by->id, 'app' => $app->id, 'serial' => $cert->serial, 'level' => $level]);

        return $cert;
    }

    public function revoke(ProtectCertificate $cert, User $by, string $reason): void
    {
        if ($cert->revoked_at !== null) {
            return;
        }
        $cert->forceFill(['revoked_at' => now(), 'revoke_reason' => mb_substr($reason, 0, 200), 'revoked_by' => $by->id])->save();
        Log::info('gcid_protect.revoked', ['by' => $by->id, 'serial' => $cert->serial, 'reason' => $reason]);
    }

    /** Найновіший чинний сертифікат застосунку (ним шифруємо дані для нього). */
    public function activeFor(DeveloperApp $app): ?ProtectCertificate
    {
        return $app->protectCertificates()->active()->latest('id')->first();
    }

    /**
     * Стан сертифіката за номером (як OCSP, але JSON).
     *
     * @return array<string, mixed>
     */
    public function status(string $serial): array
    {
        $cert = ProtectCertificate::query()->where('serial', strtoupper($serial))->first();
        if ($cert === null) {
            return ['serial' => strtoupper($serial), 'status' => 'unknown', 'checked_at' => now()->toIso8601String()];
        }

        return [
            'serial' => $cert->serial,
            'status' => $cert->status(),
            'level' => $cert->level,
            'subject' => $cert->subject,
            'fingerprint' => $cert->fingerprint,
            'not_before' => $cert->not_before->toIso8601String(),
            'not_after' => $cert->not_after->toIso8601String(),
            'revoked_at' => $cert->revoked_at?->toIso8601String(),
            'revoke_reason' => $cert->revoked_at !== null ? $cert->revoke_reason : null,
            'checked_at' => now()->toIso8601String(),
        ];
    }

    public static function policy(string $level): string
    {
        return self::POLICY_ARC.'.'.self::LEVELS[$level]['oid'];
    }

    private function leafExtensions(string $san, string $level): string
    {
        return "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment,dataEncipherment\nextendedKeyUsage=clientAuth\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\nsubjectAltName={$san}\ncertificatePolicies=".self::policy($level)."\n";
    }

    private function store(string $pem, ?DeveloperApp $app, ?User $by, string $level): ProtectCertificate
    {
        $info = openssl_x509_parse($pem);
        if ($info === false) {
            throw new RuntimeException('Не вдалося прочитати сертифікат.');
        }
        $public = openssl_pkey_get_details(openssl_pkey_get_public($pem) ?: throw new RuntimeException('Сертифікат без ключа.'));

        return ProtectCertificate::query()->create([
            'developer_app_id' => $app?->id,
            'user_id' => $by?->id,
            'serial' => strtoupper((string) ($info['serialNumberHex'] ?? '')),
            'level' => $level,
            'subject' => mb_substr((string) ($info['subject']['CN'] ?? ''), 0, 120),
            'fingerprint' => (string) openssl_x509_fingerprint($pem, 'sha256'),
            'key_bits' => (int) ($public['bits'] ?? 0),
            'certificate' => $pem,
            'not_before' => now()->setTimestamp((int) $info['validFrom_time_t']),
            'not_after' => now()->setTimestamp((int) $info['validTo_time_t']),
        ]);
    }

    /**
     * Підписує сертифікат. $subject — DN нового ключа (для центру), або null і $key = CSR розробника.
     *
     * @param  array<string, string>|null  $subject
     */
    private function sign(?array $subject, OpenSSLAsymmetricKey|string $key, ?string $caCert, OpenSSLAsymmetricKey $caKey, int $days, string $extensions): string
    {
        $config = tempnam(sys_get_temp_dir(), 'gcidp');
        file_put_contents($config, "[req]\ndistinguished_name=dn\n[dn]\n[ext]\n".$extensions);
        try {
            $options = ['config' => $config, 'digest_alg' => 'sha256'];
            if ($key instanceof OpenSSLAsymmetricKey) {
                $csr = openssl_csr_new($subject ?? [], $key, $options);
                if (! $csr instanceof \OpenSSLCertificateSigningRequest) {
                    throw new RuntimeException('Не вдалося створити запит сертифіката.');
                }
            } else {
                $csr = $key;
            }
            // @phpstan-ignore argument.type (сервер 64-бітний, 1 << 40 завжди менше за PHP_INT_MAX)
            $cert = openssl_csr_sign($csr, $caCert, $caKey, $days, $options + ['x509_extensions' => 'ext'], random_int(1 << 40, PHP_INT_MAX));
            if ($cert === false || ! openssl_x509_export($cert, $pem)) {
                throw new RuntimeException('Не вдалося підписати сертифікат.');
            }

            return (string) $pem;
        } finally {
            @unlink($config);
        }
    }

    private function newKey(int $bits): OpenSSLAsymmetricKey
    {
        $key = openssl_pkey_new(['private_key_bits' => $bits, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        if ($key === false) {
            throw new RuntimeException('Не вдалося створити ключ.');
        }

        return $key;
    }

    private function issuingKey(): OpenSSLAsymmetricKey
    {
        $key = openssl_pkey_get_private(Crypt::decryptString($this->read('issuing.key')));
        if ($key === false) {
            throw new RuntimeException('Ключ видавничого центру недоступний.');
        }

        return $key;
    }

    private function read(string $file): string
    {
        $path = $this->dir().'/'.$file;
        if (! is_file($path)) {
            throw new RuntimeException('Центр сертифікації ще не створено.');
        }

        return (string) file_get_contents($path);
    }

    private function write(string $file, string $content): void
    {
        $path = $this->dir().'/'.$file;
        file_put_contents($path, $content);
        @chmod($path, 0600);
    }
}
