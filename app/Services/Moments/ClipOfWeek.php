<?php

namespace App\Services\Moments;

use App\Models\Game;
use App\Models\Moment;
use App\Models\User;
use App\Notifications\ClipOfWeekNotice;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * «Кліп тижня»: момент, що зібрав найбільше вподобань за тиждень (понеділок–неділя за Києвом).
 * Щопонеділка переможець минулого тижня записується в архів, автор отримує сповіщення й бейдж.
 * Окремо — «Кліп тижня» в кожній грі: глядачі голосують (один голос на гру за тиждень) серед
 * моментів гри за два тижні; переможці ігор — у лобі всіх, автору — сповіщення й той самий бейдж.
 */
class ClipOfWeek
{
    public const ZONE = 'Europe/Kyiv';

    /** Початок тижня (понеділок 00:00 за Києвом) для дати; за замовчуванням — поточного. */
    public static function weekStart(?CarbonImmutable $at = null): CarbonImmutable
    {
        return ($at ?? CarbonImmutable::now(self::ZONE))->setTimezone(self::ZONE)->startOfWeek(CarbonImmutable::MONDAY);
    }

    /**
     * Лідер тижня: id моменту й кількість вподобань, отриманих за тиждень (рівні — раніше доданий).
     *
     * @return array{moment_id: int, likes: int}|null
     */
    public function leader(CarbonImmutable $week): ?array
    {
        $from = $week->utc();
        $to = $week->addWeek()->utc();
        $row = DB::table('moment_likes as l')->join('moments as m', 'm.id', '=', 'l.moment_id')
            ->where('l.created_at', '>=', $from)->where('l.created_at', '<', $to)
            ->whereColumn('l.user_id', '!=', 'm.user_id')->where('m.visibility', Moment::VISIBLE_ALL)
            ->groupBy('l.moment_id')->selectRaw('l.moment_id, COUNT(*) as total, MIN(m.id) as first_id')
            ->orderByDesc('total')->orderBy('first_id')->first();

        return $row ? ['moment_id' => (int) $row->moment_id, 'likes' => (int) $row->total] : null;
    }

    /**
     * Записати переможця минулого тижня (один раз) і сповістити автора. Повертає момент-переможця.
     */
    public function crown(?CarbonImmutable $now = null): ?Moment
    {
        $week = self::weekStart($now)->subWeek();
        if (DB::table('moment_weekly')->where('week', $week->toDateString())->exists()) {
            return null;
        }
        $leader = $this->leader($week);
        if ($leader === null) {
            return null;
        }
        $moment = Moment::query()->with('user')->find($leader['moment_id']);
        if (! $moment instanceof Moment) {
            return null;
        }

        DB::table('moment_weekly')->insert([
            'week' => $week->toDateString(),
            'moment_id' => $moment->id,
            'user_id' => $moment->user_id,
            'likes' => $leader['likes'],
            'created_at' => now(),
        ]);
        $moment->user->notify(new ClipOfWeekNotice($moment->title, $leader['likes'], '/moments?tab=week'));

        return $moment;
    }

    /**
     * Минулі переможці, свіжі — першими (момент може бути вже видалений).
     *
     * @return list<array{week: string, moment_id: int|null, likes: int}>
     */
    public function history(int $limit = 8): array
    {
        return array_values(DB::table('moment_weekly')->orderByDesc('week')->limit($limit)->get()
            ->map(fn ($row) => ['week' => (string) $row->week, 'moment_id' => $row->moment_id !== null ? (int) $row->moment_id : null, 'likes' => (int) $row->likes])
            ->all());
    }

    /** Скільки разів кліп людини ставав «Кліпом тижня» (загальним чи в грі). */
    public function wins(User $user): int
    {
        return DB::table('moment_weekly')->where('user_id', $user->id)->count()
            + DB::table('moment_weekly_games')->where('user_id', $user->id)->count();
    }

    /**
     * Кандидати на «Кліп тижня» в грі: готові моменти гри за останні два тижні.
     *
     * @return Builder<Moment>
     */
    public function candidates(Game $game, ?CarbonImmutable $week = null): Builder
    {
        $week ??= self::weekStart();

        return Moment::query()->open()->where('game_id', $game->id)->where('status', 'ready')
            ->where('created_at', '>=', $week->subWeek()->utc())->where('created_at', '<', $week->addWeek()->utc());
    }

