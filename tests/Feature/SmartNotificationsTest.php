<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Post;
use App\Models\TimeCapsule;
use App\Models\User;
use App\Notifications\Mention;
use App\Services\Auth\ApiTokens;
use App\Services\Notify\Recaps;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Група «Сповіщення й повернення»: центр із фільтрами, зведення, «Що пропустили», «Цього дня», «Мій тиждень», капсула часу. */
class SmartNotificationsTest extends TestCase
{
    use RefreshDatabase;

    private function friends(User $a, User $b): void
    {
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    public function test_close_friend_goes_on_top_and_sections_filter_and_read(): void
    {
        $me = User::factory()->create();
        $close = User::factory()->create();
        $other = User::factory()->create();
        $me->mergePref(['close_friends' => [$close->id]]);

        $me->notify(new Mention($close, '/feed', 'привіт'));
        $me->notify(new Mention($other, '/feed', 'ще'));

        $list = $this->actingAs($me)->getJson('/notifications')->assertOk();
        $this->assertTrue($list->json('notifications.0.priority'));
        $this->assertSame('social', $list->json('notifications.0.section'));
        $this->assertContains('close', array_column($list->json('filters'), 'key'));

        $this->assertCount(1, $this->getJson('/notifications?section=close')->json('notifications'));
        $this->postJson('/notifications/read-section', ['section' => 'close'])->assertOk()->assertJsonPath('unread', 1);
    }

    public function test_digest_holds_push_and_sends_one_evening_line(): void
    {
        $me = User::factory()->create();
        $other = User::factory()->create();
        $this->actingAs($me)->patchJson('/settings/notify-smart', ['notify_digest' => true])->assertOk()->assertJsonPath('notify_digest', true);
        $me->refresh();

        $me->notify(new Mention($other, '/feed', 'раз'));
        $this->assertTrue((bool) $me->notifications()->first()->data['held']);

        $this->assertSame(1, app(Recaps::class)->digest());
        $this->assertTrue($me->notifications()->where('data->kind', 'daily_digest')->exists());
        // Повторно того ж дня — ні.
        $this->assertSame(0, app(Recaps::class)->digest());
    }

    public function test_missed_you_memories_and_my_week(): void
    {
        $me = User::factory()->create(['last_seen_at' => now()->subDays(9)]);
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        Post::factory()->create(['author_id' => $friend->id]);
        $this->assertSame(1, app(Recaps::class)->missed());
        $this->assertSame(0, app(Recaps::class)->missed());

        $old = Post::factory()->create(['author_id' => $me->id]);
        $old->forceFill(['created_at' => now('Europe/Kyiv')->subYear()])->save();
        $this->assertSame(1, app(Recaps::class)->memories());

        $me->forceFill(['last_seen_at' => now()])->save();
        Post::factory()->create(['author_id' => $me->id]);
        $this->actingAs($me)->getJson('/my-week')->assertOk()->assertJsonPath('posts', 1);
        $this->assertSame(1, app(Recaps::class)->week());
        $this->assertIsInt($me->fresh()->pref('xp_week_start'));
    }

    public function test_time_capsule_hidden_until_open_then_delivered(): void
    {
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $stranger = User::factory()->create();
        $this->friends($me, $friend);

        $this->actingAs($me)->postJson('/capsules', ['to_type' => 'user', 'to_id' => $stranger->id, 'body' => 'x', 'when' => 'month'])->assertUnprocessable();
        $id = $this->postJson('/capsules', ['to_type' => 'user', 'to_id' => $friend->id, 'body' => 'Відкрий через рік', 'when' => 'year'])->assertCreated()->json('id');

        $this->actingAs($friend)->getJson('/capsules')->assertOk()->assertJsonPath('waiting', 1)->assertJsonCount(0, 'received');

        TimeCapsule::query()->whereKey($id)->update(['open_at' => now()->subMinute()]);
        $this->assertSame(1, app(Recaps::class)->capsules());
        $this->actingAs($friend)->getJson('/capsules')->assertJsonPath('received.0.body', 'Відкрий через рік');
        $this->assertSame('time_capsule', $friend->notifications()->first()->data['kind']);
    }

    public function test_app_reaches_recaps_through_bridge(): void
    {
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->withToken($token)->getJson('/api/v1/site/settings/notify-smart')->assertOk()->assertJsonPath('my_week', true);
        $this->withToken($token)->getJson('/api/v1/site/my-week')->assertOk()->assertJsonStructure(['games', 'friends', 'moments', 'xp']);
        $this->withToken($token)->getJson('/api/v1/site/capsules')->assertOk()->assertJsonStructure(['received', 'sent', 'friends', 'families']);
        $this->withToken($token)->postJson('/api/v1/notifications/read-section', ['section' => 'social'])->assertOk();
    }

    public function test_memory_can_be_shared_again_only_by_author(): void
    {
        $user = User::factory()->create();
        $old = Post::factory()->create(['author_id' => $user->id, 'wall_type' => $user->getMorphClass(), 'wall_id' => $user->id, 'created_at' => now()->subYears(2)]);
        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->withToken($token)->postJson("/api/v1/site/memories/{$old->id}/reshare")->assertOk()->assertJsonPath('ok', true);
        $this->assertTrue(Post::query()->where('shared_post_id', $old->id)->where('author_id', $user->id)->exists());

        $this->actingAs(User::factory()->create())->postJson("/memories/{$old->id}/reshare")->assertForbidden();
    }
}
