<?php

namespace Tests\Feature;

use App\Models\AdminChange;
use App\Models\User;
use App\Services\Admin\AdminChanges;
use App\Support\Maintenance;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Журнал змін (T124): «було → стало», повернення теж у журналі, секретів у ньому немає. */
class AdminChangesTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['role' => User::ROLE_ADMIN]);
    }

    public function test_a_plugin_switch_is_logged_and_reverted_once(): void
    {
        $plugins = app(Plugins::class);
        $this->actingAs($this->admin())->patch('/admin/plugins/trash', ['enabled' => false])->assertRedirect();
        $this->patch('/admin/plugins/trash', ['enabled' => false]);
        $change = AdminChange::query()->sole();
        $this->assertSame([true, false], [$change->old, $change->new]);

        $this->get('/admin/changes')->assertInertia(fn ($p) => $p->component('admin/changes')
            ->where('changes.data.0.title', 'Кошик')->where('changes.data.0.can_revert', true)->where('changes.data.0.stale', false));
        $this->postJson("/admin/changes/{$change->id}/revert")->assertOk();
        $this->assertTrue($plugins->onForSite('trash'));
        $this->assertSame($change->id, AdminChange::query()->latest('id')->value('reverts_id'));
        $this->postJson("/admin/changes/{$change->id}/revert")->assertStatus(422);
        $this->assertSame(2, AdminChange::query()->count());
    }

    public function test_a_later_change_needs_a_warning_first(): void
    {
        $this->actingAs($this->admin());
        foreach ([5, 50] as $percent) {
            $this->put('/admin/plugins/trash/rollout', ['percent' => $percent])->assertRedirect();
        }
        $first = AdminChange::query()->oldest('id')->firstOrFail();
        $this->postJson("/admin/changes/{$first->id}/revert")->assertStatus(409);
        $this->postJson("/admin/changes/{$first->id}/revert", ['force' => true])->assertOk();
        $this->assertSame(100, app(Plugins::class)->rollout('trash'));
    }

    public function test_settings_and_maintenance_record_only_what_changed(): void
    {
        $this->actingAs($this->admin());
        $form = ['site_name' => 'GameCon', 'max_post_length' => '5000', 'max_attachments' => '10', 'max_upload_mb' => '25', 'max_message_file_mb' => '50', 'music_max_track_mb' => '30'];
        $this->put('/admin/settings', $form)->assertSessionHasNoErrors();
        $change = AdminChange::query()->sole();
        $this->assertSame('max_upload_mb', $change->key);
        $this->postJson("/admin/changes/{$change->id}/revert")->assertOk();
        $this->assertEquals(20, app(SiteSettings::class)->get('max_upload_mb'));

        $this->put('/admin/modules/music/maintenance', ['message' => 'Лагодимо'])->assertRedirect();
        $change = AdminChange::query()->latest('id')->firstOrFail();
        $this->postJson("/admin/changes/{$change->id}/revert")->assertOk();
        $this->assertNull(Maintenance::message('music'));
    }

    public function test_secrets_never_get_in_and_never_come_back(): void
    {
        $admin = $this->admin();
        app(AdminChanges::class)->track($admin, AdminChanges::SETTING, ['ai_key'], fn () => app(SiteSettings::class)->putSecret('ai_key', 'sk-secret'));
        $this->assertSame(0, AdminChange::query()->count());

        $forged = AdminChange::query()->create(['user_id' => $admin->id, 'kind' => 'setting', 'key' => 'ai_key', 'old' => 'x', 'new' => 'y', 'created_at' => now()]);
        $gone = AdminChange::query()->create(['user_id' => $admin->id, 'kind' => 'plugin', 'key' => 'no_such', 'old' => true, 'new' => false, 'created_at' => now()]);
        $this->actingAs($admin)->get('/admin/changes')->assertOk();
        foreach ([$forged, $gone] as $change) {
            $this->postJson("/admin/changes/{$change->id}/revert", ['force' => true])->assertStatus(422);
        }
    }

    public function test_only_an_admin_sees_the_journal(): void
    {
        foreach ([User::factory()->create(), User::factory()->create(['role' => User::ROLE_MODERATOR])] as $user) {
            $this->actingAs($user)->get('/admin/changes')->assertForbidden();
        }
    }
}
