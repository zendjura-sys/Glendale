<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Живі коментарі: реакція на секунді серії, спойлер, видалення своєї, сайт і застосунок. */
class LiveCommentsTest extends TestCase
{
    use RefreshDatabase;

    public function test_reactions_on_timecode_sorted_with_spoiler_on_site_and_app(): void
    {
        $me = User::factory()->create();
        $other = User::factory()->create();
        Movie::query()->create(['slug' => 'arcane', 'type' => 'series', 'title' => 'Аркейн', 'is_published' => true]);

        $this->actingAs($other)->postJson('/cinema/arcane/episodes/1/2/live', ['at' => 300, 'body' => 'Оце поворот!', 'spoiler' => true])->assertOk();
        $this->actingAs($me)->postJson('/cinema/arcane/episodes/1/2/live', ['at' => 42, 'body' => 'Музика топ'])
            ->assertOk()->assertJsonPath('items.0.at', 42)->assertJsonPath('items.1.spoiler', true);
        $this->actingAs($me)->postJson('/cinema/arcane/episodes/1/2/live', ['at' => -1, 'body' => 'x'])->assertUnprocessable();

        $token = app(ApiTokens::class)->issue($me, 'android');
        $items = $this->withToken($token)->getJson('/api/v1/site/cinema/arcane/episodes/1/2/live')->assertOk()->json('items');
        $this->assertSame([42, 300], array_column($items, 'at'));
        $this->assertSame([true, false], array_column($items, 'mine'));
        $this->withToken($token)->getJson('/api/v1/site/cinema/arcane/episodes/1/3/live')->assertOk()->assertJsonCount(0, 'items');

        // Фільм: сезон і серія — 0.
        $this->withToken($token)->postJson('/api/v1/site/cinema/arcane/episodes/0/0/live', ['at' => 10, 'body' => 'Старт'])->assertOk()->assertJsonCount(1, 'items');

        $this->withToken($token)->deleteJson('/api/v1/site/cinema/arcane/episodes/1/2/live/'.$items[1]['id'])->assertForbidden();
        $this->withToken($token)->deleteJson('/api/v1/site/cinema/arcane/episodes/1/2/live/'.$items[0]['id'])->assertOk()->assertJsonCount(1, 'items');
    }
}
