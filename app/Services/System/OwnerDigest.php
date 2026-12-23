<?php

namespace App\Services\System;

use App\Models\Appeal;
use App\Models\MessageReport;
use App\Models\PaymentOrder;
use App\Models\PlusPayment;
use App\Models\SupportTicket;
use App\Models\User;
use App\Models\UserReport;
use App\Notifications\AccountNotice;
use App\Support\NotifyPrefs;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Щоденне зведення для власника: що сталося за добу за Києвом і як це проти попередньої.
 * Лічильники доби рахуються за вибраний день, а «чекає рішення» й копії — станом на зараз.
 */
class OwnerDigest
{
    public const TZ = 'Europe/Kyiv';

    /** Вид сповіщення й ключ перемикача в налаштуваннях сповіщень. */
    public const KIND = 'admin_digest';

    /** За скільки днів назад можна подивитися (підсумки запитів живуть 90 днів). */
    public const HISTORY_DAYS = 60;

    /** Копія робиться щодня о 04:10; старша за це означає, що останню пропущено. */
    public const BACKUP_MAX_HOURS = 26;

    public function __construct(private readonly Backups $backups) {}

    /** Остання завершена доба за Києвом. */
    public static function latestDay(): CarbonImmutable
    {
        return CarbonImmutable::now(self::TZ)->startOfDay()->subDay();
    }

    /**
     * @return array<string, mixed>
     */
    public function report(?CarbonImmutable $day = null): array
    {
        $day = ($day ?? self::latestDay())->startOfDay();
        $now = $this->day($day);
        $before = $this->day($day->subDay());
        $pair = fn (string $key): array => ['now' => $now[$key], 'before' => $before[$key]];

        $data = [
            'day' => $day->toDateString(),
            'people' => ['signups' => $pair('signups'), 'active' => $pair('active'), 'active_app' => $pair('active_app')],
            'reports' => [
                'new' => $pair('reports'),
                // Скарги на одне повідомлення чи людину — одне рішення.
                'waiting' => MessageReport::query()->where('status', MessageReport::PENDING)->distinct()->count('message_id')
                    + UserReport::query()->where('status', UserReport::PENDING)->distinct()->count('user_id'),
                'child_safety' => MessageReport::query()->where('status', MessageReport::PENDING)->where('reason', 'child_safety')->distinct()->count('message_id')
                    + UserReport::query()->where('status', UserReport::PENDING)->where('reason', 'child_safety')->distinct()->count('user_id'),
                'appeals' => Appeal::query()->where('status', Appeal::PENDING)->count(),
                'appeals_overdue' => Appeal::query()->where('status', Appeal::PENDING)->where('created_at', '<', now()->subHours(Appeal::SLA_HOURS))->count(),
            ],
            'support' => [
                'new' => $pair('tickets'),
                'waiting' => SupportTicket::query()->where('status', 'open')->count(),
                'oldest_at' => ($oldest = SupportTicket::query()->where('status', 'open')->min('last_reply_at')) !== null ? Carbon::parse($oldest)->toIso8601String() : null,
            ],
            'errors' => [
                'failures' => $pair('failures'),
                'requests' => $pair('requests'),
                'site_new' => $pair('site_errors'),
                'site_open' => DB::table('error_logs')->whereNull('resolved_at')->count(),
                'app_new' => $pair('app_errors'),
                'app_open' => (int) DB::table('app_errors')->whereNull('resolved_at')->where('last_seen_at', '>=', now()->subDays(30))->distinct()->count('fingerprint'),
                'jobs_failed' => $pair('jobs_failed'),
            ],
            'money' => ['count' => $pair('payments'), 'sums' => $this->sums($now['sums'], $before['sums']), 'refunds' => $pair('refunds'), 'failed' => $pair('payments_failed')],
            'backup' => $this->backup(),
        ];

        return [...$data, 'attention' => $this->attention($data)];
    }

    /**
     * Надіслати зведення адміністраторам (не більше разу на добу). Повертає, скільком пішло.
     */
    public function send(): int
    {
        $day = self::latestDay();
        if (! Cache::add('owner-digest:'.$day->toDateString(), 1, now()->addDays(2))) {
            return 0;
        }
        $report = $this->report($day);
        $title = 'Зведення за '.$day->locale('uk')->isoFormat('D MMMM');
        $text = $this->text($report);
        $sent = 0;
        foreach (User::query()->where('role', User::ROLE_ADMIN)->whereNull('banned_at')->whereNull('frozen_at')->orderBy('id')->limit(50)->get() as $admin) {
            if (! NotifyPrefs::enabled($admin, self::KIND)) {
                continue;
            }
            $admin->notify(new AccountNotice(self::KIND, null, $title, $text, '/admin/digest?day='.$day->toDateString()));
            $sent++;
        }
        Log::info('owner digest: sent', ['day' => $day->toDateString(), 'admins' => $sent]);

        return $sent;
    }

    /**
     * Короткий текст сповіщення. Сум тут немає навмисно: воно з’являється на екрані блокування й у пошті.
     *
     * @param  array<string, mixed>  $report
     */
    public function text(array $report): string
    {
        $delta = function (array $pair): string {
            $diff = $pair['now'] - $pair['before'];

            return $pair['now'].($diff === 0 ? '' : ' ('.($diff > 0 ? '+' : '−').abs($diff).')');
        };
        $parts = [
            'Реєстрацій '.$delta($report['people']['signups']),
            'активних '.$delta($report['people']['active']),
            'скарг '.$delta($report['reports']['new']).', чекає '.$report['reports']['waiting'],
            'звернень '.$delta($report['support']['new']).', чекає '.$report['support']['waiting'],
            'збоїв '.$delta($report['errors']['failures']),
            'оплат '.$delta($report['money']['count']),
            $report['backup']['ok'] ? 'копія бази є' : 'копії бази немає',
        ];

        return implode(' · ', $parts);
    }

