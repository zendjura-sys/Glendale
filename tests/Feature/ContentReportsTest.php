<?php

namespace Tests\Feature;

use App\Models\Comment;
use App\Models\Post;
use App\Models\User;
use App\Models\UserReport;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** Скарга на вміст і видимий результат для того, хто поскаржився. */
class ContentReportsTest extends TestCase
{
    use RefreshDatabase;

    public function test_reporter_sees_the_result_and_bad_content_is_removed(): void
    {
        [$reporter, $second, $author] = User::factory()->count(3)->create()->all();
        $post = Post::factory()->create(['author_id' => $author->id, 'visibility' => 'public', 'body' => 'Купуйте чити']);
        $comment = Comment::query()->create(['post_id' => $post->id, 'user_id' => $author->id, 'body' => 'Погана фраза']);

        $this->actingAs($reporter)->postJson('/report', ['type' => 'post', 'id' => $post->id, 'reason' => 'spam'])->assertCreated();
        // Дві різні скарги на одну людину не перетирають одна одну, повтор — не дублюється.
        $this->postJson('/report', ['type' => 'comment', 'id' => $comment->id, 'reason' => 'abuse'])->assertCreated();
        $this->postJson('/report', ['type' => 'comment', 'id' => $comment->id, 'reason' => 'spam'])->assertCreated();
        $this->actingAs($second)->postJson('/report', ['type' => 'post', 'id' => $post->id, 'reason' => 'cheat'])->assertCreated();
        $this->assertSame(3, UserReport::query()->where('user_id', $author->id)->count());

        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $this->actingAs($admin)->get('/admin/moderation')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->has('people.0.items', 2)->where('people.0.items.0.removable', true));
        $this->post("/admin/moderation/people/{$author->id}", ['action' => 'remove', 'reason' => 'spam'])->assertRedirect();

        $this->assertNull(Post::query()->find($post->id));
        $this->assertNull(Comment::query()->find($comment->id));
        $this->assertDatabaseHas('user_strikes', ['user_id' => $author->id]);
        foreach ([$reporter, $second] as $person) {
            $this->assertSame(1, $person->notifications()->where('data', 'like', '%report_result%')->count());
        }
        $this->actingAs($reporter)->get('/settings/reports')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->has('reports', 2)->where('reports.0.result', 'Вміст видалено')->where('reports.0.status', 'resolved'));
    }

    public function test_dismissed_report_leaves_content_and_tells_the_reporter(): void
    {
        [$reporter, $author] = User::factory()->count(2)->create()->all();
        $post = Post::factory()->create(['author_id' => $author->id, 'visibility' => 'public']);
        $this->actingAs($reporter)->postJson('/report', ['type' => 'post', 'id' => $post->id, 'reason' => 'other'])->assertCreated();
        $this->actingAs(User::factory()->create(['role' => User::ROLE_ADMIN]))->post("/admin/moderation/people/{$author->id}", ['action' => 'dismiss']);

        $this->assertNotNull($post->fresh());
        $this->actingAs($reporter)->get('/settings/reports')
            ->assertInertia(fn (AssertableInertia $page) => $page->where('reports.0.result', 'Порушення не знайшли'));
    }

    public function test_cannot_report_own_or_invisible_content(): void
    {
        [$reporter, $author] = User::factory()->count(2)->create()->all();
        $own = Post::factory()->create(['author_id' => $reporter->id, 'visibility' => 'public']);
        $hidden = Post::factory()->create(['author_id' => $author->id, 'visibility' => 'friends']);

        $this->actingAs($reporter)->postJson('/report', ['type' => 'post', 'id' => $own->id, 'reason' => 'spam'])->assertStatus(422);
        $this->postJson('/report', ['type' => 'post', 'id' => $hidden->id, 'reason' => 'spam'])->assertNotFound();
        $this->postJson('/report', ['type' => 'user', 'id' => $author->id, 'reason' => 'spam'])->assertStatus(422);
        $this->assertSame(0, UserReport::query()->count());
    }
}
