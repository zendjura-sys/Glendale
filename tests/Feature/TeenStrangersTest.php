<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Friendship;
use App\Models\Livecast;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\Party\PlayersNearby;
use App\Services\Phones\PhoneNumbers;
use App\Support\TeenMode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** Незнайомі дорослі й підлітки: заявки, місто, «поруч», ефіри, фото в групах. */
class TeenStrangersTest extends TestCase
{
    use RefreshDatabase;

    private function befriend(User $a, User $b): void
    {
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    private function teen(): User
    {
        return User::factory()->create(['birthday' => now()->subYears(15), 'city' => 'Львів']);
    }

    public function test_unknown_adult_needs_a_mutual_friend_to_send_a_request(): void
    {
        $teen = $this->teen();
        [$adult, $mutual] = User::factory()->count(2)->create(['birthday' => now()->subYears(30)])->all();
        $friends = app(FriendshipService::class);

        $this->actingAs($adult)->postJson("/friends/{$teen->username}")->assertForbidden();
        $this->assertSame(FriendshipService::OUTGOING, $friends->request($this->teen(), $teen), 'підлітки — як завжди');
        $this->befriend($teen, $mutual);
        $this->befriend($adult, $mutual);
        $this->app->forgetScopedInstances();
        $this->assertSame(FriendshipService::OUTGOING, app(FriendshipService::class)->request($adult->fresh(), $teen->fresh()));
    }

    public function test_city_age_nearby_and_live_are_hidden_from_strangers_but_not_friends(): void
    {
        $teen = $this->teen();
        [$adult, $friend] = User::factory()->count(2)->create(['birthday' => now()->subYears(30)])->all();
        $this->befriend($teen, $friend);
        foreach ([$teen, $adult, $friend] as $user) {
            app(PlayersNearby::class)->enable($user, ['city' => 'Львів']);
        }
        $live = Livecast::query()->create(['host_id' => $teen->id, 'title' => 'Мій ефір', 'status' => Livecast::LIVE, 'started_at' => now()]);

        $this->assertNotContains($teen->id, array_column(app(PlayersNearby::class)->state($adult)['people'], 'id'));
        $this->assertContains($teen->id, array_column(app(PlayersNearby::class)->state($friend)['people'], 'id'));
        $this->assertFalse(app(PhoneNumbers::class)->reachable($adult, $teen));
        $this->actingAs($adult)->get('/'.$teen->username)->assertInertia(fn (AssertableInertia $p) => $p->where('profile.city', null)->where('profile.birthday', null));
        $this->actingAs($friend)->get('/'.$teen->username)->assertInertia(fn (AssertableInertia $p) => $p->where('profile.city', 'Львів'));
        $this->actingAs($adult)->getJson("/livecast/{$live->id}")->assertForbidden();
        $this->actingAs($friend)->getJson("/livecast/{$live->id}")->assertOk();
    }

    public function test_group_photos_open_only_from_people_the_teen_knows(): void
    {
        $teen = $this->teen();
        [$owner, $stranger] = User::factory()->count(2)->create(['birthday' => now()->subYears(30)])->all();
        $this->befriend($owner, $teen);
        $this->befriend($owner, $stranger);
        $chat = app(Messenger::class)->createGroup($owner, 'Група', [$teen->id, $stranger->id]);
        $this->assertInstanceOf(Conversation::class, $chat);

        $from = $this->withToken(app(ApiTokens::class)->issue($teen, 'android'))->getJson("/api/v1/messages/{$chat->id}")->assertOk()->json('conversation.photos_from');
        $this->assertContains($owner->id, $from);
        $this->assertNotContains($stranger->id, $from);
        $this->app->make('auth')->forgetGuards();
        $this->assertNull($this->withToken(app(ApiTokens::class)->issue($stranger, 'android'))->getJson("/api/v1/messages/{$chat->id}")->assertOk()->json('conversation.photos_from'));
    }

    public function test_new_teen_account_is_private_and_cannot_age_itself(): void
    {
        $teen = User::factory()->create(['birthday' => null]);
        $teen->forceFill(['birthday' => now()->subYears(14)])->save();
        $this->assertTrue($teen->fresh()?->is_private);

        $this->actingAs($teen)->patchJson('/settings/profile', ['first_name' => 'Іра', 'last_name' => 'Коваль', 'username' => $teen->username, 'email' => $teen->email, 'birthday' => '1990-01-01'])
            ->assertStatus(422)->assertJsonValidationErrors('birthday');
        $this->assertTrue(TeenMode::locked($teen->fresh() ?? $teen));
        // Помилкову дату виправляє підтримка.
        $this->actingAs(User::factory()->create(['role' => User::ROLE_ADMIN]))->patch("/admin/users/{$teen->username}", ['birthday' => '1990-01-01'])->assertRedirect();
        $this->assertFalse(TeenMode::locked($teen->fresh() ?? $teen));
    }
}
