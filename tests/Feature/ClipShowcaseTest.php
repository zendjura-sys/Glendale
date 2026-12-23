<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\Moment;
use App\Models\User;
use App\Models\UserBlock;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Moments\ClipOfWeek;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Вітрина улюблених кліпів у профілі й «хто бачить» для кожного кліпа. */
class ClipShowcaseTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    /** @param array<string, mixed> $attributes */
    private function clip(User $user, string $title, array $attributes = []): Moment
    {
        return Moment::query()->create([
            'user_id' => $user->id, 'provider' => 'youtube', 'external_id' => Str::random(11), 'url' => 'https://youtu.be/x',
            'embed_url' => 'https://www.youtube.com/embed/x', 'title' => $title, 'status' => 'ready', ...$attributes,
        ]);
    }

    /** @return list<string>|null */
    private function shown(User $owner, ?User $viewer = null): ?array
    {
        auth()->logout();
        if ($viewer) {
            $this->actingAs($viewer);
        }
        $clips = $this->get('/'.$owner->username)->assertOk()->inertiaProps('clipShowcase');

        return $clips === null ? null : array_column($clips, 'title');
    }

    public function test_person_pins_own_clips_in_own_order(): void
    {
        [$me, $other] = User::factory()->count(2)->create();
        [$a, $b, $c] = [$this->clip($me, 'A'), $this->clip($me, 'B'), $this->clip($me, 'C', ['provider' => 'upload', 'url' => '/storage/c.mp4', 'embed_url' => null])];
        $foreign = $this->clip($other, 'Чужий');
        $raw = $this->clip($me, 'Обробка', ['status' => 'processing']);

        $this->actingAs($me)->putJson('/profile/clips', ['ids' => [$c->id, $a->id]])->assertOk()->assertJsonPath('pinned', [$c->id, $a->id]);
        $this->assertSame(['C', 'A'], $this->shown($me));
        $this->actingAs($me)->putJson('/profile/clips', ['ids' => [$a->id, $b->id, $c->id]])->assertOk();
        $this->assertSame(['A', 'B', 'C'], $this->shown($me, $other));

        $this->actingAs($me)->putJson('/profile/clips', ['ids' => [$foreign->id]])->assertUnprocessable();
        $this->putJson('/profile/clips', ['ids' => [$raw->id]])->assertUnprocessable();
        $this->putJson('/profile/clips', ['ids' => [1, 2, 3, 4, 5, 6, 7]])->assertUnprocessable();
        $this->getJson('/profile/clips')->assertOk()->assertJsonPath('max', 6)->assertJsonPath('pinned', [$a->id, $b->id, $c->id])->assertJsonCount(3, 'clips');

        // Видалений кліп зникає сам.
        $this->delete('/moments/'.$b->id);
        $this->assertSame(['A', 'C'], $this->shown($me));
        $this->actingAs($me)->putJson('/profile/clips', ['ids' => []])->assertOk();
        $this->assertSame([], $this->shown($me));
    }

    public function test_clip_and_profile_privacy_work_for_each_viewer(): void
    {
        [$me, $friend, $stranger, $blocked] = User::factory()->count(4)->create();
        app(FriendshipService::class)->request($me, $friend);
        app(FriendshipService::class)->accept($friend, $me);
        UserBlock::query()->create(['user_id' => $me->id, 'blocked_id' => $blocked->id]);
        [$all, $friends, $own] = [$this->clip($me, 'Усім'), $this->clip($me, 'Друзям'), $this->clip($me, 'Собі')];
        $this->actingAs($me)->putJson('/profile/clips', ['ids' => [$all->id, $friends->id, $own->id]])->assertOk();
        $this->patchJson("/moments/{$friends->id}/visibility", ['visibility' => 'friends'])->assertOk();
        $this->patchJson("/moments/{$own->id}/visibility", ['visibility' => 'me'])->assertOk()->assertJsonPath('visibility', 'me');
        $this->actingAs($stranger)->patchJson("/moments/{$own->id}/visibility", ['visibility' => 'all'])->assertForbidden();

        $this->assertSame(['Усім', 'Друзям', 'Собі'], $this->shown($me, $me));
        $this->assertSame(['Усім', 'Друзям'], $this->shown($me, $friend));
        $this->assertSame(['Усім'], $this->shown($me, $stranger));
        $this->assertSame(['Усім'], $this->shown($me));
        $this->assertNull($this->shown($me, $blocked));

        $me->forceFill(['is_private' => true])->save();
        $this->assertNull($this->shown($me));
        $this->assertNull($this->shown($me, $stranger));
        $this->assertSame(['Усім', 'Друзям'], $this->shown($me, $friend));
    }

    public function test_hidden_clip_leaves_feeds_and_rating(): void
    {
        [$me, $fan] = User::factory()->count(2)->create();
        $game = Game::query()->create(['slug' => 'cs2', 'name' => 'Counter-Strike 2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $clip = $this->clip($me, 'Клатч', ['game_id' => $game->id]);
        $this->actingAs($fan)->postJson("/moments/{$clip->id}/like")->assertOk();
        $this->assertNotNull(app(ClipOfWeek::class)->leader(ClipOfWeek::weekStart()));

        $this->actingAs($me)->patchJson("/moments/{$clip->id}/visibility", ['visibility' => 'me'])->assertOk();
        $this->actingAs($fan)->postJson("/moments/{$clip->id}/like")->assertNotFound();
        $this->assertNull(app(ClipOfWeek::class)->leader(ClipOfWeek::weekStart()));
        $this->assertSame([], $this->actingAs($fan)->get('/moments')->inertiaProps('moments'));
        $this->assertCount(1, $this->actingAs($me)->get('/moments')->inertiaProps('moments'));
    }

    public function test_plugin_module_and_guests_close_the_showcase(): void
    {
        $me = User::factory()->create();
        $clip = $this->clip($me, 'A');
        $this->putJson('/profile/clips', ['ids' => [$clip->id]])->assertUnauthorized();
        $this->actingAs($me)->putJson('/profile/clips', ['ids' => [$clip->id]])->assertOk();

        app(Plugins::class)->set('clip_showcase', false);
        $this->actingAs($me)->getJson('/profile/clips')->assertNotFound();
        $this->assertNull($this->shown($me, $me));
        app(Plugins::class)->set('clip_showcase', true);
        app(ModuleManager::class)->set('moments', false);
        $this->actingAs($me)->putJson('/profile/clips', ['ids' => []])->assertNotFound();
        $this->assertNull($this->shown($me, $me));
        $this->assertSame(1, DB::table('pinned_clips')->count());
    }

    public function test_app_manages_showcase_through_bridge(): void
    {
        $me = User::factory()->create();
        $clip = $this->clip($me, 'A');
        $token = app(ApiTokens::class)->issue($me, 'android');
        $this->withToken($token)->putJson('/api/v1/site/profile/clips', ['ids' => [$clip->id]])->assertOk()->assertJsonPath('pinned', [$clip->id]);
        $this->withToken($token)->getJson('/api/v1/site/profile/clips')->assertOk()->assertJsonCount(1, 'clips');
        $this->withToken($token)->patchJson("/api/v1/site/moments/{$clip->id}/visibility", ['visibility' => 'friends'])->assertOk();
    }
}
