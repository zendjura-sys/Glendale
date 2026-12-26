<?php

namespace App\Services\Clans;

use App\Models\Clan;
use App\Models\ClanLeagueMatch;
use App\Models\ClanMember;
use App\Models\User;
use App\Notifications\ClanLeagueNotice;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

/**
 * Склад клану на матч ліги: лідер чи офіцер обирає основу й заміни з учасників клану,
 * кожен підтверджує участь («буду» / «не зможу» з приміткою — коли вільний). Лідер бачить,
 * кого бракує, і кого з замін підняти. Новим у складі приходить сповіщення.
 */
class ClanLeagueLineups
{
    public const MAIN = 'main';

    public const SUB = 'sub';

    public const MAX_MAIN = 10;

    public const MAX_SUB = 6;

    public const INVITED = 'invited';

    public const CONFIRMED = 'confirmed';

    public const DECLINED = 'declined';

    public function __construct(private readonly ClanLeague $league) {}

    /**
     * Зберегти склад. Хто лишився — зберігає свою відповідь; нових запрошуємо сповіщенням.
     *
     * @param  list<int>  $main
     * @param  list<int>  $subs
     */
    public function save(ClanLeagueMatch $match, Clan $clan, User $by, array $main, array $subs): void
    {
        abort_unless($this->league->canManage($clan, $by), 403, 'Склад обирають лідер і офіцери.');
        $this->ensureParty($match, $clan);
        $this->ensureOpen($match);
        $main = array_values(array_unique(array_map('intval', $main)));
        $subs = array_values(array_diff(array_unique(array_map('intval', $subs)), $main));
        if (count($main) > self::MAX_MAIN || count($subs) > self::MAX_SUB) {
            throw ValidationException::withMessages(['main' => 'В основі до '.self::MAX_MAIN.' гравців, у замінах — до '.self::MAX_SUB.'.']);
        }
        $members = ClanMember::query()->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)
            ->whereIn('user_id', [...$main, ...$subs])->pluck('user_id')->all();
        if (count($members) !== count($main) + count($subs)) {
            throw ValidationException::withMessages(['main' => 'У склад можна взяти лише учасників клану.']);
        }

        $fresh = DB::transaction(function () use ($match, $clan, $main, $subs) {
            $existing = DB::table('clan_league_lineups')->where('match_id', $match->id)->where('clan_id', $clan->id)->pluck('user_id')->all();
            DB::table('clan_league_lineups')->where('match_id', $match->id)->where('clan_id', $clan->id)
                ->whereNotIn('user_id', [...$main, ...$subs])->delete();
            foreach ([self::MAIN => $main, self::SUB => $subs] as $role => $ids) {
                foreach ($ids as $id) {
                    DB::table('clan_league_lineups')->updateOrInsert(
                        ['match_id' => $match->id, 'clan_id' => $clan->id, 'user_id' => $id],
                        ['role' => $role, 'updated_at' => now()] + (in_array($id, $existing, true) ? [] : ['status' => self::INVITED, 'created_at' => now()]),
                    );
                }
            }

            return array_values(array_diff([...$main, ...$subs], $existing));
        });

        $invitees = User::query()->whereIn('id', array_diff($fresh, [$by->id]))->get();
        if ($invitees->isNotEmpty()) {
            Notification::send($invitees, new ClanLeagueNotice(
                'Вас узяли в склад на матч ліги. Підтвердіть участь.',
                "{$match->home->display_name} — {$match->away->display_name}",
                $this->league->url($clan),
                $by->id,
            ));
        }
    }

    /** Відповідь гравця: буду / не зможу (з приміткою — коли вільний). */
    public function respond(ClanLeagueMatch $match, Clan $clan, User $user, bool $going, ?string $note): void
    {
        $this->ensureOpen($match);
        $updated = DB::table('clan_league_lineups')->where('match_id', $match->id)->where('clan_id', $clan->id)->where('user_id', $user->id)
            ->update(['status' => $going ? self::CONFIRMED : self::DECLINED, 'note' => $note !== null && trim($note) !== '' ? mb_substr(trim($note), 0, 120) : null, 'updated_at' => now()]);
        if ($updated === 0) {
            throw ValidationException::withMessages(['lineup' => 'Вас немає в складі на цей матч.']);
        }
    }

    /**
     * Склад клану на матч для сторінки: гравці з відповідями й мій статус.
     *
     * @return array{players: list<array<string, mixed>>, mine: array{role: string, status: string}|null, confirmed: int, main: int}
     */
    public function forMatch(ClanLeagueMatch $match, Clan $clan, ?User $viewer): array
    {
        $rows = DB::table('clan_league_lineups')->where('match_id', $match->id)->where('clan_id', $clan->id)->orderByRaw("role = 'sub'")->orderBy('id')->get();
        $users = User::query()->whereIn('id', $rows->pluck('user_id')->all())->get()->keyBy('id');
        $players = [];
        $mine = null;
        foreach ($rows as $row) {
            $user = $users->get($row->user_id);
            if ($user === null) {
                continue;
            }
            $players[] = ['user' => $user->toCard(), 'role' => $row->role, 'status' => $row->status, 'note' => $row->note];
            if ($viewer !== null && $user->id === $viewer->id) {
                $mine = ['role' => (string) $row->role, 'status' => (string) $row->status];
            }
        }

        return [
            'players' => $players,
            'mine' => $mine,
            'confirmed' => count(array_filter($players, fn ($p) => $p['role'] === self::MAIN && $p['status'] === self::CONFIRMED)),
            'main' => count(array_filter($players, fn ($p) => $p['role'] === self::MAIN)),
        ];
    }

    /**
     * Мій статус у складах на матчі (для «Зараз» у лобі): match_id → статус.
     *
     * @param  list<int>  $matchIds
     * @return array<int, string>
     */
    public function statusFor(User $user, array $matchIds): array
    {
        return DB::table('clan_league_lineups')->where('user_id', $user->id)->whereIn('match_id', $matchIds)->pluck('status', 'match_id')->map(fn ($s) => (string) $s)->all();
    }

    private function ensureParty(ClanLeagueMatch $match, Clan $clan): void
    {
        abort_unless($clan->id === $match->home_clan_id || $clan->id === $match->away_clan_id, 404);
    }

    private function ensureOpen(ClanLeagueMatch $match): void
    {
        if (! in_array($match->status, [ClanLeagueMatch::CHALLENGED, ClanLeagueMatch::ACCEPTED], true)) {
            throw ValidationException::withMessages(['lineup' => 'Склад змінюють лише до результату матчу.']);
        }
    }
}
