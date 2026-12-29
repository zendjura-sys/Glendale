<?php

namespace App\Services\Bots;

use App\Models\BotReport;
use App\Models\DeveloperApp;
use App\Models\User;
use Illuminate\Support\Facades\Log;

/**
 * Скарги на ботів: людина скаржиться, адмінка розбирає. Багато різних людей поскаржилися —
 * бот сам ховається з каталогу до перевірки (працювати там, де встановлений, не перестає).
 */
class BotReports
{
    /** Стільки відкритих скарг від різних людей ховає бота з каталогу. */
    public const AUTO_HIDE = 5;

    public const AUTO_REASON = 'Приховано автоматично: багато скарг — перевіряємо.';

    public function report(DeveloperApp $app, User $user, string $reason, ?string $note): BotReport
    {
        abort_if($app->user_id === $user->id, 422, 'На свого бота скаржитися не можна.');
        $report = BotReport::query()->updateOrCreate(
            ['developer_app_id' => $app->id, 'user_id' => $user->id, 'status' => 'open'],
            ['reason' => $reason, 'note' => $note !== null && trim($note) !== '' ? trim($note) : null],
        );
        if ($app->bot_unlisted_at === null && $this->openCount($app) >= self::AUTO_HIDE) {
            $app->forceFill(['bot_unlisted_at' => now(), 'bot_unlisted_reason' => self::AUTO_REASON])->save();
            Log::warning('bots: auto-unlisted after reports', ['app' => $app->id, 'open' => $this->openCount($app)]);
        }

        return $report;
    }

    public function openCount(DeveloperApp $app): int
    {
        return BotReport::query()->where('developer_app_id', $app->id)->where('status', 'open')->count();
    }

    /**
     * Відкриті скарги за причинами — для власника (без імен тих, хто скаржився).
     *
     * @return array<string, int>
     */
    public function summary(DeveloperApp $app): array
    {
        return BotReport::query()->where('developer_app_id', $app->id)->where('status', 'open')
            ->selectRaw('reason, count(*) as c')->groupBy('reason')->pluck('c', 'reason')->map(fn ($c) => (int) $c)->all();
    }

    /** Адмінка закриває всі відкриті скарги; якщо бота ховала автоматика — повертає в каталог. */
    public function resolve(DeveloperApp $app, User $admin, bool $restore): int
    {
        $n = BotReport::query()->where('developer_app_id', $app->id)->where('status', 'open')
            ->update(['status' => 'resolved', 'resolved_by' => $admin->id, 'resolved_at' => now()]);
        if ($restore && $app->bot_unlisted_reason === self::AUTO_REASON) {
            $app->forceFill(['bot_unlisted_at' => null, 'bot_unlisted_reason' => null])->save();
        }

        return $n;
    }
}
