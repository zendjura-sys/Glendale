<?php

namespace App\Console\Commands;

use App\Services\Protect\GcIdProtect;
use Illuminate\Console\Command;
use RuntimeException;

/**
 * Створює центр сертифікації GC ID Protect Certification (раз на сервері, вручну власником).
 * Пароль кореневого ключа ніде не зберігається: запишіть його в менеджер паролів.
 */
class GcIdProtectInit extends Command
{
    protected $signature = 'gcid-protect:init {--force : Створити центр заново (усі видані сертифікати буде відкликано)} {--renew-service : Лише оновити службовий сертифікат GameCon}';

    protected $description = 'Створити центр сертифікації GC ID Protect Certification';

    public function handle(GcIdProtect $ca): int
    {
        try {
            if ($this->option('renew-service')) {
                $cert = $ca->renewService();
                $this->info("Службовий сертифікат оновлено: {$cert->serial}, діє до {$cert->not_after->toDateString()}.");

                return self::SUCCESS;
            }
            $passphrase = (string) $this->secret('Пароль кореневого ключа (від 12 символів)');
            if ($passphrase !== (string) $this->secret('Повторіть пароль')) {
                $this->error('Паролі не збігаються.');

                return self::FAILURE;
            }
            $ca->init($passphrase, (bool) $this->option('force'));
        } catch (RuntimeException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }
        $this->info('Центр сертифікації створено в '.$ca->dir().'.');
        $this->line('Відбиток кореневого сертифіката (SHA-256): '.openssl_x509_fingerprint($ca->rootPem(), 'sha256'));
        $this->warn('Збережіть root.key і пароль окремо (офлайн): кореневий ключ потрібен лише для нового видавничого центру.');

        return self::SUCCESS;
    }
}
