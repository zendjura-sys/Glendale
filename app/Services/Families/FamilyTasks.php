<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyTask;
use App\Services\Leadership\Absences;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

/**
 * Справи сім’ї (T105): доручення від керівництва. Окремо від завдань дня й змін — ті система ставить сама.
 * Прострочену справу лише видно: покарань за строк немає.
 */
class FamilyTasks
{
    public const MAX_OPEN = 100;

    private const DONE_DAYS = 30;

    public function __construct(
        private readonly FamilyNotifier $notifier,
        private readonly FamilyAudit $audit,
        private readonly Absences $absences,
        private readonly Plugins $plugins,
    ) {}

    public function on(): bool
    {
        return $this->plugins->on('family_tasks');
    }

    public static function today(): CarbonImmutable
    {
        return CarbonImmutable::now('Europe/Kyiv')->startOfDay();
    }

    /**
     * Відкриті (спершу найближчий строк) і зроблені за місяць.
     *
     * @return array{open: list<array<string, mixed>>, done: list<array<string, mixed>>}
     */
    public function lists(Family $family, FamilyMember $viewer, bool $manage): array
    {
        $query = fn () => FamilyTask::query()->with(['assignee.user', 'creator'])->where('family_id', $family->id);
        $card = fn (FamilyTask $t) => $this->card($family, $t, $viewer, $manage);

        return [
            'open' => array_values($query()->where('status', '!=', FamilyTask::DONE)->orderByRaw('due_on is null')->orderBy('due_on')->orderBy('id')->get()->map($card)->all()),
            'done' => array_values($query()->where('status', FamilyTask::DONE)->where('done_at', '>=', now()->subDays(self::DONE_DAYS))->latest('done_at')->limit(30)->get()->map($card)->all()),
        ];
    }

    /**
     * Для огляду: мої справи й ті, що чекають охочого.
     *
     * @return list<array<string, mixed>>
     */
    public function forMe(Family $family, FamilyMember $viewer): array
    {
        return $this->on() ? array_values(FamilyTask::query()->with(['assignee.user', 'creator'])->where('family_id', $family->id)->where('status', '!=', FamilyTask::DONE)
            ->where(fn ($q) => $q->where('assignee_id', $viewer->id)->orWhereNull('assignee_id'))
            ->orderByRaw('assignee_id is null')->orderByRaw('due_on is null')->orderBy('due_on')->orderBy('id')->limit(4)->get()
            ->map(fn (FamilyTask $t) => $this->card($family, $t, $viewer, false))->all()) : [];
    }

    /** @return array{mine: int, free: int} */
    public function counts(Family $family, FamilyMember $viewer): array
    {
        if (! $this->on()) {
            return ['mine' => 0, 'free' => 0];
        }
        $open = FamilyTask::query()->where('family_id', $family->id)->where('status', '!=', FamilyTask::DONE);

        return ['mine' => (clone $open)->where('assignee_id', $viewer->id)->count(), 'free' => (clone $open)->whereNull('assignee_id')->count()];
    }

    /** Скільки справ прострочено — для панелі лідера. */
    public function overdue(Family $family): int
    {
        return $this->on() ? FamilyTask::query()->where('family_id', $family->id)->where('status', '!=', FamilyTask::DONE)->where('due_on', '<', self::today()->toDateString())->count() : 0;
    }

