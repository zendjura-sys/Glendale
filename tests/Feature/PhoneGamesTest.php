<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Game;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Presence\PhoneGames;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PhoneGamesTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/site/phone/games';

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken(app(ApiTokens::class)->issue($user, 'phone'));
    }

    private function friends(User $a, User $b): void
    {
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    public function test_friends_see_only_common_games_and_only_after_sharing(): void
    {
        Game::query()->create(['slug' => 'pubgm', 'name' => 'PUBG Mobile', 'letter' => 'P', 'category' => 'mobile', 'is_published' => true, 'links' => [['store' => 'gplay', 'url' => 'https://play.google.com/store/apps/details?id=com.tencent.ig']]]);
        [$me, $friend, $stranger] = User::factory()->count(3)->create();
        $this->friends($me, $friend);
        $this->as($me)->getJson(self::URL)->assertOk()->assertJsonPath('known', ['com.tencent.ig'])->assertJsonPath('shared', false);

        $this->as($friend)->putJson(self::URL, ['packages' => ['com.tencent.ig', 'com.secret.game']])->assertOk()->assertJsonPath('shared', true);
        $this->as($stranger)->putJson(self::URL, ['packages' => ['com.tencent.ig']])->assertOk();
        // Сам не ділюся — і чужого не бачу.
        $this->assertSame('{}', json_encode($this->as($me)->getJson(self::URL)->assertOk()->json('friends') ?: (object) []));

        $body = $this->as($me)->putJson(self::URL, ['packages' => ['com.tencent.ig', 'com.mine.only']])->assertOk()->assertJsonMissingPath('friends.com\\.secret\\.game');
        $this->assertSame([$friend->id], array_column($body->json('friends')['com.tencent.ig'], 'id'));
        $this->assertSame(['com.tencent.ig'], array_keys($body->json('friends')));

        $this->as($friend)->deleteJson(self::URL)->assertOk()->assertJsonPath('shared', false);
        $this->assertDatabaseMissing('phone_games', ['user_id' => $friend->id]);
        $this->assertSame([], $this->as($me)->getJson(self::URL)->json('friends'));
        $this->assertSame(['com.mine.only', 'com.tencent.ig'], app(PhoneGames::class)->packages($me));
    }

    public function test_rejects_junk_and_follows_the_switch(): void
    {
        $me = User::factory()->create();
        $this->as($me)->putJson(self::URL, ['packages' => ['не пакет']])->assertStatus(422);
        $this->as($me)->putJson(self::URL, [])->assertStatus(422);
        app(Plugins::class)->set(PhoneGames::PLUGIN, false);
        $this->as($me)->getJson(self::URL)->assertNotFound();
    }
}
