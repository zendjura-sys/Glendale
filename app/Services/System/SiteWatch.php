<?php

namespace App\Services\System;

use App\Models\User;
use App\Notifications\AccountNotice;
use App\Notifications\SiteWatchMail;
use App\Services\Voice\LiveKit;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Попередження до біди: місце на диску, вік копії бази, застрягла черга, сертифікат, сплеск збоїв.
 * Поки проблема є, нагадуємо: про сертифікат — за 10, 5, 3 і 1 день, про решту — раз на добу. Термінове — ще й листом
 * і червоною смугою в адмінці: одного тихого сповіщення мало (26.12.2026 так ледь не пропустили сертифікат).
 *
 * @phpstan-type Problem array{title: string, text: string, urgent?: bool, stage?: int, told_at?: int}
 */
class SiteWatch
{
    public const KIND = 'site_watch';

    private const STATE = 'site-watch';

    private const UNSEEN = 'site-watch:certificate-unseen';

    /** Менше стільки вільного — попереджаємо; зникає проблема з невеликим запасом, щоб не блимала. */
    private const DISK_GB = 3.0;

    private const DISK_PART = 0.08;

    private const QUEUE_MINUTES = 20;

    /** За скільки днів до кінця сертифіката нагадуємо; 0 — вже не діє. */
    private const CERT_STAGES = [1, 3, 5, 10];

    private const CERT_URGENT = 3;

    /** Скільки годин поспіль не бачимо власного сертифіката, перш ніж сказати про це. */
    private const CERT_UNSEEN = 3;

    /** Перевірка щогодинна, тож доба — із запасом на пізній запуск. */
    private const REPEAT_SECONDS = 86400 - 900;

    public function __construct(private readonly Backups $backups, private readonly LiveKit $voice) {}

    public function run(): void
    {
        /** @var array<string, Problem> $before */
        $before = (array) Cache::get(self::STATE, []);
        $now = $this->problems($before);
        $tell = [];
        foreach ($now as $key => $problem) {
            $old = $before[$key] ?? null;
            $due = $old === null || match ($key) {
                'certificate' => ($problem['stage'] ?? 10) < ($old['stage'] ?? 11),
                'errors' => false,
                default => ($old['told_at'] ?? 0) <= now()->getTimestamp() - self::REPEAT_SECONDS,
            };
            $now[$key]['told_at'] = $due ? now()->getTimestamp() : ($old['told_at'] ?? now()->getTimestamp());
            if ($due) {
                $tell[$key] = $problem;
            }
        }
        // Стан — до розсилки: збій на одному листі не має повторити решту через годину.
        Cache::forever(self::STATE, $now);

        foreach ($tell as $key => $problem) {
            $this->tell($problem['title'], $problem['text'], $problem['urgent'] ?? false);
            Log::warning('site watch: problem', ['key' => $key, 'again' => isset($before[$key])]);
        }
        foreach (array_diff_key($before, $now) as $key => $problem) {
            $this->tell('Уже гаразд: '.mb_lcfirst((string) $problem['title']), 'Проблема зникла, робити нічого не треба.');
            Log::info('site watch: solved', ['key' => $key]);
        }
    }

    /**
     * Термінове для смуги вгорі адмінки; null — нічого або адміністратор відклав це до завтра.
     *
     * @return array{title: string, text: string}|null
     */
    public function banner(User $admin): ?array
    {
        $snoozed = (array) Cache::get($this->snoozeKey($admin), []);
        foreach ((array) Cache::get(self::STATE, []) as $key => $problem) {
            if (($problem['urgent'] ?? false) && ! in_array($this->mark($key, $problem), $snoozed, true)) {
                return ['title' => $problem['title'], 'text' => $problem['text']];
            }
        }

        return null;
    }

    /** «Нагадати завтра»: ховає лише те, що є зараз; нова проблема чи ближчий строк з’являться одразу. */
    public function snooze(User $admin): void
    {
        $urgent = array_filter((array) Cache::get(self::STATE, []), fn (array $p) => $p['urgent'] ?? false);
        $marks = array_map($this->mark(...), array_keys($urgent), $urgent);
        Cache::put($this->snoozeKey($admin), $marks, now()->addDay());
        Log::info('admin.site_watch.snooze', ['by' => $admin->id, 'problems' => $marks]);
    }

    private function snoozeKey(User $admin): string
    {
        return self::STATE.':snooze:'.$admin->id;
    }

    /** @param  Problem  $problem */
    private function mark(string $key, array $problem): string
    {
        return $key.':'.($problem['stage'] ?? '');
    }

    /**
     * Проблеми останньої перевірки — для «Здоров’я сайту».
     *
     * @return list<array{title: string, text: string}>
     */
    public function current(): array
    {
        return array_values(array_map(fn (array $p) => ['title' => $p['title'], 'text' => $p['text']], (array) Cache::get(self::STATE, [])));
    }