    /** @param array{title: string, note?: string|null, due_on?: string|null, assignee_id?: int|null} $data */
    public function save(Family $family, FamilyMember $actor, ?FamilyTask $task, array $data): FamilyTask
    {
        $due = $data['due_on'] ?? null;
        $assignee = $this->person($family, $data['assignee_id'] ?? null);
        // Старий строк чужої справи лишити можна, а новий у минулому — ні.
        if ($due !== null && $due < self::today()->toDateString() && $task?->due_on?->toDateString() !== $due) {
            throw ValidationException::withMessages(['due_on' => 'Цей день уже минув.']);
        }
        if ($task === null && FamilyTask::query()->where('family_id', $family->id)->where('status', '!=', FamilyTask::DONE)->count() >= self::MAX_OPEN) {
            throw ValidationException::withMessages(['title' => 'Забагато відкритих справ. Закрийте або видаліть старі.']);
        }
        $was = $task?->assignee_id;
        $fields = ['title' => trim($data['title']), 'note' => trim((string) ($data['note'] ?? '')) ?: null, 'due_on' => $due, 'assignee_id' => $assignee?->id];
        if ($task === null) {
            // У день створення вже є звичайне сповіщення — нагадування того самого дня зайве.
            $task = FamilyTask::query()->create([...$fields, 'family_id' => $family->id, 'created_by' => $actor->id, 'status' => FamilyTask::WAITING, 'reminded_on' => self::today()->toDateString()]);
        } else {
            abort_if($task->status === FamilyTask::DONE, 422, 'Справу вже зроблено.');
            $task->update([...$fields, 'status' => $was === $assignee?->id ? $task->status : FamilyTask::WAITING]);
        }
        $this->audit->log($family, 'TASK_SAVE', $actor, $assignee, ['title' => $task->title]);
        if ($assignee !== null && $assignee->id !== $was && $assignee->id !== $actor->id) {
            $this->tell($family, $assignee, "{$actor->displayName()} доручає вам: {$task->title}".$this->until($task));
        }
        $this->changed($family, [$actor->id, $assignee?->id, $was]);

        return $task;
    }

    public function act(Family $family, FamilyMember $actor, FamilyTask $task, string $action, bool $manage): string
    {
        $mine = $task->assignee_id === $actor->id;
        $was = $task->assignee_id;
        match ($action) {
            'take' => $this->take($task, $actor),
            'drop' => $this->drop($task, $mine),
            'done' => $this->done($task, $actor, $mine || $manage),
            default => $this->reopen($task, $mine || $manage || $task->done_by === $actor->id),
        };
        $creator = $task->creator;
        if ($creator !== null && $creator->id !== $actor->id && $creator->isActive() && in_array($action, ['take', 'drop', 'done'], true)) {
            $this->tell($family, $creator, $actor->displayName().' '.['take' => 'береться за справу', 'drop' => 'не може взяти справу', 'done' => 'закриває справу'][$action].": {$task->title}");
        }
        $this->changed($family, [$actor->id, $was]);

        return ['take' => 'Справа ваша.', 'drop' => 'Справа знову чекає охочого.', 'done' => 'Готово!', 'reopen' => 'Справу відкрито знову.'][$action];
    }

    public function delete(Family $family, FamilyMember $actor, FamilyTask $task): void
    {
        $this->audit->log($family, 'TASK_DELETE', $actor, null, ['title' => $task->title]);
        $task->delete();
        $this->changed($family, [$actor->id, $task->assignee_id]);
    }

    /** Людина пішла зі складу — її відкриті справи знову чекають охочого. */
    public static function release(FamilyMember $member): void
    {
        FamilyTask::query()->where('assignee_id', $member->id)->where('status', '!=', FamilyTask::DONE)->update(['assignee_id' => null, 'status' => FamilyTask::WAITING]);
    }

    /** За день і в день строку, з десятої до двадцять першої за Києвом. Хто у відпустці, того не чіпаємо — скажемо автору. */
    public function sweep(): int
    {
        $now = CarbonImmutable::now('Europe/Kyiv');
        if (! $this->on() || $now->hour < 10 || $now->hour > 20) {
            return 0;
        }
        $day = $now->toDateString();
        $count = 0;
        FamilyTask::query()->with(['family', 'assignee', 'creator'])->where('status', '!=', FamilyTask::DONE)
            ->whereIn('due_on', [$day, $now->addDay()->toDateString()])
            ->where(fn ($q) => $q->whereNull('reminded_on')->orWhere('reminded_on', '<', $day))
            ->whereHas('family', fn ($q) => $q->whereIn('status', Family::WORKING))
            ->eachById(function (FamilyTask $task) use ($day, &$count) {
                $claimed = FamilyTask::query()->whereKey($task->id)->where(fn ($q) => $q->whereNull('reminded_on')->orWhere('reminded_on', '<', $day))->update(['reminded_on' => $day]);
                $family = $task->family;
                if ($claimed === 0 || $family === null) {
                    return;
                }
                $when = $task->due_on?->toDateString() === $day ? 'Сьогодні' : 'Завтра';
                $away = $task->assignee !== null && $this->absences->isAway($family, $task->assignee->user_id);
                $target = $task->assignee === null || $away ? $task->creator : $task->assignee;
                if ($target === null || ! $target->isActive() || $this->absences->isAway($family, $target->user_id)) {
                    return;
                }
                $note = $away ? ' (виконавець у відпустці)' : ($task->assignee === null ? ' (ще ніхто не взяв)' : '');
                $this->tell($family, $target, "{$when} строк справи: {$task->title}{$note}");
                $count++;
            });

        return $count;
    }

