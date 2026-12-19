<?php

namespace App\Http\Controllers;

use App\Models\Post;
use App\Models\User;
use App\Services\Games\Cs2Inventory;
use App\Services\Games\MatchStats;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Статистика матчів (CS2 через Faceit, Dota 2 через OpenDota) і вітрина інвентарю CS2 на сторінці людини.
 * Дані беремо за прив’язаним Steam; закриті й заморожені сторінки нічого не показують.
 */
class GameStatsController extends Controller
{
    /** Блок «Статистика матчів» на сторінці людини. */
    public function matches(User $user, MatchStats $stats): JsonResponse
    {
        app(Plugins::class)->ensure('match_stats');
        $this->guardPage($user);

        return response()->json([...$stats->forUser($user), 'faceit' => $stats->faceitConfigured()]);
    }

    /** Порівняння: я проти людини, на чиїй я сторінці. */
    public function compare(Request $request, User $user, MatchStats $stats): JsonResponse
    {
        app(Plugins::class)->ensure('match_stats');
        $this->guardPage($user);
        $me = $request->user();
        abort_if($me->is($user), 422, 'Порівнювати можна з іншою людиною.');
        abort_if($me->steam_id === null, 422, 'Спершу прив’яжіть Steam у налаштуваннях.');

        return response()->json(['me' => $stats->forUser($me), 'them' => $stats->forUser($user)]);
    }

    /** «Поділитися матчем» — запис на своїй стіні з карткою матчу. */
    public function share(Request $request, MatchStats $stats): JsonResponse
    {
        app(Plugins::class)->ensure('match_stats');
        $data = $request->validate([
            'game' => ['required', Rule::in(['cs2', 'dota'])],
            'match_id' => ['required', 'string', 'max:80'],
            'body' => ['nullable', 'string', 'max:500'],
        ]);
        $user = $request->user();
        abort_if($user->steam_id === null, 422, 'Спершу прив’яжіть Steam у налаштуваннях.');
        $match = $stats->match($user, $data['game'], $data['match_id']);
        abort_if($match === null, 404, 'Матч не знайдено серед останніх.');
        $player = $stats->forUser($user)[$data['game']] ?? [];

        $post = Post::query()->create([
            'author_id' => $user->id,
            'wall_type' => $user->getMorphClass(),
            'wall_id' => $user->id,
            'body' => isset($data['body']) && trim($data['body']) !== '' ? trim($data['body']) : null,
            'card' => self::card($data['game'], $match, (string) ($player['url'] ?? '')),
            'visibility' => Post::VISIBILITY_PUBLIC,
        ]);

        return response()->json(['id' => $post->id, 'url' => route('posts.show', $post)], 201);
    }

    /** Вітрина інвентарю CS2: найдорожчі предмети й загальна вартість. */
    public function inventory(Request $request, User $user, Cs2Inventory $inventory): JsonResponse
    {
        app(Plugins::class)->ensure('cs2_inventory');
        $this->guardPage($user);
        $own = $request->user()?->is($user) ?? false;
        $hidden = Cs2Inventory::hidden($user);
        abort_if($hidden && ! $own, 404);

        return response()->json(['inventory' => $inventory->forUser($user), 'hidden' => $hidden, 'own' => $own]);
    }

    /** Показувати чи ховати свою вітрину інвентарю. */
    public function inventoryVisibility(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('cs2_inventory');
        $hidden = $request->validate(['hidden' => ['required', 'boolean']])['hidden'];
        $request->user()->mergePref(['cs2_inventory_hidden' => (bool) $hidden]);

        return response()->json(['hidden' => (bool) $hidden]);
    }

    /**
     * Картка матчу для запису (рендериться як звичайна картка: вид, назва, підказка, посилання).
     *
     * @param  array<string, mixed>  $match
     * @return array<string, mixed>
     */
    public static function card(string $game, array $match, string $url): array
    {
        $kda = ($match['kills'] ?? 0).'/'.($match['deaths'] ?? 0).'/'.($match['assists'] ?? 0);
        $title = implode(' · ', array_filter([
            ($match['win'] ?? false) ? 'Перемога' : 'Поразка',
            $match['map'] ?? $match['hero'] ?? null,
            $match['score'] ?? null,
            $kda,
        ]));

        return [
            'kind' => 'match',
            'game' => $game,
            'title' => $title,
            'hint' => $game === 'cs2' ? 'Матч CS2' : 'Матч Dota 2',
            'href' => $url !== '' ? $url : null,
            'image' => null,
            'match' => array_intersect_key($match, array_flip(['id', 'win', 'map', 'score', 'kills', 'deaths', 'assists', 'kd', 'hero', 'at'])),
        ];
    }

    private function guardPage(User $user): void
    {
        abort_if($user->is_private || $user->frozen_at !== null, 404);
    }
}
