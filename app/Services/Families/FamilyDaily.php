<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyDailyTask;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyShift;
use App\Models\Message;
use App\Models\QuestClaim;
use App\Models\User;
use App\Services\Leadership\Absences;
use App\Services\Quests\DailyQuests;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Завдання дня сім’ї: три спільні цілі щодня, прогрес рахується сам із того, що роблять учасники.
 *
 * Набір і цілі закріплюються за днем при першому зверненні й залежать від розміру сім’ї. Коли
 * виконано всі три, росте серія днів, а ті, хто доклав рук, отримують трохи XP — один раз на день
 * і лише якщо таких людей щонайменше троє (щоб досвід не фармили вдвох).
 */
class FamilyDaily
{
    public const PER_DAY = 3;

    public const XP = 15;

    public const MIN_CONTRIBUTORS = 3;

    /** Один на добу на людину, хоч би скільки в неї сімей. */
    public const QUEST = 'family_day';

    public const TASKS = [
        'online' => ['title' => 'Зайшли на сайт', 'icon' => 'users'],
        'quests' => ['title' => 'Особистих завдань дня виконано', 'icon' => 'target'],
        'reports' => ['title' => 'Звітів подано', 'icon' => 'file'],
        'messages' => ['title' => 'Повідомлень у чаті сім’ї', 'icon' => 'message'],
        'shifts' => ['title' => 'Вийшли на зміну', 'icon' => 'calendar'],
    ];

    public function __construct(
        private readonly Plugins $plugins,
        private readonly FamilyAudit $audit,
        private readonly FamilyChat $chat,
        private readonly FamilyNotifier $notifier,
        private readonly DailyQuests $quests,
    ) {}

    /** Чи є завдання дня в цій сім’ї: плагін, перемикач лідера й сім’я працює. */
    public function enabled(Family $family): bool
    {
        return $this->plugins->on('family_daily') && $family->isActive() && (bool) $family->setting('sections.daily', true);
    }

    /**
     * @return array{tasks: list<array{key: string, title: string, icon: string, target: int, progress: int, done: bool, mine: int|null}>, done: bool, streak: int, xp: int, min_contributors: int}|null
     */
    public function board(Family $family, ?FamilyMember $viewer = null): ?array
    {
        if (! $this->enabled($family)) {
            return null;
        }
        $rows = $this->today($family);
        $shares = [];
        foreach ($rows as $row) {
            $shares[$row->task] = $this->shares($family, $row->task);
        }
        $this->settle($family, $rows, $shares);

        $tasks = array_map(function (FamilyDailyTask $row) use ($shares, $viewer) {
            $value = array_sum($shares[$row->task]);

            return [
                'key' => $row->task,
                'title' => self::TASKS[$row->task]['title'],
                'icon' => self::TASKS[$row->task]['icon'],
                'target' => $row->target,
                // Виконане лишається виконаним, навіть якщо звіт потім видалили.
                'progress' => $row->completed_at !== null ? $row->target : min($value, $row->target),
                'done' => $row->completed_at !== null,
                // Хто саме заходив — не показуємо: лише спільне число.
                'mine' => $viewer !== null && $row->task !== 'online' ? ($shares[$row->task][$viewer->user_id] ?? 0) : null,
            ];
        }, $rows);

        return [
            'tasks' => $tasks,
            'done' => ! in_array(false, array_column($tasks, 'done'), true),
            'streak' => $this->streak($family),
            'xp' => self::XP,
            'min_contributors' => self::MIN_CONTRIBUTORS,
        ];
    }

    /** Планувальник: зарахувати виконане, навіть якщо сторінку сім’ї сьогодні не відкривали. */
    public function sweep(): int
    {
        $done = 0;
        if (! $this->plugins->on('family_daily')) {
            return 0;
        }
        Family::query()->whereIn('status', Family::WORKING)->where('members_count', '>', 1)->eachById(function (Family $family) use (&$done) {
            if ($this->board($family)['done'] ?? false) {
                $done++;
            }
        });

        return $done;
    }

