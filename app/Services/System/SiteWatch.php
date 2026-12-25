<?php

namespace App\Services\System;

use App\Models\User;
use App\Notifications\AccountNotice;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Попередження до біди: місце на диску, вік копії бази, застрягла черга, сертифікат, сплеск збоїв.
 * Адміністратору пишемо, лише коли проблема з’явилась і коли зникла, — без щогодинних повторів.
 */
class SiteWatch
{
    public const KIND = 'site_watch';

    private const STATE = 'site-watch';

    /** Менше стільки вільного — попереджаємо; зникає проблема з невеликим запасом, щоб не блимала. */
    private const DISK_GB = 3.0;

    private const DISK_PART = 0.08;

    private const QUEUE_MINUTES = 20;

    private const CERT_DAYS = 10;

    public function __construct(private readonly Backups $backups) {}

    public function run(): void
    {
        $before = (array) Cache::get(self::STATE, []);
        $now = $this->problems(array_keys($before));
        Cache::forever(self::STATE, $now);

        foreach (array_diff_key($now, $before) as $key => $problem) {
            $this->tell($problem['title'], $problem['text']);
            Log::warning('site watch: problem', ['key' => $key]);
        }
        foreach (array_diff_key($before, $now) as $key => $problem) {
            $this->tell('Уже гаразд: '.mb_lcfirst((string) $problem['title']), 'Проблема зникла, робити нічого не треба.');
            Log::info('site watch: solved', ['key' => $key]);
        }
    }

    /**
     * Проблеми останньої перевірки — для «Здоров’я сайту».
     *
     * @return list<array{title: string, text: string}>
     */
    public function current(): array
    {
        return array_values((array) Cache::get(self::STATE, []));
    }

    /**
     * @param  array<int, int|string>  $active  що вже відомо з минулого разу
     * @return array<string, array{title: string, text: string}>
     */
    private function problems(array $active): array
    {
        $found = [];
        [$free, $total] = $this->disk();
        $slack = in_array('disk', $active, true) ? 1.25 : 1.0;
        if ($total > 0 && ($free < self::DISK_GB * $slack || $free / $total < self::DISK_PART * $slack)) {
            $found['disk'] = [
                'title' => 'На сервері закінчується місце',
                'text' => 'Вільно '.number_format($free, 1, ',', '').' ГБ. Коли місце скінчиться, люди не зможуть надсилати фото, а сайт — оновлюватися. Приберіть старі копії бази в домашній теці сервера або збільшіть диск.',
            ];
        }

        $last = $this->backups->list()[0]['created_at'] ?? null;
        if ($last === null || Carbon::parse($last)->lt(now()->subHours(OwnerDigest::BACKUP_MAX_HOURS))) {
            $found['backup'] = [
                'title' => 'Немає свіжої копії бази',
                'text' => ($last === null ? 'Копій ще немає.' : 'Остання — '.Carbon::parse($last)->format('d.m.Y H:i').'.').' Відкрийте «Система» й натисніть «Створити копію». Якщо не вийде — там буде видно причину.',
            ];
        }

        // Лише те, що вже мало виконатися: відкладені задачі чекають свого часу.
        $oldest = DB::table('jobs')->whereNull('reserved_at')->min('available_at');
        if ($oldest !== null && (int) $oldest < now()->subMinutes(self::QUEUE_MINUTES)->getTimestamp()) {
            $found['queue'] = [
                'title' => 'Черга задач стоїть',
                'text' => 'Найстаріша задача чекає понад '.(int) Carbon::createFromTimestamp((int) $oldest)->diffInMinutes(now()).' хв. Листи, сповіщення й обробка фото затримуються. На сервері: sudo systemctl restart gamecon-queue',
            ];
        }

        $days = $this->certificateDays();
        if ($days !== null && $days < self::CERT_DAYS) {
            $found['certificate'] = [
                'title' => 'Скоро закінчиться сертифікат сайту',
                'text' => ($days < 0 ? 'Він уже не діє' : 'Лишилося днів: '.$days).'. Без нього браузери покажуть попередження замість сайту. На сервері: sudo certbot renew',
            ];
        }

        if (($spike = $this->spike()) !== null) {
            $found['errors'] = [
                'title' => 'Збоїв більше, ніж зазвичай',
                'text' => "За минулу годину {$spike[0]}, зазвичай близько {$spike[1]}. Якщо почалося після оновлення — поверніть попередню версію в «Оновлення сайту».",
            ];
        }

        return $found;
    }

    /** @return array{float, float} вільно й усього, ГБ */
    protected function disk(): array
    {
        return [(float) @disk_free_space(base_path()) / 1024 ** 3, (float) @disk_total_space(base_path()) / 1024 ** 3];
    }

    /** Скільки днів ще діє сертифікат; null — сайт без https або перевірити не вдалося. */
    protected function certificateDays(): ?int
    {
        $url = parse_url((string) config('app.url'));
        if (($url['scheme'] ?? '') !== 'https' || ! isset($url['host'])) {
            return null;
        }
        try {
            $context = stream_context_create(['ssl' => ['capture_peer_cert' => true, 'verify_peer' => false, 'verify_peer_name' => false, 'SNI_enabled' => true, 'peer_name' => $url['host']]]);
            $socket = @stream_socket_client('ssl://'.$url['host'].':'.($url['port'] ?? 443), $code, $error, 8, STREAM_CLIENT_CONNECT, $context);
            if ($socket === false) {
                return null;
            }
            $cert = openssl_x509_parse(stream_context_get_params($socket)['options']['ssl']['peer_certificate']);
            fclose($socket);

            return isset($cert['validTo_time_t']) ? (int) floor(((int) $cert['validTo_time_t'] - time()) / 86400) : null;
        } catch (Throwable) {
            return null;
        }
    }

    /** @return array{int, int}|null збоїв за минулу повну годину й звична кількість */
    private function spike(): ?array
    {
        $hour = now()->subHour()->startOfHour();
        $errors = (int) DB::table('health_hours')->where('hour', $hour)->value('errors');
        $usual = (float) DB::table('health_hours')->where('hour', '>=', $hour->copy()->subDays(7))->where('hour', '<', $hour)->avg('errors');

        return $errors >= 20 && $errors > $usual * 3 ? [$errors, (int) round($usual)] : null;
    }

    private function tell(string $title, string $text): void
    {
        foreach (User::query()->where('role', User::ROLE_ADMIN)->whereNull('banned_at')->whereNull('frozen_at')->orderBy('id')->limit(50)->get() as $admin) {
            $admin->notify(new AccountNotice(self::KIND, null, $title, $text, '/admin/health'));
        }
    }
}
