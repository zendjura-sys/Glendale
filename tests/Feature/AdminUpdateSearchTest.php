<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserReport;
use App\Services\Auth\TwoFactorCode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** Група 11: пошук по адмінці, «Чекає на вас» і безпечне оновлення сайту. */
class AdminUpdateSearchTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->dir = storage_path('framework/testing/update-'.uniqid());
        File::ensureDirectoryExists($this->dir);
        config(['services.site_update.dir' => $this->dir]);
        File::delete(storage_path('app/deploy/request'));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        File::delete(storage_path('app/deploy/request'));
        parent::tearDown();
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin']);
    }

    private function install(User $owner): void
    {
        file_put_contents($this->dir.'/config.json', json_encode(['owner_id' => $owner->id, 'repo' => 'acme/site', 'branch' => 'main']));
    }

    public function test_only_the_server_owner_with_a_fresh_code_can_ask_for_an_update(): void
    {
        [$owner, $other] = [$this->admin(), $this->admin()];
        $request = storage_path('app/deploy/request');
        $codes = $this->mock(TwoFactorCode::class);
        $codes->shouldReceive('valid')->andReturnUsing(fn (User $u, string $code) => $code === '123456');

        // Служби ще немає — не може ніхто.
        $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertForbidden();
        $this->install($owner);
        $this->actingAs($other)->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertForbidden();
        $this->actingAs(User::factory()->create())->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertForbidden();
        $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => '000000'])->assertSessionHasErrors('code');
        $this->assertFileDoesNotExist($request);
        $this->actingAs($owner)->post('/admin/update', ['action' => 'update; rm -rf /', 'code' => '123456'])->assertSessionHasErrors('action');

        $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertSessionHasNoErrors();
        $this->assertSame('update', file_get_contents($request));
        $this->actingAs($owner)->post('/admin/update', ['action' => 'rollback', 'code' => '123456'])->assertSessionHasErrors('code');
        $this->assertSame('update', file_get_contents($request));
    }

    public function test_the_update_page_shows_state_history_and_log_without_terminal_codes(): void
    {
        $owner = $this->admin();
        $this->install($owner);
        $run = ['state' => 'done', 'action' => 'update', 'by' => 'console', 'started_at' => now()->toIso8601String(), 'finished_at' => now()->toIso8601String(), 'from' => 'a', 'to' => 'b'];
        file_put_contents($this->dir.'/status.json', json_encode($run));
        file_put_contents($this->dir.'/history.jsonl', json_encode($run)."\nзламаний рядок\n");
        file_put_contents($this->dir.'/log', "\e[32m✓ Бекап\e[0m\n");
        Http::fake(['api.github.com/*' => Http::response(['commits' => []])]);

        $this->actingAs($owner)->get('/admin/update')->assertInertia(fn (Assert $p) => $p->component('admin/update')
            ->has('nick')
            ->where('ready', true)->where('owner', true)->where('two_factor', false)->has('status.history', 1)
            ->where('status.log', "✓ Бекап\n")->where('status.running', false));
        $this->actingAs($this->admin())->get('/admin/update')->assertInertia(fn (Assert $p) => $p->where('owner', false));
        $this->actingAs(User::factory()->create(['role' => 'moderator']))->get('/admin/update')->assertForbidden();
    }

    /** Сама серверна команда: приймає лише два слова, не ходить за символьними посиланнями й пише стан. */
    public function test_the_server_command_accepts_only_known_requests(): void
    {
        $app = $this->dir.'/app';
        $lib = $this->dir.'/lib';
        File::ensureDirectoryExists($app.'/storage/app/deploy');
        File::ensureDirectoryExists($lib);
        file_put_contents($app.'/REVISION', "abc1234 \"Лапки\" й текст\n");
        file_put_contents($lib.'/rollback.sh', "echo повернуто\n");
        file_put_contents($this->dir.'/update.conf', "REPO=acme/site\nBRANCH=main\nAPP={$app}\nSRC={$this->dir}/src\n");
        $request = $app.'/storage/app/deploy/request';
        $run = function () use ($lib): Process {
            $process = new Process(['bash', base_path('deploy/update/gamecon-update'), '--from-site'], null, [
                'GAMECON_UPDATE_CONF' => $this->dir.'/update.conf', 'GAMECON_UPDATE_STATE' => $this->dir, 'GAMECON_UPDATE_LIB' => $lib,
            ]);
            $process->run();

            return $process;
        };

        file_put_contents($request, 'rm -rf');
        $this->assertSame(1, $run()->getExitCode());
        $this->assertFileDoesNotExist($request);
        $this->assertFileDoesNotExist($this->dir.'/status.json');

        file_put_contents($this->dir.'/elsewhere', 'rollback');
        symlink($this->dir.'/elsewhere', $request);
        touch($this->dir.'/last-site-run', time() - 300);
        $this->assertSame(1, $run()->getExitCode());
        $this->assertFileExists($this->dir.'/elsewhere');

        file_put_contents($request, 'rollback');
        touch($this->dir.'/last-site-run', time() - 300);
        $process = $run();
        $this->assertSame(0, $process->getExitCode(), $process->getErrorOutput());
        $status = json_decode((string) file_get_contents($this->dir.'/status.json'), true);
        $this->assertSame(['done', 'rollback', 'site', 'abc1234 Лапки й текст'], [$status['state'], $status['action'], $status['by'], $status['to']]);
        $this->assertStringContainsString('повернуто', (string) file_get_contents($this->dir.'/log'));

        // Друга спроба одразу — ні.
        file_put_contents($request, 'rollback');
        $run();
        $this->assertCount(1, array_filter(explode("\n", (string) file_get_contents($this->dir.'/history.jsonl'))));
    }

    public function test_search_finds_people_plugins_and_connections_and_respects_sections(): void
    {
        $admin = $this->admin();
        $person = User::factory()->create(['username' => 'olenka', 'name' => 'Олена Шукай']);
        $kinds = fn (string $q, User $as): array => array_values(array_unique(array_column((array) $this->actingAs($as)->getJson('/admin/search?q='.urlencode($q))->assertOk()->json('hits'), 'kind')));

        $this->actingAs($admin)->getJson('/admin/search?q=olenk')->assertJsonPath('hits.0.kind', 'person')->assertJsonPath('hits.0.href', '/admin/users?q=olenka');
        $this->assertContains('person', $kinds($person->email, $admin));
        $this->assertContains('plugin', $kinds('Серія днів', $admin));
        $this->assertContains('integration', $kinds('Kodik', $admin));
        $this->assertSame([], $kinds('о', $admin));

        $moderator = User::factory()->create(['role' => 'moderator', 'staff_sections' => ['families']]);
        $this->assertSame([], $kinds('olenk', $moderator));
        $this->assertSame([], $kinds('Kodik', $moderator));
        $this->actingAs($person)->getJson('/admin/search?q=olenk')->assertForbidden();
    }

    public function test_dashboard_starts_with_what_is_waiting(): void
    {
        [$bad, $by] = User::factory()->count(2)->create();
        UserReport::query()->create(['user_id' => $bad->id, 'reporter_id' => $by->id, 'reason' => 'spam', 'status' => UserReport::PENDING]);

        $this->actingAs($this->admin())->get('/admin')->assertInertia(fn (Assert $p) => $p->where('waiting.0.key', 'reports')->where('waiting.0.count', 1));
    }
}
