<?php

namespace App\Services\Clans;

use App\Models\Clan;
use App\Models\ClanLeagueMatch;
use App\Models\User;
use App\Notifications\ClanLeagueNotice;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Підписка на кіберкоманди: розклад і результати матчів ліги кланів, за якими людина стежить,
 * нагадування за годину до гри й обговорення матчу.
 */
class ClanFollows
{
    public const REMIND_MINUTES = 60;

    public function on(): bool
    {
        return app(Plugins::class)->on('clan_follow');
    }

    public function toggle(Clan $clan, User $user): bool
    {
        $exists = DB::table('clan_follows')->where('clan_id', $clan->id)->where('user_id', $user->id)->exists();
        if ($exists) {
            DB::table('clan_follows')->where('clan_id', $clan->id)->where('user_id', $user->id)->delete();

            return false;
        }
        DB::table('clan_follows')->insertOrIgnore(['clan_id' => $clan->id, 'user_id' => $user->id, 'created_at' => now(), 'updated_at' => now()]);

        return true;
    }

    /**
     * @return array{on: bool, count: int}
     */
    public function state(Clan $clan, ?User $user): array
    {
        return [
            'on' => $user !== null && DB::table('clan_follows')->where('clan_id', $clan->id)->where('user_id', $user->id)->exists(),
            'count' => DB::table('clan_follows')->where('clan_id', $clan->id)->count(),
        ];
    }

    /**
     * Розклад і результати команд, за якими стежить людина.
     *
     * @return array{clans: list<array<string, mixed>>, upcoming: list<array<string, mixed>>, results: list<array<string, mixed>>}
     */
    public function feed(User $user): array
    {
        $ids = $this->followedIds($user);
        if ($ids === []) {
            return ['clans' => [], 'upcoming' => [], 'results' => []];
        }
        $base = fn () => ClanLeagueMatch::query()->with(['home.game', 'away.game'])
            ->where(fn ($q) => $q->whereIn('home_clan_id', $ids)->orWhereIn('away_clan_id', $ids));
        $upcoming = $base()->whereIn('status', [ClanLeagueMatch::ACCEPTED, ClanLeagueMatch::REPORTED, ClanLeagueMatch::DISPUTED])
            ->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->limit(20)->get();
        $results = $base()->whereIn('status', ClanLeagueMatch::FINAL)->where('confirmed_at', '>=', now()->subDays(30))
            ->latest('confirmed_at')->limit(20)->get();

        return [
            'clans' => array_values(Clan::query()->with('game')->whereIn('id', $ids)->orderBy('name')->get()->map(fn (Clan $c) => $c->toCard())->all()),
            'upcoming' => $this->cards($upcoming),
            'results' => $this->cards($results),
        ];
    }

    /**
     * Живий блок лобі: матч команди, за якою стежите, — скоро чи щойно зіграний.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        $ids = $this->followedIds($user);
        if ($ids === []) {
            return [];
        }
        $matches = ClanLeagueMatch::query()->with(['home', 'away'])
            ->where(fn ($q) => $q->whereIn('home_clan_id', $ids)->orWhereIn('away_clan_id', $ids))
            ->where(fn ($q) => $q->where(fn ($q) => $q->where('status', ClanLeagueMatch::ACCEPTED)->whereBetween('scheduled_at', [now()->subHours(2), now()->addDay()]))
                ->orWhere(fn ($q) => $q->whereIn('status', ClanLeagueMatch::FINAL)->where('confirmed_at', '>=', now()->subDay())))
            ->orderByRaw("case when status = 'accepted' then 0 else 1 end")->orderBy('scheduled_at')->limit(3)->get();

        return array_map(fn (array $card) => [...$card, 'href' => '/clans/following'], $this->cards($matches));
    }

    /** Нагадування підписникам за годину до матчу (раз на матч). */
    public function remind(): int
    {
        if (! $this->on()) {
            return 0;
        }
        $count = 0;
        $matches = ClanLeagueMatch::query()->with(['home', 'away'])->where('status', ClanLeagueMatch::ACCEPTED)->whereNull('reminded_at')
            ->whereBetween('scheduled_at', [now(), now()->addMinutes(self::REMIND_MINUTES)])->limit(100)->get();
        foreach ($matches as $match) {
            $match->forceFill(['reminded_at' => now()])->save();
            $this->notify($match, function (string $zone) use ($match) {
                $time = $match->scheduled_at?->setTimezone($zone)->format('H:i');

                return "Скоро матч: {$match->home->display_name} — {$match->away->display_name} о {$time}.";
            });
            $count++;
        }

        return $count;
    }