    /** Скільки днів поспіль сім’я виконує все (сьогоднішній незавершений день серію не рве). */
    public function streak(Family $family): int
    {
        $today = $this->day();
        $days = FamilyDailyTask::query()->where('family_id', $family->id)->where('day', '>=', $today->subDays(365)->toDateString())
            ->selectRaw('day, count(*) as total, count(completed_at) as done')->groupBy('day')->get()
            ->filter(fn (FamilyDailyTask $row) => (int) $row->getAttribute('total') === (int) $row->getAttribute('done'))
            ->mapWithKeys(fn (FamilyDailyTask $row) => [substr((string) $row->day, 0, 10) => true])->all();
        $cursor = isset($days[$today->toDateString()]) ? $today : $today->subDay();
        $streak = 0;
        while (isset($days[$cursor->toDateString()])) {
            $streak++;
            $cursor = $cursor->subDay();
        }

        return $streak;
    }

    /**
     * Завдання на сьогодні: закріплені або щойно вибрані.
     *
     * @return list<FamilyDailyTask>
     */
    private function today(Family $family): array
    {
        $day = $this->day()->toDateString();
        $load = fn () => FamilyDailyTask::query()->where('family_id', $family->id)->where('day', $day)->orderBy('id')->get();
        $rows = $load();
        if ($rows->isEmpty()) {
            $now = [];
            // Хто у відпустці, з того цілі дня не питають.
            $members = max(1, $family->members_count - count(app(Absences::class)->awayIds($family)));
            foreach ($this->pick($family, $day) as $task) {
                $now[] = ['family_id' => $family->id, 'day' => $day, 'task' => $task, 'target' => $this->target($task, $members)];
            }
            FamilyDailyTask::query()->insertOrIgnore($now);
            $rows = $load();
        }

        return array_values($rows->filter(fn (FamilyDailyTask $row) => isset(self::TASKS[$row->task]))->all());
    }

    /**
     * Три завдання дня: однакові для всіх у сім’ї, але щодня інші. Лише з розділів, які увімкнено.
     *
     * @return list<string>
     */
    private function pick(Family $family, string $day): array
    {
        $modules = app(ModuleManager::class);
        $pool = array_values(array_filter(array_keys(self::TASKS), fn (string $task) => match ($task) {
            'messages' => $family->conversation_id !== null && $modules->enabledForSite('messages'),
            'shifts' => $family->sectionEnabled('shifts') && $this->shiftsToday($family) >= 2,
            'quests' => $modules->enabledForSite('quests'),
            default => true,
        }));
        usort($pool, fn (string $a, string $b) => crc32("{$family->id}:{$day}:{$a}") <=> crc32("{$family->id}:{$day}:{$b}"));

        return array_slice($pool, 0, self::PER_DAY);
    }

    private function target(string $task, int $members): int
    {
        return match ($task) {
            'online' => max(1, min(25, (int) ceil($members * 0.5))),
            'quests' => max(1, min(15, (int) ceil($members * 0.4))),
            'reports' => max(1, min(12, (int) ceil($members * 0.25))),
            'messages' => max(5, min(100, $members * 4)),
            default => 2,
        };
    }

