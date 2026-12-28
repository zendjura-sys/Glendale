<?php

namespace Tests\Feature;

use App\Models\Experiment;
use App\Models\User;
use App\Services\Growth\Experiments;
use App\Services\Onboarding\NewcomerWeek;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExperimentsAndRolloutTest extends TestCase
{
    use RefreshDatabase;

    public function test_rollout_keeps_people_in_bucket_and_staff_always_sees(): void
    {
        $plugins = app(Plugins::class);
        $key = $plugins->keys()[0];
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->put("/admin/plugins/{$key}/rollout", ['percent' => 33])->assertSessionHasErrors('percent');
        $this->actingAs($admin)->put("/admin/plugins/{$key}/rollout", ['percent' => 25])->assertRedirect();
        $this->assertSame(25, $plugins->rollout($key));

        $users = User::factory()->count(40)->create();
        $in25 = $users->filter(fn (User $u) => $plugins->inRollout($key, $u))->pluck('id')->all();
        $this->assertSame($users->filter(fn (User $u) => Plugins::bucket($key, $u->id) < 25)->pluck('id')->all(), $in25);
        $this->assertTrue($plugins->inRollout($key, $admin));

        // 25% → 50%: ті, хто вже мав функцію, її не втрачають.
        $plugins->setRollout($key, 50);
        foreach ($in25 as $id) {
            $this->assertTrue($plugins->inRollout($key, User::query()->findOrFail($id)));
        }
        $plugins->setRollout($key, 100);
        $this->assertSame(100, $plugins->rollout($key));

        $this->actingAs(User::factory()->create())->put("/admin/plugins/{$key}/rollout", ['percent' => 50])->assertForbidden();
    }

    public function test_preset_experiment_applies_to_new_people_only_and_winner_sticks(): void
    {
        $admin = User::factory()->admin()->create(['created_at' => now()->subDay()]);
        $old = User::factory()->create(['created_at' => now()->subDay()]);
        $modes = array_column(app(NetworkModes::class)->available(), 'id');
        $this->assertGreaterThanOrEqual(2, count($modes));

        $this->actingAs($admin)->post('/admin/experiments', [
            'slot' => 'default_mode', 'name' => 'Пресети',
            'variants' => [['key' => $modes[0]], ['key' => $modes[1]]],
        ])->assertSessionHas('success');
        $experiment = Experiment::query()->firstOrFail();
        $this->actingAs($admin)->put("/admin/experiments/{$experiment->id}/status", ['action' => 'start'])->assertSessionHas('success');

        $experiments = app(Experiments::class);
        $this->assertNull($experiments->variant('default_mode', $old));
        $fresh = User::factory()->create(['created_at' => now()->addSecond()]);
        $variant = $experiments->variant('default_mode', $fresh);
        $this->assertContains($variant, [$modes[0], $modes[1]]);
        $this->assertSame($variant, app(NetworkModes::class)->for($fresh)['id']);
        $this->assertDatabaseHas('experiment_assignments', ['user_id' => $fresh->id, 'variant' => $variant]);

        $this->actingAs($admin)->get('/admin/experiments')->assertOk()
            ->assertInertia(fn ($page) => $page->component('admin/experiments')->where('experiments.0.stats.0.users', $variant === $modes[0] ? 1 : 0));

        $this->actingAs($admin)->put("/admin/experiments/{$experiment->id}/status", ['action' => 'finish', 'winner' => $modes[1]])->assertSessionHas('success');
        $experiments->forget('default_mode');
        $this->assertSame($modes[1], $experiments->variant('default_mode', $fresh));
    }

    public function test_onboarding_and_text_experiments_shape_newcomer_card(): void
    {
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->post('/admin/experiments', [
            'slot' => 'newcomer_title', 'name' => 'Заголовок',
            'variants' => [['key' => '0', 'value' => 'Ласкаво просимо!'], ['key' => '1', 'value' => 'Твій перший тиждень']],
        ])->assertSessionHas('success');
        $this->actingAs($admin)->post('/admin/experiments', [
            'slot' => 'newcomer_steps', 'name' => 'Короткий онбординг', 'variants' => [['key' => 'full'], ['key' => 'short']],
        ])->assertSessionHas('success');
        foreach (Experiment::query()->get() as $e) {
            $this->actingAs($admin)->put("/admin/experiments/{$e->id}/status", ['action' => 'start']);
        }
        $steps = Experiment::query()->where('slot', 'newcomer_steps')->firstOrFail();
        $this->actingAs($admin)->put("/admin/experiments/{$steps->id}/status", ['action' => 'finish', 'winner' => 'short']);
        app(Experiments::class)->forget('newcomer_steps');
        app(Experiments::class)->forget('newcomer_title');

        $user = User::factory()->create(['created_at' => now()->addSecond()]);
        $this->actingAs($user);
        $card = app(NewcomerWeek::class)->forUser($user);
        $this->assertNotNull($card);
        $this->assertSame(['avatar', 'games', 'friend'], array_column($card['steps'], 'key'));
        $this->assertContains($card['title'], ['Ласкаво просимо!', 'Твій перший тиждень']);

        $this->actingAs($admin)->post('/admin/experiments', [
            'slot' => 'newcomer_steps', 'name' => 'Погано', 'variants' => [['key' => 'full'], ['key' => 'nope']],
        ])->assertSessionHasErrors('variants');
    }
}
