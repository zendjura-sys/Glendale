<?php

namespace App\Services\Moderation;

use App\Enums\ReportOutcome;
use App\Jobs\AssessUserReport;
use App\Models\Appeal;
use App\Models\User;
use App\Models\UserReport;
use App\Services\Auth\AccountSecurity;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Скарги на людей і оскарження рішень модерації. */
class PeopleModeration
{
    public function report(User $reporter, User $target, string $reason, ?string $comment): UserReport
    {
        if ($reporter->is($target)) {
            throw ValidationException::withMessages(['reason' => 'На себе скаржитися не можна.']);
        }

        $report = UserReport::query()->updateOrCreate(
            ['user_id' => $target->id, 'reporter_id' => $reporter->id],
            ['reason' => $reason, 'comment' => $comment !== null && trim($comment) !== '' ? Str::limit(trim($comment), 1000, '') : null, 'status' => UserReport::PENDING],
        );
        // ШІ ставить першими погрози й шахрайство і пише коротке зведення для модератора.
        AssessUserReport::dispatch($report->id)->afterResponse();

        return $report;
    }

    /**
     * ban — заблокувати, mute — заборонити писати на $hours, strike — страйк, dismiss — відхилити.
     * Правило, яке побачить людина, — найчастіша причина відкритих скарг.
     *
     * @param  bool  $requirePending  Діяти лише за відкритими скаргами (захист від подвійного рішення)
     */
    public function resolve(User $target, User $moderator, string $action, ?int $hours, ?string $reason, bool $requirePending = false, bool $bulk = false): ReportOutcome
    {
        $reasonText = $reason !== null && trim($reason) !== '' ? Str::limit(trim($reason), 200, '') : null;

        return app(ReportDecisions::class)->decide(UserReport::class, 'user_id', $target->id, $moderator, $action, function (?string $rule) use ($target, $moderator, $action, $hours, $reasonText) {
            if ($target->isStaff()) {
                return;
            }
            if ($action === 'ban') {
                $target->forceFill(['banned_at' => now(), 'ban_reason' => $reasonText])->save();
                app(AccountSecurity::class)->revoke($target, null, null, null);
            } elseif ($action === 'mute') {
                $target->forceFill(['muted_until' => now()->addHours(max(1, (int) $hours)), 'mute_reason' => $reasonText])->save();
                app(Strikes::class)->add($target, $moderator, $reasonText, 'user_report', $rule);
            } elseif ($action === 'strike') {
                app(Strikes::class)->add($target, $moderator, $reasonText, 'user_report', $rule);
            }
        }, $requirePending, $bulk);
    }

    /**
     * Прийняте оскарження знімає блокування чи заборону писати.
     */
    public function answer(Appeal $appeal, User $moderator, bool $accept, ?string $reply): void
    {
        $appeal->update([
            'status' => $accept ? Appeal::ACCEPTED : Appeal::REJECTED,
            'reply' => $reply !== null && trim($reply) !== '' ? trim($reply) : null,
            'handled_by' => $moderator->id,
        ]);
        $user = $appeal->user;
        if ($accept && $user instanceof User) {
            if ($appeal->kind === 'ban') {
                $user->forceFill(['banned_at' => null, 'ban_reason' => null])->save();
            } elseif ($appeal->kind === 'mute') {
                $user->forceFill(['muted_until' => null, 'mute_reason' => null])->save();
            } elseif ($appeal->kind === 'strike') {
                app(Strikes::class)->revokeLatest($user, $moderator);
            }
        }
    }
}
