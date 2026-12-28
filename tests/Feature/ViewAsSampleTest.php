<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\Post;
use App\Models\User;
use App\Services\Families\FamilyService;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use App\Support\SampleViewer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

/** «Сайт чужими очима» (T114): зразковий глядач бачить своє, нічого не змінює й не лишає слідів. */
class ViewAsSampleTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        // Один браузер: вибір прив’язано до номера сесії.
        $this->withCookie((string) config('session.cookie'), str_repeat('a', 40))->withCredentials();
    }

    /**
     * Кожен запит — новий, як у браузері: вхід лише з сесії.
     *
     * @return TestResponse<Response>
     */
    private function page(string $url): TestResponse
    {
        $this->app['auth']->forgetGuards();
        $this->app->forgetScopedInstances();

        return $this->get($url);
    }

    private function look(string $kind): void
    {
        $this->app['auth']->forgetGuards();
        $this->app['auth']->guard('web')->login($this->admin);
        $this->postJson('/admin/view-as', ['kind' => $kind])->assertOk();
    }

    public function test_newcomer_sees_the_site_without_admin_and_leaves_no_trace(): void
    {
        $this->look('newcomer');
        $this->page('/feed')->assertOk()->assertInertia(fn (Assert $p) => $p->where('viewAs.name', 'Новачок')->where('viewAs.username', null)
            ->where('auth.user.username', fn (string $name) => str_starts_with($name, 'zrazok_'))->where('staffSections', null));
        // Своя сторінка зразка відкривається за адресою, хоча в базі його вже немає.
        $this->page('/zrazok_abcde12345')->assertOk();
        $this->page('/messages')->assertOk();
        $this->page('/settings/profile')->assertOk();
        $this->assertSame(1, User::query()->count());
        $this->assertNull($this->admin->refresh()->pref('simple_start'));
    }

    public function test_every_write_is_rejected_but_admin_panel_stays_yours(): void
    {
        $this->look('mode:all');
        $this->app['auth']->forgetGuards();
        $this->postJson('/posts', ['body' => 'Не має пройти'])->assertForbidden();
        $this->putJson('/messages/folders/mute', ['folder' => 'x', 'duration' => 'off'])->assertForbidden();
        $this->deleteJson('/posts/1')->assertForbidden();
        $this->assertSame(0, Post::query()->count());
        $this->page('/admin/users')->assertOk()->assertInertia(fn (Assert $p) => $p->where('auth.user.id', $this->admin->id));
        // Друга вкладка — та сама сесія: теж перегляд.
        $this->page('/friends')->assertInertia(fn (Assert $p) => $p->has('viewAs.name'));

        $this->page('/view-as/stop')->assertRedirect('/admin/view-as');
        $this->page('/feed')->assertInertia(fn (Assert $p) => $p->where('auth.user.id', $this->admin->id)->where('viewAs', null));
    }

    public function test_guest_sees_only_what_is_open_without_account(): void
    {
        $this->look('guest');
        $this->page('/feed')->assertRedirect('/login');
        $this->page('/login')->assertOk()->assertInertia(fn (Assert $p) => $p->where('auth.user', null)->where('viewAs.name', 'Гість'));
        $this->page('/')->assertOk()->assertInertia(fn (Assert $p) => $p->where('auth.user', null));
    }

    public function test_mode_closes_its_sections_and_plugins_apply(): void
    {
        $classic = collect(app(NetworkModes::class)->available())->firstWhere('id', 'classic');
        $this->assertNotNull($classic);
        $this->look('mode:classic');
        $this->page('/feed')->assertInertia(fn (Assert $p) => $p
            ->where('modules', fn (Collection $modules) => ! $modules->contains('cinema') && $modules->contains('music')));
        $this->assertNotSame(200, $this->page('/cinema')->getStatusCode());
        app(Plugins::class)->set('chat_save', false);
        $this->page('/feed')->assertInertia(fn (Assert $p) => $p->where('pluginsOn.chat_save', false));
        // Режим вимкнули посеред перегляду — повертаємось до себе.
        SampleViewer::choose(str_repeat('a', 40), 'mode:nemaie');
        $this->page('/feed')->assertInertia(fn (Assert $p) => $p->where('viewAs', null));
    }

    public function test_family_member_and_leader_have_different_rights(): void
    {
        // Без своєї сім’ї — зразкова, якої в базі немає.
        $this->look('family-member');
        $this->page('/f/zrazkova-simia-abcde12345')->assertOk();
        $this->assertSame(0, Family::query()->count());

        $server = GtaServer::query()->first() ?? GtaServer::query()->create(['name' => 'Test', 'slug' => 'test-srv']);
        $family = app(FamilyService::class)->create($this->admin, ['server_id' => $server->id, 'name' => 'Vovky', 'tag' => 'VVK', 'rp_nickname' => 'Wo_Lf', 'static_id' => '7']);
        $this->page("/f/{$family->slug}/settings")->assertForbidden();
        $this->look('family-leader');
        $this->page("/f/{$family->slug}/settings")->assertOk();
        $this->assertSame($this->admin->id, $family->refresh()->owner_id);
        $this->assertSame(1, FamilyMember::query()->count());
    }

    public function test_only_administrator_may_look(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/admin/view-as', ['kind' => 'guest'])->assertForbidden();
        SampleViewer::choose(str_repeat('a', 40), 'family-leader');
        $this->actingAs($user)->get('/feed')
            ->assertInertia(fn (Assert $p) => $p->where('auth.user.id', $user->id)->where('viewAs', null));
        $this->actingAs($this->admin)->postJson('/admin/view-as', ['kind' => 'admin'])->assertStatus(422);
        $this->actingAs($this->admin)->get('/admin/view-as')->assertOk();
    }
}
