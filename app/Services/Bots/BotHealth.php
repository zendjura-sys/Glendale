<?php

namespace App\Services\Bots;

use App\Models\DeveloperApp;
use App\Models\User;
use App\Notifications\AppNotice;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Чи живий бот: збої поспіль за джерелом (адреса команд, вебхук, шлюз). Одна помилка — не біда; кілька поспіль
 * протягом кількох хвилин — власник отримує одне сповіщення, а коли бот повернувся — ще одне.
 */
class BotHealth
{
    public const ENDPOINT = 'endpoint';

    public const WEBHOOK = 'webhook';

    public const GATEWAY = 'gateway';

    /** Збоїв поспіль і скільки хвилин вони тривають, перш ніж турбувати власника. */
    private const LIMITS = [self::ENDPOINT => [3, 2], self::WEBHOOK => [5, 5], self::GATEWAY => [2, 10]];

    /** Поки вебхук лежить, пробуємо не частіше ніж раз на стільки секунд — решта подій чекає без запитів. */
    private const PROBE_SECONDS = 30;

    public function ok(DeveloperApp $app, string $source): void
    {
        $row = $this->row($app, $source);
        if ($row === null) {
            return;
        }
        $gone = DB::table('bot_health')->where('id', $row->id)->delete();
        if ($gone === 1 && $row->down_at !== null) {
            Log::info('bots: recovered', ['app' => $app->id, 'source' => $source]);
            $name = $app->botName();
            $this->tell($app, "«{$name}» знову працює", null);
        }
    }

    public function fail(DeveloperApp $app, string $source, string $reason): void
    {
        $reason = Str::limit($reason, 190);
        DB::table('bot_health')->insertOrIgnore(['developer_app_id' => $app->id, 'source' => $source, 'streak' => 0, 'failing_since' => now()]);
        DB::table('bot_health')->where(['developer_app_id' => $app->id, 'source' => $source])->update(['streak' => DB::raw('streak + 1'), 'reason' => $reason]);
        [$streak, $minutes] = self::LIMITS[$source];
        // Позначку ставить лише один запит — і лише він надсилає сповіщення.
        $down = DB::table('bot_health')->where(['developer_app_id' => $app->id, 'source' => $source])->whereNull('down_at')
            ->where('streak', '>=', $streak)->where('failing_since', '<=', now()->subMinutes($minutes))->update(['down_at' => now()]);
        if ($down === 1) {
            Log::warning('bots: down', ['app' => $app->id, 'source' => $source, 'reason' => $reason]);
            $name = $app->botName();
            $this->tell($app, match ($source) {
                self::WEBHOOK => "«{$name}»: вебхук не приймає події",
                self::GATEWAY => "Бот «{$name}» відключився від шлюзу",
                default => "Бот «{$name}» не відповідає на команди",
            }, $reason);
        }
    }

    /** Вебхук лежить: чекати чи саме час спробувати знову. */
    public function shouldWait(DeveloperApp $app, string $source): bool
    {
        return $this->row($app, $source)?->down_at !== null && ! Cache::add("bots:probe:{$source}:{$app->id}", 1, self::PROBE_SECONDS);
    }

    /**
     * Стан для порталу: лише те, про що вже попередили.
     *
     * @return list<array{source: string, since: string|null, reason: string|null}>
     */
    public function problems(DeveloperApp $app): array
    {
        return array_values(DB::table('bot_health')->where('developer_app_id', $app->id)->whereNotNull('down_at')->orderBy('id')->get()
            ->map(fn (object $row) => ['source' => (string) $row->source, 'since' => $row->failing_since !== null ? Carbon::parse($row->failing_since)->toIso8601String() : null, 'reason' => $row->reason])->all());
    }

    /**
     * Боти на шлюзі: хто зараз під’єднаний, а хто зник. Щоп’ять хвилин з bots:tick.
     */
    public function checkGateway(BotGateway $gateway): void
    {
        $connected = $gateway->connected();
        if ($connected === null) {
            return; // Reverb не відповів — це не вина ботів.
        }
        DeveloperApp::query()->where('bot_enabled', true)->whereNull('blocked_at')->where('bot_gateway_at', '>', now()->subDays(BotGateway::ACTIVE_DAYS))
            ->each(function (DeveloperApp $app) use ($connected) {
                if (isset($connected[$app->id])) {
                    // З’єднання може жити тижнями: без цього бот за 7 днів перестав би отримувати події.
                    $app->forceFill(['bot_gateway_at' => now()])->save();
                    $this->ok($app, self::GATEWAY);
                } elseif ($app->interactions_url === null && ! BotBuilder::active($app) && $app->botInstalls()->exists()) {
                    $this->fail($app, self::GATEWAY, 'Немає з’єднання зі шлюзом.');
                }
            });
    }

    /** @return object{id: int, down_at: string|null}|null */
    private function row(DeveloperApp $app, string $source): ?object
    {
        $row = DB::table('bot_health')->where(['developer_app_id' => $app->id, 'source' => $source])->first(['id', 'down_at']);

        return $row === null ? null : (object) ['id' => (int) $row->id, 'down_at' => $row->down_at === null ? null : (string) $row->down_at];
    }

    private function tell(DeveloperApp $app, string $text, ?string $reason): void
    {
        $owner = User::query()->find($app->user_id);
        rescue(fn () => $owner?->notify(new AppNotice($app->name, $text, $reason, '/developers#bot-'.$app->id)), report: true);
    }
}