    /** Матч призначено (виклик прийнято) — підписники бачать його в розкладі. */
    public function scheduled(ClanLeagueMatch $match): void
    {
        if ($this->on() && $match->scheduled_at !== null) {
            $this->notify($match, function (string $zone) use ($match) {
                $time = $match->scheduled_at?->setTimezone($zone)->format('d.m H:i');

                return "Новий матч ліги: {$match->home->display_name} — {$match->away->display_name}, {$time}.";
            });
        }
    }

    /** Результат зараховано — підписникам обох команд. */
    public function result(ClanLeagueMatch $match): void
    {
        if ($this->on() && $match->home_score !== null && $match->away_score !== null) {
            $this->notify($match, "Результат: {$match->home->display_name} {$match->home_score}:{$match->away_score} {$match->away->display_name} — обговоріть матч.");
        }
    }

    /**
     * @return list<array{id: int, body: string, user: array<string, mixed>, created_at: string}>
     */
    public function comments(ClanLeagueMatch $match): array
    {
        $rows = DB::table('clan_league_match_comments')->where('match_id', $match->id)->orderBy('id')->limit(200)->get();
        $users = User::query()->whereIn('id', $rows->pluck('user_id')->all())->get()->keyBy('id');

        return array_values($rows->map(fn ($row) => [
            'id' => (int) $row->id,
            'body' => (string) $row->body,
            'user' => $users->get((int) $row->user_id)?->toCard() ?? ['id' => 0, 'name' => '—'],
            'created_at' => (string) $row->created_at,
        ])->all());
    }

    public function comment(ClanLeagueMatch $match, User $user, string $body): void
    {
        if (in_array($match->status, [ClanLeagueMatch::CHALLENGED, ClanLeagueMatch::DECLINED, ClanLeagueMatch::CANCELLED], true)) {
            throw ValidationException::withMessages(['body' => 'Обговорення відкривається, коли матч призначено.']);
        }
        DB::table('clan_league_match_comments')->insert(['match_id' => $match->id, 'user_id' => $user->id, 'body' => trim($body), 'created_at' => now(), 'updated_at' => now()]);
    }

    /**
     * @return list<int>
     */
    private function followedIds(User $user): array
    {
        if (! $this->on()) {
            return [];
        }

        return array_values(array_map('intval', DB::table('clan_follows')->where('user_id', $user->id)->pluck('clan_id')->all()));
    }

    /**
     * @param  Collection<int, ClanLeagueMatch>  $matches
     * @return list<array<string, mixed>>
     */
    private function cards(Collection $matches): array
    {
        $counts = DB::table('clan_league_match_comments')->whereIn('match_id', $matches->pluck('id')->all())
            ->groupBy('match_id')->selectRaw('match_id, COUNT(*) as n')->pluck('n', 'match_id');

        return array_values($matches->map(fn (ClanLeagueMatch $m) => [...$m->toCard(), 'comments' => (int) ($counts[$m->id] ?? 0)])->all());
    }

    private function notify(ClanLeagueMatch $match, string|callable $text): void
    {
        $ids = DB::table('clan_follows')->whereIn('clan_id', [$match->home_clan_id, $match->away_clan_id])->distinct()->pluck('user_id');
        $users = User::query()->whereIn('id', $ids)->get();
        UserTime::notify($users, fn (string $zone) => new ClanLeagueNotice(is_string($text) ? $text : $text($zone), "{$match->home->display_name} — {$match->away->display_name}", '/clans/following', null));
    }
}
