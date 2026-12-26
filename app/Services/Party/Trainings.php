<?php

namespace App\Services\Party;

use App\Models\Game;
use App\Models\PartyTraining;
use App\Models\PartyTrainingCheckin;
use App\Models\User;
use App\Notifications\PartyNotice;
use App\Services\FriendshipService;
use Carbon\CarbonImmutable;

/**
 * Тренування з друзями: розклад («аім щовівторка о 20:00»), відмітка «був» і спільна серія тижнів —
 * серія росте, лише коли були всі; хто пропустив — бачать усі.
 */
class Trainings
{
    public const MAX_MEMBERS = 10;

    public function __construct(private readonly FriendshipService $friendships) {}

    /** @param  list<int>  $friendIds */
    public function create(User $owner, string $title, ?Game $game, int $weekday, string $time, array $friendIds): PartyTraining
    {
        abort_if(PartyTraining::query()->where('user_id', $owner->id)->count() >= 10, 422, 'Можна мати до десяти тренувань.');
        $allowed = array_values(array_intersect($friendIds, $this->friendships->friendIds($owner)));
        $training = PartyTraining::query()->create([
            'user_id' => $owner->id, 'game_id' => $game?->id, 'title' => $title, 'weekday' => $weekday, 'time' => $time,
        ]);
        $training->members()->sync(array_slice(array_unique([$owner->id, ...$allowed]), 0, self::MAX_MEMBERS));
        foreach (User::query()->whereIn('id', $allowed)->get() as $friend) {
            $friend->notify(new PartyNotice('party_training', $owner->name.' кличе на тренування «'.$title.'»', '/party/hub#trainings', FreeTime::DAYS[$weekday].' о '.$time, $owner));
        }

        return $training;
    }

    public function checkin(PartyTraining $training, User $user): void
    {
        abort_unless($training->members()->whereKey($user->id)->exists(), 403);
        abort_unless($this->today()->dayOfWeekIso - 1 === $training->weekday, 422, 'Відмітитися можна в день тренування.');
        PartyTrainingCheckin::query()->firstOrCreate(['party_training_id' => $training->id, 'user_id' => $user->id, 'on' => $this->today()->toDateString()]);
    }

    public function leave(PartyTraining $training, User $user): void
    {
        if ($training->user_id === $user->id) {
            $training->delete();

            return;
        }
        $training->members()->detach($user->id);
    }

    /** Дата останнього тренування, що вже минуло (або сьогоднішнього). */
    public function lastDate(PartyTraining $training): CarbonImmutable
    {
        $today = $this->today();
        $diff = ($today->dayOfWeekIso - 1 - $training->weekday + 7) % 7;

        return $today->subDays($diff);
    }

    /** Дні тренувань — за Києвом: о першій ночі «сьогодні» вже наступний день. */
    private function today(): CarbonImmutable
    {
        return CarbonImmutable::parse(now('Europe/Kyiv')->toDateString());
    }

    /** Найближчий початок тренування (сьогоднішнє — доки не мине три години). */
    public function nextStart(PartyTraining $training): CarbonImmutable
    {
        $at = CarbonImmutable::parse($this->lastDate($training)->toDateString().' '.$training->time, 'Europe/Kyiv');

        return ($at->lt(now()->subHours(3)) ? $at->addWeek() : $at)->utc();
    }

    /** Підрахунок серії за минулі тижні: зростає, лише коли були всі. */
    public function settle(PartyTraining $training): void
    {
        $last = $this->lastDate($training);
        // Сьогоднішнє ще триває — рахуємо до попереднього.
        $until = $last->equalTo($this->today()) ? $last->subWeek() : $last;
        $from = $training->last_counted_on ? CarbonImmutable::parse($training->last_counted_on)->addWeek() : $until;
        if ($from->gt($until)) {
            return;
        }
        $members = $training->members()->pluck('users.id')->all();
        $streak = $training->streak;
        for ($day = $from; $day->lte($until); $day = $day->addWeek()) {
            $came = PartyTrainingCheckin::query()->where('party_training_id', $training->id)->whereDate('on', $day)->pluck('user_id')->all();
            $streak = array_diff($members, $came) === [] ? $streak + 1 : 0;
        }
        $training->update(['streak' => $streak, 'best_streak' => max($training->best_streak, $streak), 'last_counted_on' => $until->toDateString()]);
    }

    /** @return list<array<string, mixed>> */
    public function forUser(User $user): array
    {
        return array_values(PartyTraining::query()->with(['members', 'game'])
            ->whereHas('members', fn ($q) => $q->whereKey($user->id))->latest('id')->get()
            ->map(fn (PartyTraining $t) => $this->card($t, $user))->all());
    }

    /** @return array<string, mixed> */
    public function card(PartyTraining $training, User $viewer): array
    {
        $this->settle($training);
        $last = $this->lastDate($training);
        $came = PartyTrainingCheckin::query()->where('party_training_id', $training->id)->whereDate('on', $last)->pluck('user_id')->all();
        $today = $last->equalTo($this->today());
        $next = $today ? $last : $last->addWeek();

        return [
            'id' => $training->id,
            'title' => $training->title,
            'game' => $training->game?->name,
            'weekday' => $training->weekday,
            'day_label' => FreeTime::DAYS[$training->weekday],
            'time' => $training->time,
            'streak' => $training->streak,
            'best_streak' => $training->best_streak,
            'today' => $today,
            'next' => $next->toDateString(),
            'checked' => in_array($viewer->id, $came, true),
            'mine' => $training->user_id === $viewer->id,
            'last' => $last->toDateString(),
            // Хто був / хто пропустив останнє тренування — бачать усі учасники.
            'members' => array_values($training->members->map(fn (User $m) => [...$m->toCard(), 'came' => in_array($m->id, $came, true)])->all()),
        ];
    }
}