    private function take(FamilyTask $task, FamilyMember $actor): void
    {
        // Двоє натиснули разом — справа дістанеться першому.
        $taken = FamilyTask::query()->whereKey($task->id)->where('status', FamilyTask::WAITING)
            ->where(fn ($q) => $q->whereNull('assignee_id')->orWhere('assignee_id', $actor->id))
            ->update(['assignee_id' => $actor->id, 'status' => FamilyTask::TAKEN]);
        if ($taken === 0) {
            throw ValidationException::withMessages(['task' => 'Цю справу вже взяли.']);
        }
        $task->refresh();
    }

    private function drop(FamilyTask $task, bool $mine): void
    {
        abort_unless($mine && $task->status !== FamilyTask::DONE, 403, 'Відмовитися може лише виконавець.');
        $task->update(['assignee_id' => null, 'status' => FamilyTask::WAITING]);
    }

    private function done(FamilyTask $task, FamilyMember $actor, bool $allowed): void
    {
        abort_unless($allowed, 403, 'Закрити справу може виконавець або керівництво.');
        $task->update(['status' => FamilyTask::DONE, 'done_at' => now(), 'done_by' => $actor->id]);
    }

    private function reopen(FamilyTask $task, bool $allowed): void
    {
        abort_unless($allowed && $task->status === FamilyTask::DONE, 403);
        $active = $task->assignee?->isActive() === true;
        $task->update(['status' => $active ? FamilyTask::TAKEN : FamilyTask::WAITING, 'assignee_id' => $active ? $task->assignee_id : null, 'done_at' => null, 'done_by' => null]);
    }

    private function person(Family $family, ?int $id): ?FamilyMember
    {
        if ($id === null) {
            return null;
        }
        $member = FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)->find($id);
        if ($member === null) {
            throw ValidationException::withMessages(['assignee_id' => 'Цієї людини вже немає в складі.']);
        }

        return $member;
    }

    /** @return array<string, mixed> */
    private function card(Family $family, FamilyTask $t, FamilyMember $viewer, bool $manage): array
    {
        $mine = $t->assignee_id === $viewer->id;
        $done = $t->status === FamilyTask::DONE;

        return [
            'id' => $t->id,
            'title' => $t->title,
            'note' => $t->note,
            'due_on' => $t->due_on?->toDateString(),
            'late' => ! $done && $t->due_on !== null && $t->due_on->toDateString() < self::today()->toDateString(),
            'status' => $t->status,
            'mine' => $mine,
            'assignee' => $t->assignee === null ? null : ['id' => $t->assignee->id, 'name' => $t->assignee->displayName(), 'user' => $t->assignee->user?->toCard(), 'away' => $this->absences->isAway($family, $t->assignee->user_id)],
            'creator' => $t->creator?->displayName(),
            'done_at' => $t->done_at?->toIso8601String(),
            'can' => [
                'take' => $t->status === FamilyTask::WAITING && ($t->assignee_id === null || $mine),
                'drop' => $mine && ! $done,
                'done' => ! $done && ($mine || $manage),
                'reopen' => $done && ($mine || $manage || $t->done_by === $viewer->id),
                'edit' => $manage && ! $done,
                'delete' => $manage,
            ],
        ];
    }

    private function until(FamilyTask $task): string
    {
        return $task->due_on === null ? '' : ' — до '.$task->due_on->format('d.m');
    }

    private function tell(Family $family, FamilyMember $member, string $text): void
    {
        $this->notifier->members($member, $family, 'task', $text, "/f/{$family->slug}/tasks");
    }

    /** @param list<int|null> $members */
    private function changed(Family $family, array $members): void
    {
        foreach (array_unique(array_filter($members)) as $id) {
            Cache::forget("family:{$family->id}:pulse:{$id}");
        }
        $this->notifier->refresh($family, 'tasks');
    }
}
