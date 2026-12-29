<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyTask;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\Families\FamilyTasks;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** T105 «Справи сім’ї». */
class FamilyTasksTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    private FamilyMember $mate;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(CarbonImmutable::parse('2026-05-10 12:00', 'Europe/Kyiv'));
        $server = GtaServer::query()->create(['slug' => 'de-rp', 'name' => 'DE RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->mate = $this->join('Rocco_Lampone');
        $this->url = "/f/{$this->family->slug}/tasks";
    }

    private function join(string $nick): FamilyMember
    {
        return FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => User::factory()->create()->id, 'rp_nickname' => $nick, 'static_id' => (string) random_int(100, 99999), 'rank' => 3, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
    }

    /** @param array<string, mixed> $data */
    private function task(array $data = []): FamilyTask
    {
        $this->actingAs($this->owner)->post($this->url, ['title' => 'Купити фуру', 'due_on' => '2026-05-12', ...$data])->assertSessionHasNoErrors()->assertRedirect();

        return FamilyTask::query()->latest('id')->firstOrFail();
    }

    private function told(User $user): int
    {
        return $user->notifications()->where('data->kind', 'family_task')->count();
    }

    public function test_assign_take_done_and_reopen(): void
    {
        $task = $this->task(['assignee_id' => $this->mate->id]);
        $this->assertSame(1, $this->told($this->mate->user));
        $this->actingAs($this->mate->user)->post($this->url, ['title' => 'x'])->assertForbidden();
        $this->post("{$this->url}/{$task->id}/take")->assertSessionHasNoErrors();
        $this->assertSame(FamilyTask::TAKEN, $task->refresh()->status);
        $this->post("{$this->url}/{$task->id}/done")->assertSessionHasNoErrors();
        $this->assertSame(2, $this->told($this->owner));
        $this->get($this->url)->assertOk()->assertInertia(fn (AssertableInertia $p) => $p->component('families/tasks')->has('open', 0)->where('done.0.can.reopen', true)->where('people', []));
        $this->post("{$this->url}/{$task->id}/reopen");
        $this->assertSame(FamilyTask::TAKEN, $task->refresh()->status);
    }

    public function test_free_task_goes_to_the_first(): void
    {
        $other = $this->join('Clem_Enza');
        $task = $this->task();
        $this->actingAs($this->mate->user)->post("{$this->url}/{$task->id}/take")->assertSessionHasNoErrors();
        $this->actingAs($other->user)->post("{$this->url}/{$task->id}/take")->assertSessionHasErrors('task');
        $this->post("{$this->url}/{$task->id}/done")->assertForbidden();
        $this->assertSame($this->mate->id, $task->refresh()->assignee_id);
        $this->actingAs($this->mate->user)->post("{$this->url}/{$task->id}/drop");
        $this->assertNull($task->refresh()->assignee_id);
    }

    public function test_past_due_deleted_and_foreign_tasks(): void
    {
        $this->actingAs($this->owner)->post($this->url, ['title' => 'x', 'due_on' => '2026-05-09'])->assertSessionHasErrors('due_on');
        $this->post($this->url, ['title' => 'x', 'assignee_id' => 999])->assertSessionHasErrors('assignee_id');
        $task = $this->task();
        $this->travelTo(CarbonImmutable::parse('2026-05-15 12:00', 'Europe/Kyiv'));
        // Прострочену можна правити, не міняючи строку.
        $this->put("{$this->url}/{$task->id}", ['title' => 'Купити дві', 'due_on' => '2026-05-12'])->assertSessionHasNoErrors();
        $this->get($this->url)->assertInertia(fn (AssertableInertia $p) => $p->where('open.0.late', true)->where('open.0.title', 'Купити дві'));
        $this->assertSame(1, app(FamilyTasks::class)->overdue($this->family));
        $this->delete("{$this->url}/{$task->id}")->assertRedirect();
        $this->post("{$this->url}/{$task->id}/take")->assertNotFound();
    }

    public function test_leaver_frees_tasks(): void
    {
        $task = $this->task(['assignee_id' => $this->mate->id]);
        $this->mate->update(['status' => FamilyMember::STATUS_LEFT]);
        $this->assertNull($task->refresh()->assignee_id);
        $this->actingAs($this->mate->user)->get($this->url)->assertForbidden();
    }

    public function test_reminders_once_a_day_and_not_on_leave(): void
    {
        $this->task(['assignee_id' => $this->mate->id]);
        $tasks = app(FamilyTasks::class);
        $this->assertSame(0, $tasks->sweep());
        $this->travelTo(CarbonImmutable::parse('2026-05-11 08:00', 'Europe/Kyiv'));
        $this->assertSame(0, $tasks->sweep());
        $this->travelTo(CarbonImmutable::parse('2026-05-11 10:05', 'Europe/Kyiv'));
        $this->assertSame(1, $tasks->sweep());
        $this->assertSame(0, $tasks->sweep());
        $this->assertSame(2, $this->told($this->mate->user));

        $this->travelTo(CarbonImmutable::parse('2026-05-12 10:05', 'Europe/Kyiv'));
        $this->actingAs($this->mate->user)->post("/absence/family/{$this->family->id}", ['from' => '2026-05-12', 'to' => '2026-05-14'])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->assertSame(1, app(FamilyTasks::class)->sweep());
        $this->assertSame(2, $this->told($this->mate->user));
        $this->assertSame(1, $this->told($this->owner));
    }

    public function test_bridge(): void
    {
        $token = app(ApiTokens::class)->issue($this->owner, 'android');
        $this->withToken($token)->postJson("/api/v1/site{$this->url}", ['title' => 'Бензин'])->assertOk();
        $this->getJson("/api/v1/site{$this->url}")->assertOk()->assertJsonFragment(['title' => 'Бензин']);
    }

    public function test_plugin_off(): void
    {
        app(Plugins::class)->set('family_tasks', false);
        $this->actingAs($this->owner)->get($this->url)->assertNotFound();
    }
}
