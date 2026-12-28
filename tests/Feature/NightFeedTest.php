<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\Friendship;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\NightFeed;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Нічна стрічка: з 23:00 до 06:00 за часом пристрою — лише друзі й сім’я, без спільнот;
 * вимикається в налаштуваннях (сайт і застосунок).
 */
class NightFeedTest extends TestCase
{
    use RefreshDatabase;

    public function test_night_hours(): void
    {
        $this->assertTrue(NightFeed::isNightHour(23));
        $this->assertTrue(NightFeed::isNightHour(2));
        $this->assertFalse(NightFeed::isNightHour(6));
        $this->assertFalse(NightFeed::isNightHour(22));
    }

    public function test_app_feed_at_night_shows_only_friends_and_can_be_disabled(): void
    {
        $user = User::factory()->create();
        $friend = User::factory()->create();
        Friendship::query()->create(['requester_id' => $user->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        Post::query()->create(['author_id' => $friend->id, 'wall_type' => $friend->getMorphClass(), 'wall_id' => $friend->id, 'body' => 'Друг', 'visibility' => 'public']);
        $owner = User::factory()->create();
        $community = Community::query()->create(['slug' => 'night-club', 'name' => 'Night Club', 'type' => 'group', 'privacy' => 'open', 'owner_id' => $owner->id]);
        CommunityMember::query()->create(['community_id' => $community->id, 'user_id' => $user->id, 'role' => CommunityMember::ROLE_MEMBER, 'status' => CommunityMember::STATUS_ACTIVE]);
        Post::query()->create(['author_id' => $owner->id, 'wall_type' => 'community', 'wall_id' => $community->id, 'body' => 'Спільнота', 'visibility' => 'public']);
        $token = app(ApiTokens::class)->issue($user, 'android');

        $night = $this->withToken($token)->getJson('/api/v1/feed?tab=friends&hour=1')->assertOk()->assertJsonPath('night', true);
        $this->assertSame(['Друг'], collect($night->json('posts.data'))->pluck('body')->all());

        $this->withToken($token)->getJson('/api/v1/feed?tab=friends&hour=14')->assertOk()->assertJsonPath('night', false);

        $this->withToken($token)->patchJson('/api/v1/site/settings/night-feed', ['night_feed' => false])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/feed?tab=friends&hour=1')->assertJsonPath('night', false);
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.prefs.night_feed', false);
    }

    public function test_site_feed_reads_device_time_from_cookie(): void
    {
        $user = User::factory()->create();
        $friend = User::factory()->create();
        Friendship::query()->create(['requester_id' => $user->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $this->travelTo(now()->utc()->setTime(22, 30));

        // UTC+2 → 00:30 — ніч.
        $this->actingAs($user)->withUnencryptedCookie('gc_tz', '120')->get('/feed?tab=friends')
            ->assertInertia(fn ($page) => $page->where('night', true));
        // UTC-5 → 17:30 — день.
        $this->actingAs($user)->withUnencryptedCookie('gc_tz', '-300')->get('/feed?tab=friends')
            ->assertInertia(fn ($page) => $page->where('night', false));
    }
}