    /**
     * @return array{signups: int, active: int, active_app: int, reports: int, tickets: int, failures: int, requests: int, site_errors: int, app_errors: int, jobs_failed: int, payments: int, refunds: int, payments_failed: int, sums: array<string, int>}
     */
    private function day(CarbonImmutable $day): array
    {
        $zone = (string) config('app.timezone');
        $from = $day->setTimezone($zone);
        $to = $day->addDay()->setTimezone($zone);
        $in = fn (string $table, string $column = 'created_at') => DB::table($table)->where($column, '>=', $from)->where($column, '<', $to);
        $active = fn () => DB::table('user_active_days')->where('day', $day->toDateString());
        $hours = $in('health_hours', 'hour')->selectRaw('coalesce(sum(errors), 0) as errors, coalesce(sum(requests), 0) as requests')->first();
        // Те саме правило, що й у «Доходах»: оплачене й не повернене.
        $paid = $in('plus_payments')->where('status', PlusPayment::PAID)->selectRaw('currency, count(*) as n, sum(amount) as total')->groupBy('currency')->get();

        return [
            'signups' => $in('users')->count(),
            'active' => $active()->distinct()->count('user_id'),
            'active_app' => $active()->where('platform', 'app')->distinct()->count('user_id'),
            'reports' => $in('message_reports')->count() + $in('user_reports')->count(),
            'tickets' => $in('support_tickets')->count(),
            'failures' => (int) ($hours->errors ?? 0),
            'requests' => (int) ($hours->requests ?? 0),
            'site_errors' => $in('error_logs', 'first_seen_at')->count(),
            // Нова помилка застосунку — та, якої раніше не було в жодній версії.
            'app_errors' => DB::query()->fromSub(DB::table('app_errors')->selectRaw('fingerprint, min(first_seen_at) as first_at')->groupBy('fingerprint'), 'g')
                ->where('first_at', '>=', $from)->where('first_at', '<', $to)->count(),
            'jobs_failed' => $in('failed_jobs', 'failed_at')->count(),
            'payments' => (int) $paid->sum('n'),
            'refunds' => $in('plus_payments', 'updated_at')->where('status', PlusPayment::REFUNDED)->count(),
            'payments_failed' => $in('payment_orders')->where('status', PaymentOrder::FAILED)->count(),
            'sums' => $paid->mapWithKeys(fn (object $r) => [(string) $r->currency => (int) $r->total])->all(),
        ];
    }

    /**
     * Суми за валютами: гривня завжди перша, решта (Google Play) — лише якщо була.
     *
     * @param  array<string, int>  $now
     * @param  array<string, int>  $before
     * @return list<array{currency: string, now: int, before: int}>
     */
    private function sums(array $now, array $before): array
    {
        $currencies = array_unique(['UAH', ...array_keys($now), ...array_keys($before)]);

        return array_map(fn (string $c) => ['currency' => $c, 'now' => $now[$c] ?? 0, 'before' => $before[$c] ?? 0], array_values($currencies));
    }

    /**
     * @return array{ok: bool, last_at: string|null, size: int|null, count: int, cloud: array{at: string, ok: bool}|null, cloud_ready: bool}
     */
    private function backup(): array
    {
        $list = $this->backups->list();
        $last = $list[0] ?? null;
        $cloud = $this->backups->cloudStatus();

        return [
            'ok' => $last !== null && Carbon::parse($last['created_at'])->gte(now()->subHours(self::BACKUP_MAX_HOURS)),
            'last_at' => $last['created_at'] ?? null,
            'size' => $last['size'] ?? null,
            'count' => count($list),
            'cloud_ready' => $this->backups->cloudReady(),
            'cloud' => $cloud === null ? null : ['at' => $cloud['at'], 'ok' => $cloud['ok']],
        ];
    }

    /**
     * Що потребує рішення людини — найважливіше першим.
     *
     * @param  array<string, mixed>  $data
     * @return list<array{key: string, count: int, href: string}>
     */
    private function attention(array $data): array
    {
        $errors = $data['errors'];
        $items = [
            ['key' => 'child_safety', 'count' => $data['reports']['child_safety'], 'href' => '/admin/moderation'],
            ['key' => 'backup', 'count' => $data['backup']['ok'] ? 0 : 1, 'href' => '/admin/system'],
            ['key' => 'backup_cloud', 'count' => $data['backup']['cloud_ready'] && ($data['backup']['cloud']['ok'] ?? true) === false ? 1 : 0, 'href' => '/admin/system'],
            ['key' => 'appeals_overdue', 'count' => $data['reports']['appeals_overdue'], 'href' => '/admin/moderation#appeals'],
            ['key' => 'payments_failed', 'count' => $data['money']['failed']['now'], 'href' => '/admin/billing'],
            // Збоїв стало щонайменше вдвічі більше й помітно багато.
            ['key' => 'failures', 'count' => $errors['failures']['now'] >= 10 && $errors['failures']['now'] >= 2 * $errors['failures']['before'] ? $errors['failures']['now'] : 0, 'href' => '/admin/health'],
            ['key' => 'reports', 'count' => $data['reports']['waiting'], 'href' => '/admin/moderation'],
            ['key' => 'support', 'count' => $data['support']['waiting'], 'href' => '/admin/support'],
        ];

        return array_values(array_filter($items, fn (array $i) => $i['count'] > 0));
    }
}
