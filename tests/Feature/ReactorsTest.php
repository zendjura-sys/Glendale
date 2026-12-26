<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Like;
use App\Models\MessageReaction;
use App\Models\Post;
use App\Models\User;
use App\Models\UserBlock;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Хто поставив реакцію: друзі вгорі, по 50, без заблокованих і лише для тих, хто бачить сам запис чи чат. */
class ReactorsTest extends TestCase
{
    use RefreshDatabase;

    public function test_message_reactors_are_paged_with_friends_first_and_hidden_from_strangers(): void
    {
        $me = User::factory()->create();
        $people = User::factory()->count(54)->create();
        Friendship::query()->create(['requester_id' => $me->id, 'addressee_id' => $people[0]->id, 'status' => Friendship::ACCEPTED]);
        $messenger = app(Messenger::class);
        $chat = $messenger->createGroup($me, 'Гурт', [$people[0]->id]);
        $message = $messenger->send($chat, $me, 'Привіт');
        foreach ($people as $i => $user) {
            MessageReaction::query()->create(['message_id' => $message->id, 'user_id' => $user->id, 'emoji' => $i < 40 ? '👍' : '🔥', 'created_at' => now()->addSeconds($i)]);
        }
        $friend = $people[0];
        $blocked = $people[1];
        UserBlock::query()->create(['user_id' => $blocked->id, 'blocked_id' => $me->id]);
        $people[2]->forceFill(['banned_at' => now()])->save();
        $url = "/messages/{$chat->id}/messages/{$message->id}/reactions";

        $first = $this->actingAs($me)->getJson($url)->assertOk()->json();
        $this->assertCount(50, $first['people']);
        $this->assertEquals(['id' => $friend->id, 'friend' => true, 'reaction' => '👍'], array_intersect_key($first['people'][0], ['id' => 1, 'friend' => 1, 'reaction' => 1]));
        $this->assertSame([['key' => '👍', 'count' => 38], ['key' => '🔥', 'count' => 14]], $first['groups']);
        $this->assertSame(2, $first['next']);
        $second = $this->getJson($url.'?page=2')->json();
        $this->assertCount(2, $second['people']);
        $this->assertNull($second['next']);
        $ids = array_column([...$first['people'], ...$second['people']], 'id');
        $this->assertCount(52, array_unique($ids));
        $this->assertNotContains($blocked->id, $ids);
        $this->assertCount(14, $this->getJson($url.'?reaction='.urlencode('🔥'))->json('people'));

        $this->actingAs(User::factory()->create())->getJson($url)->assertNotFound();
        $other = $messenger->createGroup($me, 'Інший', [$friend->id]);
        $this->actingAs($me)->getJson("/messages/{$other->id}/messages/{$message->id}/reactions")->assertNotFound();
    }

    public function test_anonymous_poll_gives_nobody(): void
    {
        $me = User::factory()->create();
        $friend = User::factory()->create();
        Friendship::query()->create(['requester_id' => $me->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED]);
        $chat = app(Messenger::class)->createGroup($me, 'Гурт', [$friend->id]);
        foreach ([[true, 403], [false, 200]] as [$anonymous, $status]) {
            $poll = app(Messenger::class)->sendPoll($chat, $me, 'Хто за?', ['Так', 'Ні'], false, $anonymous);
            $this->actingAs($me)->getJson("/messages/{$chat->id}/messages/{$poll->id}/reactions")->assertStatus($status);
        }
    }

    public function test_post_reactors_follow_post_visibility_on_site_and_app(): void
    {
        [$author, $friend, $stranger] = User::factory()->count(3)->create()->all();
        Friendship::query()->create(['requester_id' => $author->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED]);
        $post = Post::factory()->friendsOnly()->create(['author_id' => $author->id, 'wall_type' => $author->getMorphClass(), 'wall_id' => $author->id]);
        Like::query()->create(['user_id' => $friend->id, 'likeable_type' => $post->getMorphClass(), 'likeable_id' => $post->id, 'reaction' => 'fire']);
        $url = "/posts/{$post->id}/reactions";

        $this->actingAs($author)->getJson($url)->assertOk()->assertJsonPath('people.0.reaction', 'fire')->assertJsonMissingPath('people.0.email');
        $this->actingAs($stranger)->getJson($url)->assertNotFound();
        $this->app['auth']->forgetGuards();
        $this->withToken(app(ApiTokens::class)->issue($friend, 'x'))->getJson('/api/v1/site'.$url)->assertOk()->assertJsonPath('groups.0.count', 1);
    }
}
