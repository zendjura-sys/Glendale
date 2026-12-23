<?php

namespace App\Services\Moderation;

use App\Enums\ReportOutcome;
use App\Models\MessageReport;
use App\Models\User;
use App\Models\UserReport;
use App\Notifications\AccountNotice;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Throwable;

/**
 * Спільний шлях рішення щодо скарг на повідомлення й на людей: спершу атомарно забирає відкриті скарги
 * (двоє модераторів не вирішать одну й ту саму), потім виконує дію й пише рішення в журнал.
 * Масові рішення йдуть цим самим шляхом, по одному.
 */
class ReportDecisions
{
    /** Скарги, які не можна відхилити гуртом. */
    public const PROTECTED_REASON = 'child_safety';

    /**
     * @param  class-string<MessageReport>|class-string<UserReport>  $model
     * @param  'message_id'|'user_id'  $column
     * @param  Closure(string|null): void  $act  Дія; отримує найчастішу причину скарг
     * @param  bool  $requirePending  Без відкритих скарг нічого не робити
     */
    public function decide(string $model, string $column, int $subject, User $moderator, string $action, Closure $act, bool $requirePending = true, bool $bulk = false): ReportOutcome
    {
        /** @var array{ReportOutcome, list<int>, string|null} $claim */
        $claim = DB::transaction(function () use ($model, $column, $subject, $moderator, $action, $bulk): array {
            $rows = $model::query()->where($column, $subject)->where('status', $model::PENDING)->lockForUpdate()->get(['id', 'reason']);
            if ($rows->isEmpty()) {
                return [ReportOutcome::Already, [], null];
            }
            if ($bulk && $action === 'dismiss' && $rows->contains('reason', self::PROTECTED_REASON)) {
                return [ReportOutcome::Protected, [], null];
            }
            $ids = array_map(intval(...), array_values($rows->pluck('id')->all()));
            $model::query()->whereKey($ids)->update([
                'status' => $action === 'dismiss' ? $model::DISMISSED : $model::RESOLVED,
                'resolved_by' => $moderator->id,
                'resolution' => $action,
            ]);

            return [ReportOutcome::Done, $ids, (string) $rows->countBy('reason')->sortDesc()->keys()->first()];
        });
        [$outcome, $ids, $reason] = $claim;
        if ($outcome === ReportOutcome::Protected || ($outcome === ReportOutcome::Already && $requirePending)) {
            return $outcome;
        }

        try {
            $act($reason);
        } catch (Throwable $e) {
            // Дія не вдалася — скарги повертаються в чергу, щоб їх не загубити.
            $model::query()->whereKey($ids)->update(['status' => $model::PENDING, 'resolved_by' => null, 'resolution' => null]);
            throw $e;
        }
        Log::info('admin: report decision', [
            'subject' => $column === 'message_id' ? 'message' : 'user', 'id' => $subject, 'reports' => $ids,
            'action' => $action, 'reason' => $reason, 'bulk' => $bulk, 'by' => $moderator->id,
        ]);

        $this->tellReporters($model, $ids, $action);

        return ReportOutcome::Done;
    }

    /**
     * Кожен, хто скаржився, дізнається, чим скінчилося. Яке саме покарання — не розкриваємо.
     *
     * @param  class-string<MessageReport>|class-string<UserReport>  $model
     * @param  list<int>  $ids
     */
    private function tellReporters(string $model, array $ids, string $action): void
    {
        $reporters = User::query()->whereKey($model::query()->whereKey($ids)->pluck('reporter_id')->unique()->all())->get();
        rescue(fn () => Notification::send($reporters, $action === 'dismiss'
            ? new AccountNotice('report_result', null, 'Вашу скаргу розглянуто', 'Порушення не знайшли. Ви можете заблокувати людину, щоб не бачити її.', '/settings/reports')
            : new AccountNotice('report_result', null, 'Ваша скарга допомогла', 'Модератори вжили заходів. Дякуємо!', '/settings/reports')));
    }
}