    /**
     * Голосування в грі: кандидати з голосами цього тижня, голос глядача й минулий переможець.
     *
     * @return array{week: string, ends_at: string, votes: array<int, int>, mine: int|null, candidates: list<int>, winner: array{week: string, moment_id: int|null, votes: int}|null}
     */
    public function board(Game $game, ?User $viewer): array
    {
        $week = self::weekStart();
        $votes = DB::table('moment_votes')->where('week', $week->toDateString())->where('game_id', $game->id)
            ->groupBy('moment_id')->selectRaw('moment_id, COUNT(*) as total')->pluck('total', 'moment_id')
            ->map(fn ($v) => (int) $v)->all();
        $ids = $this->candidates($game, $week)->get(['id', 'likes_count'])
            ->sortByDesc(fn (Moment $m) => [($votes[$m->id] ?? 0), $m->likes_count])->take(12)->pluck('id')->all();
        $winner = DB::table('moment_weekly_games')->where('game_id', $game->id)->orderByDesc('week')->first();

        return [
            'week' => $week->toDateString(),
            'ends_at' => $week->addWeek()->toIso8601String(),
            'votes' => $votes,
            'mine' => $viewer ? (($v = DB::table('moment_votes')->where('week', $week->toDateString())->where('game_id', $game->id)
                ->where('user_id', $viewer->id)->value('moment_id')) !== null ? (int) $v : null) : null,
            'candidates' => array_values(array_map('intval', $ids)),
            'winner' => $winner ? ['week' => (string) $winner->week, 'moment_id' => $winner->moment_id !== null ? (int) $winner->moment_id : null, 'votes' => (int) $winner->votes] : null,
        ];
    }

    /** Голос за момент у його грі (повторний голос переносить вибір). */
    public function vote(User $user, Moment $moment): void
    {
        abort_if($moment->game_id === null, 422, 'Голосувати можна за моменти з указаною грою.');
        abort_if($moment->user_id === $user->id, 422, 'За свій момент голосувати не можна.');
        $game = Game::query()->findOrFail($moment->game_id);
        $week = self::weekStart();
        abort_unless($this->candidates($game, $week)->whereKey($moment->id)->exists(), 422, 'Цей момент уже не бере участі в голосуванні тижня.');
        DB::table('moment_votes')->updateOrInsert(
            ['week' => $week->toDateString(), 'game_id' => $game->id, 'user_id' => $user->id],
            ['moment_id' => $moment->id, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    /** Скасувати свій голос у грі цього тижня. */
    public function unvote(User $user, Game $game): void
    {
        DB::table('moment_votes')->where('week', self::weekStart()->toDateString())->where('game_id', $game->id)->where('user_id', $user->id)->delete();
    }

    /** Переможці ігор за минулий тиждень (раз на тиждень): архів, сповіщення авторам. Повертає кількість ігор. */
    public function crownGames(?CarbonImmutable $now = null): int
    {
        $week = self::weekStart($now)->subWeek()->toDateString();
        $rows = DB::table('moment_votes')->where('week', $week)
            ->groupBy('game_id', 'moment_id')->selectRaw('game_id, moment_id, COUNT(*) as total')
            ->orderByDesc('total')->orderBy('moment_id')->get();
        $count = 0;
        foreach ($rows->groupBy('game_id') as $gameId => $group) {
            if (DB::table('moment_weekly_games')->where('week', $week)->where('game_id', $gameId)->exists()) {
                continue;
            }
            $top = $group->first();
            $moment = Moment::query()->open()->with(['user', 'game'])->find((int) $top->moment_id);
            if (! $moment instanceof Moment) {
                continue;
            }
            DB::table('moment_weekly_games')->insert([
                'week' => $week, 'game_id' => (int) $gameId, 'moment_id' => $moment->id, 'user_id' => $moment->user_id,
                'votes' => (int) $top->total, 'created_at' => now(),
            ]);
            $moment->user->notify(new ClipOfWeekNotice($moment->title, (int) $top->total, '/moments?tab=vote&game='.($moment->game->slug ?? ''), $moment->game?->name));
            $count++;
        }

        return $count;
    }

    /**
     * Блок «Кліп тижня в іграх» у лобі: переможці останнього тижня з кліпом, автором і грою.
     *
     * @return list<array<string, mixed>>
     */
    public function lobby(int $limit = 4): array
    {
        $winners = $this->gameWinners($limit);
        if ($winners === []) {
            return [];
        }
        $moments = Moment::query()->open()->with(['user', 'game'])->whereIn('id', array_column($winners, 'moment_id'))->get()->keyBy('id');

        return array_values(array_filter(array_map(function (array $w) use ($moments) {
            $m = $moments->get($w['moment_id']);

            return $m instanceof Moment && $m->game !== null ? [
                'id' => $m->id,
                'title' => $m->title,
                'thumbnail' => $m->thumbnail,
                'video' => $m->provider === 'upload' && $m->status === 'ready' ? $m->url : null,
                'votes' => $w['votes'],
                'week' => $w['week'],
                'game' => ['slug' => $m->game->slug, 'name' => $m->game->name],
                'user' => $m->user->toCard(),
                'href' => '/moments?tab=vote&game='.$m->game->slug,
            ] : null;
        }, $winners)));
    }

    /**
     * Свіжі переможці ігор (останній завершений тиждень) — для блоку в лобі.
     *
     * @return list<array{week: string, game_id: int, moment_id: int, votes: int}>
     */
    public function gameWinners(int $limit = 6): array
    {
        $week = DB::table('moment_weekly_games')->max('week');
        if ($week === null) {
            return [];
        }

        return array_values(DB::table('moment_weekly_games')->where('week', $week)->whereNotNull('moment_id')
            ->orderByDesc('votes')->limit($limit)->get()
            ->map(fn ($r) => ['week' => (string) $r->week, 'game_id' => (int) $r->game_id, 'moment_id' => (int) $r->moment_id, 'votes' => (int) $r->votes])->all());
    }
}