    /**
     * @param  array<string, Problem>  $before  що вже відомо з минулого разу
     * @return array<string, Problem>
     */
    private function problems(array $before): array
    {
        $found = [];
        [$free, $total] = $this->disk();
        $slack = isset($before['disk']) ? 1.25 : 1.0;
        if ($total > 0 && ($free < self::DISK_GB * $slack || $free / $total < self::DISK_PART * $slack)) {
            $found['disk'] = [
                'title' => 'На сервері закінчується місце',
                'text' => 'Вільно '.number_format($free, 1, ',', '').' ГБ. Коли місце скінчиться, люди не зможуть надсилати фото, а сайт — оновлюватися. Приберіть старі копії бази в домашній теці сервера або збільшіть диск.',
                'urgent' => true,
            ];
        }

        $last = $this->backups->list()[0]['created_at'] ?? null;
        if ($last === null || Carbon::parse($last)->lt(now()->subHours(OwnerDigest::BACKUP_MAX_HOURS))) {
            $found['backup'] = [
                'title' => 'Немає свіжої копії бази',
                'text' => ($last === null ? 'Копій ще немає.' : 'Остання — '.Carbon::parse($last)->format('d.m.Y H:i').'.').' Відкрийте «Система» й натисніть «Створити копію». Якщо не вийде — там буде видно причину.',
                'urgent' => true,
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

        $found += $this->certificateProblems($before);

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

    /**
     * @param  array<string, Problem>  $before
     * @return array<string, Problem>
     */
    private function certificateProblems(array $before): array
    {
        $all = $this->certificates();
        if ($all === []) {
            return [];
        }
        $found = [];
        // Перша адреса — сам сайт: якщо не видно навіть його сертифіката, мовчати не можна.
        $unseen = reset($all) === null ? (int) Cache::get(self::UNSEEN, 0) + 1 : 0;
        Cache::forever(self::UNSEEN, $unseen);
        if ($unseen >= self::CERT_UNSEEN) {
            $found['certificate_unseen'] = [
                'title' => 'Не вдається перевірити сертифікат сайту',
                'text' => 'Кілька годин поспіль сервер не може відкрити '.array_key_first($all).' через https. Перевірте на сервері: sudo certbot certificates',
            ];
        }

        $known = array_filter($all, fn (?int $days) => $days !== null);
        if ($known === []) {
            // Не побачили — ще не означає «гаразд»: лишаємо те, що знали.
            return isset($before['certificate']) ? [...$found, 'certificate' => $before['certificate']] : $found;
        }
        $days = min($known);
        foreach (self::CERT_STAGES as $stage) {
            if ($days <= $stage) {
                $host = array_search($days, $known, true);
                $found['certificate'] = [
                    'title' => $days < 0 ? 'Сертифікат сайту вже не діє' : 'Скоро закінчиться сертифікат сайту',
                    'text' => $host.': '.($days < 0 ? 'строк минув' : ($days === 0 ? 'лишилося менше доби' : 'лишилося днів: '.$days)).'. Без сертифіката не відкриються сайт, застосунок і програма для ПК.'."\n".'На сервері: sudo certbot certificates'."\n".'Якщо '.$host.' є у списку: sudo certbot renew, потім sudo systemctl reload nginx'."\n".'Якщо немає — кроки в docs/certificate.md',
                    'urgent' => $days <= self::CERT_URGENT,
                    'stage' => $days < 0 ? 0 : $stage,
                ];
                break;
            }
        }

        return $found;
    }

    /**
     * Адреса → скільки днів ще діє її сертифікат (null — перевірити не вдалося); порожньо — сайт без https.
     * Голос і пошта стоять на окремих адресах: їхній сертифікат може закінчитися сам по собі.
     *
     * @return array<string, int|null>
     */
    protected function certificates(): array
    {
        $url = parse_url((string) config('app.url'));
        if (($url['scheme'] ?? '') !== 'https' || ! isset($url['host'])) {
            return [];
        }
        $voice = parse_url((string) $this->voice->url());
        $hosts = [$url['host'] => $url['port'] ?? 443, 'mail.'.$url['host'] => 443];
        if (($voice['scheme'] ?? '') === 'wss' && isset($voice['host'])) {
            $hosts[$voice['host']] ??= $voice['port'] ?? 443;
        }

        return array_combine(array_keys($hosts), array_map($this->certificateDays(...), array_keys($hosts), $hosts));
    }

    private function certificateDays(string $host, int $port): ?int
    {
        try {
            $context = stream_context_create(['ssl' => ['capture_peer_cert' => true, 'verify_peer' => false, 'verify_peer_name' => false, 'SNI_enabled' => true, 'peer_name' => $host]]);
            $socket = @stream_socket_client('ssl://'.$host.':'.$port, $code, $error, 8, STREAM_CLIENT_CONNECT, $context);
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

    private function tell(string $title, string $text, bool $urgent = false): void
    {
        foreach (User::query()->where('role', User::ROLE_ADMIN)->whereNull('banned_at')->whereNull('frozen_at')->orderBy('id')->limit(50)->get() as $admin) {
            $admin->notify(new AccountNotice(self::KIND, null, $title, $text, '/admin/health'));
            if ($urgent) {
                // Одразу, не через чергу: вона сама може стояти. Збій пошти не зупиняє решту.
                rescue(fn () => $admin->notifyNow(new SiteWatchMail($title, $text)), report: true);
            }
        }
    }
}
