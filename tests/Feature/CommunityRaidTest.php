<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Communities\RaidGuard;
use App\Services\CommunityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Наліт на спільноту: захист вмикається сам, новачки мовчать, керівник прибирає їх одним натиском. */
class CommunityRaidTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{User, Community} */
    private function community(): array
    {
        $owner = User::factory()->create();

        return [$owner, app(CommunityService::class)->create($owner, ['name' => 'Тест', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'category' => 'games'])];
    }

    public function test_surge_turns_protection_on_and_newcomers_can_be_removed(): void
    {
        [$owner, $community] = $this->community();
        $old = User::factory()->create();
        $service = app(CommunityService::class);
        $service->join($community, $old);
        $community->memberships()->update(['created_at' => now()->subDay()]);
        foreach (User::factory()->count(RaidGuard::threshold(1))->create() as $raider) {
            $this->assertSame(CommunityMember::STATUS_ACTIVE, $service->join($community, $raider));
        }
        $community->refresh();
        $this->assertTrue(app(RaidGuard::class)->active($community));
        $this->assertSame(1, $owner->notifications()->where('data', 'like', '%community_raid%')->count());

        // Далі — лише заявка, навіть із запрошенням; новачок мовчить, давній учасник пише.
        $late = User::factory()->create();
        $this->assertSame(CommunityMember::STATUS_PENDING, $service->join($community, $late, invited: true));
        $this->assertFalse($service->canPost($community, $community->membershipFor($raider)));
        $this->assertTrue($service->canPost($community, $community->membershipFor($old)));

        $this->actingAs($old)->delete("/c/{$community->slug}/raid/newcomers")->assertForbidden();
        $this->actingAs($owner)->delete("/c/{$community->slug}/raid/newcomers")->assertRedirect();
        $this->assertEqualsCanonicalizing([$owner->id, $old->id], $community->memberships()->pluck('user_id')->all());
        $this->assertSame(2, $community->fresh()?->members_count);
    }

    public function test_owner_toggles_protection_and_it_stays_off_for_a_day(): void
    {
        [$owner, $community] = $this->community();
        $this->actingAs($owner)->put("/c/{$community->slug}/raid", ['on' => true])->assertRedirect();
        $this->assertTrue(app(RaidGuard::class)->active($community->refresh()));
        $this->withToken(app(ApiTokens::class)->issue($owner, 'android'))->getJson("/api/v1/site/c/{$community->slug}/members")->assertOk()->assertJsonPath('raid.active', true);
        $this->put("/c/{$community->slug}/raid", ['on' => false])->assertRedirect();
        foreach (User::factory()->count(RaidGuard::threshold(1) + 1)->create() as $person) {
            app(CommunityService::class)->join($community->refresh(), $person);
        }
        $this->assertFalse(app(RaidGuard::class)->active($community->refresh()));
    }
}
