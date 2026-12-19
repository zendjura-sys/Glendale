<?php

namespace App\Services\Party;

use App\Models\GameNight;
use App\Models\PartyMember;
use App\Models\PartyPost;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Ігровий вечір → паті: переможець голосування (гра й час) стає паті з голосовою кімнатою,
 * усі, хто не відмовився, — уже в складі. Паті відкрите до кінця вечора.
 */
class GameNightParty
{
    /** Варіант із найбільшою кількістю голосів (time|game). */
    public function winner(GameNight $night, string $kind): ?int
    {
        $ids = $night->options()->where('kind', $kind)->pluck('id');
        if ($ids->isEmpty()) {
            return null;
        }
        $top = DB::table('game_night_votes')->whereIn('game_night_option_id', $ids)
            ->select('game_night_option_id', DB::raw('count(*) as c'))->groupBy('game_night_option_id')
            ->orderByDesc('c')->orderBy('game_night_option_id')->value('game_night_option_id');

        return $top !== null ? (int) $top : (int) $ids->first();
    }

    public function create(GameNight $night, User $host): PartyPost
    {
        if ($night->party_post_id !== null && ($existing = PartyPost::query()->find($night->party_post_id)) !== null) {
            $existing->update(['starts_at' => $night->starts_at, 'game_id' => $night->game_id, 'expires_at' => ($night->starts_at ?? now())->copy()->addHours(PartyBoard::HOURS)]);

            return $existing;
        }
        $members = $night->members()->wherePivot('status', '!=', 'declined')->pluck('users.id')->reject(fn ($id) => (int) $id === $host->id)->values();
        $party = PartyPost::query()->create([
            'user_id' => $host->id,
            'game_id' => $night->game_id,
            'title' => $night->title,
            'note' => 'Ігровий вечір',
            'slots' => min(10, max(2, $members->count() + 1)),
            'starts_at' => $night->starts_at,
            'expires_at' => ($night->starts_at ?? now())->copy()->addHours(PartyBoard::HOURS),
        ]);
        foreach ($members as $id) {
            PartyMember::query()->create(['party_post_id' => $party->id, 'user_id' => (int) $id]);
        }
        $night->forceFill(['party_post_id' => $party->id])->save();

        return $party;
    }
}
