<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\SupportTicket;
use App\Models\User;
use App\Models\UserReport;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Адмінка в застосунку: права, розділи модератора, дії й журнал — як на сайті. */
class AdminAppTest extends TestCase
{
    use RefreshDatabase;

    private function staff(string $role, array $sections = []): User
    {
        $user = User::factory()->create();
        $user->forceFill(['role' => $role, 'staff_sections' => $sections])->save();

        return $user;
    }

    private function app_for(User $user): self
    {
        // Попередня людина не має лишатися залогіненою в тому самому тесті.
        $this->app['auth']->forgetGuards();

        return $this->withToken(app(ApiTokens::class)->issue($user, 'android'));
    }

    /** @return list<list<string>> */
    public static function pages(): array
    {
        return array_map(fn (string $p) => [$p], ['overview', 'moderation', 'verification', 'users', 'posts', 'system', 'support']);
    }

    #[DataProvider('pages')]
    public function test_sections_open_for_admin_and_never_for_a_regular_person(string $page): void
    {
        $this->app_for(User::factory()->create())->getJson('/api/v1/site/admin/'.$page)->assertForbidden();
        $this->app_for($this->staff(User::ROLE_ADMIN))->getJson('/api/v1/site/admin/'.$page)->assertOk();
    }

    public function test_guest_gets_nothing(): void
    {
        $this->getJson('/api/v1/site/admin/overview')->assertUnauthorized();
        $this->getJson('/api/v1/site/admin/users')->assertUnauthorized();
    }

    public function test_moderator_sees_only_assigned_sections(): void
    {
        $moderator = $this->staff(User::ROLE_MODERATOR, ['posts']);
        $victim = User::factory()->create();
        UserReport::query()->create(['user_id' => $victim->id, 'reporter_id' => User::factory()->create()->id, 'reason' => 'spam', 'subject_type' => 'user', 'subject_id' => $victim->id]);

        $this->app_for($moderator)->getJson('/api/v1/site/admin/overview')->assertOk()
            ->assertJsonPath('sections', ['support', 'posts'])->assertJsonPath('waiting', [])->assertJsonPath('stats', null);
        $this->app_for($moderator)->getJson('/api/v1/site/admin/posts')->assertOk();
        foreach (['users', 'moderation', 'system', 'verification'] as $closed) {
            $this->app_for($moderator)->getJson('/api/v1/site/admin/'.$closed)->assertForbidden();
        }
        $this->app_for($moderator)->patchJson('/api/v1/site/admin/users/'.$victim->username, ['banned' => true])->assertForbidden();
        $this->assertNull($victim->fresh()->banned_at);
    }

    public function test_admin_acts_from_the_app_and_every_action_is_logged(): void
    {
        Log::spy();
        $admin = $this->staff(User::ROLE_ADMIN);
        $user = User::factory()->create();
        UserReport::query()->create(['user_id' => $user->id, 'reporter_id' => User::factory()->create()->id, 'reason' => 'spam', 'subject_type' => 'user', 'subject_id' => $user->id]);
        $this->app_for($admin)->getJson('/api/v1/site/admin/overview')->assertOk()->assertJsonPath('waiting.0.key', 'reports');

        $this->app_for($admin)->patchJson('/api/v1/site/admin/users/'.$user->username, ['banned' => true, 'ban_reason' => 'Спам'])->assertOk()->assertJsonPath('ok', true);
        $this->assertSame('Спам', $user->fresh()->ban_reason);
        Log::shouldHaveReceived('info')->withArgs(fn (string $m, array $c) => $m === 'admin: user updated' && $c['by'] === $admin->id && $c['changes']['banned'] === true);
        $this->app_for($admin)->patchJson('/api/v1/site/admin/users/'.$admin->username, ['banned' => true])->assertStatus(422);

        $this->app_for($admin)->postJson('/api/v1/site/admin/moderation/people/'.$user->id, ['action' => 'dismiss', 'pending' => true])->assertOk();
        $this->assertSame(0, UserReport::query()->where('status', UserReport::PENDING)->count());

        $post = Post::factory()->create();
        $this->app_for($admin)->deleteJson('/api/v1/site/admin/posts/'.$post->id)->assertOk();
        $this->assertSoftDeleted($post);
        $this->app_for($admin)->postJson('/api/v1/site/admin/posts/'.$post->id.'/restore')->assertOk();
        $this->assertNotSoftDeleted($post);
        Log::shouldHaveReceived('info')->withArgs(fn (string $m, array $c) => $m === 'admin: post deleted' && $c['by'] === $admin->id);

        DB::table('error_logs')->insert(['fingerprint' => 'a', 'class' => 'X', 'message' => 'm', 'first_seen_at' => now(), 'last_seen_at' => now()]);
        $this->app_for($admin)->getJson('/api/v1/site/admin/system')->assertOk()->assertJsonCount(1, 'log');
        $this->app_for($admin)->postJson('/api/v1/site/admin/system/errors/resolve-all')->assertOk();
        $this->assertSame(0, DB::table('error_logs')->whereNull('resolved_at')->count());
    }

    public function test_support_answer_from_the_app_reaches_the_person(): void
    {
        $admin = $this->staff(User::ROLE_ADMIN);
        $user = User::factory()->create();
        $ticket = SupportTicket::query()->create(['user_id' => $user->id, 'subject' => 'Не заходить', 'category' => 'account', 'status' => 'open', 'priority' => 'normal', 'last_reply_at' => now()]);
        $this->app_for($admin)->postJson("/api/v1/site/admin/support/{$ticket->id}/reply", ['body' => 'Уже дивимось.'])->assertOk();
        $this->app_for($admin)->postJson("/api/v1/site/admin/support/{$ticket->id}/reply", ['body' => 'Нотатка для своїх', 'internal' => true])->assertOk();
        $this->app_for($admin)->getJson("/api/v1/site/admin/support/{$ticket->id}")->assertOk()->assertJsonCount(2, 'messages');
        $this->app_for($user)->getJson("/api/v1/site/support/{$ticket->id}")->assertOk()->assertJsonCount(1, 'messages')->assertJsonMissing(['body' => 'Нотатка для своїх']);
    }

    /** Кожна дія мосту має таку саму адресу, метод і захист на сайті. */
    public function test_app_routes_mirror_the_site(): void
    {
        $site = [];
        foreach (Route::getRoutes() as $route) {
            if (str_starts_with($route->uri(), 'admin')) {
                $site[$route->methods()[0].' '.$route->uri()] = $route;
            }
        }
        $checked = 0;
        foreach (Route::getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/v1/site/admin') || str_ends_with($route->uri(), 'admin/overview')) {
                continue;
            }
            $key = $route->methods()[0].' '.substr($route->uri(), strlen('api/v1/site/'));
            $this->assertArrayHasKey($key, $site);
            $this->assertSame($site[$key]->getActionName(), $route->getActionName(), $key);
            $only = fn ($r) => array_values(array_filter($r->gatherMiddleware(), fn ($m) => is_string($m) && ($m === 'admin' || str_starts_with($m, 'throttle:'))));
            $this->assertSame([], array_diff($only($site[$key]), $only($route)), $key);
            $checked++;
        }
        $this->assertGreaterThan(25, $checked);
    }
}
