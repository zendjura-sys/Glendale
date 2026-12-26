<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\GameGiftMark;
use App\Models\GameWishlist;
use App\Models\User;
use App\Services\Account\DataExporter;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Games\SecretGifts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** T113: хто дарує гру, власник списку не дізнається ніяк. */
class SecretGiftTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $giver;

    private User $friend;

    private Game $game;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->owner, $this->giver, $this->friend] = User::factory()->count(3)->create();
        $friendships = app(FriendshipService::class);
        foreach ([$this->giver, $this->friend] as $person) {
            $friendships->request($person, $this->owner);
            $friendships->accept($this->owner, $person);
        }
        $this->game = Game::query()->create(['name' => 'Celeste', 'slug' => 'celeste', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        GameWishlist::query()->create(['user_id' => $this->owner->id, 'game_id' => $this->game->id]);
    }

    private function url(): string
    {
        return "/gifts/{$this->owner->username}/celeste";
    }

    private function gift(User $viewer): mixed
    {
        return $this->actingAs($viewer)->getJson("/{$this->owner->username}/tab/wishlist")->assertOk()->json('games.0.gift');
    }

    public function test_friends_agree_and_only_one_gives(): void
    {
        $this->assertSame('free', $this->gift($this->giver));
        $this->actingAs($this->giver)->putJson($this->url())->assertOk()->assertJsonPath('gift', 'mine');
        $this->actingAs($this->giver)->putJson($this->url())->assertOk();
        $this->actingAs($this->friend)->putJson($this->url())->assertStatus(409)->assertDontSee($this->giver->username);
        $this->assertSame('mine', $this->gift($this->giver));
        $this->assertSame('taken', $this->gift($this->friend));

        // Чужу позначку не зняти.
        $this->actingAs($this->friend)->deleteJson($this->url())->assertOk()->assertJsonPath('gift', 'taken');
        $this->actingAs($this->giver)->deleteJson($this->url())->assertOk()->assertJsonPath('gift', 'free');
    }

    public function test_owner_sees_nothing_anywhere(): void
    {
        $before = $this->actingAs($this->owner)->getJson("/{$this->owner->username}/tab/wishlist")->json();
        $this->actingAs($this->giver)->putJson($this->url())->assertOk();

        $own = $this->actingAs($this->owner)->getJson("/{$this->owner->username}/tab/wishlist")->assertOk();
        $this->assertSame($before, $own->json());
        $this->assertArrayNotHasKey('gift', $own->json('games.0'));
        // «Як мене бачать» — теж очі власника.
        $preview = $this->actingAs($this->owner)->getJson("/{$this->owner->username}/tab/wishlist?as=friend")->assertOk();
        $this->assertArrayNotHasKey('gift', $preview->json('games.0'));
        $this->actingAs($this->owner)->putJson($this->url())->assertNotFound();
        $this->actingAs($this->owner)->deleteJson($this->url())->assertNotFound();
        $this->actingAs($this->owner)->getJson('/games/deals')->assertOk()->assertDontSee('gift_mark')->assertDontSee('"gift"', false);

        $this->app['auth']->forgetGuards();
        $app = $this->withToken(app(ApiTokens::class)->issue($this->owner, 'x'))->getJson("/api/v1/site/u/{$this->owner->username}/tab/wishlist")->assertOk();
        $this->assertArrayNotHasKey('gift', $app->json('games.0'));
        $this->assertStringNotContainsString('game_gift_marks', (string) file_get_contents((string) (new \ReflectionClass(DataExporter::class))->getFileName()));
    }

    public function test_friend_uses_it_from_the_app(): void
    {
        $this->withToken(app(ApiTokens::class)->issue($this->giver, 'x'))->putJson('/api/v1/site'.$this->url())->assertOk()->assertJsonPath('gift', 'mine');
    }

    public function test_mark_expires_and_goes_away_with_friendship_or_game(): void
    {
        $this->actingAs($this->giver)->putJson($this->url())->assertOk();
        $this->travel(SecretGifts::DAYS + 1)->days();
        $this->assertSame('free', $this->gift($this->friend));
        $this->actingAs($this->friend)->putJson($this->url())->assertOk();
        $this->assertSame('taken', $this->gift($this->giver));

        app(FriendshipService::class)->remove($this->friend, $this->owner);
        $this->assertSame('free', $this->gift($this->giver));
        $this->actingAs($this->friend)->putJson($this->url())->assertNotFound();

        GameWishlist::query()->delete();
        $this->assertSame(0, GameGiftMark::query()->count());
    }

    public function test_closed_wishlist_and_strangers_get_nothing(): void
    {
        $this->owner->mergePref(['wishlist_visibility' => 'none']);
        $this->actingAs($this->giver)->putJson($this->url())->assertNotFound();

        $this->owner->mergePref(['wishlist_visibility' => 'all']);
        $stranger = User::factory()->create();
        $this->assertNull($this->gift($stranger));
        $this->actingAs($stranger)->putJson($this->url())->assertNotFound();
    }
}
