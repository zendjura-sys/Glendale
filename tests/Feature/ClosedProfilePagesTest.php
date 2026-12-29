<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\GameAccount;
use App\Models\User;
use App\Models\UserBlock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Закритий профіль закритий усюди: музика, топ-10, щоденник, хроніка, картки, ігрові ID. */
class ClosedProfilePagesTest extends TestCase
{
    use RefreshDatabase;

    private function pages(User $owner): array
    {
        return ["/music/u/{$owner->username}", "/cinema/ten/{$owner->username}", "/journal/{$owner->username}", "/u/{$owner->username}/timeline", "/u/{$owner->username}/player-cards"];
    }

    public function test_stranger_and_blocked_person_do_not_see_side_pages(): void
    {
        $owner = User::factory()->create(['is_private' => true]);
        $open = User::factory()->create();
        $stranger = User::factory()->create();
        GameAccount::query()->create(['user_id' => $owner->id, 'platform' => array_key_first(GameAccount::PLATFORMS), 'value' => 'secret-id', 'value_key' => 'secret-id']);

        foreach ($this->pages($owner) as $url) {
            $this->actingAs($stranger)->get($url)->assertNotFound();
        }
        $this->actingAs($stranger)->getJson("/u/{$owner->username}/player-card")->assertOk()->assertJsonPath('accounts', []);
        foreach ($this->pages($open) as $url) {
            $this->actingAs($stranger)->get($url)->tap(fn ($r) => $this->assertSame(200, $r->status(), $url));
        }
        UserBlock::query()->create(['user_id' => $open->id, 'blocked_id' => $stranger->id]);
        $this->actingAs($stranger)->get("/music/u/{$open->username}")->assertNotFound();
    }

    public function test_friend_and_owner_see_them(): void
    {
        $owner = User::factory()->create(['is_private' => true]);
        $friend = User::factory()->create();
        Friendship::query()->create(['requester_id' => $owner->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED]);

        foreach ([$friend, $owner] as $viewer) {
            foreach ($this->pages($owner) as $url) {
                $this->actingAs($viewer)->get($url)->tap(fn ($r) => $this->assertSame(200, $r->status(), $url));
            }
        }
    }
}