    /**
     * Внесок кожної людини за сьогодні: user_id => скільки.
     *
     * @return array<int, int>
     */
    private function shares(Family $family, string $task): array
    {
        $from = $this->day()->utc();
        $users = FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('user_id', 'id')->map(fn ($id) => (int) $id);
        $byMember = fn (array $counts): array => $users->mapWithKeys(fn (int $user, int $member) => [$user => (int) ($counts[$member] ?? 0)])->all();

        $rows = match ($task) {
            'online' => User::query()->whereIn('id', $users->values())->where('last_seen_at', '>=', $from)->pluck('id')->mapWithKeys(fn ($id) => [(int) $id => 1])->all(),
            'quests' => QuestClaim::query()->whereIn('user_id', $users->values())->where('day', $this->day()->toDateString())
                ->where('quest', 'not like', '%:%')->where('quest', '!=', self::QUEST)
                ->selectRaw('user_id, count(*) as total')->groupBy('user_id')->pluck('total', 'user_id')->all(),
            'reports' => $byMember(FamilyReport::query()->where('family_id', $family->id)->where('created_at', '>=', $from)
                ->where('status', '!=', FamilyReport::STATUS_REJECTED)
                ->selectRaw('submitter_id, count(*) as total')->groupBy('submitter_id')->pluck('total', 'submitter_id')->all()),
            'messages' => $family->conversation_id === null ? [] : Message::query()->where('conversation_id', $family->conversation_id)
                ->whereIn('user_id', $users->values())->where('type', Message::TYPE_TEXT)->whereNull('publish_at')->where('created_at', '>=', $from)
                ->selectRaw('user_id, count(*) as total')->groupBy('user_id')->pluck('total', 'user_id')->all(),
            'shifts' => $byMember(FamilyShift::query()->where('family_id', $family->id)->whereNotNull('member_id')->where('checked_in_at', '>=', $from)
                ->selectRaw('member_id, count(*) as total')->groupBy('member_id')->pluck('total', 'member_id')->all()),
            default => [],
        };

        return array_filter(array_map(fn ($n) => (int) $n, $rows), fn (int $n) => $n > 0);
    }

    /**
     * Позначити щойно виконані; коли закрито останнє — серія, чат і XP тим, хто доклався.
     *
     * @param  list<FamilyDailyTask>  $rows
     * @param  array<string, array<int, int>>  $shares
     */
    private function settle(Family $family, array $rows, array $shares): void
    {
        $changed = false;
        foreach ($rows as $row) {
            if ($row->completed_at === null && array_sum($shares[$row->task]) >= $row->target) {
                FamilyDailyTask::query()->whereKey($row->id)->whereNull('completed_at')->update(['completed_at' => now()]);
                $row->completed_at = Carbon::now();
                $changed = true;
            }
        }
        if (! $changed || array_filter($rows, fn (FamilyDailyTask $row) => $row->completed_at === null) !== []) {
            return;
        }
        $day = $this->day()->toDateString();
        // Двоє могли відкрити сторінку водночас — підсумок дня лише один.
        if (! Cache::add("family.daily.{$family->id}.{$day}", true, now()->addDays(2))) {
            return;
        }

        unset($shares['online']);
        $people = array_values(array_unique(array_merge(...array_map('array_keys', array_values($shares)) ?: [[]])));
        $rewarded = count($people) >= self::MIN_CONTRIBUTORS;
        if ($rewarded) {
            foreach ($people as $userId) {
                QuestClaim::query()->firstOrCreate(
                    ['user_id' => $userId, 'quest' => self::QUEST, 'day' => $day],
                    ['season' => $this->quests->season(), 'xp' => self::XP],
                );
                Cache::forget("achievements.{$userId}");
            }
        }
        $streak = $this->streak($family);
        $this->audit->log($family, 'DAILY_DONE', null, null, ['streak' => $streak, 'people' => count($people)]);
        $this->chat->announce($family, '🔥 Усі завдання дня виконано!'.($streak > 1 ? " Днів поспіль: {$streak}." : '').($rewarded ? ' Хто доклався — отримує +'.self::XP.' XP.' : ''));
        $this->notifier->refresh($family, 'daily');
    }

    private function shiftsToday(Family $family): int
    {
        return FamilyShift::query()->where('family_id', $family->id)->whereNotNull('member_id')
            ->whereBetween('starts_at', [$this->day()->utc(), $this->day()->endOfDay()->utc()])->count();
    }

    private function day(): CarbonImmutable
    {
        return CarbonImmutable::now(ReportService::TIMEZONE)->startOfDay();
    }
}
